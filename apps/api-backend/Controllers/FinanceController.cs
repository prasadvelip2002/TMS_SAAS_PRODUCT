using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using api_backend.Data;
using api_backend.Models;
using System;
using System.Linq;
using System.Threading.Tasks;
using System.Collections.Generic;
using System.Security.Claims;
using System.Security.Cryptography;
using System.Text;

using api_backend.Services;
using api_backend.Services.Interfaces;

namespace api_backend.Controllers
{
    [Route("api/[controller]")]
    [ApiController]
    [Authorize]
    public class FinanceController : ControllerBase
    {
        private readonly ApplicationDbContext _context;
        private readonly IWhatsAppService _whatsAppService;

        public FinanceController(ApplicationDbContext context, IWhatsAppService whatsAppService)
        {
            _context = context;
            _whatsAppService = whatsAppService;
        }

        // GET: api/Finance/vendor-settlements
        [HttpGet("vendor-settlements")]
        public async Task<IActionResult> GetPendingVendorSettlements()
        {
            var roleClaim = User.FindFirst(ClaimTypes.Role)?.Value;
            var userBranchIdClaim = User.FindFirst("BranchId")?.Value;
            int? userBranchId = int.TryParse(userBranchIdClaim, out var bid) && bid > 0 ? bid : null;

            bool isGlobalAdmin = roleClaim == "Tenant Admin" || roleClaim == "Admin" || roleClaim == "Director/Operations Head" || string.IsNullOrEmpty(roleClaim);

            var tripsQuery = _context.Trips
                .Include(t => t.Vendor)
                .Include(t => t.Vehicle)
                .Include(t => t.Driver)
                .Include(t => t.Indent)
                    .ThenInclude(i => i.Customer)
                .Include(t => t.Payments)
                .Include(t => t.AdditionalCharges)
                .Where(t => t.Status == "Closed" && t.VendorId != null);

            if (!isGlobalAdmin && userBranchId.HasValue)
            {
                tripsQuery = tripsQuery.Where(t => t.BranchId == userBranchId.Value || (t.Indent != null && t.Indent.BranchId == userBranchId.Value));
            }

            var trips = await tripsQuery.ToListAsync();

            return Ok(trips);
        }

        // POST: api/Finance/vendor-settlement/{tripId}
        [HttpPost("vendor-settlement/{tripId}")]
        public async Task<IActionResult> SettleVendorPayment(int tripId, [FromBody] SettlePaymentRequest request)
        {
            var trip = await _context.Trips.FindAsync(tripId);
            if (trip == null) return NotFound("Trip not found");

            trip.IsVendorSettled = true;
            trip.BalanceAmount = 0;
            _context.Entry(trip).State = EntityState.Modified;

            var utrDisplay = (request.UTRNumber ?? string.Empty).Trim();
            if (request.TdsAmount.HasValue && request.TdsAmount.Value > 0)
            {
                var tdsPctLabel = request.TdsPercent.HasValue ? $"{request.TdsPercent.Value}%" : "TDS";
                utrDisplay = string.IsNullOrEmpty(utrDisplay)
                    ? $"TDS {tdsPctLabel}: ₹{request.TdsAmount.Value:0.##}"
                    : $"{utrDisplay} (TDS {tdsPctLabel}: ₹{request.TdsAmount.Value:0.##})";
            }

            var payment = new Payment
            {
                TripId = trip.Id,
                Amount = request.Amount,
                Type = "Final",
                BeneficiaryType = "Vendor",
                UTRNumber = utrDisplay,
                Status = "Completed"
            };

            _context.Payments.Add(payment);
            await _context.SaveChangesAsync();

            return Ok(new { message = "Vendor settled successfully", payment });
        }

