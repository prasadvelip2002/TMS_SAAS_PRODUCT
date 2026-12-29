using System;
using System.Collections.Generic;
using System.Net.Http;
using System.Net.Http.Headers;
using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using System.Threading.Tasks;
using Microsoft.Extensions.Configuration;
using api_backend.Services.Interfaces;

namespace api_backend.Services
{
    public class RazorpayService : IRazorpayService
    {
        private readonly IHttpClientFactory _httpClientFactory;
        private readonly IConfiguration _configuration;

        public RazorpayService(IHttpClientFactory httpClientFactory, IConfiguration configuration)
        {
            _httpClientFactory = httpClientFactory;
            _configuration = configuration;
        }

        public string KeyId =>
            Environment.GetEnvironmentVariable("RAZORPAY_KEY_ID")
            ?? _configuration["Razorpay:KeyId"]
            ?? string.Empty;

        private string KeySecret =>
            Environment.GetEnvironmentVariable("RAZORPAY_KEY_SECRET")
            ?? _configuration["Razorpay:KeySecret"]
            ?? string.Empty;

        public bool IsConfigured =>
            !string.IsNullOrWhiteSpace(KeyId) && !string.IsNullOrWhiteSpace(KeySecret);

        public async Task<RazorpayOrderResult> CreateOrderAsync(decimal amountInr, string receipt, Dictionary<string, string>? notes = null)
        {
            if (string.IsNullOrWhiteSpace(KeyId) || string.IsNullOrWhiteSpace(KeySecret))
            {
                throw new InvalidOperationException(
                    "Razorpay Key Secret (RAZORPAY_KEY_SECRET) is not configured on the backend server. Add it to apps/api-backend/.env or Render environment variables before processing live payments.");
            }

            if (amountInr <= 0)
            {
                throw new ArgumentException("Payment amount must be greater than zero.", nameof(amountInr));
            }

            long amountPaise = (long)Math.Round(amountInr * 100m, MidpointRounding.AwayFromZero);
            var client = _httpClientFactory.CreateClient();

            var authToken = Convert.ToBase64String(Encoding.ASCII.GetBytes($"{KeyId}:{KeySecret}"));
            client.DefaultRequestHeaders.Authorization = new AuthenticationHeaderValue("Basic", authToken);

            var payload = new
            {
                amount = amountPaise,
                currency = "INR",
                receipt = receipt.Length > 40 ? receipt[..40] : receipt,
                notes = notes ?? new Dictionary<string, string>()
            };

            var content = new StringContent(JsonSerializer.Serialize(payload), Encoding.UTF8, "application/json");
            var response = await client.PostAsync("https://api.razorpay.com/v1/orders", content);
            var body = await response.Content.ReadAsStringAsync();

            if (!response.IsSuccessStatusCode)
            {
                throw new InvalidOperationException($"Razorpay Order API failed ({(int)response.StatusCode}): {body}");
            }

            using var doc = JsonDocument.Parse(body);
            var orderId = doc.RootElement.GetProperty("id").GetString() ?? string.Empty;
            var currency = doc.RootElement.TryGetProperty("currency", out var curProp)
                ? curProp.GetString() ?? "INR"
                : "INR";

            return new RazorpayOrderResult
            {
                OrderId = orderId,
                AmountPaise = amountPaise,
                Currency = currency,
                Receipt = receipt,
                KeyId = KeyId
            };
        }

        public bool VerifySignature(string orderId, string paymentId, string signature)
        {
            if (string.IsNullOrWhiteSpace(KeySecret) ||
                string.IsNullOrWhiteSpace(orderId) ||
                string.IsNullOrWhiteSpace(paymentId) ||
                string.IsNullOrWhiteSpace(signature))
            {
                return false;
            }

            var payloadBytes = Encoding.UTF8.GetBytes($"{orderId}|{paymentId}");
            var secretBytes = Encoding.UTF8.GetBytes(KeySecret);
            using var hmac = new HMACSHA256(secretBytes);
            var computedBytes = hmac.ComputeHash(payloadBytes);
            var computedHex = Convert.ToHexString(computedBytes).ToLowerInvariant();

            var providedHex = signature.Trim().ToLowerInvariant();
            if (computedHex.Length != providedHex.Length) return false;

            return CryptographicOperations.FixedTimeEquals(
                Encoding.UTF8.GetBytes(computedHex),
                Encoding.UTF8.GetBytes(providedHex));
        }
    }
}
