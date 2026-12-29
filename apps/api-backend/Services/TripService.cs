using System;
using System.Linq;
using System.Threading.Tasks;
using Microsoft.EntityFrameworkCore;
using api_backend.Data;
using api_backend.Models;
using api_backend.Services.Interfaces;

namespace api_backend.Services
{
    public class TripService : ITripService
    {
        private readonly ApplicationDbContext _context;
        private readonly IWhatsAppService _whatsAppService;

        public TripService(ApplicationDbContext context, IWhatsAppService whatsAppService)
        {
            _context = context;
            _whatsAppService = whatsAppService;
        }

        public async Task<Trip> AssignTripAsync(AssignTripRequest request)
        {
            var indent = await _context.Indents.FindAsync(request.IndentId);
            if (indent == null) throw new Exception("Indent not found.");

            Trip? trip = null;
            if (request.TripId.HasValue && request.TripId.Value > 0)
            {
                trip = await _context.Trips.Include(t => t.Indent).FirstOrDefaultAsync(t => t.Id == request.TripId.Value);
            }

            if (trip == null)
            {
                // Look for an unassigned trip for this indent (e.g. from RFQ or pre-created leg)
                trip = await _context.Trips.FirstOrDefaultAsync(t => t.IndentId == request.IndentId && (t.VehicleId == null || t.DriverId == null));
                if (trip == null)
                {
                    trip = await _context.Trips.FirstOrDefaultAsync(t => t.IndentId == request.IndentId);
                }
            }
            
            bool isNewTrip = false;
            if (trip == null)
            {
                trip = new Trip();
                isNewTrip = true;
            }

            // Calculate Freight
            decimal freightCharges = 0;
            if (request.BookingType == "PerTon")
            {
                freightCharges = indent.Weight * request.RatePerTon;
            }
            else
            {
                freightCharges = request.FixedRate;
            }

            trip.IndentId = request.IndentId;
            trip.VendorId = request.VendorId;
            trip.VehicleId = request.VehicleId;
            trip.DriverId = request.DriverId;
            trip.BookingType = request.BookingType;
            trip.RatePerTon = request.RatePerTon;
            trip.FixedRate = request.FixedRate;
            trip.AdvanceAmount = request.AdvanceAmount;
            trip.SupplierPaymentTo = request.SupplierPaymentTo;
            trip.StartingKM = request.StartingKM;
            trip.TripStartDate = request.TripStartDate;
            trip.FreightCharges = freightCharges;
            trip.BalanceAmount = freightCharges - request.AdvanceAmount; // balance is freight - advance
            trip.Status = "Assigned";

            // Optional E-Way Bill fields captured during Trip Dispatch
            if (!string.IsNullOrWhiteSpace(request.EwayBillNumber))
            {
                trip.EwayBillNumber = request.EwayBillNumber.Trim();
            }
            if (request.EwayBillGeneratedAt.HasValue)
            {
                trip.EwayBillGeneratedAt = DateTime.SpecifyKind(request.EwayBillGeneratedAt.Value, DateTimeKind.Utc);
            }
            if (request.EwayBillValidUntil.HasValue)
            {
                trip.EwayBillValidUntil = DateTime.SpecifyKind(request.EwayBillValidUntil.Value, DateTimeKind.Utc);
            }
            if (request.EwayBillConsignmentValue.HasValue)
            {
                trip.EwayBillConsignmentValue = request.EwayBillConsignmentValue.Value;
            }
            if (!string.IsNullOrWhiteSpace(request.EwayBillDocumentNo))
            {
                trip.EwayBillDocumentNo = request.EwayBillDocumentNo.Trim();
            }
            if (!string.IsNullOrWhiteSpace(request.EwayBillIrn))
            {
                trip.EwayBillIrn = request.EwayBillIrn.Trim();
            }
            if (request.EwayBillDistanceKm.HasValue)
            {
                trip.EwayBillDistanceKm = request.EwayBillDistanceKm.Value;
            }
            if (!string.IsNullOrWhiteSpace(trip.EwayBillNumber) && request.VehicleId > 0)
            {
                var assignedVehicle = await _context.Vehicles.FindAsync(request.VehicleId);
                trip.EwayBillPartBStatus = "Updated";
                trip.EwayBillPartBUpdatedAt = DateTime.UtcNow;
                trip.EwayBillVehicleHistoryJson = System.Text.Json.JsonSerializer.Serialize(new[]
                {
                    new
                    {
                        action = "Part-B Assigned",
                        vehicleNumber = assignedVehicle?.VehicleNumber ?? $"VEH-{request.VehicleId}",
                        updatedAt = DateTime.UtcNow,
                        reason = "Initial Trip Dispatch",
                        place = indent.Source
                    }
                });
            }
            
            // Automatically determine LegType based on WarehouseLocation and ServiceScope
            if (string.IsNullOrEmpty(trip.LegType) || trip.LegType == "Direct")
            {
                if (!string.IsNullOrEmpty(indent.WarehouseLocation))
                {
                    trip.LegType = (trip.ServiceScope == "SourceToHub") ? "InboundLeg1" : "EntireRoute";
                }
                else
                {
                    trip.LegType = "Direct";
                }
            }

            // Single Customer Invoice: Inbound Leg 1 is internal (CustomerRate = 0),
            // while Outbound Leg 2, EntireRoute, or Direct trip carries the full customer agreed rate (from approved SQ with margin).
            if (trip.LegType == "InboundLeg1")
            {
                trip.CustomerRate = 0;
                indent.Status = "Assigned";
            }
            else
            {
                // Retrieve the approved SQ selling price (vendor rate + margin) if available
                var approvedSq = await _context.SalesQuotations
                    .Where(sq => sq.IndentId == indent.Id && (sq.Status == "Approved" || sq.Status == "PO_Received"))
                    .OrderByDescending(sq => sq.Id)
                    .FirstOrDefaultAsync();

                decimal customerAgreedPrice = approvedSq?.SellingPrice 
                    ?? (trip.CustomerRate.HasValue && trip.CustomerRate.Value > 0 ? trip.CustomerRate.Value : (indent.CustomerRate.HasValue && indent.CustomerRate.Value > 0 ? indent.CustomerRate.Value : 0));

                if (customerAgreedPrice > 0)
                {
                    trip.CustomerRate = customerAgreedPrice;
                    indent.CustomerRate = customerAgreedPrice;
                }

                if (trip.LegType == "OutboundLeg2")
                {
                    indent.Status = "Outbound_Assigned";
                }
                else
                {
                    indent.Status = "Assigned";
                }
            }
            
            if (isNewTrip)
            {
                trip.CreatedAt = DateTime.UtcNow;
                _context.Trips.Add(trip);
            }
            else
            {
                _context.Entry(trip).State = EntityState.Modified;
            }

            await _context.SaveChangesAsync();

            // Automated WhatsApp Notification on Trip Assignment
            if (trip.DriverId.HasValue)
            {
                try
                {
                    var driver = await _context.Drivers.FindAsync(trip.DriverId.Value);
                    var vehicle = trip.VehicleId.HasValue ? await _context.Vehicles.FindAsync(trip.VehicleId.Value) : null;
                    if (driver != null && !string.IsNullOrEmpty(driver.Phone))
                    {
                        var waResult = await _whatsAppService.SendTripAssignedAsync(trip, driver, vehicle, indent);
                        trip.WhatsAppNotification = waResult;
                    }
                }
                catch (Exception ex)
                {
                    Console.WriteLine($"[WhatsApp Trip Notification Error]: {ex.Message}");
                }
            }

            return trip;
        }

