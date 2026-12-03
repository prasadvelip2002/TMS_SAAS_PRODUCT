using Microsoft.AspNetCore.Authorization;
using System.Collections.Generic;
using System.Threading.Tasks;
using Microsoft.AspNetCore.Mvc;
using Microsoft.EntityFrameworkCore;
using api_backend.Data;
using api_backend.Models;
using api_backend.Services.Interfaces;
using System.Security.Claims;
using System.Linq;
using System.Text.Json;
using System.Text.RegularExpressions;

namespace api_backend.Controllers
{
    [Route("api/[controller]")]
    [Authorize]
    [ApiController]
    public class TripsController : ControllerBase
    {
        private readonly ApplicationDbContext _context;
        private readonly ITripService _tripService;

        public TripsController(ApplicationDbContext context, ITripService tripService)
        {
            _context = context;
            _tripService = tripService;
        }

        // POST: api/Trips/Assign
        [HttpPost("assign")]
        public async Task<IActionResult> AssignTrip([FromBody] AssignTripRequest request)
        {
            try
            {
                var trip = await _tripService.AssignTripAsync(request);
                return Ok(trip);
            }
            catch (System.Exception ex)
            {
                return BadRequest(new { message = ex.Message });
            }
        }

        // POST: api/Trips/5/Status
        [HttpPost("{id}/Status")]
        public async Task<IActionResult> UpdateTripStatus(int id, UpdateTripStatusRequest request)
        {
            try
            {
                var trip = await _tripService.UpdateTripStatusAsync(id, request.Status);
                return Ok(trip);
            }
            catch (System.Exception ex)
            {
                return BadRequest(new { message = ex.Message });
            }
        }

        // POST: api/Trips/5/generate-lr
        [HttpPost("{id}/generate-lr")]
        public async Task<IActionResult> GenerateLR(int id)
        {
            var trip = await _context.Trips.FindAsync(id);
            if (trip == null) return NotFound();

            trip.LRGenerationType = "System";
            // Previous: trip.LRNumber = $"TRANSITFLOW-LR-{trip.Id.ToString().PadLeft(4, '0')}";
            trip.LRNumber = $"LOGIPULSE-LR-{trip.Id.ToString().PadLeft(4, '0')}";
            
            await _context.SaveChangesAsync();
            return Ok(trip);
        }

        // POST: api/Trips/5/create-outbound-leg
        [HttpPost("{id}/create-outbound-leg")]
        public async Task<IActionResult> CreateOutboundLeg(int id)
        {
            var leg1Trip = await _context.Trips
                .Include(t => t.Indent)
                .FirstOrDefaultAsync(t => t.Id == id);

            if (leg1Trip == null)
            {
                return NotFound(new { message = "Leg 1 Trip not found." });
            }

            // Check if Outbound Leg 2 already exists
            var existingLeg2 = await _context.Trips
                .Include(t => t.Indent)
                .Include(t => t.Vendor)
                .Include(t => t.Vehicle)
                .Include(t => t.Driver)
                .FirstOrDefaultAsync(t => t.ParentTripId == leg1Trip.Id || (t.IndentId == leg1Trip.IndentId && t.LegType == "OutboundLeg2"));

            if (existingLeg2 != null)
            {
                return Ok(existingLeg2);
            }

            if (leg1Trip.LegType == "Direct")
            {
                leg1Trip.LegType = "InboundLeg1";
                _context.Entry(leg1Trip).State = EntityState.Modified;
            }

            var leg2Trip = new Trip
            {
                IndentId = leg1Trip.IndentId,
                LegType = "OutboundLeg2",
                ParentTripId = leg1Trip.Id,
                Status = "Pending Assignment",
                TenantId = leg1Trip.TenantId,
                CompanyId = leg1Trip.CompanyId,
                VehicleId = null,
                DriverId = null,
                VendorId = null,
                LRGenerationType = "System",
                BookingType = leg1Trip.BookingType ?? "Fixed",
                RatePerTon = 0,
                FixedRate = 0,
                FreightCharges = 0,
                AdvanceAmount = 0,
                BalanceAmount = 0,
                SupplierRate = 0,
                CustomerRate = leg1Trip.Indent?.CustomerRate
            };

            _context.Trips.Add(leg2Trip);
            await _context.SaveChangesAsync();

            return Ok(leg2Trip);
        }

