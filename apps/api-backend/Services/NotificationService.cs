using System;
using System.Threading.Tasks;
using Microsoft.EntityFrameworkCore;
using api_backend.Data;
using api_backend.Models;
using api_backend.Services.Interfaces;

namespace api_backend.Services
{
    public class NotificationService : INotificationService
    {
        private readonly ApplicationDbContext _context;

        public NotificationService(ApplicationDbContext context)
        {
            _context = context;
        }

        public async Task SendPushNotificationAsync(string title, string message, string type, int? relatedId, int? tenantId = null, int? companyId = null)
        {
            var existsUnread = await _context.Notifications
                .IgnoreQueryFilters()
                .AnyAsync(n => !n.IsRead
                    && n.Title == title
                    && n.EntityId == relatedId
                    && (!tenantId.HasValue || n.TenantId == tenantId.Value));

            if (existsUnread) return;

            var notification = new Notification
            {
                Title = title,
                Message = message,
                Type = type,
                EntityId = relatedId,
                TenantId = tenantId ?? 1,
                CompanyId = companyId ?? 1,
                CreatedAt = DateTime.UtcNow
            };

            _context.Notifications.Add(notification);
            await _context.SaveChangesAsync();
        }

        public async Task SendWhatsAppMessageAsync(string phoneNumber, string messageTemplate, string status)
        {
            var log = new WhatsAppLog
            {
                PhoneNumber = phoneNumber,
                TemplateName = messageTemplate,
                Status = status,
                SentAt = DateTime.UtcNow
            };

            _context.WhatsAppLogs.Add(log);
            await _context.SaveChangesAsync();
        }
    }
}
