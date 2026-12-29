param(
    [string]$ApiBase = "http://127.0.0.1:5063/api",
    [string]$AdminEmail = "prasadvelip2002@gmail.com",
    [string]$AdminPassword = "12345678",
    [int]$ConcurrentWorkers = 8,
    [int]$IterationsPerEndpoint = 12
)

$ErrorActionPreference = "Stop"
$script:Passed = 0
$script:Failed = 0

function Record-Result {
    param([string]$Id, [string]$Title, [bool]$Condition, [string]$Detail = "")
    if ($Condition) {
        $script:Passed++
        Write-Host "[PASS] $Id - $Title $(if ($Detail) { "($Detail)" })" -ForegroundColor Green
    } else {
        $script:Failed++
        Write-Host "[FAIL] $Id - $Title $(if ($Detail) { "($Detail)" })" -ForegroundColor Red
    }
}

function Get-HttpStatus {
    param([string]$Method, [string]$Url, [hashtable]$Headers = @{}, [string]$Body = $null)
    try {
        if ($Body) {
            $resp = Invoke-WebRequest -Method $Method -Uri $Url -Headers $Headers -ContentType "application/json" -Body $Body -UseBasicParsing
        } else {
            $resp = Invoke-WebRequest -Method $Method -Uri $Url -Headers $Headers -UseBasicParsing
        }
        return [int]$resp.StatusCode
    }
    catch [System.Net.WebException] {
        if ($_.Exception.Response) {
            return [int]$_.Exception.Response.StatusCode
        }
        return 0
    }
}

Write-Host "=== LogiPulse TMS Extended RBAC, Finance TDS & Concurrent Load Benchmark ===" -ForegroundColor Cyan

$loginRes = Invoke-RestMethod -Method Post -Uri "$ApiBase/Auth/login" -ContentType "application/json" -Body (@{ email = $AdminEmail; password = $AdminPassword } | ConvertTo-Json)
$authHeaders = @{ Authorization = "Bearer $($loginRes.token)" }

$tempDriverUserId = $null
$tempFinUserId = $null
$tempCustomerId = $null
$tempVendorId = $null
$tempVehicleId = $null
$tempDriverId = $null
$tempIndentId = $null
$tempTripId = $null
$tempDocId = $null
$tempPaymentId = $null