        // GET: api/Finance/unbilled-trips/{customerId}
        [HttpGet("unbilled-trips/{customerId}")]
        public async Task<IActionResult> GetUnbilledTrips(int customerId)
        {
            var roleClaim = User.FindFirst(ClaimTypes.Role)?.Value;
            var userBranchIdClaim = User.FindFirst("BranchId")?.Value;
            int? userBranchId = int.TryParse(userBranchIdClaim, out var bid) && bid > 0 ? bid : null;

            bool isGlobalAdmin = roleClaim == "Tenant Admin" || roleClaim == "Admin" || roleClaim == "Director/Operations Head" || string.IsNullOrEmpty(roleClaim);

            var query = _context.Trips
                .Include(t => t.Indent)
                .Include(t => t.Vehicle)
                .Include(t => t.AdditionalCharges)
                .Where(t => t.Status == "Closed" && t.InvoiceId == null && t.Indent.CustomerId == customerId && t.LegType != "BreakdownLeg1")
                .AsQueryable();

            if (!isGlobalAdmin && userBranchId.HasValue)
            {
                query = query.Where(t => t.BranchId == userBranchId.Value || (t.Indent != null && t.Indent.BranchId == userBranchId.Value));
            }

            var trips = await query.ToListAsync();

            // Map approved Sales Quotations SellingPrice (Customer agreed rate with margin per leg or full route)
            var indentIds = trips.Select(t => t.IndentId).Distinct().ToList();
            var approvedSqs = await _context.SalesQuotations
                .Where(sq => indentIds.Contains(sq.IndentId) && (sq.Status == "Approved" || sq.Status == "PO_Received"))
                .OrderByDescending(sq => sq.Id)
                .ToListAsync();

            var tripSqMap = approvedSqs
                .Where(sq => sq.TripId.HasValue)
                .GroupBy(sq => sq.TripId!.Value)
                .ToDictionary(g => g.Key, g => g.First().SellingPrice);

            var indentLegSqMap = approvedSqs
                .Where(sq => !string.IsNullOrEmpty(sq.LegType))
                .GroupBy(sq => (sq.IndentId, sq.LegType))
                .ToDictionary(g => g.Key, g => g.First().SellingPrice);

            var indentSqMap = approvedSqs
                .GroupBy(sq => sq.IndentId)
                .ToDictionary(g => g.Key, g => g.First().SellingPrice);

            foreach (var t in trips)
            {
                if (tripSqMap.TryGetValue(t.Id, out var directPrice) && directPrice > 0)
                {
                    t.CustomerRate = directPrice;
                }
                else if (indentLegSqMap.TryGetValue((t.IndentId, t.LegType ?? ""), out var legPrice) && legPrice > 0)
                {
                    t.CustomerRate = legPrice;
                }
                else if (t.CustomerRate.HasValue && t.CustomerRate.Value > 0)
                {
                    // keep existing CustomerRate
                }
                else if (indentSqMap.TryGetValue(t.IndentId, out var indentPrice) && indentPrice > 0)
                {
                    t.CustomerRate = indentPrice;
                }
                else if (t.Indent?.CustomerRate.HasValue == true && t.Indent.CustomerRate.Value > 0)
                {
                    t.CustomerRate = t.Indent.CustomerRate.Value;
                }
            }

            return Ok(trips);
        }

