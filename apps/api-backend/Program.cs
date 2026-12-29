using api_backend.Data;
using Microsoft.EntityFrameworkCore;
using api_backend.Services;
using api_backend.Services.Interfaces;
using api_backend.Services.Tracking;
using Microsoft.AspNetCore.Authentication.JwtBearer;
using Microsoft.IdentityModel.Tokens;
using System.Text;

var builder = WebApplication.CreateBuilder(args);

AppContext.SetSwitch("Npgsql.EnableLegacyTimestampBehavior", true);

// Add HttpContextAccessor for DbContext
builder.Services.AddHttpContextAccessor();

builder.Logging.ClearProviders();
builder.Logging.AddConsole();

// -------------------------------------------------------------
// Load .env variables so .env acts as boss for local/prod
// -------------------------------------------------------------
var envPaths = new[]
{
    Path.Combine(Directory.GetCurrentDirectory(), ".env"),
    Path.Combine(Directory.GetCurrentDirectory(), "..", "..", ".env")
};
foreach (var path in envPaths)
{
    if (File.Exists(path))
    {
        foreach (var line in File.ReadAllLines(path))
        {
            var trimmed = line.Trim();
            if (string.IsNullOrEmpty(trimmed) || trimmed.StartsWith("#")) continue;
            var parts = trimmed.Split('=', 2);
            if (parts.Length == 2)
            {
                Environment.SetEnvironmentVariable(parts[0].Trim(), parts[1].Trim());
            }
        }
    }
}

// Add services to the container.
// Priority: DATABASE_URL / DB_CONNECTION -> DefaultConnection (Neon) -> LocalConnection (Localhost)
var connectionString = Environment.GetEnvironmentVariable("DATABASE_URL")
    ?? Environment.GetEnvironmentVariable("DB_CONNECTION")
    ?? builder.Configuration.GetConnectionString("DefaultConnection")
    ?? builder.Configuration.GetConnectionString("LocalConnection");

builder.Services.AddDbContext<ApplicationDbContext>(options =>
    options.UseNpgsql(connectionString));

// Configure JWT Authentication
var jwtKey = SecurityHelper.GetJwtSigningKey(builder.Configuration, builder.Environment.IsProduction());
builder.Services.AddAuthentication(options =>
{
    options.DefaultAuthenticateScheme = JwtBearerDefaults.AuthenticationScheme;
    options.DefaultChallengeScheme = JwtBearerDefaults.AuthenticationScheme;
})
.AddJwtBearer(options =>
{
    options.TokenValidationParameters = new TokenValidationParameters
    {
        ValidateIssuer = true,
        ValidateAudience = true,
        ValidateLifetime = true,
        ValidateIssuerSigningKey = true,
        ValidIssuer = builder.Configuration["Jwt:Issuer"],
        ValidAudience = builder.Configuration["Jwt:Audience"],
        IssuerSigningKey = new SymmetricSecurityKey(Encoding.UTF8.GetBytes(jwtKey))
    };
});

builder.Services.AddHostedService<DailySchedulerService>();

builder.Services.AddScoped<ITripService, TripService>();
builder.Services.AddScoped<IDocumentService, LocalDocumentService>();
builder.Services.AddScoped<INotificationService, NotificationService>();
builder.Services.AddScoped<IWhatsAppService, WhatsAppService>();
builder.Services.AddHttpClient();
builder.Services.AddScoped<DotmoveLocationProvider>();
builder.Services.AddScoped<MobileGpsLocationProvider>();
builder.Services.AddScoped<ILocationService, LocationService>();
builder.Services.AddScoped<IRazorpayService, RazorpayService>();

builder.Services.AddCors(options =>
{
    var allowedOriginsRaw = Environment.GetEnvironmentVariable("ALLOWED_ORIGINS")
        ?? builder.Configuration["AppSettings:AllowedOrigins"];

    options.AddPolicy("AllowAll", policy =>
    {
        if (!string.IsNullOrWhiteSpace(allowedOriginsRaw))
        {
            var origins = allowedOriginsRaw
                .Split(',', StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries);
            policy.WithOrigins(origins).AllowAnyMethod().AllowAnyHeader();
        }
        else
        {
            policy.AllowAnyOrigin().AllowAnyMethod().AllowAnyHeader();
        }
    });
});

