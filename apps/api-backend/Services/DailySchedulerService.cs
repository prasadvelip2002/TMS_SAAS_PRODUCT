using System;
using System.Threading;
using System.Threading.Tasks;
using Microsoft.Extensions.Hosting;
using Microsoft.Extensions.Logging;
using Microsoft.Extensions.DependencyInjection;
using api_backend.Data;
using Microsoft.EntityFrameworkCore;
using System.Linq;
using api_backend.Services.Interfaces;

namespace api_backend.Services
{
    public class DailySchedulerService : BackgroundService
    {
        private readonly ILogger<DailySchedulerService> _logger;
        private readonly IServiceProvider _serviceProvider;

        public DailySchedulerService(ILogger<DailySchedulerService> logger, IServiceProvider serviceProvider)
        {
            _logger = logger;
            _serviceProvider = serviceProvider;
        }

        protected override async Task ExecuteAsync(CancellationToken stoppingToken)
        {
            _logger.LogInformation("Daily Scheduler Service is starting.");

            while (!stoppingToken.IsCancellationRequested)
            {
                var now = DateTime.Now;
                
                // Example logic to run at 6 AM
                // In a real app, you'd calculate time until 6 AM and Delay, but for demo we just run once a day or check periodically.
                // We will simulate it by running immediately on start, then sleeping for 24 hours.

                _logger.LogInformation($"Daily Scheduler Job is running at: {now}");

                try
                {
                    using (var scope = _serviceProvider.CreateScope())
                    {
                        var context = scope.ServiceProvider.GetRequiredService<ApplicationDbContext>();
                        var notificationService = scope.ServiceProvider.GetRequiredService<INotificationService>();

                        // Find trips that are delivered / POD uploaded waiting for Manager Approval
                        var pendingTrips = await context.Trips
                            .IgnoreQueryFilters()
                            .Where(t => t.Status == "Delivered" || t.Status == "POD_Uploaded")
                            .ToListAsync(stoppingToken);

                        foreach (var trip in pendingTrips)
                        {
                            await notificationService.SendPushNotificationAsync(
                                "Pending Manager Approval",
                                $"Trip TRP-{1000 + trip.Id} is delivered and requires approval.",
                                "ApprovalNeeded",
                                trip.Id,
                                trip.TenantId,
                                trip.CompanyId);
                        }

                        // Check for Pending Advances
                        var pendingAdvances = await context.Trips
                            .IgnoreQueryFilters()
                            .Where(t => t.Status == "Assigned" && t.AdvanceAmount == 0 && t.VehicleId != null)
                            .ToListAsync(stoppingToken);

                        foreach (var trip in pendingAdvances)
                        {
                            await notificationService.SendPushNotificationAsync(
                                "Pending Advance",
                                $"Trip TRP-{1000 + trip.Id} is assigned with ₹0 advance recorded.",
                                "AdvanceNeeded",
                                trip.Id,
                                trip.TenantId,
                                trip.CompanyId);
                        }

                        // Check for E-Way Bills expiring within 12 hours or already expired on active trips
                        var ewbThreshold = DateTime.UtcNow.AddHours(12);
                        var ewbAlerts = await context.Trips
                            .IgnoreQueryFilters()
                            .Where(t => !string.IsNullOrEmpty(t.EwayBillNumber)
                                && t.EwayBillValidUntil.HasValue
                                && t.EwayBillValidUntil.Value <= ewbThreshold
                                && t.Status != "Completed"
                                && t.Status != "Closed"
                                && t.Status != "Delivered")
                            .ToListAsync(stoppingToken);

                        foreach (var trip in ewbAlerts)
                        {
                            bool isExpired = trip.EwayBillValidUntil!.Value < DateTime.UtcNow;
                            await notificationService.SendPushNotificationAsync(
                                isExpired ? "E-Way Bill Expired" : "E-Way Bill Expiring Soon",
                                $"TRP-{1000 + trip.Id} EWB {trip.EwayBillNumber} {(isExpired ? "expired" : "expires")} at {trip.EwayBillValidUntil.Value:dd MMM HH:mm} UTC.",
                                "EwayBillAlert",
                                trip.Id,
                                trip.TenantId,
                                trip.CompanyId);
                        }

                        // Check for expiring Vehicle documents (within 7 days)
                        var nextWeek = DateTime.UtcNow.AddDays(7);
                        var expiringDocuments = await context.Documents
                            .IgnoreQueryFilters()
                            .Where(d => d.EntityType == "Vehicle" && d.ExpiryDate.HasValue && d.ExpiryDate.Value.Date <= nextWeek.Date)
                            .ToListAsync(stoppingToken);

                        foreach (var doc in expiringDocuments)
                        {
                            await notificationService.SendPushNotificationAsync(
                                "Document Expiring Soon",
                                $"Vehicle document '{doc.DocumentType}' expires on {doc.ExpiryDate?.ToString("dd MMM yyyy")}.",
                                "DocumentExpiry",
                                doc.EntityId,
                                doc.TenantId,
                                doc.CompanyId);
                        }
                    }
                }
                catch (Exception ex)
                {
                    _logger.LogError(ex, "Error occurred while executing Daily Scheduler Job.");
                }

                // Sleep for 24 hours
                await Task.Delay(TimeSpan.FromHours(24), stoppingToken);
            }

            _logger.LogInformation("Daily Scheduler Service is stopping.");
        }
    }
}
