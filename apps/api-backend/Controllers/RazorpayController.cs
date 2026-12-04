using System;
using System.Collections.Generic;
using System.Threading.Tasks;
using api_backend.Data;
using api_backend.Models;
using api_backend.Services.Interfaces;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;

namespace api_backend.Controllers
{
    [Route("api/[controller]")]
    [ApiController]
    [Authorize]
    public class RazorpayController : ControllerBase
    {
        private readonly ApplicationDbContext _context;
        private readonly IRazorpayService _razorpay;

        public RazorpayController(ApplicationDbContext context, IRazorpayService razorpay)
        {
            _context = context;
            _razorpay = razorpay;
        }

        [HttpGet("config")]
        public IActionResult GetConfig()
        {
            return Ok(new
            {
                keyId = _razorpay.KeyId,
                isConfigured = _razorpay.IsConfigured,
                currency = "INR"
            });
        }

        [HttpPost("subscriptions/create-order")]
        [Authorize(Roles = "Tenant Admin,Platform Admin")]
        public async Task<IActionResult> CreateSubscriptionOrder([FromBody] CreateSubscriptionOrderRequest request)
        {
            var plan = await _context.Plans.IgnoreQueryFilters().FirstOrDefaultAsync(p => p.Id == request.PlanId);
            if (plan == null) return NotFound(new { message = "Subscription plan not found." });

            var tenantClaim = User.FindFirst("TenantId")?.Value;
            int tenantId = int.TryParse(tenantClaim, out var tid) && tid > 0 ? tid : _context.CurrentTenantId;
            if (tenantId <= 0) tenantId = 1;

            try
            {
                var receipt = $"sub_t{tenantId}_p{plan.Id}_{DateTimeOffset.UtcNow.ToUnixTimeSeconds()}";
                var notes = new Dictionary<string, string>
                {
                    ["purpose"] = "Subscription",
                    ["tenantId"] = tenantId.ToString(),
                    ["planId"] = plan.Id.ToString(),
                    ["planName"] = plan.Name
                };

                var order = await _razorpay.CreateOrderAsync(plan.Price, receipt, notes);

                var tx = new RazorpayTransaction
                {
                    Purpose = "Subscription",
                    ReferenceId = plan.Id,
                    RazorpayOrderId = order.OrderId,
                    AmountPaise = order.AmountPaise,
                    Currency = order.Currency,
                    Receipt = order.Receipt,
                    Status = "Created",
                    TenantId = tenantId,
                    CompanyId = _context.CurrentCompanyId > 0 ? _context.CurrentCompanyId : 1
                };
                _context.RazorpayTransactions.Add(tx);
                await _context.SaveChangesAsync();

                var userEmail = User.FindFirst(System.Security.Claims.ClaimTypes.Email)?.Value ?? string.Empty;
                var userName = User.Identity?.Name ?? "Tenant Admin";

                return Ok(new
                {
                    order.KeyId,
                    order.OrderId,
                    order.AmountPaise,
                    order.Currency,
                    planName = plan.Name,
                    prefill = new { name = userName, email = userEmail }
                });
            }
            catch (InvalidOperationException ex)
            {
                return BadRequest(new { message = ex.Message });
            }
        }

        [HttpPost("subscriptions/verify")]
        [Authorize(Roles = "Tenant Admin,Platform Admin")]
        public async Task<IActionResult> VerifySubscriptionPayment([FromBody] VerifyRazorpayPaymentRequest request)
        {
            if (!_razorpay.VerifySignature(request.RazorpayOrderId, request.RazorpayPaymentId, request.RazorpaySignature))
            {
                return BadRequest(new { message = "Invalid Razorpay payment signature. Subscription was not activated." });
            }

            var tx = await _context.RazorpayTransactions.FirstOrDefaultAsync(t =>
                t.RazorpayOrderId == request.RazorpayOrderId && t.Purpose == "Subscription");
            if (tx == null)
            {
                return NotFound(new { message = "Matching subscription payment order not found." });
            }

            var plan = await _context.Plans.IgnoreQueryFilters().FirstOrDefaultAsync(p => p.Id == tx.ReferenceId);
            if (plan == null) return NotFound(new { message = "Plan not found." });

            if (tx.Status != "Paid")
            {
                tx.RazorpayPaymentId = request.RazorpayPaymentId;
                tx.RazorpaySignature = request.RazorpaySignature;
                tx.Status = "Paid";
                tx.VerifiedAt = DateTime.UtcNow;

                var existingActive = await _context.Subscriptions
                    .Where(s => s.SubscriptionStatus == "Active" || s.SubscriptionStatus == "Trialing")
                    .ToListAsync();
                foreach (var sub in existingActive)
                {
                    sub.SubscriptionStatus = "Cancelled";
                    sub.EndDate = DateTime.UtcNow;
                }

                int durationDays = string.Equals(plan.BillingCycle, "Yearly", StringComparison.OrdinalIgnoreCase) ? 365 : 30;
                var newSub = new Subscription
                {
                    TenantId = tx.TenantId,
                    PlanId = plan.Id,
                    StartDate = DateTime.UtcNow,
                    EndDate = DateTime.UtcNow.AddDays(durationDays),
                    SubscriptionStatus = "Active",
                    RazorpayOrderId = request.RazorpayOrderId,
                    RazorpayPaymentId = request.RazorpayPaymentId,
                    PaidAmount = tx.AmountPaise / 100m
                };
                _context.Subscriptions.Add(newSub);
                await _context.SaveChangesAsync();
            }

            var activeSub = await _context.Subscriptions
                .Include(s => s.Plan)
                .OrderByDescending(s => s.Id)
                .FirstOrDefaultAsync(s => s.SubscriptionStatus == "Active" && s.RazorpayOrderId == request.RazorpayOrderId);

            return Ok(new { message = "Subscription payment verified and plan activated!", subscription = activeSub });
        }