// Learn more about configuring Swagger/OpenAPI at https://aka.ms/aspnetcore/swashbuckle
builder.Services.AddEndpointsApiExplorer();
builder.Services.AddSwaggerGen();
builder.Services.AddControllers().AddJsonOptions(options =>
{
    options.JsonSerializerOptions.ReferenceHandler = System.Text.Json.Serialization.ReferenceHandler.IgnoreCycles;
});

var app = builder.Build();

// Ensure DB schema permits NULL for VendorId, VehicleId, DriverId on Trips table (for Own Fleet)
using (var scope = app.Services.CreateScope())
{
    try
    {
        var db = scope.ServiceProvider.GetRequiredService<ApplicationDbContext>();
        db.Database.ExecuteSqlRaw("ALTER TABLE \"Trips\" ALTER COLUMN \"VendorId\" DROP NOT NULL;");
        db.Database.ExecuteSqlRaw("ALTER TABLE \"Trips\" ALTER COLUMN \"VehicleId\" DROP NOT NULL;");
        db.Database.ExecuteSqlRaw("ALTER TABLE \"Trips\" ALTER COLUMN \"DriverId\" DROP NOT NULL;");
        db.Database.ExecuteSqlRaw("ALTER TABLE \"VendorQuotations\" ADD COLUMN IF NOT EXISTS \"ServiceScope\" text;");
        db.Database.ExecuteSqlRaw("ALTER TABLE \"Trips\" ADD COLUMN IF NOT EXISTS \"ServiceScope\" text;");
        db.Database.ExecuteSqlRaw("ALTER TABLE \"Trips\" ADD COLUMN IF NOT EXISTS \"CostBreakdownJson\" text;");
        db.Database.ExecuteSqlRaw("ALTER TABLE \"SalesQuotations\" ADD COLUMN IF NOT EXISTS \"LegType\" text;");
        db.Database.ExecuteSqlRaw("ALTER TABLE \"SalesQuotations\" ADD COLUMN IF NOT EXISTS \"TripId\" integer;");
        db.Database.ExecuteSqlRaw("ALTER TABLE \"SalesQuotations\" ADD COLUMN IF NOT EXISTS \"CostBreakdownJson\" text;");
        db.Database.ExecuteSqlRaw("ALTER TABLE \"SalesQuotations\" ADD COLUMN IF NOT EXISTS \"MagicLinkToken\" text;");
        db.Database.ExecuteSqlRaw("UPDATE \"SalesQuotations\" SET \"MagicLinkToken\" = gen_random_uuid()::text WHERE \"MagicLinkToken\" IS NULL;");
        db.Database.ExecuteSqlRaw("ALTER TABLE \"WhatsAppLogs\" ADD COLUMN IF NOT EXISTS \"Message\" text;");
        db.Database.ExecuteSqlRaw("ALTER TABLE \"WhatsAppLogs\" ADD COLUMN IF NOT EXISTS \"RecipientName\" text;");
        db.Database.ExecuteSqlRaw("ALTER TABLE \"WhatsAppLogs\" ADD COLUMN IF NOT EXISTS \"ExternalMessageId\" text;");

        // Fix column types for TripLocations (CreatedBy and UpdatedBy must be integer to match BaseEntity)
        try
        {
            db.Database.ExecuteSqlRaw(@"
                DO $$
                BEGIN
                    BEGIN
                        ALTER TABLE ""TripLocations"" ALTER COLUMN ""CreatedBy"" TYPE integer USING (NULLIF(""CreatedBy"", '')::integer);
                    EXCEPTION WHEN OTHERS THEN 
                    END;
                    BEGIN
                        ALTER TABLE ""TripLocations"" ALTER COLUMN ""UpdatedBy"" TYPE integer USING (NULLIF(""UpdatedBy"", '')::integer);
                    EXCEPTION WHEN OTHERS THEN 
                    END;
                END $$;
            ");
        }
        catch (Exception ex)
        {
            Console.WriteLine($"[Migration Notice] {ex.Message}");
        }

        // Tracking & Telecom LBS / Mobile GPS schema
        db.Database.ExecuteSqlRaw("ALTER TABLE \"Drivers\" ADD COLUMN IF NOT EXISTS \"TrackingType\" text DEFAULT 'MOBILE_GPS';");
        db.Database.ExecuteSqlRaw("ALTER TABLE \"Drivers\" ADD COLUMN IF NOT EXISTS \"TrackingProvider\" text DEFAULT 'MOBILE';");
        db.Database.ExecuteSqlRaw("ALTER TABLE \"Drivers\" ADD COLUMN IF NOT EXISTS \"ConsentStatus\" text DEFAULT 'Pending';");
        db.Database.ExecuteSqlRaw("ALTER TABLE \"Drivers\" ADD COLUMN IF NOT EXISTS \"SimConsentRef\" text;");
        db.Database.ExecuteSqlRaw(@"
            CREATE TABLE IF NOT EXISTS ""TripLocations"" (
                ""Id"" SERIAL PRIMARY KEY,
                ""TripId"" integer NOT NULL,
                ""VehicleId"" integer,
                ""DriverId"" integer,
                ""Latitude"" double precision NOT NULL,
                ""Longitude"" double precision NOT NULL,
                ""Accuracy"" double precision,
                ""Speed"" double precision,
                ""Heading"" double precision,
                ""Source"" text NOT NULL DEFAULT 'MOBILE_GPS',
                ""Provider"" text NOT NULL DEFAULT 'MOBILE',
                ""DeviceId"" text,
                ""Msisdn"" text,
                ""Status"" text DEFAULT 'Active',
                ""Address"" text,
                ""RawPayloadJson"" text,
                ""RecordedAt"" timestamp with time zone NOT NULL DEFAULT NOW(),
                ""ReceivedAt"" timestamp with time zone NOT NULL DEFAULT NOW(),
                ""TenantId"" integer NOT NULL DEFAULT 1,
                ""CompanyId"" integer NOT NULL DEFAULT 1,
                ""CreatedAt"" timestamp with time zone NOT NULL DEFAULT NOW(),
                ""UpdatedAt"" timestamp with time zone,
                ""CreatedBy"" integer,
                ""UpdatedBy"" integer
            );
            ALTER TABLE ""TripLocations"" ADD COLUMN IF NOT EXISTS ""Status"" text DEFAULT 'Active';
            ALTER TABLE ""TripLocations"" ADD COLUMN IF NOT EXISTS ""Provider"" text DEFAULT 'MOBILE';
            ALTER TABLE ""TripLocations"" ADD COLUMN IF NOT EXISTS ""DeviceId"" text;
            ALTER TABLE ""TripLocations"" ADD COLUMN IF NOT EXISTS ""Msisdn"" text;
            ALTER TABLE ""TripLocations"" ADD COLUMN IF NOT EXISTS ""ReceivedAt"" timestamp with time zone DEFAULT NOW();

            CREATE TABLE IF NOT EXISTS ""VehicleCurrentLocations"" (
                ""Id"" SERIAL PRIMARY KEY,
                ""VehicleId"" integer NOT NULL,
                ""DriverId"" integer,
                ""TripId"" integer,
                ""Latitude"" double precision NOT NULL,
                ""Longitude"" double precision NOT NULL,
                ""Accuracy"" double precision,
                ""Speed"" double precision,
                ""Heading"" double precision,
                ""TrackingType"" text NOT NULL DEFAULT 'MOBILE_GPS',
                ""TrackingProvider"" text NOT NULL DEFAULT 'MOBILE',
                ""TrackingStatus"" text NOT NULL DEFAULT 'LIVE',
                ""Address"" text,
                ""DeviceId"" text,
                ""Msisdn"" text,
                ""RecordedAt"" timestamp with time zone NOT NULL DEFAULT NOW(),
                ""ReceivedAt"" timestamp with time zone NOT NULL DEFAULT NOW(),
                ""LastLocationAt"" timestamp with time zone NOT NULL DEFAULT NOW(),
                ""Status"" text DEFAULT 'Active',
                ""TenantId"" integer NOT NULL DEFAULT 1,
                ""CompanyId"" integer NOT NULL DEFAULT 1,
                ""CreatedAt"" timestamp with time zone NOT NULL DEFAULT NOW(),
                ""UpdatedAt"" timestamp with time zone,
                ""CreatedBy"" integer,
                ""UpdatedBy"" integer
            );
            CREATE INDEX IF NOT EXISTS ""IX_VehicleCurrentLocations_VehicleId"" ON ""VehicleCurrentLocations"" (""VehicleId"");

            ALTER TABLE ""Subscriptions"" ADD COLUMN IF NOT EXISTS ""RazorpayOrderId"" text;
            ALTER TABLE ""Subscriptions"" ADD COLUMN IF NOT EXISTS ""RazorpayPaymentId"" text;
            ALTER TABLE ""Subscriptions"" ADD COLUMN IF NOT EXISTS ""PaidAmount"" numeric(18,2);

            ALTER TABLE ""Invoices"" ADD COLUMN IF NOT EXISTS ""PaymentMethod"" text;
            ALTER TABLE ""Invoices"" ADD COLUMN IF NOT EXISTS ""PaymentReference"" text;
            ALTER TABLE ""Invoices"" ADD COLUMN IF NOT EXISTS ""PaidAt"" timestamp with time zone;

            CREATE TABLE IF NOT EXISTS ""RazorpayTransactions"" (
                ""Id"" SERIAL PRIMARY KEY,
                ""Purpose"" text NOT NULL,
                ""ReferenceId"" integer NOT NULL,
                ""RazorpayOrderId"" text NOT NULL,
                ""RazorpayPaymentId"" text,
                ""RazorpaySignature"" text,
                ""AmountPaise"" bigint NOT NULL,
                ""Currency"" text NOT NULL DEFAULT 'INR',
                ""Receipt"" text,
                ""VerifiedAt"" timestamp with time zone,
                ""Status"" text NOT NULL DEFAULT 'Created',
                ""TenantId"" integer NOT NULL DEFAULT 1,
                ""CompanyId"" integer NOT NULL DEFAULT 1,
                ""CreatedAt"" timestamp with time zone NOT NULL DEFAULT NOW(),
                ""UpdatedAt"" timestamp with time zone,
                ""CreatedBy"" integer,
                ""UpdatedBy"" integer
            );
            CREATE INDEX IF NOT EXISTS ""IX_RazorpayTransactions_OrderId"" ON ""RazorpayTransactions"" (""RazorpayOrderId"");

            -- Clean up duplicate rows in VehicleCurrentLocations keeping only the latest location per vehicle
            DELETE FROM ""VehicleCurrentLocations""
            WHERE ""Id"" NOT IN (
                SELECT DISTINCT ON (""VehicleId"") ""Id""
                FROM ""VehicleCurrentLocations""
                ORDER BY ""VehicleId"", ""LastLocationAt"" DESC, ""Id"" DESC
            );

            CREATE UNIQUE INDEX IF NOT EXISTS ""UX_VehicleCurrentLocations_VehicleId"" ON ""VehicleCurrentLocations"" (""VehicleId"");

            ALTER TABLE ""Branches"" ADD COLUMN IF NOT EXISTS ""Code"" text;
            ALTER TABLE ""Branches"" ADD COLUMN IF NOT EXISTS ""Address"" text;
            ALTER TABLE ""Branches"" ADD COLUMN IF NOT EXISTS ""Phone"" text;
            ALTER TABLE ""Branches"" ADD COLUMN IF NOT EXISTS ""GstNumber"" text;
            ALTER TABLE ""Branches"" ADD COLUMN IF NOT EXISTS ""IsHeadOffice"" boolean DEFAULT false;

            -- E-Way Bill & GST E-Invoice Compliance Schema
            ALTER TABLE ""Trips"" ADD COLUMN IF NOT EXISTS ""EwayBillGeneratedAt"" timestamp with time zone;
            ALTER TABLE ""Trips"" ADD COLUMN IF NOT EXISTS ""EwayBillValidUntil"" timestamp with time zone;
            ALTER TABLE ""Trips"" ADD COLUMN IF NOT EXISTS ""EwayBillConsignmentValue"" numeric;
            ALTER TABLE ""Trips"" ADD COLUMN IF NOT EXISTS ""EwayBillDocumentNo"" text;
            ALTER TABLE ""Trips"" ADD COLUMN IF NOT EXISTS ""EwayBillIrn"" text;
            ALTER TABLE ""Trips"" ADD COLUMN IF NOT EXISTS ""EwayBillDistanceKm"" integer;
            ALTER TABLE ""Trips"" ADD COLUMN IF NOT EXISTS ""EwayBillPartBStatus"" text;
            ALTER TABLE ""Trips"" ADD COLUMN IF NOT EXISTS ""EwayBillPartBUpdatedAt"" timestamp with time zone;
            ALTER TABLE ""Trips"" ADD COLUMN IF NOT EXISTS ""EwayBillVehicleHistoryJson"" text;
            ALTER TABLE ""Trips"" ADD COLUMN IF NOT EXISTS ""EwayBillPdfUrl"" text;
            ALTER TABLE ""Trips"" ADD COLUMN IF NOT EXISTS ""IsBreakdown"" boolean DEFAULT false;
            ALTER TABLE ""Trips"" ADD COLUMN IF NOT EXISTS ""BreakdownLocation"" text;
            ALTER TABLE ""Trips"" ADD COLUMN IF NOT EXISTS ""BreakdownReason"" text;
            ALTER TABLE ""Trips"" ADD COLUMN IF NOT EXISTS ""BreakdownAt"" timestamp with time zone;
            ALTER TABLE ""Trips"" ADD COLUMN IF NOT EXISTS ""BreakdownOdometerKm"" numeric;
            ALTER TABLE ""Trips"" ADD COLUMN IF NOT EXISTS ""PreviousVehicleNumber"" text;
            ALTER TABLE ""Trips"" ADD COLUMN IF NOT EXISTS ""TransshipmentCharges"" numeric;

            ALTER TABLE ""Invoices"" ADD COLUMN IF NOT EXISTS ""IrnNumber"" text;
            ALTER TABLE ""Invoices"" ADD COLUMN IF NOT EXISTS ""AckNumber"" text;
            ALTER TABLE ""Invoices"" ADD COLUMN IF NOT EXISTS ""AckDate"" timestamp with time zone;
            ALTER TABLE ""Invoices"" ADD COLUMN IF NOT EXISTS ""EInvoiceStatus"" text;
            ALTER TABLE ""Notifications"" ADD COLUMN IF NOT EXISTS ""Type"" text;
            ALTER TABLE ""Notifications"" ADD COLUMN IF NOT EXISTS ""EntityId"" integer;
        ");
        db.Database.ExecuteSqlRaw(@"
            UPDATE ""Trips"" t
            SET ""ServiceScope"" = COALESCE(vq.""ServiceScope"", 'EntireRoute')
            FROM ""SalesQuotations"" sq
            JOIN ""VendorQuotations"" vq ON sq.""WinningVendorQuotationId"" = vq.""Id""
            WHERE t.""IndentId"" = sq.""IndentId"" AND t.""ServiceScope"" IS NULL;

            UPDATE ""Trips"" t
            SET ""LegType"" = 'InboundLeg1'
            WHERE t.""ServiceScope"" = 'SourceToHub' AND t.""LegType"" != 'OutboundLeg2';

            UPDATE ""Trips"" t
            SET ""LegType"" = 'EntireRoute'
            WHERE t.""ServiceScope"" = 'EntireRoute' AND t.""LegType"" != 'OutboundLeg2' AND EXISTS (SELECT 1 FROM ""Indents"" i WHERE i.""Id"" = t.""IndentId"" AND i.""WarehouseLocation"" IS NOT NULL AND i.""WarehouseLocation"" != '');

            UPDATE ""Trips""
            SET ""Status"" = 'Pending Assignment'
            WHERE (""VehicleId"" IS NULL OR ""DriverId"" IS NULL) AND ""Status"" = 'Assigned';

            UPDATE ""SalesQuotations"" sq
            SET ""LegType"" = CASE 
                WHEN vq.""ServiceScope"" = 'SourceToHub' THEN 'InboundLeg1'
                WHEN vq.""ServiceScope"" = 'EntireRoute' THEN 'EntireRoute'
                ELSE 'Direct'
            END
            FROM ""VendorQuotations"" vq
            WHERE sq.""WinningVendorQuotationId"" = vq.""Id"" AND sq.""LegType"" IS NULL;

            UPDATE ""Trips"" t
            SET ""CustomerRate"" = sq.""SellingPrice""
            FROM ""SalesQuotations"" sq
            WHERE t.""IndentId"" = sq.""IndentId"" 
              AND (sq.""Status"" = 'Approved' OR sq.""Status"" = 'PO_Received')
              AND sq.""SellingPrice"" > 0
              AND (t.""LegType"" = 'InboundLeg1' OR t.""LegType"" = 'EntireRoute' OR t.""LegType"" = 'Direct');

            UPDATE ""Indents"" i
            SET ""CustomerRate"" = sq.""SellingPrice""
            FROM ""SalesQuotations"" sq
            WHERE i.""Id"" = sq.""IndentId"" 
              AND (sq.""Status"" = 'Approved' OR sq.""Status"" = 'PO_Received')
              AND sq.""SellingPrice"" > 0;

            -- Backfill legacy / Tenant Admin indents & trips with NULL BranchId to their company's Head Office (HO)
            UPDATE ""Indents"" i
            SET ""BranchId"" = (
                SELECT b.""Id"" FROM ""Branches"" b
                WHERE b.""CompanyId"" = i.""CompanyId"" AND b.""IsHeadOffice"" = true
                ORDER BY b.""Id"" ASC
                LIMIT 1
            )
            WHERE i.""BranchId"" IS NULL;

            UPDATE ""Trips"" t
            SET ""BranchId"" = COALESCE(
                (SELECT i.""BranchId"" FROM ""Indents"" i WHERE i.""Id"" = t.""IndentId""),
                (SELECT b.""Id"" FROM ""Branches"" b WHERE b.""CompanyId"" = t.""CompanyId"" AND b.""IsHeadOffice"" = true ORDER BY b.""Id"" ASC LIMIT 1)
            )
            WHERE t.""BranchId"" IS NULL;
        ");
    }
    catch (Exception ex)
    {
        Console.WriteLine("DB Migration Notice: " + ex.Message);
    }
}

// Configure the HTTP request pipeline.
if (app.Environment.IsDevelopment() || string.Equals(Environment.GetEnvironmentVariable("ENABLE_SWAGGER"), "true", StringComparison.OrdinalIgnoreCase))
{
    app.UseSwagger();
    app.UseSwaggerUI();
}

if (app.Environment.IsDevelopment())
{
    app.UseHttpsRedirection();
}
app.UseStaticFiles();

app.UseCors("AllowAll");

app.UseAuthentication();
app.UseAuthorization();

app.MapControllers();

app.MapGet("/api/health", () => Results.Ok(new { status = "healthy", timestamp = DateTime.UtcNow }));
app.MapGet("/health", () => Results.Ok(new { status = "healthy", timestamp = DateTime.UtcNow }));

if (app.Environment.IsDevelopment())
{
    app.MapGet("/api/debug/system-state", async (ApplicationDbContext db) =>
    {
        var users = await db.Users.IgnoreQueryFilters().Select(u => new { u.Id, u.Name, u.Email, u.Role, u.BranchId, BranchName = u.Branch != null ? u.Branch.Name : null }).ToListAsync();
        var branches = await db.Branches.IgnoreQueryFilters().Select(b => new { b.Id, b.Name, b.Code, b.Location, b.TenantId, b.CompanyId }).ToListAsync();
        var trips = await db.Trips.IgnoreQueryFilters().Select(t => new { t.Id, t.VehicleId, t.Status, t.BranchId, IndentBranchId = t.Indent != null ? t.Indent.BranchId : (int?)null }).ToListAsync();
        return Results.Ok(new { users, branches, trips });
    });
}

app.MapGet("/", () => "LogiPulse TMS API is running successfully! Navigate to /swagger to view the API documentation.");

var summaries = new[]
{
    "Freezing", "Bracing", "Chilly", "Cool", "Mild", "Warm", "Balmy", "Hot", "Sweltering", "Scorching"
};

app.MapGet("/weatherforecast", () =>
{
    var forecast =  Enumerable.Range(1, 5).Select(index =>
        new WeatherForecast
        (
            DateOnly.FromDateTime(DateTime.Now.AddDays(index)),
            Random.Shared.Next(-20, 55),
            summaries[Random.Shared.Next(summaries.Length)]
        ))
        .ToArray();
    return forecast;
})
.WithName("GetWeatherForecast");

app.Run();

record WeatherForecast(DateOnly Date, int TemperatureC, string? Summary)
{
    public int TemperatureF => 32 + (int)(TemperatureC / 0.5556);
}
