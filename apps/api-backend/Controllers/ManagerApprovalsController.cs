using Microsoft.AspNetCore.Authorization;
using System.Collections.Generic;
using System.Linq;
using System.Security.Claims;
using System.Threading.Tasks;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using api_backend.Data;
using api_backend.Models;

namespace api_backend.Controllers
{
    [Route("api/[controller]")]
    [Authorize]
    [ApiController]
    public class ManagerApprovalsController : ControllerBase
    {
        private readonly ApplicationDbContext _context;

        public ManagerApprovalsController(ApplicationDbContext context)
        {
            _context = context;
        }

        // GET: api/ManagerApprovals/PendingCharges
        [HttpGet("PendingCharges")]
        public async Task<ActionResult<IEnumerable<AdditionalCharge>>> GetPendingCharges()
        {
            var roleClaim = User.FindFirst(ClaimTypes.Role)?.Value;
            var userBranchIdClaim = User.FindFirst("BranchId")?.Value;
            int? userBranchId = int.TryParse(userBranchIdClaim, out var bid) && bid > 0 ? bid : null;
            bool isGlobalAdmin = roleClaim == "Tenant Admin" || roleClaim == "Admin" || roleClaim == "Director/Operations Head" || string.IsNullOrEmpty(roleClaim);

            var query = _context.AdditionalCharges
                .Include(c => c.Trip)
                    .ThenInclude(t => t.Indent)
                        .ThenInclude(i => i.Customer)
                .Include(c => c.Trip)
                    .ThenInclude(t => t.Vendor)
                .Include(c => c.Trip)
                    .ThenInclude(t => t.Vehicle)
                .Include(c => c.Trip)
                    .ThenInclude(t => t.Driver)
                .Where(c => c.Status == "PendingApproval" || c.Status == "Pending")
                .AsQueryable();

            if (!isGlobalAdmin && userBranchId.HasValue)
            {
                query = query.Where(c => c.Trip != null && (c.Trip.BranchId == userBranchId.Value || (c.Trip.Indent != null && c.Trip.Indent.BranchId == userBranchId.Value)));
            }

            return await query.OrderByDescending(c => c.CreatedAt).ToListAsync();
        }

        // POST: api/ManagerApprovals/ApproveCharge/5
        [HttpPost("ApproveCharge/{id}")]
        public async Task<IActionResult> ApproveCharge(int id)
        {
            var charge = await _context.AdditionalCharges.FindAsync(id);

            if (charge == null)
            {
                return NotFound();
            }

            charge.Status = "Approved";
            await _context.SaveChangesAsync();

            return Ok(new { message = "Charge approved successfully." });
        }

        // POST: api/ManagerApprovals/RejectCharge/5
        [HttpPost("RejectCharge/{id}")]
        public async Task<IActionResult> RejectCharge(int id)
        {
            var charge = await _context.AdditionalCharges.FindAsync(id);

            if (charge == null)
            {
                return NotFound();
            }

            charge.Status = "Rejected";
            await _context.SaveChangesAsync();

            return Ok(new { message = "Charge rejected." });
        }
    }
}

