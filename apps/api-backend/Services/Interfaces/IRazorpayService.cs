using System.Collections.Generic;
using System.Threading.Tasks;

namespace api_backend.Services.Interfaces
{
    public class RazorpayOrderResult
    {
        public string OrderId { get; set; } = string.Empty;
        public long AmountPaise { get; set; }
        public string Currency { get; set; } = "INR";
        public string Receipt { get; set; } = string.Empty;
        public string KeyId { get; set; } = string.Empty;
    }

    public interface IRazorpayService
    {
        string KeyId { get; }
        bool IsConfigured { get; }
        Task<RazorpayOrderResult> CreateOrderAsync(decimal amountInr, string receipt, Dictionary<string, string>? notes = null);
        bool VerifySignature(string orderId, string paymentId, string signature);
    }
}