        public async Task<Trip> UpdateTripStatusAsync(int tripId, string newStatus)
        {
            var trip = await _context.Trips
                .Include(t => t.Indent)
                .FirstOrDefaultAsync(t => t.Id == tripId);
            if (trip == null) throw new Exception("Trip not found.");

            if (newStatus == "Started" && string.IsNullOrEmpty(trip.LRNumber))
            {
                throw new Exception("LR Generation is mandatory before starting the trip.");
            }

            trip.Status = newStatus;

            // Keep Indent status synchronized with live trip progress
            if (trip.Indent != null)
            {
                if (newStatus == "Delivered" || newStatus == "Completed")
                {
                    if (trip.LegType == "InboundLeg1" && !string.IsNullOrEmpty(trip.Indent.WarehouseLocation))
                    {
                        trip.Indent.Status = "At_Hub";
                    }
                    else
                    {
                        trip.Indent.Status = "Completed";
                    }
                }
                else if (newStatus == "Started" || newStatus == "InTransit")
                {
                    if (trip.LegType == "InboundLeg1")
                    {
                        trip.Indent.Status = "Inbound_Transit";
                    }
                    else if (trip.LegType == "OutboundLeg2")
                    {
                        trip.Indent.Status = "Outbound_Transit";
                    }
                    else
                    {
                        trip.Indent.Status = "InTransit";
                    }
                }
            }

            await _context.SaveChangesAsync();

            // Automated WhatsApp Notification on Trip Start (Sends GPS link to Driver)
            if (newStatus == "Started" || newStatus == "In_Transit" || newStatus == "InTransit")
            {
                try
                {
                    if (trip.DriverId.HasValue)
                    {
                        var driver = await _context.Drivers.FindAsync(trip.DriverId.Value);
                        var vehicle = trip.VehicleId.HasValue ? await _context.Vehicles.FindAsync(trip.VehicleId.Value) : null;
                        if (driver != null && !string.IsNullOrEmpty(driver.Phone))
                        {
                            await _whatsAppService.SendTripStartedToDriverAsync(trip, driver, vehicle, trip.Indent);
                        }
                    }
                }
                catch (Exception ex)
                {
                    Console.WriteLine($"[WhatsApp Trip Start Error]: {ex.Message}");
                }
            }

            // Automated WhatsApp Notification on Delivery
            if (newStatus == "Delivered" || newStatus == "Completed")
            {
                try
                {
                    if (trip.DriverId.HasValue)
                    {
                        var driver = await _context.Drivers.FindAsync(trip.DriverId.Value);
                        if (driver != null && !string.IsNullOrEmpty(driver.Phone))
                        {
                            await _whatsAppService.SendPodReminderAsync(trip, driver);
                        }
                    }

                    if (trip.Indent != null && trip.Indent.CustomerId > 0)
                    {
                        var customer = await _context.Customers.FindAsync(trip.Indent.CustomerId);
                        if (customer != null && !string.IsNullOrEmpty(customer.Phone))
                        {
                            await _whatsAppService.SendDeliveryConfirmationAsync(trip, trip.Indent, customer.Phone, customer.Name);
                        }
                    }
                }
                catch
                {
                    // Non-blocking notification
                }
            }

            return trip;
        }

        public async Task<Trip> RecalculateBalanceAsync(int tripId)
        {
            var trip = await _context.Trips
                .Include(t => t.Payments)
                .Include(t => t.AdditionalCharges)
                .FirstOrDefaultAsync(t => t.Id == tripId);

            if (trip == null) throw new Exception("Trip not found.");

            decimal totalPayments = trip.Payments?.Sum(p => p.Amount) ?? 0;
            decimal approvedVendorExtraCharges = trip.AdditionalCharges?
                .Where(a => (a.Status == "Approved" || string.IsNullOrEmpty(a.Status)) && a.PayableToVendor)
                .Sum(a => a.Amount) ?? 0;

            trip.BalanceAmount = trip.FreightCharges + approvedVendorExtraCharges - totalPayments;
            
            await _context.SaveChangesAsync();

            return trip;
        }
    }
}
