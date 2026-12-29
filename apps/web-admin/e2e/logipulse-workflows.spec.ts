import { test, expect, Page } from '@playwright/test';

const ADMIN_EMAIL = process.env.E2E_ADMIN_EMAIL || 'prasadvelip2002@gmail.com';
const ADMIN_PASS = process.env.E2E_ADMIN_PASS || '12345678';

async function loginAsAdmin(page: Page) {
  await page.goto('/login');
  await page.locator('input[type="email"], input[placeholder*="email" i]').first().fill(ADMIN_EMAIL);
  await page.locator('input[type="password"]').first().fill(ADMIN_PASS);
  await page.getByRole('button', { name: /sign in|login/i }).click();
  await page.waitForURL(/\/dashboard/, { timeout: 20_000 });
}

function attachRuntimeMonitors(page: Page) {
  const pageErrors: string[] = [];
  const serverErrors: string[] = [];
  page.on('pageerror', (err) => {
    // WebKit aborts in-flight Next.js <Link> _rsc prefetches during rapid page.goto transitions
    if (err.message.includes('_rsc=') && err.message.includes('access control checks')) {
      return;
    }
    pageErrors.push(err.message);
  });
  page.on('response', (res) => {
    if (res.status() >= 500) {
      serverErrors.push(`${res.status()} ${res.url()}`);
    }
  });
  return { pageErrors, serverErrors };
}

