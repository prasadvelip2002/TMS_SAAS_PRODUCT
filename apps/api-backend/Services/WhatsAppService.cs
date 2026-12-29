using System;
using System.Collections.Generic;
using System.Linq;
using System.Net.Http;
using System.Net.Http.Headers;
using System.Text;
using System.Text.Encodings.Web;
using System.Text.Json;
using System.Text.RegularExpressions;
using System.Threading.Tasks;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.Logging;
using api_backend.Data;
using api_backend.Models;
using api_backend.Services.Interfaces;

namespace api_backend.Services
{
    public class WhatsAppService : IWhatsAppService
    {
        private readonly ApplicationDbContext _context;
        private readonly IConfiguration _configuration;
        private readonly ILogger<WhatsAppService> _logger;
        private readonly HttpClient _httpClient;

        public WhatsAppService(
            ApplicationDbContext context,
            IConfiguration configuration,
            ILogger<WhatsAppService> logger)
        {
            _context = context;
            _configuration = configuration;
            _logger = logger;
            _httpClient = new HttpClient();
        }

        public string NormalizePhoneNumber(string phone)
        {
            if (string.IsNullOrWhiteSpace(phone)) return string.Empty;
            var digitsOnly = Regex.Replace(phone, @"\D", "");
            if (digitsOnly.Length == 10)
            {
                return "91" + digitsOnly; // Default to India (+91)
            }
            return digitsOnly;
        }

        public string GenerateWhatsAppShareUrl(string phoneNumber, string message)
        {
            var normalizedPhone = NormalizePhoneNumber(phoneNumber);
            var encodedText = UrlEncoder.Default.Encode(message);
            return $"https://wa.me/{normalizedPhone}?text={encodedText}";
        }