        [HttpPost("invoices/{invoiceId}/create-order")]
        public async Task<IActionResult> CreateInvoiceOrder(int invoiceId)
        {
            var invoice = await _context.Invoices
                .Include(i => i.Customer)
                .FirstOrDefaultAsync(i => i.Id == invoiceId);

            if (invoice == null) return NotFound(new { message = "Invoice not found." });
            if (string.Equals(invoice.Status, "Paid", StringComparison.OrdinalIgnoreCase))
            {
                return BadRequest(new { message = "Invoice is already marked as Paid." });
            }

            try
            {
                var receipt = $"inv_{invoice.Id}_{DateTimeOffset.UtcNow.ToUnixTimeSeconds()}";
                var notes = new Dictionary<string, string>
                {
                    ["purpose"] = "Invoice",
                    ["invoiceId"] = invoice.Id.ToString(),
                    ["invoiceNumber"] = invoice.InvoiceNumber,
                    ["customerName"] = invoice.Customer?.Name ?? "Customer"
                };

                var order = await _razorpay.CreateOrderAsync(invoice.GrandTotal, receipt, notes);

                var tx = new RazorpayTransaction
                {
                    Purpose = "Invoice",
                    ReferenceId = invoice.Id,
                    RazorpayOrderId = order.OrderId,
                    AmountPaise = order.AmountPaise,
                    Currency = order.Currency,
                    Receipt = order.Receipt,
                    Status = "Created",
                    TenantId = invoice.TenantId,
                    CompanyId = invoice.CompanyId
                };
                _context.RazorpayTransactions.Add(tx);
                await _context.SaveChangesAsync();

                return Ok(new
                {
                    order.KeyId,
                    order.OrderId,
                    order.AmountPaise,
                    order.Currency,
                    invoiceId = invoice.Id,
                    invoiceNumber = invoice.InvoiceNumber,
                    customerName = invoice.Customer?.Name ?? "Customer",
                    prefill = new
                    {
                        name = invoice.Customer?.ContactPerson ?? invoice.Customer?.Name ?? string.Empty,
                        email = invoice.Customer?.Email ?? string.Empty,
                        contact = invoice.Customer?.Phone ?? string.Empty
                    }
                });
            }
            catch (InvalidOperationException ex)
            {
                return BadRequest(new { message = ex.Message });
            }
        }

        [HttpPost("invoices/{invoiceId}/verify")]
        public async Task<IActionResult> VerifyInvoicePayment(int invoiceId, [FromBody] VerifyRazorpayPaymentRequest request)
        {
            if (!_razorpay.VerifySignature(request.RazorpayOrderId, request.RazorpayPaymentId, request.RazorpaySignature))
            {
                return BadRequest(new { message = "Invalid Razorpay payment signature. Invoice status was not modified." });
            }

            var tx = await _context.RazorpayTransactions.FirstOrDefaultAsync(t =>
                t.RazorpayOrderId == request.RazorpayOrderId &&
                t.Purpose == "Invoice" &&
                t.ReferenceId == invoiceId);

            if (tx == null)
            {
                return NotFound(new { message = "Matching invoice payment order not found." });
            }

            var invoice = await _context.Invoices.FindAsync(invoiceId);
            if (invoice == null) return NotFound(new { message = "Invoice not found." });

            if (tx.Status != "Paid")
            {
                tx.RazorpayPaymentId = request.RazorpayPaymentId;
                tx.RazorpaySignature = request.RazorpaySignature;
                tx.Status = "Paid";
                tx.VerifiedAt = DateTime.UtcNow;

                invoice.Status = "Paid";
                invoice.PaymentMethod = "Razorpay";
                invoice.PaymentReference = request.RazorpayPaymentId;
                invoice.PaidAt = DateTime.UtcNow;
                _context.Entry(invoice).State = EntityState.Modified;

                await _context.SaveChangesAsync();
            }

            return Ok(new
            {
                message = "Invoice payment verified via Razorpay!",
                invoiceId = invoice.Id,
                status = invoice.Status,
                paymentReference = invoice.PaymentReference
            });
        }
    }

    public class CreateSubscriptionOrderRequest
    {
        public int PlanId { get; set; }
    }

    public class VerifyRazorpayPaymentRequest
    {
        public string RazorpayOrderId { get; set; } = string.Empty;
        public string RazorpayPaymentId { get; set; } = string.Empty;
        public string RazorpaySignature { get; set; } = string.Empty;
    }
}
