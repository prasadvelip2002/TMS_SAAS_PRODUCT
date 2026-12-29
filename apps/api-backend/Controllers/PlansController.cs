using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using api_backend.Data;
using api_backend.Models;

namespace api_backend.Controllers
{
    [Route("api/[controller]")]
    [ApiController]
    public class PlansController : ControllerBase
    {
        private readonly ApplicationDbContext _context;

        public PlansController(ApplicationDbContext context)
        {
            _context = context;
        }

        [HttpGet]
        [Authorize(Roles = "Platform Admin,Tenant Admin")]
        public async Task<IActionResult> GetPlans()
        {
            var plans = await _context.Plans.ToListAsync();
            if (plans.Count == 0)
            {
                plans = new List<Plan>
                {
                    new Plan
                    {
                        Name = "Starter",
                        Price = 49,
                        BillingCycle = "Monthly",
                        MaxUsers = 5,
                        MaxTripsPerMonth = 150,
                        MaxBranches = 1,
                        HasVendorPortal = true,
                        HasCustomerPortal = false,
                        HasDriverApp = true,
                        Status = "Active"
                    },
                    new Plan
                    {
                        Name = "Professional",
                        Price = 149,
                        BillingCycle = "Monthly",
                        MaxUsers = 25,
                        MaxTripsPerMonth = 1000,
                        MaxBranches = 5,
                        HasVendorPortal = true,
                        HasCustomerPortal = true,
                        HasDriverApp = true,
                        Status = "Active"
                    },
                    new Plan
                    {
                        Name = "Enterprise",
                        Price = 349,
                        BillingCycle = "Monthly",
                        MaxUsers = 100,
                        MaxTripsPerMonth = 10000,
                        MaxBranches = 50,
                        HasVendorPortal = true,
                        HasCustomerPortal = true,
                        HasDriverApp = true,
                        Status = "Active"
                    }
                };
                _context.Plans.AddRange(plans);
                await _context.SaveChangesAsync();
            }
            return Ok(plans);
        }

        [HttpPost]
        [Authorize(Roles = "Platform Admin")]
        public async Task<IActionResult> CreatePlan(Plan plan)
        {
            _context.Plans.Add(plan);
            await _context.SaveChangesAsync();
            return Ok(plan);
        }
    }
}
