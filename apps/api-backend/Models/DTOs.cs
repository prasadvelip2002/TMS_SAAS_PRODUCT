using System;

namespace api_backend.Models
{
    public class AssignTripRequest
    {
        public int? TripId { get; set; }
        public int IndentId { get; set; }
        public int? VendorId { get; set; }
        public int VehicleId { get; set; }
        public int DriverId { get; set; }
        public string BookingType { get; set; } = "Fixed";
        public decimal RatePerTon { get; set; }
        public decimal FixedRate { get; set; }
        public decimal AdvanceAmount { get; set; }
        public string SupplierPaymentTo { get; set; } = "Vendor";
        public decimal? StartingKM { get; set; }
        public DateTime? TripStartDate { get; set; }
        public string? EwayBillNumber { get; set; }
        public DateTime? EwayBillGeneratedAt { get; set; }
        public DateTime? EwayBillValidUntil { get; set; }
        public decimal? EwayBillConsignmentValue { get; set; }
        public string? EwayBillDocumentNo { get; set; }
        public string? EwayBillIrn { get; set; }
        public int? EwayBillDistanceKm { get; set; }
    }

    public class UpdateEwayBillRequest
    {
        public string? EwayBillNumber { get; set; }
        public DateTime? EwayBillGeneratedAt { get; set; }
        public DateTime? EwayBillValidUntil { get; set; }
        public decimal? EwayBillConsignmentValue { get; set; }
        public string? EwayBillDocumentNo { get; set; }
        public string? EwayBillIrn { get; set; }
        public int? EwayBillDistanceKm { get; set; }
        public string? EwayBillPartBStatus { get; set; }
        public string? VehicleNumber { get; set; }
        public string? Reason { get; set; }
        public string? Place { get; set; }
        public string? EwayBillPdfUrl { get; set; }
    }

    public class ExtendEwayBillRequest
    {
        public DateTime ValidUntil { get; set; }
        public string? Reason { get; set; }
        public string? Place { get; set; }
        public int? RemainingDistanceKm { get; set; }
        public string? VehicleNumber { get; set; }
    }

    public class UpdateTripStatusRequest
    {
        public required string Status { get; set; }
    }

    public class BreakdownTransferRequest
    {
        public string Mode { get; set; } = "SwapSameTrip"; // SwapSameTrip, CreateRescueLeg
        public required string BreakdownLocation { get; set; }
        public required string BreakdownReason { get; set; }
        public decimal? BreakdownOdometerKm { get; set; }
        public bool MarkOldVehicleMaintenance { get; set; } = true;
        public int? RescueVendorId { get; set; }
        public int RescueVehicleId { get; set; }
        public int RescueDriverId { get; set; }
        public decimal? RescueFreightCharges { get; set; }
        public decimal? RescueAdvanceAmount { get; set; }
        public decimal? OriginalVendorProRataFreight { get; set; }
        public decimal? TransshipmentCharges { get; set; }
        public DateTime? ExtendEwbValidUntil { get; set; }
    }
}