        // POST: api/Finance/invoice
        [HttpPost("invoice")]
        public async Task<IActionResult> GenerateInvoice([FromBody] GenerateInvoiceRequest request)
        {
            if (request.TripIds == null || request.TripIds.Count == 0)
                return BadRequest("No trips selected for invoicing");

            var trips = await _context.Trips
                .Include(t => t.Indent)
                .Include(t => t.AdditionalCharges)
                .Where(t => request.TripIds.Contains(t.Id))
                .ToListAsync();

            if (trips.Count == 0) return NotFound("No valid trips found");

            var customerId = trips.First().Indent.CustomerId;

            var reqIndentIds = trips.Select(t => t.IndentId).Distinct().ToList();
            var approvedSqsForInvoice = await _context.SalesQuotations
                .Where(sq => reqIndentIds.Contains(sq.IndentId) && (sq.Status == "Approved" || sq.Status == "PO_Received"))
                .OrderByDescending(sq => sq.Id)
                .ToListAsync();

            var tripSqMapForInvoice = approvedSqsForInvoice
                .Where(sq => sq.TripId.HasValue)
                .GroupBy(sq => sq.TripId!.Value)
                .ToDictionary(g => g.Key, g => g.First().SellingPrice);

            var indentLegSqMapForInvoice = approvedSqsForInvoice
                .Where(sq => !string.IsNullOrEmpty(sq.LegType))
                .GroupBy(sq => (sq.IndentId, sq.LegType))
                .ToDictionary(g => g.Key, g => g.First().SellingPrice);

            var sqPriceMap = approvedSqsForInvoice
                .GroupBy(sq => sq.IndentId)
                .ToDictionary(g => g.Key, g => g.First().SellingPrice);

            decimal totalAmount = 0;
            foreach (var t in trips)
            {
                decimal rate = 0;
                if (request.CustomRates != null && request.CustomRates.TryGetValue(t.Id, out decimal customRate) && customRate > 0)
                {
                    rate = customRate;
                    t.CustomerRate = customRate;
                }
                else
                {
                    decimal addChargesSum = t.AdditionalCharges?
                        .Where(ac => ac.BillableToCustomer && (ac.Status == "Approved" || string.IsNullOrEmpty(ac.Status)))
                        .Sum(ac => ac.Amount) ?? 0;
                    decimal customerAgreedRate = 0;
                    if (tripSqMapForInvoice.TryGetValue(t.Id, out var directSqP) && directSqP > 0)
                    {
                        customerAgreedRate = directSqP;
                    }
                    else if (indentLegSqMapForInvoice.TryGetValue((t.IndentId, t.LegType ?? ""), out var legSqP) && legSqP > 0)
                    {
                        customerAgreedRate = legSqP;
                    }
                    else if (t.CustomerRate.HasValue && t.CustomerRate.Value > 0)
                    {
                        customerAgreedRate = t.CustomerRate.Value;
                    }
                    else if (sqPriceMap.TryGetValue(t.IndentId, out var sqP) && sqP > 0)
                    {
                        customerAgreedRate = sqP;
                    }
                    else
                    {
                        customerAgreedRate = t.Indent?.CustomerRate ?? t.FreightCharges;
                    }
                    rate = customerAgreedRate + (t.TollCharges ?? 0) + addChargesSum;
                    t.CustomerRate = customerAgreedRate;
                }
                totalAmount += rate;
            }

            decimal taxAmount = totalAmount * 0.18m; // 18% GST

            var invoice = new Invoice
            {
                InvoiceNumber = $"INV-{DateTime.UtcNow.Year}-{Guid.NewGuid().ToString().Substring(0, 4).ToUpper()}",
                CustomerId = customerId,
                TotalAmount = totalAmount,
                TaxAmount = taxAmount,
                GrandTotal = totalAmount + taxAmount,
                DueDate = DateTime.UtcNow.AddDays(15),
                Status = "Unpaid"
            };

            _context.Invoices.Add(invoice);
            await _context.SaveChangesAsync(); // Save to get InvoiceId

            // Link trips to Invoice
            foreach (var trip in trips)
            {
                trip.InvoiceId = invoice.Id;
                _context.Entry(trip).State = EntityState.Modified;
            }

            await _context.SaveChangesAsync();

            // Automated dynamic UltraMsg WhatsApp dispatch to Customer
            try
            {
                var customer = await _context.Customers.FindAsync(customerId);
                if (customer != null && !string.IsNullOrEmpty(customer.Phone))
                {
                    await _whatsAppService.SendInvoiceCreatedAsync(invoice, customer);
                }
            }
            catch (Exception ex)
            {
                Console.WriteLine($"[WhatsApp Invoice Dispatch Error]: {ex.Message}");
            }

            return Ok(invoice);
        }

        // POST: api/Finance/invoices/{id}/send-whatsapp
        [HttpPost("invoices/{id}/send-whatsapp")]
        public async Task<IActionResult> SendInvoiceWhatsApp(int id)
        {
            var invoice = await _context.Invoices
                .Include(i => i.Customer)
                .FirstOrDefaultAsync(i => i.Id == id);

            if (invoice == null) return NotFound("Invoice not found");
            if (invoice.Customer == null || string.IsNullOrEmpty(invoice.Customer.Phone))
            {
                return BadRequest(new { message = "Customer has no registered phone number." });
            }

            var result = await _whatsAppService.SendInvoiceCreatedAsync(invoice, invoice.Customer);
            return Ok(result);
        }

        // GET: api/Finance/invoices
        [HttpGet("invoices")]
        public async Task<IActionResult> GetInvoices()
        {
            var roleClaim = User.FindFirst(ClaimTypes.Role)?.Value;
            var userBranchIdClaim = User.FindFirst("BranchId")?.Value;
            int? userBranchId = int.TryParse(userBranchIdClaim, out var bid) && bid > 0 ? bid : null;

            bool isGlobalAdmin = roleClaim == "Tenant Admin" || roleClaim == "Admin" || roleClaim == "Director/Operations Head" || string.IsNullOrEmpty(roleClaim);

            var query = _context.Invoices
                .Include(i => i.Customer)
                .Include(i => i.Trips)
                    .ThenInclude(t => t.Indent)
                .AsQueryable();

            if (!isGlobalAdmin && userBranchId.HasValue)
            {
                query = query.Where(i => i.Trips != null && i.Trips.Any(t => t.BranchId == userBranchId.Value || (t.Indent != null && t.Indent.BranchId == userBranchId.Value)));
            }

            var invoices = await query
                .OrderByDescending(i => i.CreatedAt)
                .ToListAsync();

            return Ok(invoices);
        }
        
