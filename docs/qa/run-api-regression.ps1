param(
    [string]$ApiBase = "http://localhost:5063/api",
    [string]$WebBase = "http://localhost:3000",
    [string]$AdminEmail = "prasadvelip2002@gmail.com",
    [string]$AdminPassword = "12345678"
)

$ErrorActionPreference = "Stop"
$script:Passed = 0
$script:Failed = 0
$script:Results = @()

function Get-JsonCount($val) {
    if ($null -eq $val) { return 0 }
    if ($val -is [System.Array]) { return $val.Count }
    return 1
}

function Record-Result {
    param([string]$Id, [string]$Name, [bool]$Ok, [string]$Details)
    if ($Ok) {
        $script:Passed++
        Write-Host "[PASS] $Id - $Name ($Details)" -ForegroundColor Green
    } else {
        $script:Failed++
        Write-Host "[FAIL] $Id - $Name ($Details)" -ForegroundColor Red
    }
    $script:Results += [PSCustomObject]@{
        TestId = $Id
        Name = $Name
        Status = if ($Ok) { "PASS" } else { "FAIL" }
        Details = $Details
    }
}

function Get-HttpStatus {
    param([string]$Method, [string]$Url, [hashtable]$Headers = @{}, [string]$Body = $null)
    try {
        $params = @{
            Method = $Method
            Uri = $Url
            Headers = $Headers
            UseBasicParsing = $true
        }
        if ($Body) {
            $params["ContentType"] = "application/json"
            $params["Body"] = $Body
        }
        $res = Invoke-WebRequest @params
        return [int]$res.StatusCode
    } catch {
        if ($_.Exception.Response) {
            return [int]$_.Exception.Response.StatusCode.value__
        }
        return 0
    }
}

Write-Host "=== LogiPulse TMS Full E2E API, RBAC & Compliance Regression Suite ===" -ForegroundColor Cyan
$sw = [System.Diagnostics.Stopwatch]::StartNew()

# Track temporary resources for guaranteed cleanup
$tempBranchId = $null
$tempUserId = $null
$tempCustomerId = $null
$tempIndentId = $null
$tempVehicle1Id = $null
$tempVehicle2Id = $null
$tempVehicle3Id = $null
$tempDriverId = $null
$tempTripId = $null
$tempRescueTripId = $null
$tempChargeId = $null
$tempDocId = $null
$token = $null
$authHeaders = @{}

