param(
    [string]$ApiBase = "http://127.0.0.1:5063/api",
    [string]$AdminEmail = "prasadvelip2002@gmail.com",
    [string]$AdminPassword = "12345678"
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

Write-Host "=== LogiPulse TMS Senior QA Security, IDOR, Boundary & Fuzzing Suite ===" -ForegroundColor Cyan

$loginRes = Invoke-RestMethod -Method Post -Uri "$ApiBase/Auth/login" -ContentType "application/json" -Body (@{ email = $AdminEmail; password = $AdminPassword } | ConvertTo-Json)
$authHeaders = @{ Authorization = "Bearer $($loginRes.token)" }

$tempBranchId = $null
$tempBmUserId = $null
$tempCustId = $null
$tempVehId = $null
$tempDrvId = $null
$tempIndentId = $null
$tempTripId = $null

try {
    $ts = [DateTimeOffset]::UtcNow.ToUnixTimeSeconds()

    # Setup temp branch, branch manager, and HQ/no-branch trip
    $branch = Invoke-RestMethod -Method Post -Uri "$ApiBase/Branches" -Headers $authHeaders -ContentType "application/json" -Body (@{
        name = "QA Sec Branch"; code = "QASEC-$ts"; location = "Kochi"; isHeadOffice = $false
    } | ConvertTo-Json)
    $tempBranchId = $branch.id

    $bmEmail = "qa.sec.bm.$ts@example.com"
    $bm = Invoke-RestMethod -Method Post -Uri "$ApiBase/Users" -Headers $authHeaders -ContentType "application/json" -Body (@{
        name = "QA Sec Branch Mgr"; email = $bmEmail; password = "QaPassword!123"; role = "Branch Manager"; branchId = $tempBranchId
    } | ConvertTo-Json)
    $tempBmUserId = $bm.id
    $bmLogin = Invoke-RestMethod -Method Post -Uri "$ApiBase/Auth/login" -ContentType "application/json" -Body (@{ email = $bmEmail; password = "QaPassword!123" } | ConvertTo-Json)
    $bmHeaders = @{ Authorization = "Bearer $($bmLogin.token)" }

    $cust = Invoke-RestMethod -Method Post -Uri "$ApiBase/Customers" -Headers $authHeaders -ContentType "application/json" -Body (@{
        name = "QA Boundary Spot Ltd"; code = ""; gstin = ""; pan = "AABQB1111C"; phone = ""; email = "qa.bnd@example.com"; customerType = "Spot"; status = "Active"
    } | ConvertTo-Json)
    $tempCustId = $cust.id

    $veh = Invoke-RestMethod -Method Post -Uri "$ApiBase/Vehicles" -Headers $authHeaders -ContentType "application/json" -Body (@{
        vehicleNumber = "KA01QS1001"; type = "32 ft Container"; capacity = 20; status = "Active"
    } | ConvertTo-Json)
    $tempVehId = $veh.id

    $drv = Invoke-RestMethod -Method Post -Uri "$ApiBase/Drivers" -Headers $authHeaders -ContentType "application/json" -Body (@{
        name = "QA Sec Driver"; phone = ""; licenseNumber = "QA-SEC-$ts"; trackingType = "MOBILE_GPS"
    } | ConvertTo-Json)
    $tempDrvId = $drv.id

    $ind = Invoke-RestMethod -Method Post -Uri "$ApiBase/Indents" -Headers $authHeaders -ContentType "application/json" -Body (@{
        customerId = $tempCustId; source = "Delhi"; destination = "Jaipur"; material = "QA Goods"; weight = 12; vehicleType = "32 ft Container"; loadingDate = (Get-Date).ToUniversalTime().ToString("o"); pricingModel = "CaseToCase"; customerRate = 25000
    } | ConvertTo-Json)
    $tempIndentId = $ind.id

    $trip = Invoke-RestMethod -Method Post -Uri "$ApiBase/Trips/assign" -Headers $authHeaders -ContentType "application/json" -Body (@{
        indentId = $tempIndentId; vehicleId = $tempVehId; driverId = $tempDrvId; bookingType = "Fixed"; fixedRate = 18000; supplierPaymentTo = "Driver"; tripStartDate = (Get-Date).ToUniversalTime().ToString("o")
    } | ConvertTo-Json)
    $tempTripId = $trip.id

    # 1. IDOR Security Tests (Cross-Branch Access Prevention)
    $idorGetStatus = Get-HttpStatus -Method "Get" -Url "$ApiBase/Trips/$tempTripId" -Headers $bmHeaders
    Record-Result "QA-SEC-IDOR-01" "Branch Manager Blocked From Reading External Trip by ID (403)" ($idorGetStatus -eq 403) "HTTP $idorGetStatus"

    $idorBrkBody = @{ mode = "SwapSameTrip"; breakdownLocation = "NH-8"; breakdownReason = "IDOR Check"; rescueVehicleId = $tempVehId; rescueDriverId = $tempDrvId } | ConvertTo-Json
    $idorBrkStatus = Get-HttpStatus -Method "Post" -Url "$ApiBase/Trips/$tempTripId/breakdown-transfer" -Headers $bmHeaders -Body $idorBrkBody
    Record-Result "QA-SEC-IDOR-02" "Branch Manager Blocked From Mutating External Trip Breakdown (403)" ($idorBrkStatus -eq 403) "HTTP $idorBrkStatus"

    # 2. Boundary & Negative Validation Tests
    $negChgStatus = Get-HttpStatus -Method "Post" -Url "$ApiBase/AdditionalCharges" -Headers $authHeaders -Body (@{ tripId = $tempTripId; chargeType = "Detention"; amount = -500; description = "Negative" } | ConvertTo-Json)
    Record-Result "QA-BND-01" "Negative Additional Charge Amount Rejected (400)" ($negChgStatus -eq 400) "HTTP $negChgStatus"

    $zeroChgStatus = Get-HttpStatus -Method "Post" -Url "$ApiBase/AdditionalCharges" -Headers $authHeaders -Body (@{ tripId = $tempTripId; chargeType = "Detention"; amount = 0; description = "Zero" } | ConvertTo-Json)
    Record-Result "QA-BND-02" "Zero Additional Charge Amount Rejected (400)" ($zeroChgStatus -eq 400) "HTTP $zeroChgStatus"

    $sameVehStatus = Get-HttpStatus -Method "Post" -Url "$ApiBase/Trips/$tempTripId/breakdown-transfer" -Headers $authHeaders -Body (@{ mode = "SwapSameTrip"; breakdownLocation = "NH-48"; breakdownReason = "Same truck test"; rescueVehicleId = $tempVehId; rescueDriverId = $tempDrvId } | ConvertTo-Json)
    Record-Result "QA-BND-03" "Breakdown Swap Rejects Identical Vehicle ID (400)" ($sameVehStatus -eq 400) "HTTP $sameVehStatus"

    $emptyBrkStatus = Get-HttpStatus -Method "Post" -Url "$ApiBase/Trips/$tempTripId/breakdown-transfer" -Headers $authHeaders -Body (@{ mode = "SwapSameTrip"; breakdownLocation = ""; breakdownReason = ""; rescueVehicleId = $tempVehId; rescueDriverId = $tempDrvId } | ConvertTo-Json)
    Record-Result "QA-BND-04" "Breakdown Rejects Missing Location & Reason (400)" ($emptyBrkStatus -eq 400) "HTTP $emptyBrkStatus"

    # 3. SQLi Fuzzing, Non-Existent IDs & Duplicate Guard Tests
    $sqliLoginStatus = Get-HttpStatus -Method "Post" -Url "$ApiBase/Auth/login" -Body (@{ email = "' OR 1=1--"; password = "any" } | ConvertTo-Json)
    Record-Result "QA-FUZZ-01" "SQLi Login Payload Rejected Safely (401, no 500)" ($sqliLoginStatus -eq 401) "HTTP $sqliLoginStatus"

    $sqliEwbStatus = Get-HttpStatus -Method "Put" -Url "$ApiBase/Trips/$tempTripId/eway-bill" -Headers $authHeaders -Body (@{ ewayBillNumber = "181000249512; DROP TABLE Trips;--" } | ConvertTo-Json)
    Record-Result "QA-FUZZ-02" "SQLi String in E-Way Bill Field Rejected Safely (400)" ($sqliEwbStatus -eq 400) "HTTP $sqliEwbStatus"

    $notFoundStatus = Get-HttpStatus -Method "Get" -Url "$ApiBase/Trips/9999999" -Headers $authHeaders
    Record-Result "QA-FUZZ-03" "Non-Existent Trip ID Returns Crisp 404 (no 500)" ($notFoundStatus -eq 404) "HTTP $notFoundStatus"

    $dupUserStatus = Get-HttpStatus -Method "Post" -Url "$ApiBase/Users" -Headers $authHeaders -Body (@{ name = "Dup"; email = $bmEmail; password = "QaPassword!123"; role = "Branch Manager" } | ConvertTo-Json)
    Record-Result "QA-FUZZ-04" "Duplicate User Email Blocked Cleanly (400)" ($dupUserStatus -eq 400) "HTTP $dupUserStatus"

    # 4. Sales DTO MagicLinkToken Exposure Check
    $sqs = Invoke-RestMethod -Uri "$ApiBase/Sales/Quotations" -Headers $authHeaders
    $hasTokenProp = ($sqs.Count -eq 0) -or ($null -ne ($sqs[0].PSObject.Properties | Where-Object { $_.Name -eq "magicLinkToken" }))
    Record-Result "QA-DTO-01" "Sales Quotations DTO Exposes magicLinkToken Field" $hasTokenProp "SQCount=$($sqs.Count)"

    # 5. Razorpay Config, Auth Guard & Tampered Signature Rejection
    $rzpCfg = Invoke-RestMethod -Uri "$ApiBase/Razorpay/config" -Headers $authHeaders
    $hasKeyOnly = ($rzpCfg.keyId -eq "rzp_live_Tng3rrjcSfesuW") -and ($null -eq ($rzpCfg.PSObject.Properties | Where-Object { $_.Name -match "secret" }))
    Record-Result "QA-RZP-01" "Razorpay Config Exposes KeyId Only (Never KeySecret)" $hasKeyOnly "KeyId=$($rzpCfg.keyId), Configured=$($rzpCfg.isConfigured)"

    $rzpUnauthStatus = Get-HttpStatus -Method "Post" -Url "$ApiBase/Razorpay/subscriptions/create-order" -Body '{"planId":1}'
    Record-Result "QA-RZP-02" "Unauthenticated Razorpay Order Creation Blocked (401)" ($rzpUnauthStatus -eq 401) "HTTP $rzpUnauthStatus"

    $badSigSub = Get-HttpStatus -Method "Post" -Url "$ApiBase/Razorpay/subscriptions/verify" -Headers $authHeaders -Body '{"razorpayOrderId":"order_fake123","razorpayPaymentId":"pay_fake123","razorpaySignature":"deadbeef"}'
    Record-Result "QA-RZP-03" "Tampered Razorpay Subscription Signature Rejected (400)" ($badSigSub -eq 400) "HTTP $badSigSub"

    $badSigInv = Get-HttpStatus -Method "Post" -Url "$ApiBase/Razorpay/invoices/14/verify" -Headers $authHeaders -Body '{"razorpayOrderId":"order_fake123","razorpayPaymentId":"pay_fake123","razorpaySignature":"deadbeef"}'
    Record-Result "QA-RZP-04" "Tampered Razorpay Invoice Signature Rejected (400)" ($badSigInv -eq 400) "HTTP $badSigInv"
}
finally {
    Write-Host "`n--- Cleaning Up Temporary Security QA Records ---" -ForegroundColor Yellow
    if ($tempTripId) { try { Invoke-RestMethod -Method Delete -Uri "$ApiBase/Trips/$tempTripId" -Headers $authHeaders | Out-Null } catch {} }
    if ($tempIndentId) { try { Invoke-RestMethod -Method Delete -Uri "$ApiBase/Indents/$tempIndentId" -Headers $authHeaders | Out-Null } catch {} }
    if ($tempVehId) { try { Invoke-RestMethod -Method Delete -Uri "$ApiBase/Vehicles/$tempVehId" -Headers $authHeaders | Out-Null } catch {} }
    if ($tempDrvId) { try { Invoke-RestMethod -Method Delete -Uri "$ApiBase/Drivers/$tempDrvId" -Headers $authHeaders | Out-Null } catch {} }
    if ($tempCustId) { try { Invoke-RestMethod -Method Delete -Uri "$ApiBase/Customers/$tempCustId" -Headers $authHeaders | Out-Null } catch {} }
    if ($tempBmUserId) { try { Invoke-RestMethod -Method Delete -Uri "$ApiBase/Users/$tempBmUserId" -Headers $authHeaders | Out-Null } catch {} }
    if ($tempBranchId) { try { Invoke-RestMethod -Method Delete -Uri "$ApiBase/Branches/$tempBranchId" -Headers $authHeaders | Out-Null } catch {} }
}

Write-Host "`n=== SECURITY & BOUNDARY SUMMARY: $($script:Passed) PASSED, $($script:Failed) FAILED ===" -ForegroundColor Cyan
if ($script:Failed -gt 0) { exit 1 }