        // GET: api/Trips
        [HttpGet]
        public async Task<ActionResult<IEnumerable<Trip>>> GetTrips([FromQuery] int? branchId)
        {
            var query = _context.Trips
                .AsNoTracking()
                .AsSplitQuery()
                .Include(t => t.Indent)
                    .ThenInclude(i => i.Customer)
                .Include(t => t.Vendor)
                .Include(t => t.Vehicle)
                .Include(t => t.Driver)
                .Include(t => t.Payments)
                .Include(t => t.AdditionalCharges)
                .Include(t => t.Invoice)
                .AsQueryable();

            // Extract User Role and BranchId claim for RBAC
            var roleClaim = User.FindFirst(ClaimTypes.Role)?.Value;
            var userBranchIdClaim = User.FindFirst("BranchId")?.Value;
            int? userBranchId = int.TryParse(userBranchIdClaim, out var bid) && bid > 0 ? bid : null;

            bool isGlobalAdmin = roleClaim == "Tenant Admin" || roleClaim == "Admin" || roleClaim == "Director/Operations Head" || string.IsNullOrEmpty(roleClaim);

            if (isGlobalAdmin)
            {
                // Global Admins see all trips, or filter by a specific branch if requested
                if (branchId.HasValue && branchId.Value > 0)
                {
                    query = query.Where(t => t.BranchId == branchId.Value || (t.Indent != null && t.Indent.BranchId == branchId.Value));
                }
            }
            else if (userBranchId.HasValue)
            {
                // Branch Supervisor or Dispatcher strictly sees their own branch trips
                query = query.Where(t => t.BranchId == userBranchId.Value || (t.Indent != null && t.Indent.BranchId == userBranchId.Value));
            }

            var trips = await query
                .OrderByDescending(t => t.CreatedAt)
                .ToListAsync();

            if (User.IsInRole("Driver"))
            {
                foreach (var trip in trips)
                {
                    if (trip.SupplierPaymentTo != "Driver")
                    {
                        trip.SupplierRate = null;
                        trip.CustomerRate = null;
                        trip.FreightCharges = 0;
                        trip.FixedRate = 0;
                        trip.RatePerTon = 0;
                        // Only show what is explicitly meant for the driver
                        trip.AdvanceAmount = trip.FuelAdvance ?? 0;
                    }
                }
            }

            return trips;
        }