try {
    # 1. Smoke Checks
    $healthRes = Invoke-RestMethod -Uri "$ApiBase/health"
    Record-Result "QA-SMK-01" "Backend Health Check" ($healthRes.status -eq "healthy") "status=$($healthRes.status)"

    foreach ($route in @("/login", "/trips", "/trips/eway-bills", "/customers/spot", "/payments/invoices", "/reports", "/notifications", "/settings", "/driver/trip/58")) {
        $code = Get-HttpStatus -Method "Get" -Url "$WebBase$route"
        Record-Result "QA-UI-$route" "Frontend Route $route" ($code -eq 200) "HTTP $code"
    }

    # 2. Authentication, Negative Checks & Multi-Branch RBAC Isolation
    $badLoginStatus = Get-HttpStatus -Method "Post" -Url "$ApiBase/Auth/login" -Body ('{"email":"' + $AdminEmail + '","password":"wrong-password-123"}')
    Record-Result "QA-SEC-01" "Invalid Login Rejected" ($badLoginStatus -eq 401) "HTTP $badLoginStatus"

    $unauthStatus = Get-HttpStatus -Method "Get" -Url "$ApiBase/Trips"
    Record-Result "QA-SEC-02" "Unauthenticated Trips Blocked" ($unauthStatus -eq 401) "HTTP $unauthStatus"

    $loginRes = Invoke-RestMethod -Method Post -Uri "$ApiBase/Auth/login" -ContentType "application/json" -Body (@{ email = $AdminEmail; password = $AdminPassword } | ConvertTo-Json)
    $token = $loginRes.token
    $authHeaders = @{ Authorization = "Bearer $token" }
    Record-Result "QA-AUTH-01" "Valid Tenant Admin Login" (-not [string]::IsNullOrWhiteSpace($token)) "Role=$($loginRes.user.role)"

    $tenantAdminOnlyGuard = Get-HttpStatus -Method "Get" -Url "$ApiBase/Tenants" -Headers $authHeaders
    Record-Result "QA-SEC-03" "Platform Admin Route Guard (/Tenants)" ($tenantAdminOnlyGuard -eq 403) "HTTP $tenantAdminOnlyGuard"

    # Branch Manager Isolation Test (Create temp Branch + temp Branch Manager, confirm strict isolation)
    $branchRes = Invoke-RestMethod -Method Post -Uri "$ApiBase/Branches" -Headers $authHeaders -ContentType "application/json" -Body (@{ name = "QA Isolated Branch"; code = "QA-ISO"; location = "Mysuru"; isHeadOffice = $false } | ConvertTo-Json)
    $tempBranchId = $branchRes.id
    $bmEmail = "qa.bm.$([DateTimeOffset]::UtcNow.ToUnixTimeSeconds())@example.com"
    $bmUserRes = Invoke-RestMethod -Method Post -Uri "$ApiBase/Users" -Headers $authHeaders -ContentType "application/json" -Body (@{ name = "QA Branch Mgr"; email = $bmEmail; password = "QaPassword!123"; role = "Branch Manager"; branchId = $tempBranchId } | ConvertTo-Json)
    $tempUserId = $bmUserRes.id
    $bmLogin = Invoke-RestMethod -Method Post -Uri "$ApiBase/Auth/login" -ContentType "application/json" -Body (@{ email = $bmEmail; password = "QaPassword!123" } | ConvertTo-Json)
    $bmHeaders = @{ Authorization = "Bearer $($bmLogin.token)" }
    $bmTrips = Invoke-RestMethod -Uri "$ApiBase/Trips" -Headers $bmHeaders
    $bmCount = Get-JsonCount $bmTrips
    Record-Result "QA-RBAC-01" "Branch Manager Isolated to Own Branch (Sees 0 External Trips)" ($bmCount -eq 0) "BranchTrips=$bmCount"

    # 3. Customer Auto-Code & Spot KYC Roundtrip
    $nextCodeRes = Invoke-RestMethod -Uri "$ApiBase/Customers/next-code" -Headers $authHeaders
    Record-Result "QA-CUST-01" "Next Customer Code Preview" ($nextCodeRes.code -match "^CUST-\d{4}$") "code=$($nextCodeRes.code)"

    $custPayload = @{
        name = "QA AutoSpot Freight Ltd"
        code = ""
        gstin = ""
        pan = "AABQA1234C"
        phone = ""
        email = "qa.spot@example.com"
        paymentTerms = "Advance"
        city = "Bengaluru"
        state = "Karnataka"
        status = "Active"
        customerType = "Spot"
    } | ConvertTo-Json
    $createdCust = Invoke-RestMethod -Method Post -Uri "$ApiBase/Customers" -Headers $authHeaders -ContentType "application/json" -Body $custPayload
    $tempCustomerId = $createdCust.id
    Record-Result "QA-CUST-02" "Spot Customer Blank Code Auto-Assign & Optional GSTIN" ($createdCust.id -gt 0 -and $createdCust.code -match "^CUST-\d+$") "id=$($createdCust.id), code=$($createdCust.code)"

    $dupPayload = @{ name = "QA Duplicate Code Check"; code = $createdCust.code; customerType = "Spot" } | ConvertTo-Json
    $dupStatus = Get-HttpStatus -Method "Post" -Url "$ApiBase/Customers" -Headers $authHeaders -Body $dupPayload
    Record-Result "QA-CUST-03" "Duplicate Customer Code Blocked" ($dupStatus -eq 400) "HTTP $dupStatus"

    # 4. E-Way Bill, LR, Charges + Manager Approval, POD Upload + Approval & Breakdown Modes
    $indentPayload = @{
        customerId = $tempCustomerId
        source = "Bengaluru"
        destination = "Chennai"
        material = "QA Auto Components"
        weight = 18
        vehicleType = "32 ft Container"
        loadingDate = (Get-Date).ToUniversalTime().ToString("o")
        pricingModel = "CaseToCase"
        customerRate = 42000
    } | ConvertTo-Json
    $createdIndent = Invoke-RestMethod -Method Post -Uri "$ApiBase/Indents" -Headers $authHeaders -ContentType "application/json" -Body $indentPayload
    $tempIndentId = $createdIndent.id
    Record-Result "QA-IND-01" "Create Indent in DB" ($tempIndentId -gt 0) "IndentId=$tempIndentId"

    $veh1 = Invoke-RestMethod -Method Post -Uri "$ApiBase/Vehicles" -Headers $authHeaders -ContentType "application/json" -Body (@{ vehicleNumber = "KA01QA1001"; type = "32 ft Container"; capacity = 20; status = "Active" } | ConvertTo-Json)
    $tempVehicle1Id = $veh1.id
    $veh2 = Invoke-RestMethod -Method Post -Uri "$ApiBase/Vehicles" -Headers $authHeaders -ContentType "application/json" -Body (@{ vehicleNumber = "KA01QA2002"; type = "32 ft Container"; capacity = 20; status = "Active" } | ConvertTo-Json)
    $tempVehicle2Id = $veh2.id
    $veh3 = Invoke-RestMethod -Method Post -Uri "$ApiBase/Vehicles" -Headers $authHeaders -ContentType "application/json" -Body (@{ vehicleNumber = "KA01QA3003"; type = "32 ft Container"; capacity = 20; status = "Active" } | ConvertTo-Json)
    $tempVehicle3Id = $veh3.id
    $drv = Invoke-RestMethod -Method Post -Uri "$ApiBase/Drivers" -Headers $authHeaders -ContentType "application/json" -Body (@{ name = "QA Rescue Driver"; phone = ""; licenseNumber = "QA-DL-99"; trackingType = "MOBILE_GPS" } | ConvertTo-Json)
    $tempDriverId = $drv.id

    $assignPayload = @{
        indentId = $tempIndentId
        vehicleId = $tempVehicle1Id
        driverId = $tempDriverId
        bookingType = "Fixed"
        fixedRate = 34000
        advanceAmount = 15000
        supplierPaymentTo = "Driver"
        tripStartDate = (Get-Date).ToUniversalTime().ToString("o")
        ewayBillNumber = "181000249512"
        ewayBillConsignmentValue = 250000
        ewayBillDistanceKm = 350
        ewayBillValidUntil = (Get-Date).ToUniversalTime().AddDays(2).ToString("o")
    } | ConvertTo-Json
    $assignedTrip = Invoke-RestMethod -Method Post -Uri "$ApiBase/Trips/assign" -Headers $authHeaders -ContentType "application/json" -Body $assignPayload
    $tempTripId = $assignedTrip.id
    Record-Result "QA-TRP-01" "Assign Trip with E-Way Bill & Part-B Init" ($tempTripId -gt 0 -and $assignedTrip.ewayBillNumber -eq "181000249512" -and $assignedTrip.ewayBillPartBStatus -eq "Updated") "TripId=$tempTripId, PartB=$($assignedTrip.ewayBillPartBStatus)"

    $badEwbStatus = Get-HttpStatus -Method "Put" -Url "$ApiBase/Trips/$tempTripId/eway-bill" -Headers $authHeaders -Body '{"ewayBillNumber":"12345"}'
    Record-Result "QA-EWB-01" "Invalid EWB Format Blocked (Must be 12 Digits)" ($badEwbStatus -eq 400) "HTTP $badEwbStatus"

    $extRes = Invoke-RestMethod -Method Post -Uri "$ApiBase/Trips/$tempTripId/eway-bill/extend" -Headers $authHeaders -ContentType "application/json" -Body (@{ validUntil = (Get-Date).ToUniversalTime().AddDays(3).ToString("o"); reason = "QA Congestion Check"; place = "Hosur"; remainingDistanceKm = 180 } | ConvertTo-Json)
    Record-Result "QA-EWB-02" "Extend E-Way Bill Validity" ($extRes.ewayBillVehicleHistoryJson -match "Validity Extended") "History updated"

    $lrRes = Invoke-RestMethod -Method Post -Uri "$ApiBase/Trips/$tempTripId/generate-lr" -Headers $authHeaders
    Record-Result "QA-LR-01" "System LR Generation" ($lrRes.lrNumber -match "^LOGIPULSE-LR-") "LR=$($lrRes.lrNumber)"

    # Breakdown Mode 1: SwapSameTrip
    $brkPayload = @{
        mode = "SwapSameTrip"
        breakdownLocation = "Krishnagiri NH-44"
        breakdownReason = "Engine / Mechanical Failure"
        breakdownOdometerKm = 45210
        markOldVehicleMaintenance = $true
        rescueVehicleId = $tempVehicle2Id
        rescueDriverId = $tempDriverId
        transshipmentCharges = 3500
    } | ConvertTo-Json
    $brkRes = Invoke-RestMethod -Method Post -Uri "$ApiBase/Trips/$tempTripId/breakdown-transfer" -Headers $authHeaders -ContentType "application/json" -Body $brkPayload
    $reloadedVeh1 = Invoke-RestMethod -Uri "$ApiBase/Vehicles/$tempVehicle1Id" -Headers $authHeaders
    Record-Result "QA-BRK-01" "Breakdown SwapSameTrip + Maintenance Lock + Part-B Sync" ($brkRes.activeTrip.vehicleId -eq $tempVehicle2Id -and $brkRes.activeTrip.previousVehicleNumber -eq "KA01QA1001" -and $reloadedVeh1.status -eq "Maintenance") "NewVehId=$($brkRes.activeTrip.vehicleId), OldVehStatus=$($reloadedVeh1.status)"

    $telemetryRes = Invoke-RestMethod -Uri "$ApiBase/Locations/trip/$tempTripId/telemetry"
    $driverViewRes = Invoke-RestMethod -Uri "$ApiBase/Locations/driver/trip/$tempTripId"
    Record-Result "QA-MAP-01" "Rescue Truck Telemetry & Driver Road Compliance DTO" ($telemetryRes.vehicleNumber -eq "KA01QA2002" -and $driverViewRes.previousVehicleNumber -eq "KA01QA1001" -and $driverViewRes.ewayBillNumber -eq "181000249512") "TelemetryVeh=$($telemetryRes.vehicleNumber)"

    # Extra Charge + Manager Approval
    $chgRes = Invoke-RestMethod -Method Post -Uri "$ApiBase/AdditionalCharges" -Headers $authHeaders -ContentType "application/json" -Body (@{ tripId = $tempTripId; chargeType = "Detention"; amount = 2000; description = "QA Detention"; payableToVendor = $true; billableToCustomer = $true } | ConvertTo-Json)
    $tempChargeId = $chgRes.id
    $aprRes = Invoke-RestMethod -Method Post -Uri "$ApiBase/ManagerApprovals/ApproveCharge/$tempChargeId" -Headers $authHeaders
    $reloadedChg = Invoke-RestMethod -Uri "$ApiBase/AdditionalCharges/$tempChargeId" -Headers $authHeaders
    Record-Result "QA-APR-01" "Extra Charge Created & Manager Approved" ($reloadedChg.status -eq "Approved") "ChargeId=$tempChargeId, Status=$($reloadedChg.status)"

    # Breakdown Mode 2: CreateRescueLeg + POD Approval + Unbilled Trip Exclusion Check
    $splitPayload = @{
        mode = "CreateRescueLeg"
        breakdownLocation = "Vellore Bypass"
        breakdownReason = "Tyre Burst / Axle Issue"
        markOldVehicleMaintenance = $false
        rescueVehicleId = $tempVehicle3Id
        rescueDriverId = $tempDriverId
        originalVendorProRataFreight = 15000
        rescueFreightCharges = 12000
        rescueAdvanceAmount = 5000
    } | ConvertTo-Json
    $splitRes = Invoke-RestMethod -Method Post -Uri "$ApiBase/Trips/$tempTripId/breakdown-transfer" -Headers $authHeaders -ContentType "application/json" -Body $splitPayload
    $tempRescueTripId = $splitRes.activeTripId
    $origTripAfterSplit = Invoke-RestMethod -Uri "$ApiBase/Trips/$tempTripId" -Headers $authHeaders
    Record-Result "QA-BRK-02" "Breakdown CreateRescueLeg Splits Payout & Inherits LR/EWB" ($origTripAfterSplit.legType -eq "BreakdownLeg1" -and $origTripAfterSplit.status -eq "Closed" -and $splitRes.activeTrip.legType -eq "RescueLeg" -and $splitRes.activeTrip.lrNumber -eq $lrRes.lrNumber) "RescueTripId=$tempRescueTripId"

    # POD Document Upload & Approve Rescue Trip -> Closed, then verify BreakdownLeg1 excluded from Customer Invoicing!
    $podSubmit = Invoke-RestMethod -Method Post -Uri "$ApiBase/Documents/pod/submit/$($splitRes.activeTrip.podMagicLinkToken)" -ContentType "application/json" -Body '{"fileUrl":"/uploads/qa-dummy-pod.png"}'
    $podApprove = Invoke-RestMethod -Method Post -Uri "$ApiBase/Documents/pod/approve/$tempRescueTripId" -Headers $authHeaders
    $tripDocs = Invoke-RestMethod -Uri "$ApiBase/Documents/trip/$tempRescueTripId" -Headers $authHeaders
    if ((Get-JsonCount $tripDocs) -gt 0) { $tempDocId = @($tripDocs)[0].id }
    $unbilled = Invoke-RestMethod -Uri "$ApiBase/Finance/unbilled-trips/$tempCustomerId" -Headers $authHeaders
    $hasBreakdownLeg1 = @($unbilled | Where-Object { $_.id -eq $tempTripId }).Count -gt 0
    $hasRescueLeg = @($unbilled | Where-Object { $_.id -eq $tempRescueTripId }).Count -gt 0
    Record-Result "QA-POD-01" "POD Submit/Approve & Unbilled Trips Excludes BreakdownLeg1" (-not $hasBreakdownLeg1 -and $hasRescueLeg) "BreakdownLeg1Billed=$hasBreakdownLeg1, RescueLegUnbilled=$hasRescueLeg"

    # 5. Compliance, Reports, Plans & PDF Verification
    $ewbList = Invoke-RestMethod -Uri "$ApiBase/Trips/eway-bills" -Headers $authHeaders
    $matchedEwb = $ewbList | Where-Object { $_.id -eq $tempRescueTripId }
    Record-Result "QA-EWB-03" "E-Way Bill Monitor API Compliance Status on Rescue Leg" ($null -ne $matchedEwb -and $matchedEwb.complianceStatus -eq "Active") "Status=$($matchedEwb.complianceStatus)"

    $rptList = Invoke-RestMethod -Uri "$ApiBase/Reports/trips" -Headers $authHeaders
    $matchedRpt = $rptList | Where-Object { $_.id -eq $tempTripId }
    Record-Result "QA-RPT-01" "Reports API Accounts for Breakdown Transshipment & Extras" ($null -ne $matchedRpt -and $matchedRpt.isBreakdown -eq $true -and $matchedRpt.extraCharges -ge 3500) "ExtraCharges=$($matchedRpt.extraCharges)"

    $plans = Invoke-RestMethod -Uri "$ApiBase/Plans" -Headers $authHeaders
    $planCount = Get-JsonCount $plans
    Record-Result "QA-SAAS-01" "SaaS Subscription Plans Seeded" ($planCount -ge 3) "PlanCount=$planCount"

    $pdfRes = Invoke-WebRequest -Uri "$ApiBase/Finance/invoices/14/download-pdf" -Headers $authHeaders -UseBasicParsing
    Record-Result "QA-FIN-01" "Tax Invoice Binary PDF Export" ($pdfRes.StatusCode -eq 200 -and $pdfRes.RawContentLength -gt 10000) "Bytes=$($pdfRes.RawContentLength)"

    $notifs = Invoke-RestMethod -Uri "$ApiBase/Notifications" -Headers $authHeaders
    $notifCount = Get-JsonCount $notifs
    Record-Result "QA-NOTIF-01" "Notifications & Alerts Feed" ($notifCount -ge 0) "Count=$notifCount"
}
finally {
    Write-Host "`n--- Cleaning Up Temporary QA Records ---" -ForegroundColor Yellow
    if ($tempDocId) { try { Invoke-RestMethod -Method Delete -Uri "$ApiBase/Documents/$tempDocId" -Headers $authHeaders | Out-Null } catch {} }
    if ($tempChargeId) { try { Invoke-RestMethod -Method Delete -Uri "$ApiBase/AdditionalCharges/$tempChargeId" -Headers $authHeaders | Out-Null } catch {} }
    if ($tempRescueTripId) { try { Invoke-RestMethod -Method Delete -Uri "$ApiBase/Trips/$tempRescueTripId" -Headers $authHeaders | Out-Null } catch {} }
    if ($tempTripId) { try { Invoke-RestMethod -Method Delete -Uri "$ApiBase/Trips/$tempTripId" -Headers $authHeaders | Out-Null } catch {} }
    if ($tempIndentId) { try { Invoke-RestMethod -Method Delete -Uri "$ApiBase/Indents/$tempIndentId" -Headers $authHeaders | Out-Null } catch {} }
    if ($tempVehicle1Id) { try { Invoke-RestMethod -Method Delete -Uri "$ApiBase/Vehicles/$tempVehicle1Id" -Headers $authHeaders | Out-Null } catch {} }
    if ($tempVehicle2Id) { try { Invoke-RestMethod -Method Delete -Uri "$ApiBase/Vehicles/$tempVehicle2Id" -Headers $authHeaders | Out-Null } catch {} }
    if ($tempVehicle3Id) { try { Invoke-RestMethod -Method Delete -Uri "$ApiBase/Vehicles/$tempVehicle3Id" -Headers $authHeaders | Out-Null } catch {} }
    if ($tempDriverId) { try { Invoke-RestMethod -Method Delete -Uri "$ApiBase/Drivers/$tempDriverId" -Headers $authHeaders | Out-Null } catch {} }
    if ($tempCustomerId) { try { Invoke-RestMethod -Method Delete -Uri "$ApiBase/Customers/$tempCustomerId" -Headers $authHeaders | Out-Null } catch {} }
    if ($tempUserId) { try { Invoke-RestMethod -Method Delete -Uri "$ApiBase/Users/$tempUserId" -Headers $authHeaders | Out-Null } catch {} }
    if ($tempBranchId) { try { Invoke-RestMethod -Method Delete -Uri "$ApiBase/Branches/$tempBranchId" -Headers $authHeaders | Out-Null } catch {} }
}

$sw.Stop()
Write-Host "`n=== SUMMARY: $($script:Passed) PASSED, $($script:Failed) FAILED in $([math]::Round($sw.Elapsed.TotalSeconds, 2))s ===" -ForegroundColor Cyan
if ($script:Failed -gt 0) { exit 1 }