        public async Task<WhatsAppSendResult> SendMessageAsync(WhatsAppSendRequest request)
        {
            var normalizedPhone = NormalizePhoneNumber(request.PhoneNumber);
            if (string.IsNullOrEmpty(normalizedPhone))
            {
                return new WhatsAppSendResult
                {
                    Success = false,
                    Status = "Failed",
                    ErrorMessage = "Invalid or missing phone number."
                };
            }

            var shareUrl = GenerateWhatsAppShareUrl(normalizedPhone, request.Message);

            var ultraInstanceId = Environment.GetEnvironmentVariable("ULTRAMSG_INSTANCE_ID")
                ?? _configuration["WhatsApp:InstanceId"];
            var ultraToken = Environment.GetEnvironmentVariable("ULTRAMSG_TOKEN")
                ?? _configuration["WhatsApp:Token"];

            var accessToken = Environment.GetEnvironmentVariable("WHATSAPP_ACCESS_TOKEN")
                ?? _configuration["WhatsApp:AccessToken"];
            var phoneNumberId = Environment.GetEnvironmentVariable("WHATSAPP_PHONE_NUMBER_ID")
                ?? _configuration["WhatsApp:PhoneNumberId"];

            string status = "Sent";
            string? externalMessageId = null;
            string? errorMessage = null;

            // 1. Direct Delivery via UltraMsg Gateway (No Facebook Required)
            if (!string.IsNullOrEmpty(ultraInstanceId) && !string.IsNullOrEmpty(ultraToken))
            {
                try
                {
                    var apiUrl = $"https://api.ultramsg.com/{ultraInstanceId}/messages/chat";
                    var formParams = new Dictionary<string, string>
                    {
                        { "token", ultraToken },
                        { "to", normalizedPhone.StartsWith("+") ? normalizedPhone : $"+{normalizedPhone}" },
                        { "body", request.Message }
                    };

                    var formContent = new FormUrlEncodedContent(formParams);
                    var response = await _httpClient.PostAsync(apiUrl, formContent);
                    var responseBody = await response.Content.ReadAsStringAsync();

                    _logger.LogInformation("UltraMsg WhatsApp response: {Body}", responseBody);

                    if (response.IsSuccessStatusCode)
                    {
                        using var doc = JsonDocument.Parse(responseBody);
                        if (doc.RootElement.TryGetProperty("id", out var idProp))
                        {
                            externalMessageId = idProp.ToString();
                        }
                        status = "Delivered";
                    }
                    else
                    {
                        _logger.LogWarning("UltraMsg WhatsApp API error: {Response}", responseBody);
                        status = "Failed";
                        errorMessage = responseBody;
                    }
                }
                catch (Exception ex)
                {
                    _logger.LogError(ex, "Failed to call UltraMsg WhatsApp API");
                    status = "Failed";
                    errorMessage = ex.Message;
                }
            }
            // 2. Direct Delivery via Meta WhatsApp Cloud API (Template-first so cold outbound works outside 24h window)
            else if (!string.IsNullOrEmpty(accessToken) && !string.IsNullOrEmpty(phoneNumberId))
            {
                try
                {
                    var apiUrl = $"https://graph.facebook.com/v18.0/{phoneNumberId}/messages";
                    var templateName = Environment.GetEnvironmentVariable("WHATSAPP_TEMPLATE_NAME")
                        ?? _configuration["WhatsApp:TemplateName"]
                        ?? "logipulse_dispatch_alert";
                    var templateLang = Environment.GetEnvironmentVariable("WHATSAPP_TEMPLATE_LANG")
                        ?? _configuration["WhatsApp:TemplateLanguage"]
                        ?? "en";

                    object payload;
                    if (!string.IsNullOrWhiteSpace(templateName))
                    {
                        var recipientParam = SanitizeTemplateParam(request.RecipientName ?? "Partner", 120);
                        var subjectParam = SanitizeTemplateParam(MapTemplateSubject(request.TemplateName), 120);
                        var messageParam = SanitizeTemplateParam(request.Message, 900);

                        payload = new
                        {
                            messaging_product = "whatsapp",
                            recipient_type = "individual",
                            to = normalizedPhone,
                            type = "template",
                            template = new
                            {
                                name = templateName,
                                language = new { code = templateLang },
                                components = new object[]
                                {
                                    new
                                    {
                                        type = "body",
                                        parameters = new object[]
                                        {
                                            new { type = "text", text = recipientParam },
                                            new { type = "text", text = subjectParam },
                                            new { type = "text", text = messageParam }
                                        }
                                    }
                                }
                            }
                        };
                    }
                    else
                    {
                        payload = new
                        {
                            messaging_product = "whatsapp",
                            recipient_type = "individual",
                            to = normalizedPhone,
                            type = "text",
                            text = new { preview_url = true, body = request.Message }
                        };
                    }

                    var requestMessage = new HttpRequestMessage(HttpMethod.Post, apiUrl);
                    requestMessage.Headers.Authorization = new AuthenticationHeaderValue("Bearer", accessToken);
                    requestMessage.Content = new StringContent(JsonSerializer.Serialize(payload), Encoding.UTF8, "application/json");

                    var response = await _httpClient.SendAsync(requestMessage);
                    var responseBody = await response.Content.ReadAsStringAsync();

                    if (response.IsSuccessStatusCode)
                    {
                        using var doc = JsonDocument.Parse(responseBody);
                        if (doc.RootElement.TryGetProperty("messages", out var msgs) && msgs.GetArrayLength() > 0)
                        {
                            externalMessageId = msgs[0].GetProperty("id").GetString();
                        }
                        status = "Delivered";
                    }
                    else
                    {
                        _logger.LogWarning("Meta WhatsApp API error: {Response}", responseBody);
                        status = "Failed";
                        errorMessage = responseBody;
                        try
                        {
                            using var errDoc = JsonDocument.Parse(responseBody);
                            if (errDoc.RootElement.TryGetProperty("error", out var errObj))
                            {
                                var msg = errObj.TryGetProperty("message", out var m) ? m.GetString() : responseBody;
                                var code = errObj.TryGetProperty("code", out var c) ? c.ToString() : "";
                                var detail = errObj.TryGetProperty("error_data", out var ed) && ed.TryGetProperty("details", out var d) ? d.GetString() : null;
                                errorMessage = $"Meta API{(string.IsNullOrEmpty(code) ? "" : $" (#{code})")}: {msg}{(string.IsNullOrEmpty(detail) ? "" : $" — {detail}")}";
                            }
                        }
                        catch { /* keep raw responseBody */ }
                    }
                }
                catch (Exception ex)
                {
                    _logger.LogError(ex, "Failed to call WhatsApp Cloud API");
                    status = "Failed";
                    errorMessage = ex.Message;
                }
            }
            else
            {
                // Seamless Simulation & Direct Web Share mode
                status = "Sent";
                externalMessageId = $"sim_{Guid.NewGuid().ToString("N")[..10]}";
            }

            var log = new WhatsAppLog
            {
                PhoneNumber = normalizedPhone,
                RecipientName = request.RecipientName ?? "Contact",
                TemplateName = request.TemplateName ?? "custom",
                Message = request.Message,
                Status = status,
                ExternalMessageId = externalMessageId,
                SentAt = DateTime.UtcNow,
                CreatedAt = DateTime.UtcNow
            };

            try
            {
                _context.WhatsAppLogs.Add(log);
                await _context.SaveChangesAsync();
            }
            catch (Exception ex)
            {
                _logger.LogWarning("Could not persist WhatsApp log: {Message}", ex.Message);
            }

            return new WhatsAppSendResult
            {
                Success = status != "Failed",
                Status = status,
                ExternalMessageId = externalMessageId,
                ShareUrl = shareUrl,
                ErrorMessage = errorMessage,
                Log = log
            };
        }

        public async Task<WhatsAppSendResult> SendTripAssignedAsync(Trip trip, Driver? driver, Vehicle? vehicle, Indent? indent)
        {
            var phone = driver?.Phone;
            if (string.IsNullOrEmpty(phone))
            {
                return new WhatsAppSendResult { Success = false, Status = "Skipped", ErrorMessage = "Driver has no registered phone number." };
            }

            var driverName = driver?.Name ?? "Driver";
            var regNo = vehicle?.VehicleNumber ?? "Assigned Vehicle";
            var pickup = indent?.Source ?? "Source";
            var drop = indent?.Destination ?? "Destination";
            var lrNo = string.IsNullOrEmpty(trip.LRNumber) ? "Pending LR" : trip.LRNumber;
            var advance = trip.AdvanceAmount > 0 ? $"₹{trip.AdvanceAmount:N0}" : "₹0";

            var trackingBase = _configuration["AppSettings:DriverTrackingUrl"] ?? GetFrontendBaseUrl();
            var trackingUrl = $"{trackingBase}/driver/trip/{trip.Id}";

            // Previous: $"🚛 *TransitFlow · Trip Assignment*\n\n" +
            var message = 
                $"🚛 *LogiPulse · Trip Assignment*\n\n" +
                $"Hello *{driverName}*,\n" +
                $"A new trip has been assigned to you:\n\n" +
                $"• *Trip ID:* TRIP-{trip.Id}\n" +
                $"• *Vehicle:* {regNo}\n" +
                $"• *Route:* {pickup} ➔ {drop}\n" +
                $"• *LR Number:* {lrNo}\n" +
                $"• *Advance Amount:* {advance}\n\n" +
                $"📍 *ACTION REQUIRED - TURN ON GPS TRACKING:*\n" +
                $"Please tap this link on your smartphone to start the trip and enable GPS location:\n" +
                $"👉 {trackingUrl}\n\n" +
                $"Please report on time at the loading hub.";

            return await SendMessageAsync(new WhatsAppSendRequest
            {
                PhoneNumber = phone,
                RecipientName = $"{driverName} (Driver)",
                TemplateName = "trip_assigned",
                Message = message,
                RelatedTripId = trip.Id
            });
        }

        public async Task<WhatsAppSendResult> SendTripStartedToDriverAsync(Trip trip, Driver? driver, Vehicle? vehicle, Indent? indent)
        {
            var phone = driver?.Phone;
            if (string.IsNullOrEmpty(phone))
            {
                return new WhatsAppSendResult { Success = false, Status = "Skipped", ErrorMessage = "Driver has no registered phone number." };
            }

            var driverName = driver?.Name ?? "Driver";
            var regNo = vehicle?.VehicleNumber ?? "Assigned Vehicle";
            var pickup = indent?.Source ?? "Source";
            var drop = indent?.Destination ?? "Destination";

            var trackingBase = _configuration["AppSettings:DriverTrackingUrl"] ?? GetFrontendBaseUrl();
            var trackingUrl = $"{trackingBase}/driver/trip/{trip.Id}";

            // Previous: $"🟢 *TransitFlow · Trip Dispatched & Started*\n\n" +
            var message = 
                $"🟢 *LogiPulse · Trip Dispatched & Started*\n\n" +
                $"Hello *{driverName}*,\n" +
                $"Your trip has been started by Fleet Operations:\n\n" +
                $"• *Trip ID:* TRIP-{trip.Id}\n" +
                $"• *Vehicle:* {regNo}\n" +
                $"• *Route:* {pickup} ➔ {drop}\n\n" +
                $"📍 *PLEASE TURN ON YOUR LOCATION:*\n" +
                $"Tap the link below on your phone and tap 'START TRIP & SHARE LIVE GPS' so dispatch can track your truck live:\n" +
                $"👉 {trackingUrl}\n\n" +
                $"Have a safe journey!";

            return await SendMessageAsync(new WhatsAppSendRequest
            {
                PhoneNumber = phone,
                RecipientName = $"{driverName} (Driver)",
                TemplateName = "trip_started",
                Message = message,
                RelatedTripId = trip.Id
            });
        }

        public async Task<WhatsAppSendResult> SendDeliveryConfirmationAsync(Trip trip, Indent? indent, string recipientPhone, string? recipientName = null)
        {
            var drop = indent?.Destination ?? "Destination";
            var lrNo = string.IsNullOrEmpty(trip.LRNumber) ? $"TRIP-{trip.Id}" : trip.LRNumber;

            // Previous: $"✅ *TransitFlow · Consignment Delivered*\n\n" + ... "Thank you for choosing TransitFlow!";
            var message =
                $"✅ *LogiPulse · Consignment Delivered*\n\n" +
                $"Dear {recipientName ?? "Customer"},\n" +
                $"Consignment for *LR: {lrNo}* has safely arrived at *{drop}*.\n\n" +
                $"• *Trip ID:* TRIP-{trip.Id}\n" +
                $"• *Delivery Status:* Completed\n" +
                $"• *Delivered At:* {DateTime.UtcNow:dd MMM yyyy, hh:mm tt} UTC\n\n" +
                $"Proof of Delivery (POD) will be verified and uploaded shortly. Thank you for choosing LogiPulse!";

            return await SendMessageAsync(new WhatsAppSendRequest
            {
                PhoneNumber = recipientPhone,
                RecipientName = recipientName ?? "Customer Contact",
                TemplateName = "delivery_confirm",
                Message = message,
                RelatedTripId = trip.Id
            });
        }

        public async Task<WhatsAppSendResult> SendAdvanceDisbursedAsync(Trip trip, Driver? driver, decimal amount)
        {
            var phone = driver?.Phone;
            if (string.IsNullOrEmpty(phone)) return new WhatsAppSendResult { Success = false, Status = "Skipped" };

            // Previous: $"💰 *TransitFlow · Advance Payment Disbursed*\n\n" +
            var message =
                $"💰 *LogiPulse · Advance Payment Disbursed*\n\n" +
                $"Hello {driver?.Name ?? "Driver"},\n" +
                $"An advance amount of *₹{amount:N0}* for *Trip TRIP-{trip.Id}* has been approved and processed to your account.\n\n" +
                $"Please confirm receipt in the Driver app. Safe travels!";

            return await SendMessageAsync(new WhatsAppSendRequest
            {
                PhoneNumber = phone,
                RecipientName = $"{driver?.Name ?? "Driver"} (Driver)",
                TemplateName = "advance_disbursed",
                Message = message,
                RelatedTripId = trip.Id
            });
        }

        public async Task<WhatsAppSendResult> SendPodReminderAsync(Trip trip, Driver? driver)
        {
            var phone = driver?.Phone;
            if (string.IsNullOrEmpty(phone)) return new WhatsAppSendResult { Success = false, Status = "Skipped" };

            var baseUrl = GetFrontendBaseUrl();
            var uploadLink = !string.IsNullOrEmpty(trip.PODMagicLinkToken)
                ? $"{baseUrl}/pod/{trip.PODMagicLinkToken}"
                : $"{baseUrl}/trips/pod";

            // Previous: $"📸 *TransitFlow · Action Required: Upload POD*\n\n" +
            var message =
                $"📸 *LogiPulse · Action Required: Upload POD*\n\n" +
                $"Hello {driver?.Name ?? "Driver"},\n" +
                $"Your trip *TRIP-{trip.Id}* has been marked as Delivered.\n\n" +
                $"👉 *Tap here to upload stamped POD photo:*\n{uploadLink}\n\n" +
                $"Please upload a clear photograph of the stamped physical Proof of Delivery (POD) to clear balance settlement.";

            return await SendMessageAsync(new WhatsAppSendRequest
            {
                PhoneNumber = phone,
                RecipientName = $"{driver?.Name ?? "Driver"} (Driver)",
                TemplateName = "pod_reminder",
                Message = message,
                RelatedTripId = trip.Id
            });
        }

        public async Task<WhatsAppSendResult> SendRfqBroadcastAsync(Indent indent, Vendor vendor, string? magicLinkToken = null)
        {
            var phone = vendor?.Phone;
            if (string.IsNullOrEmpty(phone)) return new WhatsAppSendResult { Success = false, Status = "Skipped", ErrorMessage = "Vendor has no registered phone number." };

            var vendorName = vendor?.Name ?? "Vendor Partner";
            var routeText = !string.IsNullOrEmpty(indent.WarehouseLocation)
                ? $"{indent.Source} ➔ {indent.WarehouseLocation} (Hub) ➔ {indent.Destination}"
                : $"{indent.Source} ➔ {indent.Destination}";
            var pickupDate = indent.LoadingDate != default ? indent.LoadingDate.ToString("dd MMM yyyy") : "Immediate / Scheduled";
            var reportingTime = !string.IsNullOrEmpty(indent.LoadingTime) ? indent.LoadingTime : "As Scheduled";

            var baseUrl = GetFrontendBaseUrl();
            var bidLink = !string.IsNullOrEmpty(magicLinkToken)
                ? $"{baseUrl}/bidding/{magicLinkToken}"
                : $"{baseUrl}/trips/procurement";

            // Previous: $"📢 *TransitFlow · New Load Enquiry / RFQ*\n\n" +
            var message =
                $"📢 *LogiPulse · New Load Enquiry / RFQ*\n\n" +
                $"Hello *{vendorName}*,\n" +
                $"We have a new load ready for vehicle placement:\n\n" +
                $"• *Indent Ref:* IND-{1000 + indent.Id}\n" +
                $"• *Route:* {routeText}\n" +
                $"• *Material:* {indent.Material} ({indent.Weight} Tons)\n" +
                $"• *Vehicle Required:* {indent.VehicleType}\n" +
                $"• *Pickup Date:* {pickupDate}\n" +
                $"• *Reporting Time:* {reportingTime}\n\n" +
                $"👉 *Tap to Submit Freight Quote (Mobile):*\n{bidLink}\n\n" +
                $"Or reply directly to this message with your best freight rate quote.";

            return await SendMessageAsync(new WhatsAppSendRequest
            {
                PhoneNumber = phone,
                RecipientName = $"{vendorName} (Vendor)",
                TemplateName = "rfq_broadcast",
                Message = message
            });
        }

        public async Task<WhatsAppSendResult> SendSalesQuotationAsync(SalesQuotation sq, Indent indent, Customer customer)
        {
            var phone = customer?.Phone;
            if (string.IsNullOrEmpty(phone)) return new WhatsAppSendResult { Success = false, Status = "Skipped", ErrorMessage = "Customer has no registered phone number." };

            var customerName = customer?.Name ?? "Valued Customer";
            var routeText = !string.IsNullOrEmpty(indent.WarehouseLocation)
                ? $"{indent.Source} ➔ {indent.WarehouseLocation} (Hub) ➔ {indent.Destination}"
                : $"{indent.Source} ➔ {indent.Destination}";
            var pickupDate = indent.LoadingDate != default ? indent.LoadingDate.ToString("dd MMM yyyy") : "Scheduled";

            var baseUrl = GetFrontendBaseUrl();
            var approvalLink = !string.IsNullOrEmpty(sq.MagicLinkToken)
                ? $"{baseUrl}/quotation/{sq.MagicLinkToken}"
                : $"{baseUrl}/trips/sales";

            // Previous: $"📋 *TransitFlow · Sales Quotation & Confirmation*\n\n" +
            var message =
                $"📋 *LogiPulse · Sales Quotation & Confirmation*\n\n" +
                $"Hello *{customerName}*,\n" +
                $"Here is the official quotation for your transport booking:\n\n" +
                $"• *Booking Ref:* IND-{1000 + indent.Id}\n" +
                $"• *Route:* {routeText}\n" +
                $"• *Cargo:* {indent.Material} ({indent.Weight} Tons)\n" +
                $"• *Vehicle:* {indent.VehicleType}\n" +
                $"• *Pickup Date:* {pickupDate}\n" +
                $"• *Agreed Freight Rate:* ₹{sq.SellingPrice:N0}\n\n" +
                $"👉 *Review & Confirm Booking (Mobile):*\n{approvalLink}\n\n" +
                $"Please enter your Purchase Order (PO) number via the link above or reply directly to confirm.";

            return await SendMessageAsync(new WhatsAppSendRequest
            {
                PhoneNumber = phone,
                RecipientName = $"{customerName} (Customer)",
                TemplateName = "sales_quotation",
                Message = message
            });
        }

        public async Task<WhatsAppSendResult> SendBookingConfirmedToCustomerAsync(SalesQuotation sq, Indent indent, Customer customer, string poNumber, Trip? trip = null)
        {
            var phone = customer?.Phone;
            if (string.IsNullOrEmpty(phone)) return new WhatsAppSendResult { Success = false, Status = "Skipped", ErrorMessage = "Customer has no registered phone number." };

            var customerName = customer?.Name ?? "Valued Customer";
            var routeText = !string.IsNullOrEmpty(indent.WarehouseLocation)
                ? $"{indent.Source} ➔ {indent.WarehouseLocation} (Hub) ➔ {indent.Destination}"
                : $"{indent.Source} ➔ {indent.Destination}";
            var pickupDate = indent.LoadingDate != default ? indent.LoadingDate.ToString("dd MMM yyyy") : "Scheduled";
            var pickupTime = !string.IsNullOrEmpty(indent.LoadingTime) ? $" @ {indent.LoadingTime}" : "";

            // Previous: $"✅ *TransitFlow · Trip Confirmed & PO Accepted*\n\n" + ... "*TransitFlow Logistics Team*";
            var message =
                $"✅ *LogiPulse · Trip Confirmed & PO Accepted*\n\n" +
                $"Hello *{customerName}*,\n" +
                $"Your Purchase Order (*{poNumber}*) has been successfully accepted and your transport booking is confirmed!\n\n" +
                $"• *Booking Ref:* IND-{1000 + indent.Id}\n" +
                $"• *Customer PO:* {poNumber}\n" +
                $"• *Route:* {routeText}\n" +
                $"• *Cargo:* {indent.Material} ({indent.Weight} Tons)\n" +
                $"• *Vehicle Required:* {indent.VehicleType}\n" +
                $"• *Pickup Schedule:* {pickupDate}{pickupTime}\n" +
                $"• *Agreed Freight:* ₹{sq.SellingPrice:N0}\n" +
                $"• *Status:* Confirmed · Vehicle Placement in Progress\n\n" +
                $"We are coordinating vehicle placement. You will receive live vehicle tracking details as soon as the vehicle is assigned & en route.\n\n" +
                $"*LogiPulse Logistics Team*";

            return await SendMessageAsync(new WhatsAppSendRequest
            {
                PhoneNumber = phone,
                RecipientName = $"{customerName} (Customer)",
                TemplateName = "booking_confirmed",
                Message = message
            });
        }

        public async Task<WhatsAppSendResult> SendInvoiceCreatedAsync(Invoice invoice, Customer customer)
        {
            var phone = customer?.Phone;
            if (string.IsNullOrEmpty(phone)) return new WhatsAppSendResult { Success = false, Status = "Skipped", ErrorMessage = "Customer has no registered phone number." };

            var normalizedPhone = NormalizePhoneNumber(phone);
            var customerName = customer?.Name ?? "Valued Customer";
            var dueDate = invoice.DueDate.ToString("dd MMM yyyy");
            var baseUrl = GetFrontendBaseUrl();
            var invoiceLink = $"{baseUrl}/invoices/{invoice.Id}/pdf";

            var captionMessage =
                $"🧾 *LogiPulse · Tax Invoice {invoice.InvoiceNumber}*\n" +
                $"Dear *{customerName}*,\n" +
                $"Please find your Tax Invoice PDF attached.\n" +
                $"• *Net Amount:* ₹{invoice.TotalAmount:N0}\n" +
                $"• *GST (18%):* ₹{invoice.TaxAmount:N0}\n" +
                $"• *Grand Total:* ₹{invoice.GrandTotal:N0}\n" +
                $"• *Due Date:* {dueDate}\n" +
                $"Portal Copy: {invoiceLink}";

            var shareUrl = GenerateWhatsAppShareUrl(normalizedPhone, captionMessage);

            var accessToken = Environment.GetEnvironmentVariable("WHATSAPP_ACCESS_TOKEN")
                ?? _configuration["WhatsApp:AccessToken"];
            var phoneNumberId = Environment.GetEnvironmentVariable("WHATSAPP_PHONE_NUMBER_ID")
                ?? _configuration["WhatsApp:PhoneNumberId"];

            // Generate real PDF invoice and upload directly to Meta WhatsApp Media API
            if (!string.IsNullOrEmpty(accessToken) && !string.IsNullOrEmpty(phoneNumberId))
            {
                try
                {
                    var trips = await _context.Trips
                        .Include(t => t.Indent)
                        .Include(t => t.Vehicle)
                        .Include(t => t.AdditionalCharges)
                        .Where(t => t.InvoiceId == invoice.Id)
                        .ToListAsync();

                    var company = await _context.Companies.FirstOrDefaultAsync(c => c.Id == invoice.CompanyId)
                        ?? await _context.Companies.FirstOrDefaultAsync();

                    var pdfBytes = InvoicePdfGenerator.Generate(invoice, customer, company, trips);
                    var pdfFileName = $"{invoice.InvoiceNumber}.pdf";

                    string? mediaId = await UploadMediaToMetaAsync(phoneNumberId, accessToken, pdfBytes, pdfFileName, "application/pdf");
                    if (!string.IsNullOrEmpty(mediaId))
                    {
                        var pdfTemplateName = Environment.GetEnvironmentVariable("WHATSAPP_INVOICE_TEMPLATE")
                            ?? _configuration["WhatsApp:InvoiceTemplateName"]
                            ?? "logipulse_invoice_pdf";
                        var pdfTemplateLang = Environment.GetEnvironmentVariable("WHATSAPP_TEMPLATE_LANG")
                            ?? _configuration["WhatsApp:TemplateLanguage"]
                            ?? "en";

                        // 1. Try approved PDF document template (works even outside 24h window)
                        var tplPayload = new
                        {
                            messaging_product = "whatsapp",
                            recipient_type = "individual",
                            to = normalizedPhone,
                            type = "template",
                            template = new
                            {
                                name = pdfTemplateName,
                                language = new { code = pdfTemplateLang },
                                components = new object[]
                                {
                                    new
                                    {
                                        type = "header",
                                        parameters = new object[]
                                        {
                                            new
                                            {
                                                type = "document",
                                                document = new { id = mediaId, filename = pdfFileName }
                                            }
                                        }
                                    },
                                    new
                                    {
                                        type = "body",
                                        parameters = new object[]
                                        {
                                            new { type = "text", text = SanitizeTemplateParam(customerName, 120) },
                                            new { type = "text", text = SanitizeTemplateParam(invoice.InvoiceNumber, 60) },
                                            new { type = "text", text = SanitizeTemplateParam($"Rs. {invoice.GrandTotal:N2}", 60) },
                                            new { type = "text", text = SanitizeTemplateParam(dueDate, 40) }
                                        }
                                    }
                                }
                            }
                        };

                        var (tplOk, tplMsgId, tplErr) = await PostMetaMessageAsync(phoneNumberId, accessToken, tplPayload);
                        if (tplOk)
                        {
                            return await SaveAndReturnWhatsAppResultAsync(
                                normalizedPhone,
                                $"{customerName} (Customer)",
                                "invoice_pdf_template",
                                captionMessage,
                                "Delivered",
                                tplMsgId,
                                shareUrl,
                                null);
                        }

                        _logger.LogWarning("Invoice PDF template dispatch fallback to direct document ({Error})", tplErr);

                        // 2. Fallback: Direct document attachment (works immediately inside 24h session window)
                        var docPayload = new
                        {
                            messaging_product = "whatsapp",
                            recipient_type = "individual",
                            to = normalizedPhone,
                            type = "document",
                            document = new
                            {
                                id = mediaId,
                                filename = pdfFileName,
                                caption = SanitizeTemplateParam(
                                    $"Tax Invoice {invoice.InvoiceNumber} | Customer: {customerName} | Net: Rs. {invoice.TotalAmount:N0} | GST 18%: Rs. {invoice.TaxAmount:N0} | Grand Total: Rs. {invoice.GrandTotal:N0} | Due: {dueDate}",
                                    900)
                            }
                        };

                        var (docOk, docMsgId, docErr) = await PostMetaMessageAsync(phoneNumberId, accessToken, docPayload);
                        if (docOk)
                        {
                            return await SaveAndReturnWhatsAppResultAsync(
                                normalizedPhone,
                                $"{customerName} (Customer)",
                                "invoice_pdf_document",
                                captionMessage,
                                "Delivered",
                                docMsgId,
                                shareUrl,
                                null);
                        }

                        _logger.LogWarning("Direct invoice PDF document failed ({Error}); falling back to text alert", docErr);
                    }
                }
                catch (Exception ex)
                {
                    _logger.LogWarning(ex, "Invoice PDF generation/upload fallback to text notification");
                }
            }

            // Fallback to standard text/template dispatch if media upload unavailable
            return await SendMessageAsync(new WhatsAppSendRequest
            {
                PhoneNumber = phone,
                RecipientName = $"{customerName} (Customer)",
                TemplateName = "invoice_generated",
                Message = captionMessage
            });
        }

        private async Task<string?> UploadMediaToMetaAsync(string phoneNumberId, string accessToken, byte[] bytes, string fileName, string mimeType)
        {
            var mediaUrl = $"https://graph.facebook.com/v18.0/{phoneNumberId}/media";
            using var form = new MultipartFormDataContent();
            form.Add(new StringContent("whatsapp"), "messaging_product");
            form.Add(new StringContent(mimeType), "type");

            var fileContent = new ByteArrayContent(bytes);
            fileContent.Headers.ContentType = new MediaTypeHeaderValue(mimeType);
            form.Add(fileContent, "file", fileName);

            using var req = new HttpRequestMessage(HttpMethod.Post, mediaUrl);
            req.Headers.Authorization = new AuthenticationHeaderValue("Bearer", accessToken);
            req.Content = form;

            var res = await _httpClient.SendAsync(req);
            var body = await res.Content.ReadAsStringAsync();
            if (!res.IsSuccessStatusCode)
            {
                _logger.LogWarning("Meta Media upload error: {Body}", body);
                return null;
            }

            using var doc = JsonDocument.Parse(body);
            return doc.RootElement.TryGetProperty("id", out var idEl) ? idEl.GetString() : null;
        }

        private async Task<(bool ok, string? msgId, string? error)> PostMetaMessageAsync(string phoneNumberId, string accessToken, object payload)
        {
            var apiUrl = $"https://graph.facebook.com/v18.0/{phoneNumberId}/messages";
            using var req = new HttpRequestMessage(HttpMethod.Post, apiUrl);
            req.Headers.Authorization = new AuthenticationHeaderValue("Bearer", accessToken);
            req.Content = new StringContent(JsonSerializer.Serialize(payload), Encoding.UTF8, "application/json");

            var response = await _httpClient.SendAsync(req);
            var responseBody = await response.Content.ReadAsStringAsync();
            if (response.IsSuccessStatusCode)
            {
                string? msgId = null;
                using var doc = JsonDocument.Parse(responseBody);
                if (doc.RootElement.TryGetProperty("messages", out var msgs) && msgs.GetArrayLength() > 0)
                {
                    msgId = msgs[0].GetProperty("id").GetString();
                }
                return (true, msgId, null);
            }
            return (false, null, responseBody);
        }

        private async Task<WhatsAppSendResult> SaveAndReturnWhatsAppResultAsync(
            string normalizedPhone,
            string recipientName,
            string templateName,
            string message,
            string status,
            string? externalMessageId,
            string shareUrl,
            string? errorMessage)
        {
            var log = new WhatsAppLog
            {
                PhoneNumber = normalizedPhone,
                RecipientName = recipientName,
                TemplateName = templateName,
                Message = message,
                Status = status,
                ExternalMessageId = externalMessageId,
                SentAt = DateTime.UtcNow,
                CreatedAt = DateTime.UtcNow
            };

            try
            {
                _context.WhatsAppLogs.Add(log);
                await _context.SaveChangesAsync();
            }
            catch (Exception ex)
            {
                _logger.LogWarning("Could not persist WhatsApp log: {Message}", ex.Message);
            }

            return new WhatsAppSendResult
            {
                Success = status != "Failed",
                Status = status,
                ExternalMessageId = externalMessageId,
                ShareUrl = shareUrl,
                ErrorMessage = errorMessage,
                Log = log
            };
        }

        public async Task<List<WhatsAppLog>> GetLogsAsync(int limit = 50)
        {
            return await _context.WhatsAppLogs
                .OrderByDescending(w => w.SentAt)
                .Take(limit)
                .ToListAsync();
        }

        public async Task<WhatsAppConfigStatus> GetStatusAsync()
        {
            var ultraInstanceId = Environment.GetEnvironmentVariable("ULTRAMSG_INSTANCE_ID")
                ?? _configuration["WhatsApp:InstanceId"];
            var ultraToken = Environment.GetEnvironmentVariable("ULTRAMSG_TOKEN")
                ?? _configuration["WhatsApp:Token"];
            var accessToken = Environment.GetEnvironmentVariable("WHATSAPP_ACCESS_TOKEN")
                ?? _configuration["WhatsApp:AccessToken"];
            var phoneNumberId = Environment.GetEnvironmentVariable("WHATSAPP_PHONE_NUMBER_ID")
                ?? _configuration["WhatsApp:PhoneNumberId"];

            bool isUltra = !string.IsNullOrEmpty(ultraInstanceId) && !string.IsNullOrEmpty(ultraToken);
            bool isMeta = !string.IsNullOrEmpty(accessToken) && !string.IsNullOrEmpty(phoneNumberId);
            bool isLive = isUltra || isMeta;

            var totalSent = await _context.WhatsAppLogs.CountAsync(w => w.Status == "Sent" || w.Status == "Delivered");
            var totalDelivered = await _context.WhatsAppLogs.CountAsync(w => w.Status == "Delivered");
            var totalFailed = await _context.WhatsAppLogs.CountAsync(w => w.Status == "Failed");

            return new WhatsAppConfigStatus
            {
                IsLiveConfigured = isLive,
                Provider = isUltra ? $"UltraMsg Gateway ({ultraInstanceId} · Connected)" : isMeta ? "Meta WhatsApp Cloud API (Live)" : "WhatsApp Gateway (Simulated)",
                BusinessNumber = Environment.GetEnvironmentVariable("WHATSAPP_BUSINESS_NUMBER")
                    ?? _configuration["WhatsApp:BusinessNumber"]
                    ?? "+91 93847 12208",
                Mode = isLive ? "Direct Background Mobile Delivery" : "Simulation & Direct Web Share",
                TotalSent = totalSent,
                TotalDelivered = totalDelivered,
                TotalFailed = totalFailed
            };
        }

        private string GetFrontendBaseUrl()
        {
            // Environment variable (.env or host environment) acts as boss:
            return Environment.GetEnvironmentVariable("FRONTEND_BASE_URL")
                ?? _configuration["AppSettings:FrontendBaseUrl"]
                ?? "https://tms-saas-product.vercel.app";
        }

        private static string SanitizeTemplateParam(string? value, int maxLen = 900)
        {
            if (string.IsNullOrWhiteSpace(value)) return "Operations Update";
            // Meta WhatsApp Cloud API rejects \n, \r, \t, and >=4 consecutive spaces inside template parameters
            var noBreaks = Regex.Replace(value, @"[\r\n\t]+", " | ");
            var singleSpaced = Regex.Replace(noBreaks, @"\s{2,}", " ").Trim();
            if (string.IsNullOrWhiteSpace(singleSpaced)) return "Operations Update";
            return singleSpaced.Length > maxLen ? singleSpaced.Substring(0, maxLen - 3) + "..." : singleSpaced;
        }

        private static string MapTemplateSubject(string? templateKey)
        {
            return (templateKey ?? "custom").ToLowerInvariant() switch
            {
                "trip_assigned" => "Trip Assignment & GPS Link",
                "trip_started" => "Trip Dispatched & Live Tracking",
                "delivery_confirm" => "Consignment Delivery Confirmation",
                "advance_disbursed" => "Trip Advance Payment Disbursed",
                "settlement_remittance" => "Final Freight Settlement Receipt",
                "pod_reminder" => "Proof of Delivery (POD) Upload Link",
                "rfq_broadcast" => "Transport RFQ Bid Invitation",
                "sales_quotation" => "Freight Sales Quotation",
                "booking_confirmed" => "Trip Booking Confirmed",
                "invoice_generated" => "Tax Invoice Generated",
                "trip_checkin" => "Live Trip Check-In",
                "route_deviation_warning" => "Urgent Route Deviation Alert",
                _ => "LogiPulse Logistics Notification"
            };
        }
    }
}