        // GET: api/Trips/eway-bills
        [HttpGet("eway-bills")]
        public async Task<IActionResult> GetEwayBills([FromQuery] int? branchId)
        {
            var query = _context.Trips
                .AsNoTracking()
                .Include(t => t.Indent)
                    .ThenInclude(i => i!.Customer)
                .Include(t => t.Vehicle)
                .Include(t => t.Driver)
                .Include(t => t.Vendor)
                .AsQueryable();

            var roleClaim = User.FindFirst(ClaimTypes.Role)?.Value;
            var userBranchIdClaim = User.FindFirst("BranchId")?.Value;
            int? userBranchId = int.TryParse(userBranchIdClaim, out var bid) && bid > 0 ? bid : null;
            bool isGlobalAdmin = roleClaim == "Tenant Admin" || roleClaim == "Admin" || roleClaim == "Director/Operations Head" || string.IsNullOrEmpty(roleClaim);

            if (isGlobalAdmin)
            {
                if (branchId.HasValue && branchId.Value > 0)
                    query = query.Where(t => t.BranchId == branchId.Value || (t.Indent != null && t.Indent.BranchId == branchId.Value));
            }
            else if (userBranchId.HasValue)
            {
                query = query.Where(t => t.BranchId == userBranchId.Value || (t.Indent != null && t.Indent.BranchId == userBranchId.Value));
            }

            var trips = await query.OrderByDescending(t => t.CreatedAt).ToListAsync();
            var now = DateTime.UtcNow;

            var result = trips.Select(t =>
            {
                string complianceStatus;
                double? hoursRemaining = null;
                if (t.EwayBillValidUntil.HasValue)
                {
                    hoursRemaining = Math.Round((t.EwayBillValidUntil.Value - now).TotalHours, 1);
                }

                bool hasEwb = !string.IsNullOrWhiteSpace(t.EwayBillNumber);
                bool isMandatory = (t.EwayBillConsignmentValue ?? 0) > 50000m;

                if (!hasEwb)
                {
                    complianceStatus = isMandatory ? "MissingMandatory" : "PendingEntry";
                }
                else if (t.EwayBillValidUntil.HasValue && t.EwayBillValidUntil.Value < now && t.Status != "Completed" && t.Status != "Closed" && t.Status != "Delivered")
                {
                    complianceStatus = "Expired";
                }
                else if (t.EwayBillPartBStatus == "Pending" || string.IsNullOrEmpty(t.Vehicle?.VehicleNumber))
                {
                    complianceStatus = "PartBPending";
                }
                else if (hoursRemaining.HasValue && hoursRemaining.Value <= 12 && hoursRemaining.Value >= 0 && t.Status != "Completed" && t.Status != "Closed" && t.Status != "Delivered")
                {
                    complianceStatus = "ExpiringSoon";
                }
                else
                {
                    complianceStatus = "Active";
                }

                return new
                {
                    t.Id,
                    tripCode = $"TRP-{1000 + t.Id}",
                    t.Status,
                    lrNumber = t.LRNumber,
                    t.LegType,
                    customerName = t.Indent?.Customer?.Name ?? "Walk-in / Customer",
                    customerGstin = t.Indent?.Customer?.GSTIN,
                    source = t.Indent?.Source ?? "",
                    destination = t.Indent?.Destination ?? "",
                    material = t.Indent?.Material,
                    weight = t.Indent?.Weight ?? 0,
                    vehicleNumber = t.Vehicle?.VehicleNumber,
                    driverName = t.Driver?.Name,
                    driverPhone = t.Driver?.Phone,
                    vendorName = t.Vendor?.Name,
                    t.EwayBillNumber,
                    t.EwayBillGeneratedAt,
                    t.EwayBillValidUntil,
                    t.EwayBillConsignmentValue,
                    t.EwayBillDocumentNo,
                    t.EwayBillIrn,
                    t.EwayBillDistanceKm,
                    t.EwayBillPartBStatus,
                    t.EwayBillPartBUpdatedAt,
                    t.EwayBillVehicleHistoryJson,
                    t.EwayBillPdfUrl,
                    complianceStatus,
                    hoursRemaining,
                    isMandatory
                };
            });

            return Ok(result);
        }

