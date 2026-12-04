using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using api_backend.Data;
using api_backend.Models;

namespace api_backend.Controllers
{
    [Route("api/[controller]")]
    [ApiController]
    public class SubscriptionsController : ControllerBase
    {
        private readonly ApplicationDbContext _context;

        public SubscriptionsController(ApplicationDbContext context)
        {
            _context = context;
        }

        [HttpGet("current")]
        [Authorize(Roles = "Tenant Admin,Platform Admin")]
        public async Task<IActionResult> GetCurrentSubscription()
        {
            // The global query filter will automatically filter by the current user's TenantId
            var subscription = await _context.Subscriptions
                .Include(s => s.Plan)
                .OrderByDescending(s => s.StartDate)
                .FirstOrDefaultAsync(s => s.SubscriptionStatus == "Active" || s.SubscriptionStatus == "Trialing");
                
            if (subscription == null) return Ok(null);
            return Ok(subscription);
        }

        [HttpPost("upgrade")]
        [Authorize(Roles = "Tenant Admin,Platform Admin")]
        public async Task<IActionResult> UpgradeSubscription([FromBody] UpgradePlanRequest request)
        {
            var plan = await _context.Plans.IgnoreQueryFilters().FirstOrDefaultAsync(p => p.Id == request.PlanId);
            if (plan == null) return BadRequest(new { message = "Selected subscription plan not found." });

            var tenantClaim = User.FindFirst("TenantId")?.Value;
            int tenantId = int.TryParse(tenantClaim, out var tid) && tid > 0 ? tid : _context.CurrentTenantId;
            if (tenantId <= 0) tenantId = 1;

            var existingActive = await _context.Subscriptions
                .Where(s => s.SubscriptionStatus == "Active" || s.SubscriptionStatus == "Trialing")
                .ToListAsync();
            foreach (var sub in existingActive)
            {
                sub.SubscriptionStatus = "Cancelled";
                sub.EndDate = DateTime.UtcNow;
            }

            var newSub = new Subscription
            {
                TenantId = tenantId,
                PlanId = plan.Id,
                StartDate = DateTime.UtcNow,
                EndDate = DateTime.UtcNow.AddDays(30),
                SubscriptionStatus = "Active"
            };

            _context.Subscriptions.Add(newSub);
            await _context.SaveChangesAsync();

            var loaded = await _context.Subscriptions
                .Include(s => s.Plan)
                .FirstOrDefaultAsync(s => s.Id == newSub.Id);

            return Ok(loaded);
        }

        [HttpPost("assign")]
        [Authorize(Roles = "Platform Admin")]
        public async Task<IActionResult> AssignSubscription(int tenantId, int planId)
        {
            // Ignore query filters because Platform Admin needs to assign to any tenant
            var tenant = await _context.Tenants.IgnoreQueryFilters().FirstOrDefaultAsync(t => t.Id == tenantId);
            var plan = await _context.Plans.IgnoreQueryFilters().FirstOrDefaultAsync(p => p.Id == planId);

            if (tenant == null || plan == null) return BadRequest("Invalid Tenant or Plan");

            var subscription = new Subscription
            {
                TenantId = tenant.Id,
                PlanId = plan.Id,
                SubscriptionStatus = "Active"
            };

            _context.Subscriptions.Add(subscription);
            await _context.SaveChangesAsync();
            
            return Ok(subscription);
        }
    }

    public class UpgradePlanRequest
    {
        public int PlanId { get; set; }
    }
}