try {
    $ts = [DateTimeOffset]::UtcNow.ToUnixTimeSeconds()

    # 1. Create temp master data + Vendor Trip for Driver Rate Redaction & TDS Settlement checks
    $cust = Invoke-RestMethod -Method Post -Uri "$ApiBase/Customers" -Headers $authHeaders -ContentType "application/json" -Body (@{
        name = "QA Finance Spot Customer"; code = ""; gstin = ""; pan = "AABQF1111C"; phone = ""; email = "qa.fin@example.com"; paymentTerms = "Advance"; status = "Active"; customerType = "Spot"
    } | ConvertTo-Json)
    $tempCustomerId = $cust.id

    $vend = Invoke-RestMethod -Method Post -Uri "$ApiBase/Vendors" -Headers $authHeaders -ContentType "application/json" -Body (@{
        name = "QA Transport Vendor"; code = "QAV-$ts"; gstin = ""; pan = "AABQV2222C"; phone = ""; email = "qa.vend@example.com"; status = "Active"
    } | ConvertTo-Json)
    $tempVendorId = $vend.id

    $veh = Invoke-RestMethod -Method Post -Uri "$ApiBase/Vehicles" -Headers $authHeaders -ContentType "application/json" -Body (@{
        vehicleNumber = "KA01QF9999"; type = "32 ft Container"; capacity = 20; vendorId = $tempVendorId; status = "Active"
    } | ConvertTo-Json)
    $tempVehicleId = $veh.id

    $drv = Invoke-RestMethod -Method Post -Uri "$ApiBase/Drivers" -Headers $authHeaders -ContentType "application/json" -Body (@{
        name = "QA Vendor Driver"; phone = ""; licenseNumber = "QA-DL-$ts"; vendorId = $tempVendorId; trackingType = "MOBILE_GPS"
    } | ConvertTo-Json)
    $tempDriverId = $drv.id

    $ind = Invoke-RestMethod -Method Post -Uri "$ApiBase/Indents" -Headers $authHeaders -ContentType "application/json" -Body (@{
        customerId = $tempCustomerId; source = "Pune"; destination = "Hyderabad"; material = "QA Pharma"; weight = 14; vehicleType = "32 ft Container"; loadingDate = (Get-Date).ToUniversalTime().ToString("o"); pricingModel = "CaseToCase"; customerRate = 48000
    } | ConvertTo-Json)
    $tempIndentId = $ind.id

    $trip = Invoke-RestMethod -Method Post -Uri "$ApiBase/Trips/assign" -Headers $authHeaders -ContentType "application/json" -Body (@{
        indentId = $tempIndentId; vendorId = $tempVendorId; vehicleId = $tempVehicleId; driverId = $tempDriverId; bookingType = "Fixed"; fixedRate = 30000; advanceAmount = 10000; supplierPaymentTo = "Vendor"; tripStartDate = (Get-Date).ToUniversalTime().ToString("o")
    } | ConvertTo-Json)
    $tempTripId = $trip.id

    # 2. Multi-Role RBAC: Driver Role Redacts Commercial Rates + Finance Executive Access
    $drvUser = Invoke-RestMethod -Method Post -Uri "$ApiBase/Users" -Headers $authHeaders -ContentType "application/json" -Body (@{
        name = "QA Driver User"; email = "qa.drv.$ts@example.com"; password = "QaPassword!123"; role = "Driver"
    } | ConvertTo-Json)
    $tempDriverUserId = $drvUser.id
    $drvLogin = Invoke-RestMethod -Method Post -Uri "$ApiBase/Auth/login" -ContentType "application/json" -Body (@{ email = "qa.drv.$ts@example.com"; password = "QaPassword!123" } | ConvertTo-Json)
    $drvHeaders = @{ Authorization = "Bearer $($drvLogin.token)" }

    $drvTripView = Invoke-RestMethod -Uri "$ApiBase/Trips/$tempTripId" -Headers $drvHeaders
    $ratesRedacted = ($null -eq $drvTripView.supplierRate -and $null -eq $drvTripView.customerRate -and $drvTripView.freightCharges -eq 0 -and $drvTripView.fixedRate -eq 0)
    Record-Result "QA-RBAC-02" "Driver JWT Redacts Commercial Vendor & Customer Rates" $ratesRedacted "Freight=$($drvTripView.freightCharges), Fixed=$($drvTripView.fixedRate)"

    $finUser = Invoke-RestMethod -Method Post -Uri "$ApiBase/Users" -Headers $authHeaders -ContentType "application/json" -Body (@{
        name = "QA Fin Exec"; email = "qa.finexec.$ts@example.com"; password = "QaPassword!123"; role = "Finance Executive"
    } | ConvertTo-Json)
    $tempFinUserId = $finUser.id
    $finLogin = Invoke-RestMethod -Method Post -Uri "$ApiBase/Auth/login" -ContentType "application/json" -Body (@{ email = "qa.finexec.$ts@example.com"; password = "QaPassword!123" } | ConvertTo-Json)
    $finHeaders = @{ Authorization = "Bearer $($finLogin.token)" }

    $finSettleStatus = Get-HttpStatus -Method "Get" -Url "$ApiBase/Finance/vendor-settlements" -Headers $finHeaders
    $finTenantsGuard = Get-HttpStatus -Method "Get" -Url "$ApiBase/Tenants" -Headers $finHeaders
    Record-Result "QA-RBAC-03" "Finance Executive Can Access Finance & Blocked From Platform Tenants" ($finSettleStatus -eq 200 -and $finTenantsGuard -eq 403) "Finance=$finSettleStatus, Tenants=$finTenantsGuard"

    # 3. POD Close + Vendor Settlement with Sec 194C 2% TDS + Cleanup
    Invoke-RestMethod -Method Post -Uri "$ApiBase/Documents/pod/submit/$($trip.podMagicLinkToken)" -ContentType "application/json" -Body '{"fileUrl":"/uploads/qa-tds-pod.png"}' | Out-Null
    Invoke-RestMethod -Method Post -Uri "$ApiBase/Documents/pod/approve/$tempTripId" -Headers $authHeaders | Out-Null
    $docs = Invoke-RestMethod -Uri "$ApiBase/Documents/trip/$tempTripId" -Headers $authHeaders
    if ($docs) { $tempDocId = @($docs)[0].id }

    $settleRes = Invoke-RestMethod -Method Post -Uri "$ApiBase/Finance/vendor-settlement/$tempTripId" -Headers $authHeaders -ContentType "application/json" -Body (@{
        amount = 19400; utrNumber = "QA-UTR-$ts"; tdsPercent = 2; tdsAmount = 600
    } | ConvertTo-Json)
    $tempPaymentId = $settleRes.payment.id
    $settledTrip = Invoke-RestMethod -Uri "$ApiBase/Trips/$tempTripId" -Headers $authHeaders
    $tdsValid = ($settledTrip.isVendorSettled -eq $true -and $settledTrip.balanceAmount -eq 0 -and $settleRes.payment.utrNumber -match "TDS 2%")
    Record-Result "QA-TDS-01" "Vendor Final Settlement With Sec 194C 2% TDS Recorded & Balance Zeroed" $tdsValid "PaymentId=$tempPaymentId, UTR=$($settleRes.payment.utrNumber)"

    # 4. Concurrent Performance & Load Test (Parallel RunspacePool across 6 Endpoints)
    Write-Host "`n--- Running Concurrent Load Test ($ConcurrentWorkers threads x $(6 * $IterationsPerEndpoint) requests) ---" -ForegroundColor Cyan
    $endpoints = @(
        @{ Name = "GET /api/health"; Url = "$ApiBase/health"; Auth = $false },
        @{ Name = "GET /api/Trips"; Url = "$ApiBase/Trips"; Auth = $true },
        @{ Name = "GET /api/Trips/eway-bills"; Url = "$ApiBase/Trips/eway-bills"; Auth = $true },
        @{ Name = "GET /api/Finance/vendor-settlements"; Url = "$ApiBase/Finance/vendor-settlements"; Auth = $true },
        @{ Name = "GET /api/Reports/trips"; Url = "$ApiBase/Reports/trips"; Auth = $true },
        @{ Name = "GET /api/Locations/live"; Url = "$ApiBase/Locations/live"; Auth = $true }
    )

    $pool = [RunspaceFactory]::CreateRunspacePool(1, $ConcurrentWorkers)
    $pool.Open()
    $jobs = New-Object System.Collections.Generic.List[object]

    $workerScript = {
        param($url, $token, $epName)
        $sw = [System.Diagnostics.Stopwatch]::StartNew()
        $status = 0
        $err = $null
        try {
            $req = [System.Net.HttpWebRequest]::Create($url)
            $req.Method = "GET"
            $req.Timeout = 15000
            if ($token) { $req.Headers.Add("Authorization", "Bearer $token") }
            $resp = $req.GetResponse()
            $status = [int]$resp.StatusCode
            $resp.Close()
        }
        catch [System.Net.WebException] {
            if ($_.Exception.Response) {
                $status = [int]$_.Exception.Response.StatusCode
                $_.Exception.Response.Close()
            } else {
                $err = $_.Exception.Message
            }
        }
        $sw.Stop()
        [PSCustomObject]@{
            Endpoint = $epName
            Status   = $status
            Ms       = [math]::Round($sw.Elapsed.TotalMilliseconds, 1)
            Error    = $err
        }
    }

    $loadSw = [System.Diagnostics.Stopwatch]::StartNew()
    foreach ($ep in $endpoints) {
        for ($i = 0; $i -lt $IterationsPerEndpoint; $i++) {
            $ps = [PowerShell]::Create()
            $ps.RunspacePool = $pool
            $tok = if ($ep.Auth) { $loginRes.token } else { $null }
            [void]$ps.AddScript($workerScript).AddArgument($ep.Url).AddArgument($tok).AddArgument($ep.Name)
            $jobs.Add(@{ Pipe = $ps; Handle = $ps.BeginInvoke() })
        }
    }

    $results = @()
    foreach ($j in $jobs) {
        $results += $j.Pipe.EndInvoke($j.Handle)
        $j.Pipe.Dispose()
    }
    $loadSw.Stop()
    $pool.Close()
    $pool.Dispose()

    $totalReqs = $results.Count
    $errorReqs = @($results | Where-Object { $_.Status -ne 200 }).Count
    $rps = [math]::Round($totalReqs / [math]::Max(0.1, $loadSw.Elapsed.TotalSeconds), 2)

    foreach ($ep in $endpoints) {
        $epRows = @($results | Where-Object { $_.Endpoint -eq $ep.Name } | Sort-Object Ms)
        $epErrs = @($epRows | Where-Object { $_.Status -ne 200 }).Count
        $avgMs = [math]::Round(($epRows | Measure-Object -Property Ms -Average).Average, 1)
        $p95Idx = [math]::Min($epRows.Count - 1, [int][math]::Floor($epRows.Count * 0.95))
        $p95Ms = $epRows[$p95Idx].Ms
        $maxMs = $epRows[-1].Ms
        Record-Result "QA-LOAD-$($ep.Name)" "Load Benchmark $($ep.Name)" ($epErrs -eq 0 -and $p95Ms -lt 5000) "n=$($epRows.Count), err=$epErrs, avg=${avgMs}ms, p95=${p95Ms}ms, max=${maxMs}ms"
    }

    Record-Result "QA-LOAD-SUMMARY" "Overall Concurrent Throughput & Zero 5xx SLA" ($errorReqs -eq 0) "Reqs=$totalReqs, Errors=$errorReqs, RPS=$rps req/s, TotalTime=$([math]::Round($loadSw.Elapsed.TotalSeconds, 2))s"
}
finally {
    Write-Host "`n--- Cleaning Up Temporary Extended QA Records ---" -ForegroundColor Yellow
    if ($tempPaymentId) { try { Invoke-RestMethod -Method Delete -Uri "$ApiBase/Payments/$tempPaymentId" -Headers $authHeaders | Out-Null } catch {} }
    if ($tempDocId) { try { Invoke-RestMethod -Method Delete -Uri "$ApiBase/Documents/$tempDocId" -Headers $authHeaders | Out-Null } catch {} }
    if ($tempTripId) { try { Invoke-RestMethod -Method Delete -Uri "$ApiBase/Trips/$tempTripId" -Headers $authHeaders | Out-Null } catch {} }
    if ($tempIndentId) { try { Invoke-RestMethod -Method Delete -Uri "$ApiBase/Indents/$tempIndentId" -Headers $authHeaders | Out-Null } catch {} }
    if ($tempVehicleId) { try { Invoke-RestMethod -Method Delete -Uri "$ApiBase/Vehicles/$tempVehicleId" -Headers $authHeaders | Out-Null } catch {} }
    if ($tempDriverId) { try { Invoke-RestMethod -Method Delete -Uri "$ApiBase/Drivers/$tempDriverId" -Headers $authHeaders | Out-Null } catch {} }
    if ($tempVendorId) { try { Invoke-RestMethod -Method Delete -Uri "$ApiBase/Vendors/$tempVendorId" -Headers $authHeaders | Out-Null } catch {} }
    if ($tempCustomerId) { try { Invoke-RestMethod -Method Delete -Uri "$ApiBase/Customers/$tempCustomerId" -Headers $authHeaders | Out-Null } catch {} }
    if ($tempDriverUserId) { try { Invoke-RestMethod -Method Delete -Uri "$ApiBase/Users/$tempDriverUserId" -Headers $authHeaders | Out-Null } catch {} }
    if ($tempFinUserId) { try { Invoke-RestMethod -Method Delete -Uri "$ApiBase/Users/$tempFinUserId" -Headers $authHeaders | Out-Null } catch {} }
}

Write-Host "`n=== EXTENDED & LOAD SUMMARY: $($script:Passed) PASSED, $($script:Failed) FAILED ===" -ForegroundColor Cyan
if ($script:Failed -gt 0) { exit 1 }
