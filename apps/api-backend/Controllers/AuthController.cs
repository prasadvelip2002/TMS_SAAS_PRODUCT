using Microsoft.AspNetCore.Mvc;
using Microsoft.IdentityModel.Tokens;
using System.IdentityModel.Tokens.Jwt;
using System.Security.Claims;
using System.Text;
using api_backend.Data;
using Microsoft.EntityFrameworkCore;
using api_backend.Models;
using api_backend.Services;
using System;
using System.Threading.Tasks;

namespace api_backend.Controllers
{
    [Route("api/[controller]")]
    [ApiController]
    public class AuthController : ControllerBase
    {
        private readonly ApplicationDbContext _context;
        private readonly IConfiguration _configuration;

        public AuthController(ApplicationDbContext context, IConfiguration configuration)
        {
            _context = context;
            _configuration = configuration;
        }

        public class LoginRequest
        {
            public string? Email { get; set; }
            public string? Phone { get; set; }
            public string? Password { get; set; }
        }

        [HttpPost("login")]
        public async Task<IActionResult> Login([FromBody] LoginRequest request)
        {
            // Dynamic Driver Login via Phone Number
            if (!string.IsNullOrWhiteSpace(request.Phone))
            {
                var normalizedPhone = request.Phone.Trim();
                var driver = await _context.Drivers
                    .IgnoreQueryFilters()
                    .FirstOrDefaultAsync(d => d.Phone == normalizedPhone);
                if (driver == null)
                {
                    return Unauthorized(new { message = "No driver registered with this phone number." });
                }

                var demoTenantId = driver.TenantId;
                var demoCompanyId = driver.CompanyId;
                var demoUserId = driver.Id;
                
                var demoKey = SecurityHelper.GetJwtSigningKey(_configuration);
                var demoSecurityKey = new SymmetricSecurityKey(Encoding.UTF8.GetBytes(demoKey));
                var demoCredentials = new SigningCredentials(demoSecurityKey, SecurityAlgorithms.HmacSha256);

                var demoClaims = new[]
                {
                    new Claim(JwtRegisteredClaimNames.Sub, demoUserId.ToString()),
                    new Claim("Phone", driver.Phone ?? ""),
                    new Claim("TenantId", demoTenantId.ToString()),
                    new Claim("CompanyId", demoCompanyId.ToString()),
                    new Claim(ClaimTypes.Role, "Driver")
                };

                var demoToken = new JwtSecurityToken(
                    issuer: _configuration["Jwt:Issuer"],
                    audience: _configuration["Jwt:Audience"],
                    claims: demoClaims,
                    expires: DateTime.Now.AddHours(24),
                    signingCredentials: demoCredentials);

                return Ok(new
                {
                    token = new JwtSecurityTokenHandler().WriteToken(demoToken),
                    user = new { Id = demoUserId, Name = driver.Name, Phone = driver.Phone, Role = "Driver", TenantId = demoTenantId, CompanyId = demoCompanyId }
                });
            }

            if (string.IsNullOrWhiteSpace(request.Email) || string.IsNullOrEmpty(request.Password))
            {
                return Unauthorized(new { message = "Invalid email or password" });
            }

            var normalizedEmail = request.Email.Trim().ToLower();
            var user = await _context.Users
                .IgnoreQueryFilters()
                .Include(u => u.Branch)
                .FirstOrDefaultAsync(u => u.Email.ToLower() == normalizedEmail);

            if (user == null || !SecurityHelper.VerifyPassword(user, request.Password, out bool needsUpgrade))
            {
                return Unauthorized(new { message = "Invalid email or password" });
            }

            if (needsUpgrade)
            {
                user.PasswordHash = SecurityHelper.HashPassword(user, request.Password);
                await _context.SaveChangesAsync();
            }

            var jwtKey = SecurityHelper.GetJwtSigningKey(_configuration);
            var securityKey = new SymmetricSecurityKey(Encoding.UTF8.GetBytes(jwtKey));
            var credentials = new SigningCredentials(securityKey, SecurityAlgorithms.HmacSha256);

            var branchIdStr = user.BranchId?.ToString() ?? "";
            var branchNameStr = user.Branch?.Name ?? "";

            var claims = new List<Claim>
            {
                new Claim(JwtRegisteredClaimNames.Sub, user.Id.ToString()),
                new Claim(JwtRegisteredClaimNames.Email, user.Email),
                new Claim("TenantId", user.TenantId.ToString()),
                new Claim("CompanyId", user.CompanyId.ToString()),
                new Claim(ClaimTypes.Role, user.Role),
                new Claim("BranchId", branchIdStr),
                new Claim("BranchName", branchNameStr)
            };

            var token = new JwtSecurityToken(
                issuer: _configuration["Jwt:Issuer"],
                audience: _configuration["Jwt:Audience"],
                claims: claims,
                expires: DateTime.Now.AddHours(24),
                signingCredentials: credentials);

            return Ok(new
            {
                token = new JwtSecurityTokenHandler().WriteToken(token),
                user = new 
                { 
                    user.Id, 
                    user.Name, 
                    user.Email, 
                    user.Phone,
                    user.Role, 
                    user.TenantId, 
                    user.CompanyId,
                    user.BranchId,
                    BranchName = user.Branch?.Name ?? (user.Role == "Tenant Admin" || user.Role == "Admin" ? "All Branches (Head Office)" : "Unassigned")
                }
            });
        }
        
        public class SetupRequest
        {
            public required string TenantName { get; set; }
            public required string CompanyName { get; set; }
            public required string AdminName { get; set; }
            public string? AdminPhone { get; set; }
            public required string AdminEmail { get; set; }
            public required string AdminPassword { get; set; }
        }

        [HttpPost("setup")]
        public async Task<IActionResult> Setup([FromBody] SetupRequest request)
        {
            var normalizedEmail = request.AdminEmail.Trim().ToLower();
            var existingEmail = await _context.Users
                .IgnoreQueryFilters()
                .AnyAsync(u => u.Email.ToLower() == normalizedEmail);
            if (existingEmail)
            {
                return BadRequest(new { message = "A user with this email address already exists." });
            }

            var tenant = new Tenant { Name = request.TenantName };
            _context.Tenants.Add(tenant);
            await _context.SaveChangesAsync();

            var company = new Company { Name = request.CompanyName, TenantId = tenant.Id };
            _context.Companies.Add(company);
            await _context.SaveChangesAsync();

            // Auto-create default Head Office branch for the new company
            var defaultBranch = new Branch
            {
                Name = "Head Office",
                Code = "HO",
                Location = "Headquarters",
                IsHeadOffice = true,
                TenantId = tenant.Id,
                CompanyId = company.Id
            };
            _context.Branches.Add(defaultBranch);
            await _context.SaveChangesAsync();

            var user = new User 
            { 
                Name = request.AdminName.Trim(), 
                Email = normalizedEmail, 
                Phone = request.AdminPhone?.Trim(),
                PasswordHash = string.Empty, 
                Role = "Tenant Admin",
                BranchId = defaultBranch.Id,
                TenantId = tenant.Id,
                CompanyId = company.Id
            };
            user.PasswordHash = SecurityHelper.HashPassword(user, request.AdminPassword);
            _context.Users.Add(user);
            await _context.SaveChangesAsync();

            return Ok(new { message = "Setup complete", tenantId = tenant.Id, companyId = company.Id, branchId = defaultBranch.Id, userId = user.Id });
        }
    }
}
