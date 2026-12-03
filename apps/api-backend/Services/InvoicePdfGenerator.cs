using System;
using System.Collections.Generic;
using System.Globalization;
using System.IO;
using System.Linq;
using System.Text;
using api_backend.Models;

namespace api_backend.Services
{
    /// <summary>
    /// Zero-dependency A4 Tax Invoice PDF generator matching the LogiPulse web invoice layout with embedded logo.
    /// </summary>
    public static class InvoicePdfGenerator
    {
        public static byte[] Generate(Invoice invoice, Customer? customer, Company? company, List<Trip>? trips)
        {
            var sb = new StringBuilder();
            const float pageW = 595f;
            const float margin = 44f;
            const float contentW = pageW - (margin * 2);

            byte[]? logoJpeg = LoadLogoJpeg();
            bool hasLogo = logoJpeg != null && logoJpeg.Length > 0;

            string Clean(string? s, int maxLen = 100)
            {
                if (string.IsNullOrWhiteSpace(s)) return "-";
                var normalized = s
                    .Replace("₹", "Rs. ")
                    .Replace("➔", " -> ")
                    .Replace("→", " -> ")
                    .Replace("\r", " ")
                    .Replace("\n", " ");
                var ascii = new string(normalized.Where(c => c >= 32 && c <= 126).ToArray()).Trim();
                while (ascii.Contains("  ")) ascii = ascii.Replace("  ", " ");
                if (string.IsNullOrEmpty(ascii)) return "-";
                return ascii.Length > maxLen ? ascii.Substring(0, maxLen - 3) + "..." : ascii;
            }

            string PdfEscape(string text) =>
                text.Replace("\\", "\\\\").Replace("(", "\\(").Replace(")", "\\)");

            string Money(decimal amt) =>
                "Rs. " + amt.ToString("#,##0", CultureInfo.InvariantCulture);

            // Accurate PDF Helvetica / Helvetica-Bold character width estimation (in points)
            float MeasureWidth(string font, float size, string text)
            {
                bool isBold = font == "F2";
                double units = 0;
                foreach (char ch in text)
                {
                    if (ch == ' ') units += 278;
                    else if ("iIljft.,:;'|!".Contains(ch)) units += isBold ? 285 : 255;
                    else if ("r-()[]/".Contains(ch)) units += isBold ? 390 : 350;
                    else if (char.IsDigit(ch)) units += 556;
                    else if ("MW@#%&".Contains(ch)) units += isBold ? 920 : 860;
                    else if ("mw".Contains(ch)) units += isBold ? 780 : 722;
                    else if (char.IsUpper(ch)) units += isBold ? 715 : 675;
                    else units += isBold ? 565 : 530;
                }
                return (float)(units * size / 1000.0);
            }

            void DrawRect(float x, float y, float w, float h, string? fillRgb, string? strokeRgb = null, float strokeWidth = 0.75f)
            {
                sb.AppendLine("q");
                if (!string.IsNullOrEmpty(fillRgb))
                    sb.AppendLine($"{fillRgb} rg");
                if (!string.IsNullOrEmpty(strokeRgb))
                    sb.AppendLine($"{strokeRgb} RG {strokeWidth:F2} w");
                string op = (!string.IsNullOrEmpty(fillRgb) && !string.IsNullOrEmpty(strokeRgb)) ? "B"
                    : !string.IsNullOrEmpty(fillRgb) ? "f" : "S";
                sb.AppendLine($"{x:F1} {y:F1} {w:F1} {h:F1} re {op}");
                sb.AppendLine("Q");
            }

            void DrawLine(float x1, float y1, float x2, float y2, string strokeRgb = "0.85 0.88 0.92", float width = 0.8f)
            {
                sb.AppendLine("q");
                sb.AppendLine($"{strokeRgb} RG {width:F2} w");
                sb.AppendLine($"{x1:F1} {y1:F1} m {x2:F1} {y2:F1} l S");
                sb.AppendLine("Q");
            }

            void DrawText(string font, float size, float x, float y, string text, string rgb = "0.12 0.16 0.23")
            {
                var safe = Clean(text, 120);
                sb.AppendLine("BT");
                sb.AppendLine($"/{font} {size:F1} Tf");
                sb.AppendLine($"{rgb} rg");
                sb.AppendLine($"{x:F1} {y:F1} Td");
                sb.AppendLine($"({PdfEscape(safe)}) Tj");
                sb.AppendLine("ET");
            }

            void DrawRightText(string font, float size, float rightX, float y, string text, string rgb = "0.12 0.16 0.23")
            {
                var safe = Clean(text, 100);
                float width = MeasureWidth(font, size, safe);
                DrawText(font, size, Math.Max(margin, rightX - width), y, safe, rgb);
            }

            // Colors matching web view (Tailwind blue-700 / slate-900 / slate-50)
            const string blue700 = "0.11 0.31 0.85";
            const string slate900 = "0.06 0.09 0.16";
            const string slate600 = "0.28 0.33 0.41";
            const string slate400 = "0.58 0.64 0.72";
            const string slate50 = "0.97 0.98 0.99";

            // =========================================================
            // 1. HEADER SECTION (Logo + TAX INVOICE | Invoice Number & Dates)
            // =========================================================
            float cursorTop = 785f;
            if (hasLogo)
            {
                // Draw LogiPulse logo image (994x247 -> ~116 x 28.8 pt)
                sb.AppendLine("q");
                sb.AppendLine($"116.0 0 0 28.8 {margin:F1} {cursorTop - 22f:F1} cm");
                sb.AppendLine("/Im1 Do");
                sb.AppendLine("Q");
                DrawText("F2", 21f, margin, cursorTop - 48f, "TAX INVOICE", blue700);
                DrawText("F2", 8.5f, margin, cursorTop - 62f, "LOGIPULSE SOLUTIONS", slate400);
            }
            else
            {
                DrawText("F2", 22f, margin, cursorTop - 16f, "TAX INVOICE", blue700);
                DrawText("F2", 9f, margin, cursorTop - 32f, "LOGIPULSE SOLUTIONS", slate400);
            }

            bool isPaid = string.Equals(invoice.Status, "Paid", StringComparison.OrdinalIgnoreCase);
            DrawRightText("F2", 16f, pageW - margin, cursorTop - 8f, invoice.InvoiceNumber, slate900);
            DrawRightText("F1", 9.5f, pageW - margin, cursorTop - 26f, $"Date: {invoice.InvoiceDate:dd/MM/yyyy}", slate600);
            DrawRightText("F1", 9.5f, pageW - margin, cursorTop - 40f, $"Due Date: {invoice.DueDate:dd/MM/yyyy}", slate600);

            string badgeText = isPaid ? "PAID & SETTLED" : "PENDING PAYMENT";
            float badgeW = MeasureWidth("F2", 7.5f, badgeText) + 14f;
            DrawRect(pageW - margin - badgeW, cursorTop - 62f, badgeW, 16f,
                isPaid ? "0.86 0.99 0.91" : "0.99 0.95 0.78",
                isPaid ? "0.53 0.94 0.67" : "0.98 0.80 0.25");
            DrawText("F2", 7.5f, pageW - margin - badgeW + 7f, cursorTop - 57f, badgeText,
                isPaid ? "0.09 0.40 0.20" : "0.57 0.25 0.05");

            // Bold header divider (border-b-2 border-slate-900)
            DrawLine(margin, cursorTop - 74f, pageW - margin, cursorTop - 74f, slate900, 1.6f);

            // =========================================================
            // 2. ADDRESSES (BILLED TO | SERVICE PROVIDER)
            // =========================================================
            float addrTop = cursorTop - 94f;
            DrawText("F2", 8.5f, margin, addrTop, "BILLED TO", slate400);
            DrawText("F2", 12.5f, margin, addrTop - 18f, customer?.Name ?? "Valued Customer", slate900);

            float custY = addrTop - 35f;
            if (!string.IsNullOrWhiteSpace(customer?.Address))
            {
                DrawText("F1", 9.5f, margin, custY, Clean(customer.Address, 44), slate600);
                custY -= 14f;
            }
            string cityState = string.Join(", ", new[] { customer?.City, customer?.State }.Where(s => !string.IsNullOrWhiteSpace(s)));
            if (!string.IsNullOrWhiteSpace(cityState))
            {
                DrawText("F1", 9.5f, margin, custY, Clean(cityState, 44), slate600);
                custY -= 14f;
            }
            DrawText("F1", 9.5f, margin, custY, $"GSTIN: {Clean(customer?.GSTIN ?? "N/A", 24)}", slate600);
            if (!string.IsNullOrWhiteSpace(customer?.Phone))
            {
                DrawText("F1", 9f, margin, custY - 14f, $"Phone: {Clean(customer.Phone, 20)}", slate600);
            }

            // Vertical divider between addresses
            float midX = pageW / 2f;
            DrawLine(midX, addrTop + 6f, midX, addrTop - 82f, "0.88 0.90 0.93", 0.8f);

            float spX = midX + 18f;
            string spName = !string.IsNullOrWhiteSpace(company?.Name)
                ? company.Name.ToUpperInvariant()
                : "LOGIPULSE LOGISTICS SOLUTIONS";
            string spAddr = !string.IsNullOrWhiteSpace(company?.Address)
                ? company.Address
                : "123 Transport Nagar, Sector 4, Mumbai, Maharashtra 400001";
            string spGstin = !string.IsNullOrWhiteSpace(company?.GSTIN) ? company.GSTIN : "27AADCH1234D1Z5";

            DrawText("F2", 8.5f, spX, addrTop, "SERVICE PROVIDER", slate400);
            DrawText("F2", 10.5f, spX, addrTop - 18f, Clean(spName, 36), slate900);
            DrawText("F1", 9.2f, spX, addrTop - 34f, Clean(spAddr, 42), slate600);
            DrawText("F1", 9.2f, spX, addrTop - 48f, $"GSTIN: {Clean(spGstin, 24)}", slate600);
            DrawText("F1", 9.2f, spX, addrTop - 62f, "PAN: AADCH1234D", slate600);

            // =========================================================
            // 3. TRIP LINE ITEMS TABLE (Matches Web 6-Column Table)
            // =========================================================
            float tableTop = addrTop - 102f;
            DrawRect(margin, tableTop - 25f, contentW, 25f, slate50, null);
            DrawLine(margin, tableTop, pageW - margin, tableTop, slate900, 1.4f);
            DrawLine(margin, tableTop - 25f, pageW - margin, tableTop - 25f, slate900, 1.4f);

            float colIdxX = margin + 6f;
            float colTripX = margin + 32f;
            float colVehX = margin + 225f;
            float colFreightR = margin + 365f;
            float colTollR = margin + 435f;
            float colTotalR = pageW - margin - 6f;

            DrawText("F2", 9f, colIdxX, tableTop - 16f, "#", slate900);
            DrawText("F2", 9f, colTripX, tableTop - 16f, "Trip ID / Details", slate900);
            DrawText("F2", 9f, colVehX, tableTop - 16f, "Vehicle", slate900);
            DrawRightText("F2", 9f, colFreightR, tableTop - 16f, "Freight", slate900);
            DrawRightText("F2", 9f, colTollR, tableTop - 16f, "Toll/Halt", slate900);
            DrawRightText("F2", 9f, colTotalR, tableTop - 16f, "Total (Rs.)", slate900);

            float y = tableTop - 44f;
            var tripList = trips ?? new List<Trip>();
            if (tripList.Count == 0)
            {
                DrawText("F1", 9.5f, colIdxX, y, "1", slate600);
                DrawText("F2", 9.5f, colTripX, y, "Consolidated Freight & Logistics", slate900);
                DrawText("F1", 9f, colVehX, y, "-", slate600);
                DrawRightText("F1", 9.5f, colFreightR, y, Money(invoice.TotalAmount), slate600);
                DrawRightText("F1", 9.5f, colTollR, y, "Rs. 0", slate600);
                DrawRightText("F2", 9.5f, colTotalR, y, Money(invoice.TotalAmount), slate900);
                DrawLine(margin, y - 14f, pageW - margin, y - 14f, "0.93 0.94 0.96", 0.7f);
                y -= 32f;
            }
            else
            {
                int rowNum = 1;
                foreach (var t in tripList.Take(10))
                {
                    var extras = t.AdditionalCharges?
                        .Where(c => c.BillableToCustomer && (c.Status == "Approved" || string.IsNullOrEmpty(c.Status)))
                        .Sum(c => c.Amount) ?? 0m;
                    var baseCust = (t.CustomerRate.HasValue && t.CustomerRate.Value > 0)
                        ? t.CustomerRate.Value
                        : ((t.Indent?.CustomerRate.HasValue == true && t.Indent.CustomerRate.Value > 0)
                            ? t.Indent.CustomerRate.Value
                            : t.FreightCharges);
                    var tollAndExtras = (t.TollCharges ?? 0m) + extras;
                    var rowTotal = baseCust + tollAndExtras;
                    if (tripList.Count == 1 && rowTotal <= 0)
                    {
                        baseCust = invoice.TotalAmount;
                        rowTotal = invoice.TotalAmount;
                    }

                    string tripCode = t.Id >= 1000 ? $"TRP-{t.Id}" : $"TRP-{1000 + t.Id}";
                    if (!string.IsNullOrWhiteSpace(t.LRNumber)) tripCode += $" ({t.LRNumber})";
                    string routeLine = t.Indent != null
                        ? (!string.IsNullOrWhiteSpace(t.Indent.WarehouseLocation)
                            ? $"{t.Indent.Source} -> {t.Indent.WarehouseLocation} -> {t.Indent.Destination}"
                            : $"{t.Indent.Source} to {t.Indent.Destination}")
                        : "Logistics Consignment";
                    string veh = t.Vehicle?.VehicleNumber ?? "N/A";

                    DrawText("F1", 9.5f, colIdxX, y, rowNum.ToString(), slate600);
                    DrawText("F2", 9.5f, colTripX, y, Clean(tripCode, 28), slate900);
                    DrawText("F1", 8.2f, colTripX, y - 13f, Clean(routeLine, 36), slate400);
                    DrawText("F1", 8.8f, colVehX, y, Clean(veh, 15), slate600);
                    DrawRightText("F1", 9.5f, colFreightR, y, Money(baseCust), slate600);
                    DrawRightText("F1", 9.5f, colTollR, y, Money(tollAndExtras), slate600);
                    DrawRightText("F2", 9.5f, colTotalR, y, Money(rowTotal), slate900);

                    DrawLine(margin, y - 22f, pageW - margin, y - 22f, "0.93 0.94 0.96", 0.7f);
                    y -= 40f;
                    rowNum++;
                    if (y < 260f) break;
                }
            }

            // =========================================================
            // 4. TOTALS CARD (Matches Web Right-Half Rounded Card)
            // =========================================================
            float boxW = 245f;
            float boxX = pageW - margin - boxW;
            float boxTop = Math.Min(y - 12f, 340f);
            boxTop = Math.Max(boxTop, 185f);
            float boxH = 104f;

            DrawRect(boxX, boxTop - boxH, boxW, boxH, slate50, "0.84 0.87 0.92", 0.8f);

            DrawText("F1", 9.5f, boxX + 16f, boxTop - 22f, "Subtotal", slate600);
            DrawRightText("F2", 9.5f, pageW - margin - 16f, boxTop - 22f, Money(invoice.TotalAmount), slate900);

            DrawText("F1", 9.5f, boxX + 16f, boxTop - 42f, "IGST (18%)", slate600);
            DrawRightText("F2", 9.5f, pageW - margin - 16f, boxTop - 42f, Money(invoice.TaxAmount), slate900);

            DrawLine(boxX + 16f, boxTop - 56f, pageW - margin - 16f, boxTop - 56f, slate900, 1.5f);

            DrawText("F2", 12f, boxX + 16f, boxTop - 78f, "Grand Total", slate900);
            DrawRightText("F2", 13.5f, pageW - margin - 16f, boxTop - 78f, Money(invoice.GrandTotal), blue700);
            DrawRightText("F1", 7f, pageW - margin - 16f, boxTop - 94f, "TAX INVOICE GENERATED VIA LOGIPULSE TMS", slate400);

            if (!string.IsNullOrWhiteSpace(invoice.IrnNumber))
            {
                float irnBoxW = 248f;
                float irnBoxH = 66f;
                float irnBoxY = Math.Max(148f, boxTop - boxH + 18f);
                DrawRect(margin, irnBoxY, irnBoxW, irnBoxH, slate50, "0.75 0.85 0.96", 0.8f);
                DrawText("F2", 8.2f, margin + 10f, irnBoxY + 50f, "GST E-INVOICE (IRP) VERIFIED", blue700);
                DrawText("F1", 7.2f, margin + 10f, irnBoxY + 35f, $"IRN: {Clean(invoice.IrnNumber, 44)}", slate900);
                if (invoice.IrnNumber.Length > 44)
                {
                    DrawText("F1", 7.2f, margin + 28f, irnBoxY + 25f, Clean(invoice.IrnNumber.Substring(44), 32), slate900);
                }
                DrawText("F1", 7.5f, margin + 10f, irnBoxY + 11f, $"Ack No: {Clean(invoice.AckNumber ?? "-", 20)} | Date: {(invoice.AckDate ?? DateTime.UtcNow):dd/MM/yyyy}", slate600);
            }

            // =========================================================
            // 5. FOOTER: BANK DETAILS & AUTHORIZED SIGNATORY
            // =========================================================
            float footerLineY = 132f;
            DrawLine(margin, footerLineY, pageW - margin, footerLineY, "0.88 0.90 0.93", 0.8f);

            DrawText("F2", 9.5f, margin, footerLineY - 20f, "Bank Details", slate900);
            DrawText("F1", 8.8f, margin, footerLineY - 35f, "Bank: HDFC Bank Ltd.", slate600);
            DrawText("F1", 8.8f, margin, footerLineY - 48f, $"A/c Name: {Clean(spName, 36)}", slate600);
            DrawText("F1", 8.8f, margin, footerLineY - 61f, "A/c No: 50200012345678", slate600);
            DrawText("F1", 8.8f, margin, footerLineY - 74f, "IFSC: HDFC0001234", slate600);

            float sigCenter = pageW - margin - 72f;
            DrawLine(pageW - margin - 144f, footerLineY - 48f, pageW - margin, footerLineY - 48f, "0.78 0.82 0.88", 1.2f);
            DrawText("F2", 9.5f, sigCenter - (MeasureWidth("F2", 9.5f, "Authorized Signatory") / 2f), footerLineY - 62f, "Authorized Signatory", slate900);
            DrawText("F1", 8f, sigCenter - (MeasureWidth("F1", 8f, "LogiPulse Solutions") / 2f), footerLineY - 74f, "LogiPulse Solutions", slate400);

            // =========================================================
            // 6. ASSEMBLE PDF 1.4 BINARY WITH OPTIONAL JPEG LOGO XOBJECT
            // =========================================================
            var streamContent = Encoding.ASCII.GetBytes(sb.ToString());
            using var ms = new MemoryStream();
            void WriteAscii(string s)
            {
                var bytes = Encoding.ASCII.GetBytes(s);
                ms.Write(bytes, 0, bytes.Length);
            }

            var offsets = new List<long>();
            WriteAscii("%PDF-1.4\n");

            offsets.Add(ms.Position);
            WriteAscii("1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n");

            offsets.Add(ms.Position);
            WriteAscii("2 0 obj\n<< /Type /Pages /Kids [3 0 R] /Count 1 >>\nendobj\n");

            string xobjRef = hasLogo ? " /XObject << /Im1 7 0 R >>" : "";
            offsets.Add(ms.Position);
            WriteAscii($"3 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Contents 4 0 R /Resources << /Font << /F1 5 0 R /F2 6 0 R >>{xobjRef} >> >>\nendobj\n");

            offsets.Add(ms.Position);
            WriteAscii($"4 0 obj\n<< /Length {streamContent.Length} >>\nstream\n");
            ms.Write(streamContent, 0, streamContent.Length);
            WriteAscii("\nendstream\nendobj\n");

            offsets.Add(ms.Position);
            WriteAscii("5 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>\nendobj\n");

            offsets.Add(ms.Position);
            WriteAscii("6 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold >>\nendobj\n");

            if (hasLogo && logoJpeg != null)
            {
                offsets.Add(ms.Position);
                WriteAscii($"7 0 obj\n<< /Type /XObject /Subtype /Image /Width 994 /Height 247 /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length {logoJpeg.Length} >>\nstream\n");
                ms.Write(logoJpeg, 0, logoJpeg.Length);
                WriteAscii("\nendstream\nendobj\n");
            }

            long xrefPos = ms.Position;
            WriteAscii($"xref\n0 {offsets.Count + 1}\n");
            WriteAscii("0000000000 65535 f \n");
            foreach (var off in offsets)
            {
                WriteAscii($"{off:D10} 00000 n \n");
            }
            WriteAscii($"trailer\n<< /Size {offsets.Count + 1} /Root 1 0 R >>\nstartxref\n{xrefPos}\n%%EOF\n");

            return ms.ToArray();
        }

        private static byte[]? LoadLogoJpeg()
        {
            var candidates = new[]
            {
                Path.Combine(AppContext.BaseDirectory, "Assets", "logo_pdf.jpg"),
                Path.Combine(Directory.GetCurrentDirectory(), "Assets", "logo_pdf.jpg"),
                Path.Combine(Directory.GetCurrentDirectory(), "apps", "api-backend", "Assets", "logo_pdf.jpg")
            };

            foreach (var p in candidates)
            {
                if (File.Exists(p))
                {
                    try { return File.ReadAllBytes(p); }
                    catch { /* ignore and try next */ }
                }
            }
            return null;
        }
    }
}
