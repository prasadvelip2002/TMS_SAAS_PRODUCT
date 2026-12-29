using System;

namespace api_backend.Models
{
    public class RazorpayTransaction : BaseEntity, ITenantEntity, ICompanyEntity
    {
        public string Purpose { get; set; } = string.Empty; // Subscription | Invoice
        public int ReferenceId { get; set; } // PlanId or InvoiceId

        public string RazorpayOrderId { get; set; } = string.Empty;
        public string? RazorpayPaymentId { get; set; }
        public string? RazorpaySignature { get; set; }

        public long AmountPaise { get; set; }
        public string Currency { get; set; } = "INR";
        public string? Receipt { get; set; }
        public DateTime? VerifiedAt { get; set; }

        public int TenantId { get; set; }
        public Tenant? Tenant { get; set; }

        public int CompanyId { get; set; }
        public Company? Company { get; set; }
    }
}
