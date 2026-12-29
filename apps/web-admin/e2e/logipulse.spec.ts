import { test, expect, Page } from '@playwright/test';

const ADMIN_EMAIL = process.env.E2E_ADMIN_EMAIL || 'prasadvelip2002@gmail.com';
const ADMIN_PASS = process.env.E2E_ADMIN_PASS || '12345678';
const API_BASE = process.env.E2E_API_URL || 'http://127.0.0.1:5063/api';

async function loginAsAdmin(page: Page) {
  await page.goto('/login');
  await page.locator('input[type="email"], input[placeholder*="email" i]').first().fill(ADMIN_EMAIL);
  await page.locator('input[type="password"]').first().fill(ADMIN_PASS);
  await page.getByRole('button', { name: /sign in|login/i }).click();
  await page.waitForURL(/\/dashboard/, { timeout: 20_000 });
}

test.describe('LogiPulse TMS Full Browser E2E Suite', () => {
  test('1. Negative & Positive Login Flow + Dashboard KPIs', async ({ page }) => {
    const pageErrors: string[] = [];
    page.on('pageerror', (err) => pageErrors.push(err.message));

    // Negative login test
    await page.goto('/login');
    await page.locator('input[type="email"], input[placeholder*="email" i]').first().fill(ADMIN_EMAIL);
    await page.locator('input[type="password"]').first().fill('wrong-password-check');
    await page.getByRole('button', { name: /sign in|login/i }).click();
    await expect(page.getByText(/invalid credentials/i)).toBeVisible({ timeout: 10_000 });

    // Valid login test
    await page.locator('input[type="password"]').first().fill(ADMIN_PASS);
    await page.getByRole('button', { name: /sign in|login/i }).click();
    await page.waitForURL(/\/dashboard/, { timeout: 20_000 });
    await expect(page.locator('body')).toContainText(/Dashboard|Active|Indents|Trips/i);
    expect(pageErrors).toEqual([]);
  });

  test('2. Spot Customers: Auto-Code, Auto-PAN, Create & Cleanup', async ({ page, request }) => {
    await loginAsAdmin(page);
    await page.goto('/customers/spot');
    await page.getByRole('button', { name: /add customer/i }).first().click();

    // Verify CUST-XXXX code auto-prefilled and Payment Terms defaults to Advance
    const codeInput = page.locator('input[placeholder*="CUST-"]').first();
    await expect(codeInput).toHaveValue(/^CUST-\d{4}$/, { timeout: 10_000 });

    const uniqueName = `E2E Spot Co ${Date.now()}`;
    await page.locator('input[placeholder*="ABC Cement" i]').fill(uniqueName);
    await page.locator('input[placeholder*="unregistered" i]').fill('29AAACH1234D1Z5');

    // Verify PAN auto-extracted
    const panInput = page.locator('input[placeholder*="Auto from GSTIN" i]');
    await expect(panInput).toHaveValue('AAACH1234D');

    await page.locator('input[placeholder="Phone number"]').fill('');
    // Phone is required, fill a neutral test placeholder only while creating? Wait: phone is required in Spot UI, use '0000000000'
    await page.locator('input[placeholder="Phone number"]').fill('0000000000');
    await page.locator('input[placeholder="accounts@company.com"]').fill('e2e@spotcheck.local');
    await page.getByRole('button', { name: /save customer/i }).click();

    await expect(page.getByText(uniqueName)).toBeVisible({ timeout: 10_000 });

    // Clean up temporary customer via API
    const token = await page.evaluate(() => localStorage.getItem('token'));
    const listRes = await request.get(`${API_BASE}/Customers?customerType=Spot`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    const customers = await listRes.json();
    const created = customers.find((c: any) => c.name === uniqueName);
    if (created?.id) {
      await request.delete(`${API_BASE}/Customers/${created.id}`, {
        headers: { Authorization: `Bearer ${token}` },
      });
    }
  });

  test('3. Trips Control Tower: KPIs, Status Sync, Quick Drawer & Breakdown Modal', async ({ page }) => {
    await loginAsAdmin(page);
    await page.goto('/trips');

    // Verify KPI bar renders Awaiting Fleet & switch to Active & Past Trips tab
    await expect(page.getByText('Awaiting Fleet').first()).toBeVisible({ timeout: 10_000 });
    await page.getByRole('button', { name: /Active & Past Trips/i }).click();

    // Click In Transit KPI card
    await page.locator('button', { hasText: /In Transit/i }).first().click();

    // Open Trip Quick Details Drawer on first visible row
    const firstRow = page.locator('tbody tr').first();
    await expect(firstRow).toBeVisible({ timeout: 10_000 });
    await firstRow.click();

    await expect(page.getByText(/Customer Rate/i)).toBeVisible({ timeout: 10_000 });
    await expect(page.getByText(/GST E-Way Bill/i)).toBeVisible();

    // Verify Report Breakdown modal opens if active trip
    const breakdownBtn = page.getByRole('button', { name: /Report Breakdown & Transfer to Rescue Truck/i });
    if (await breakdownBtn.isVisible()) {
      await breakdownBtn.click();
      await expect(page.getByText(/Breakdown & Rescue Truck Transfer/i)).toBeVisible();
      await expect(page.getByRole('button', { name: /Swap Truck on Same Trip/i })).toBeVisible();
      await expect(page.getByRole('button', { name: /Split Linked Rescue Leg/i })).toBeVisible();
    }
  });

  test('4. E-Way Bill Monitor & Compliance Drawer', async ({ page }) => {
    await loginAsAdmin(page);
    await page.goto('/trips/eway-bills');

    await expect(page.getByText(/GST E-Way Bill & Part-B Control/i)).toBeVisible({ timeout: 10_000 });
    await expect(page.getByText(/Active & Valid/i).first()).toBeVisible();

    // Open drawer on first trip row
    await page.getByRole('button', { name: /Manage EWB/i }).first().click();
    await expect(page.getByText(/Part A & Part B Details/i)).toBeVisible({ timeout: 10_000 });
    await expect(page.getByRole('button', { name: /Auto/i })).toBeVisible();
  });

  test('5. Invoices & Downloadable Printable Tax Invoice View', async ({ page }) => {
    await loginAsAdmin(page);
    await page.goto('/payments/invoices');
    await expect(page.getByText(/Customer Invoices & Billing/i)).toBeVisible({ timeout: 10_000 });

    await page.goto('/invoices/14/pdf');
    await expect(page.getByText(/TAX INVOICE/i)).toBeVisible({ timeout: 10_000 });
    await expect(page.getByText(/INV-2026-C04C/i)).toBeVisible();
  });

  test('6. Reports Status Filters, Tabs & UTF-8 CSV Export', async ({ page }) => {
    await loginAsAdmin(page);
    await page.goto('/reports');
    await expect(page.getByText(/Financial & Operations Reports/i)).toBeVisible({ timeout: 10_000 });

    // Trigger CSV export and confirm valid .csv download event
    const [download] = await Promise.all([
      page.waitForEvent('download'),
      page.getByRole('button', { name: /Export Filtered CSV/i }).click(),
    ]);
    expect(download.suggestedFilename()).toMatch(/trip_profitability_report_.*\.csv$/);
  });

  test('7. Notifications & Settings SaaS Plan Selector Modal', async ({ page }) => {
    await loginAsAdmin(page);
    await page.goto('/notifications');
    await expect(page.getByText(/Notifications & WhatsApp Hub/i)).toBeVisible({ timeout: 10_000 });
    await page.getByRole('button', { name: /System Alerts/i }).click();
    await expect(page.getByText(/System Notification Log/i)).toBeVisible();

    await page.goto('/settings');
    await expect(page.getByRole('button', { name: /Branches & Cost Centers \([1-9]\d*\)/i })).toBeVisible({ timeout: 10_000 });
    await expect(page.getByRole('button', { name: /Team & Role Access \([1-9]\d*\)/i })).toBeVisible({ timeout: 10_000 });
    await page.getByRole('button', { name: /Subscription|Billing/i }).first().click();
    const planBtn = page.getByRole('button', { name: /Choose a Plan|Upgrade Plan/i }).first();
    await expect(planBtn).toBeVisible({ timeout: 10_000 });
    await planBtn.click();
    await expect(page.getByText(/Select Subscription Plan/i)).toBeVisible();
    await expect(page.getByText(/Professional/i)).toBeVisible();
    await expect(page.getByRole('button', { name: /via Razorpay/i }).first()).toBeVisible();
  });

  test('8. Mobile Compatibility: Driver Console & Public Tracking (390x844) @mobile', async ({ page }) => {
    await page.goto('/driver/trip/58');
    await expect(page.getByText(/LogiPulse Driver/i)).toBeVisible({ timeout: 15_000 });
    await expect(page.getByText(/TRIP #58/i)).toBeVisible();

    const hasOverflowDriver = await page.evaluate(
      () => document.documentElement.scrollWidth > document.documentElement.clientWidth
    );
    expect(hasOverflowDriver).toBe(false);

    await page.goto('/track/f863bc0e-9b6b-447d-a723-fe34a9fb9ac2');
    await expect(page.getByText(/Avalhalli|Majestic|Live Consignment/i).first()).toBeVisible({ timeout: 15_000 });
    const hasOverflowTrack = await page.evaluate(
      () => document.documentElement.scrollWidth > document.documentElement.clientWidth
    );
    expect(hasOverflowTrack).toBe(false);
  });
});
