using System;

namespace api_backend.Models
{
    public class Notification : BaseEntity, ITenantEntity, ICompanyEntity
    {
        public int? UserId { get; set; }

        public required string Title { get; set; }
        public required string Message { get; set; }
        public string? Type { get; set; }
        public int? EntityId { get; set; }
        public bool IsRead { get; set; } = false;

        public int TenantId { get; set; }
        public Tenant? Tenant { get; set; }

        public int CompanyId { get; set; }
        public Company? Company { get; set; }
    }
}