        // GET: api/Finance/invoices/{id}
        [HttpGet("invoices/{id}")]
        public async Task<IActionResult> GetInvoice(int id)
        {
            var invoice = await _context.Invoices
                .Include(i => i.Customer)
                .Include(i => i.Trips)
                .ThenInclude(t => t.Indent)
                .Include(i => i.Trips)
                .ThenInclude(t => t.Vehicle)
                .FirstOrDefaultAsync(i => i.Id == id);

            if (invoice == null) return NotFound();
            return Ok(invoice);
        }

        // GET: api/Finance/invoices/{id}/download-pdf
        [HttpGet("invoices/{id}/download-pdf")]
        public async Task<IActionResult> DownloadInvoicePdf(int id)
        {
            var invoice = await _context.Invoices
                .Include(i => i.Customer)
                .Include(i => i.Trips)
                    .ThenInclude(t => t.Indent)
                .Include(i => i.Trips)
                    .ThenInclude(t => t.Vehicle)
                .Include(i => i.Trips)
                    .ThenInclude(t => t.AdditionalCharges)
                .FirstOrDefaultAsync(i => i.Id == id);

            if (invoice == null) return NotFound();

            var company = await _context.Companies.FirstOrDefaultAsync(c => c.Id == invoice.CompanyId)
                ?? await _context.Companies.FirstOrDefaultAsync();

            var pdfBytes = InvoicePdfGenerator.Generate(
                invoice,
                invoice.Customer,
                company,
                invoice.Trips?.ToList());

            return File(pdfBytes, "application/pdf", $"{invoice.InvoiceNumber}.pdf");
        }

        // POST: api/Finance/invoices/{id}/pay
        [HttpPost("invoices/{id}/pay")]
        public async Task<IActionResult> MarkInvoiceAsPaid(int id)
        {
            var invoice = await _context.Invoices.FindAsync(id);
            if (invoice == null) return NotFound("Invoice not found");

            invoice.Status = "Paid";
            invoice.PaymentMethod ??= "Manual";
            invoice.PaidAt ??= DateTime.UtcNow;
            _context.Entry(invoice).State = EntityState.Modified;
            await _context.SaveChangesAsync();

            return Ok(new { message = "Invoice marked as paid" });
        }

        // POST: api/Finance/invoices/{id}/einvoice
        [HttpPost("invoices/{id}/einvoice")]
        public async Task<IActionResult> GenerateOrSaveEInvoice(int id, [FromBody] SaveEInvoiceRequest? request)
        {
            var invoice = await _context.Invoices
                .Include(i => i.Customer)
                .FirstOrDefaultAsync(i => i.Id == id);
            if (invoice == null) return NotFound(new { message = "Invoice not found" });

            string irn = !string.IsNullOrWhiteSpace(request?.IrnNumber)
                ? request.IrnNumber.Trim().ToLowerInvariant()
                : ComputeDeterministicIrn(invoice);

            string ackNo = !string.IsNullOrWhiteSpace(request?.AckNumber)
                ? request.AckNumber.Trim()
                : $"{DateTime.UtcNow:yyyyMMdd}{(1000000 + (invoice.Id % 8999999)):D7}";

            invoice.IrnNumber = irn;
            invoice.AckNumber = ackNo;
            invoice.AckDate = request?.AckDate ?? DateTime.UtcNow;
            invoice.EInvoiceStatus = "Generated";

            _context.Entry(invoice).State = EntityState.Modified;
            await _context.SaveChangesAsync();

            return Ok(invoice);
        }

        private static string ComputeDeterministicIrn(Invoice invoice)
        {
            var seed = $"27AADCH1234D1Z5|{invoice.InvoiceNumber}|{invoice.InvoiceDate:yyyy-MM-dd}|{invoice.GrandTotal:0.00}|{invoice.Id}";
            var hash = SHA256.HashData(Encoding.UTF8.GetBytes(seed));
            return Convert.ToHexString(hash).ToLowerInvariant();
        }
    }

    public class SaveEInvoiceRequest
    {
        public string? IrnNumber { get; set; }
        public string? AckNumber { get; set; }
        public DateTime? AckDate { get; set; }
    }

    public class SettlePaymentRequest
    {
        public decimal Amount { get; set; }
        public string? UTRNumber { get; set; }
        public decimal? TdsAmount { get; set; }
        public decimal? TdsPercent { get; set; }
        public decimal? DeductionAmount { get; set; }
        public string? Remarks { get; set; }
    }

    public class GenerateInvoiceRequest
    {
        public List<int> TripIds { get; set; } = new List<int>();
        public Dictionary<int, decimal>? CustomRates { get; set; }
    }
}
