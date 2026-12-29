using System;
using System.IO;
using System.Threading.Tasks;
using Azure.Storage.Blobs;
using Azure.Storage.Blobs.Models;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.StaticFiles;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Configuration;
using api_backend.Data;
using api_backend.Models;
using api_backend.Services.Interfaces;

namespace api_backend.Services
{
    /// <summary>
    /// Stores uploaded documents in Azure Blob Storage when AZURE_STORAGE_CONNECTION_STRING is configured,
    /// falling back to local wwwroot/uploads storage for local development.
    /// </summary>
    public class LocalDocumentService : IDocumentService
    {
        private readonly IWebHostEnvironment _env;
        private readonly ApplicationDbContext _context;
        private readonly IConfiguration _configuration;
        private static readonly FileExtensionContentTypeProvider ContentTypeProvider = new();

        public LocalDocumentService(IWebHostEnvironment env, ApplicationDbContext context, IConfiguration configuration)
        {
            _env = env;
            _context = context;
            _configuration = configuration;
        }

        private string? GetBlobConnectionString() =>
            Environment.GetEnvironmentVariable("AZURE_STORAGE_CONNECTION_STRING")
            ?? _configuration["AzureStorage:ConnectionString"];

        private string GetBlobContainerName() =>
            Environment.GetEnvironmentVariable("AZURE_STORAGE_CONTAINER")
            ?? _configuration["AzureStorage:ContainerName"]
            ?? "tms-documents";

        private string GetUploadsFolder() =>
            Path.Combine(_env.WebRootPath ?? Path.Combine(Directory.GetCurrentDirectory(), "wwwroot"), "uploads");

        public async Task<Document> UploadDocumentAsync(IFormFile file, string entityType, int entityId, string documentType)
        {
            if (file == null || file.Length == 0)
                throw new Exception("No file provided.");

            var safeOriginalName = Path.GetFileName(file.FileName);
            var uniqueFileName = $"{Guid.NewGuid()}_{safeOriginalName}";
            string fileUrl;

            var blobConn = GetBlobConnectionString();
            if (!string.IsNullOrWhiteSpace(blobConn))
            {
                var containerClient = new BlobContainerClient(blobConn, GetBlobContainerName());
                await containerClient.CreateIfNotExistsAsync(PublicAccessType.None);
                var blobClient = containerClient.GetBlobClient(uniqueFileName);

                var contentType = string.IsNullOrWhiteSpace(file.ContentType)
                    ? "application/octet-stream"
                    : file.ContentType;

                await using var stream = file.OpenReadStream();
                await blobClient.UploadAsync(stream, new BlobUploadOptions
                {
                    HttpHeaders = new BlobHttpHeaders { ContentType = contentType }
                });

                fileUrl = $"/api/Documents/file/{Uri.EscapeDataString(uniqueFileName)}";
            }
            else
            {
                var uploadsFolder = GetUploadsFolder();
                if (!Directory.Exists(uploadsFolder))
                {
                    Directory.CreateDirectory(uploadsFolder);
                }

                var filePath = Path.Combine(uploadsFolder, uniqueFileName);
                await using (var stream = new FileStream(filePath, FileMode.Create))
                {
                    await file.CopyToAsync(stream);
                }

                fileUrl = $"/uploads/{uniqueFileName}";
            }

            var document = new Document
            {
                EntityType = entityType,
                EntityId = entityId,
                DocumentType = documentType,
                FileUrl = fileUrl,
                CreatedAt = DateTime.UtcNow
            };

            // Fetch trip to get TenantId and update POD status
            if (entityType == "Trip" || entityType == "POD")
            {
                var trip = await _context.Trips.IgnoreQueryFilters().FirstOrDefaultAsync(t => t.Id == entityId);
                if (trip != null)
                {
                    document.TenantId = trip.TenantId;
                    document.CompanyId = trip.CompanyId;

                    if (trip.PODUploadedDate == null && (documentType == "POD" || entityType == "POD" || documentType == "DeliveryReceipt"))
                    {
                        trip.PODUploadedDate = DateTime.UtcNow;
                        _context.Trips.Update(trip);
                    }
                }
            }

            _context.Documents.Add(document);
            await _context.SaveChangesAsync();

            return document;
        }

        public async Task<(Stream Content, string ContentType)?> OpenFileAsync(string fileName)
        {
            var safeFileName = Path.GetFileName(Uri.UnescapeDataString(fileName ?? string.Empty));
            if (string.IsNullOrWhiteSpace(safeFileName))
                return null;

            var blobConn = GetBlobConnectionString();
            if (!string.IsNullOrWhiteSpace(blobConn))
            {
                var containerClient = new BlobContainerClient(blobConn, GetBlobContainerName());
                var blobClient = containerClient.GetBlobClient(safeFileName);
                if (await blobClient.ExistsAsync())
                {
                    var download = await blobClient.DownloadStreamingAsync();
                    var ct = download.Value.Details.ContentType;
                    if (string.IsNullOrWhiteSpace(ct) && !ContentTypeProvider.TryGetContentType(safeFileName, out ct))
                    {
                        ct = "application/octet-stream";
                    }
                    return (download.Value.Content, ct!);
                }
            }

            var localPath = Path.Combine(GetUploadsFolder(), safeFileName);
            if (!File.Exists(localPath))
                return null;

            if (!ContentTypeProvider.TryGetContentType(safeFileName, out var localCt))
            {
                localCt = "application/octet-stream";
            }

            return (File.OpenRead(localPath), localCt);
        }
    }
}