test.describe('LogiPulse TMS Extended Workflow, RBAC & Compatibility Suite', () => {
  test('9. Security Guard: Unauthenticated Protected Route Redirects to Login', async ({ page }) => {
    const { pageErrors } = attachRuntimeMonitors(page);
    await page.context().clearCookies();
    await page.goto('/trips');
    await page.waitForURL(/\/login/, { timeout: 15_000 });
    await expect(page.getByText(/Welcome back/i)).toBeVisible();
    expect(pageErrors).toEqual([]);
  });

  test('10. Customer Contracts, Fleet Masters, Vehicles & Drivers UI Render', async ({ page }) => {
    const { pageErrors, serverErrors } = attachRuntimeMonitors(page);
    await loginAsAdmin(page);

    for (const route of ['/customers/contract', '/fleet', '/vehicles/own', '/drivers/own']) {
      await page.goto(route);
      await page.waitForLoadState('networkidle', { timeout: 15_000 }).catch(() => {});
      await expect(page.locator('main')).toBeVisible({ timeout: 15_000 });
      const bodyText = await page.locator('body').innerText();
      expect(bodyText.trim().length).toBeGreaterThan(50);
    }

    expect(pageErrors).toEqual([]);
    expect(serverErrors).toEqual([]);
  });

  test('11. Order-to-Dispatch UI: Indents, Procurement RFQ, Public Bidding, Sales & Assignment', async ({ page }) => {
    const { pageErrors, serverErrors } = attachRuntimeMonitors(page);
    await loginAsAdmin(page);

    for (const route of ['/trips/indents', '/trips/procurement', '/trips/sales', '/trips/confirmation', '/trips/assignment']) {
      await page.goto(route);
      await expect(page.locator('main')).toBeVisible({ timeout: 15_000 });
    }

    // Public Vendor Bidding Portal render check using verified seed token
    await page.goto('/bidding/4d22579c-fee6-439c-afd1-7c164da42c6e');
    await expect(page.locator('body')).toContainText(/Bid|RFQ|LogiPulse|Quotation|Submitted|Approved/i, { timeout: 15_000 });

    expect(pageErrors).toEqual([]);
    expect(serverErrors).toEqual([]);
  });

  test('12. Live Fleet Map, POD Review, Extra Charges, Approvals & Vendor Settlements (TDS)', async ({ page }) => {
    const { pageErrors, serverErrors } = attachRuntimeMonitors(page);
    await loginAsAdmin(page);

    await page.goto('/map');
    await expect(page.locator('body')).toContainText(/Fleet|Map|Vehicle|Active/i, { timeout: 15_000 });

    for (const route of ['/trips/pod', '/trips/advance-payment', '/trips/charges', '/approvals', '/payments/settlements', '/payments']) {
      await page.goto(route);
      await expect(page.locator('main')).toBeVisible({ timeout: 15_000 });
    }

    expect(pageErrors).toEqual([]);
    expect(serverErrors).toEqual([]);
  });

  test('13. Printable Lorry Receipt (LR) & Standalone E-Way Bill Slip Views', async ({ page }) => {
    const { pageErrors, serverErrors } = attachRuntimeMonitors(page);
    await loginAsAdmin(page);

    await page.goto('/trips/50/lr');
    await expect(page.locator('body')).toContainText(/TRANSITFLOW-LR-0050|Lorry Receipt|Consignment/i, { timeout: 15_000 });

    await page.goto('/trips/50/eway-bill');
    await expect(page.locator('body')).toContainText(/E-Way Bill|Part-B|Consignment|Vehicle/i, { timeout: 15_000 });

    expect(pageErrors).toEqual([]);
    expect(serverErrors).toEqual([]);
  });

  test('14. Mobile Compatibility: Public POD & Bidding Portals (390x844) @mobile', async ({ page }) => {
    const { pageErrors, serverErrors } = attachRuntimeMonitors(page);

    await page.goto('/pod/f863bc0e-9b6b-447d-a723-fe34a9fb9ac2');
    await expect(page.locator('body')).toContainText(/Proof of Delivery|POD|Trip|Upload/i, { timeout: 15_000 });
    const overflowPod = await page.evaluate(
      () => document.documentElement.scrollWidth > document.documentElement.clientWidth
    );
    expect(overflowPod).toBe(false);

    await page.goto('/bidding/4d22579c-fee6-439c-afd1-7c164da42c6e');
    await expect(page.locator('body')).toContainText(/Bid|RFQ|Quotation|LogiPulse/i, { timeout: 15_000 });
    const overflowBid = await page.evaluate(
      () => document.documentElement.scrollWidth > document.documentElement.clientWidth
    );
    expect(overflowBid).toBe(false);

    expect(pageErrors).toEqual([]);
    expect(serverErrors).toEqual([]);
  });

  test('15. Secondary Routes: Users, SaaS Admin Guard, Automation, Vendor Fleet & Per-Trip Tracking', async ({ page }) => {
    const { pageErrors, serverErrors } = attachRuntimeMonitors(page);
    await loginAsAdmin(page);

    for (const route of ['/users', '/saas-admin', '/automation', '/vehicles/vendor', '/drivers/vendor', '/trips/50/tracking']) {
      await page.goto(route);
      await expect(page.locator('main')).toBeVisible({ timeout: 15_000 });
      const txt = await page.locator('body').innerText();
      expect(txt.trim().length).toBeGreaterThan(20);
    }

    // Tenant Admin on /saas-admin should not trigger JS crash
    expect(pageErrors).toEqual([]);
    expect(serverErrors).toEqual([]);
  });

  test('16. Public Register Page & Invalid Customer Quotation Graceful Error Handling', async ({ page }) => {
    const { pageErrors, serverErrors } = attachRuntimeMonitors(page);

    await page.goto('/register');
    await expect(page.getByRole('heading', { name: /Create workspace/i })).toBeVisible({ timeout: 15_000 });

    await page.goto('/quotation/non-existent-qa-token-check');
    await expect(page.locator('body')).toContainText(/invalid|expired|not found|quotation/i, { timeout: 15_000 });

    expect(pageErrors).toEqual([]);
    expect(serverErrors).toEqual([]);
  });

  test('17. Cross-Browser Core Compatibility (Login, Trips, EWB, Public Track) @webkit', async ({ page }) => {
    const { pageErrors, serverErrors } = attachRuntimeMonitors(page);
    await loginAsAdmin(page);
    await page.waitForLoadState('networkidle', { timeout: 10_000 }).catch(() => {});

    await page.goto('/trips');
    await expect(page.getByText('Awaiting Fleet').first()).toBeVisible({ timeout: 15_000 });
    await page.waitForLoadState('networkidle', { timeout: 10_000 }).catch(() => {});

    await page.goto('/trips/eway-bills');
    await expect(page.getByText(/GST E-Way Bill & Part-B Control/i)).toBeVisible({ timeout: 15_000 });
    await page.waitForLoadState('networkidle', { timeout: 10_000 }).catch(() => {});

    await page.goto('/track/f863bc0e-9b6b-447d-a723-fe34a9fb9ac2');
    await expect(page.getByText(/Avalhalli|Majestic|Live Consignment/i).first()).toBeVisible({ timeout: 15_000 });
    await page.waitForLoadState('networkidle', { timeout: 10_000 }).catch(() => {});

    expect(pageErrors).toEqual([]);
    expect(serverErrors).toEqual([]);
  });
});