        // PUT: api/Trips/5/eway-bill
        [HttpPut("{id}/eway-bill")]
        public async Task<IActionResult> UpdateEwayBill(int id, [FromBody] UpdateEwayBillRequest request)
        {
            var trip = await _context.Trips
                .Include(t => t.Vehicle)
                .Include(t => t.Indent)
                .FirstOrDefaultAsync(t => t.Id == id);
            if (trip == null) return NotFound(new { message = "Trip not found." });

            var cleanEwb = Regex.Replace(request.EwayBillNumber ?? "", @"\s+", "");
            if (!string.IsNullOrEmpty(cleanEwb) && !Regex.IsMatch(cleanEwb, @"^\d{12}$"))
            {
                return BadRequest(new { message = "GST E-Way Bill number must be a valid 12-digit number." });
            }

            var vehicleNum = !string.IsNullOrWhiteSpace(request.VehicleNumber)
                ? request.VehicleNumber.Trim().ToUpperInvariant()
                : trip.Vehicle?.VehicleNumber;

            trip.EwayBillNumber = string.IsNullOrEmpty(cleanEwb) ? null : cleanEwb;
            trip.EwayBillGeneratedAt = request.EwayBillGeneratedAt.HasValue
                ? DateTime.SpecifyKind(request.EwayBillGeneratedAt.Value, DateTimeKind.Utc)
                : (trip.EwayBillGeneratedAt ?? DateTime.UtcNow);
            trip.EwayBillValidUntil = request.EwayBillValidUntil.HasValue
                ? DateTime.SpecifyKind(request.EwayBillValidUntil.Value, DateTimeKind.Utc)
                : trip.EwayBillValidUntil;
            trip.EwayBillConsignmentValue = request.EwayBillConsignmentValue ?? trip.EwayBillConsignmentValue;
            trip.EwayBillDocumentNo = request.EwayBillDocumentNo?.Trim();
            trip.EwayBillIrn = request.EwayBillIrn?.Trim().ToUpperInvariant();
            trip.EwayBillDistanceKm = request.EwayBillDistanceKm ?? trip.EwayBillDistanceKm;
            if (!string.IsNullOrWhiteSpace(request.EwayBillPdfUrl))
            {
                trip.EwayBillPdfUrl = request.EwayBillPdfUrl.Trim();
            }

            var resolvedPartB = !string.IsNullOrWhiteSpace(request.EwayBillPartBStatus)
                ? request.EwayBillPartBStatus.Trim()
                : (!string.IsNullOrEmpty(vehicleNum) ? "Updated" : "Pending");
            trip.EwayBillPartBStatus = resolvedPartB;

            if (resolvedPartB == "Updated" || !string.IsNullOrEmpty(vehicleNum))
            {
                trip.EwayBillPartBUpdatedAt = DateTime.UtcNow;
                var history = ParseEwbHistory(trip.EwayBillVehicleHistoryJson);
                history.Add(new EwbHistoryEntry
                {
                    action = history.Count == 0 ? "EWB & Part-B Recorded" : "Part-B Vehicle Updated",
                    vehicleNumber = vehicleNum ?? "Unassigned",
                    updatedAt = DateTime.UtcNow,
                    reason = string.IsNullOrWhiteSpace(request.Reason) ? "Dispatch / Compliance Update" : request.Reason.Trim(),
                    place = string.IsNullOrWhiteSpace(request.Place) ? (trip.Indent?.Source ?? "Hub") : request.Place.Trim()
                });
                trip.EwayBillVehicleHistoryJson = JsonSerializer.Serialize(history);
            }

            await _context.SaveChangesAsync();
            return Ok(trip);
        }

        // POST: api/Trips/5/eway-bill/extend
        [HttpPost("{id}/eway-bill/extend")]
        public async Task<IActionResult> ExtendEwayBillValidity(int id, [FromBody] ExtendEwayBillRequest request)
        {
            var trip = await _context.Trips
                .Include(t => t.Vehicle)
                .FirstOrDefaultAsync(t => t.Id == id);
            if (trip == null) return NotFound(new { message = "Trip not found." });

            if (string.IsNullOrWhiteSpace(trip.EwayBillNumber))
            {
                return BadRequest(new { message = "Cannot extend validity before saving a 12-digit E-Way Bill number." });
            }

            trip.EwayBillValidUntil = DateTime.SpecifyKind(request.ValidUntil, DateTimeKind.Utc);
            if (request.RemainingDistanceKm.HasValue)
            {
                trip.EwayBillDistanceKm = request.RemainingDistanceKm.Value;
            }
            trip.EwayBillPartBUpdatedAt = DateTime.UtcNow;

            var history = ParseEwbHistory(trip.EwayBillVehicleHistoryJson);
            history.Add(new EwbHistoryEntry
            {
                action = "Validity Extended",
                vehicleNumber = !string.IsNullOrWhiteSpace(request.VehicleNumber)
                    ? request.VehicleNumber.Trim().ToUpperInvariant()
                    : (trip.Vehicle?.VehicleNumber ?? "Current Fleet"),
                updatedAt = DateTime.UtcNow,
                reason = string.IsNullOrWhiteSpace(request.Reason) ? "Transit Delay / Traffic Congestion" : request.Reason.Trim(),
                place = string.IsNullOrWhiteSpace(request.Place) ? "En Route" : request.Place.Trim(),
                validUntil = trip.EwayBillValidUntil
            });
            trip.EwayBillVehicleHistoryJson = JsonSerializer.Serialize(history);

            await _context.SaveChangesAsync();
            return Ok(trip);
        }

        private class EwbHistoryEntry
        {
            public string action { get; set; } = string.Empty;
            public string vehicleNumber { get; set; } = string.Empty;
            public DateTime updatedAt { get; set; }
            public string reason { get; set; } = string.Empty;
            public string place { get; set; } = string.Empty;
            public DateTime? validUntil { get; set; }
        }

        private static List<EwbHistoryEntry> ParseEwbHistory(string? json)
        {
            if (string.IsNullOrWhiteSpace(json)) return new List<EwbHistoryEntry>();
            try
            {
                return JsonSerializer.Deserialize<List<EwbHistoryEntry>>(json) ?? new List<EwbHistoryEntry>();
            }
            catch
            {
                return new List<EwbHistoryEntry>();
            }
        }

        // GET: api/Trips/5
        [HttpGet("{id}")]
        public async Task<ActionResult<Trip>> GetTrip(int id)
        {
            var trip = await _context.Trips
                .Include(t => t.Indent)
                    .ThenInclude(i => i.Customer)
                .Include(t => t.Vendor)
                .Include(t => t.Vehicle)
                .Include(t => t.Driver)
                .FirstOrDefaultAsync(t => t.Id == id);

            if (trip == null)
            {
                return NotFound();
            }

            if (User.IsInRole("Driver") && trip.SupplierPaymentTo != "Driver")
            {
                trip.SupplierRate = null;
                trip.CustomerRate = null;
                trip.FreightCharges = 0;
                trip.FixedRate = 0;
                trip.RatePerTon = 0;
                trip.AdvanceAmount = trip.FuelAdvance ?? 0;
            }

            return trip;
        }

        // POST: api/Trips
        [HttpPost]
        public async Task<ActionResult<Trip>> PostTrip(Trip trip)
        {
            if (!trip.BranchId.HasValue && trip.IndentId > 0)
            {
                var indent = await _context.Indents.FindAsync(trip.IndentId);
                if (indent?.BranchId != null)
                {
                    trip.BranchId = indent.BranchId;
                }
            }

            if (!trip.BranchId.HasValue)
            {
                var userBranchIdClaim = User.FindFirst("BranchId")?.Value;
                if (int.TryParse(userBranchIdClaim, out var bid) && bid > 0)
                {
                    trip.BranchId = bid;
                }
            }

            _context.Trips.Add(trip);
            await _context.SaveChangesAsync();

            return CreatedAtAction(nameof(GetTrip), new { id = trip.Id }, trip);
        }

        // PUT: api/Trips/5
        [HttpPut("{id}")]
        public async Task<IActionResult> PutTrip(int id, Trip trip)
        {
            if (id != trip.Id)
            {
                return BadRequest();
            }

            _context.Entry(trip).State = EntityState.Modified;

            try
            {
                await _context.SaveChangesAsync();
            }
            catch (DbUpdateConcurrencyException)
            {
                if (!TripExists(id))
                {
                    return NotFound();
                }
                else
                {
                    throw;
                }
            }

            return NoContent();
        }

        // DELETE: api/Trips/5
        [HttpDelete("{id}")]
        public async Task<IActionResult> DeleteTrip(int id)
        {
            var trip = await _context.Trips.FindAsync(id);
            if (trip == null)
            {
                return NotFound();
            }

            _context.Trips.Remove(trip);
            await _context.SaveChangesAsync();

            return NoContent();
        }

        private bool TripExists(int id)
        {
            return _context.Trips.Any(e => e.Id == id);
        }
    }
}

