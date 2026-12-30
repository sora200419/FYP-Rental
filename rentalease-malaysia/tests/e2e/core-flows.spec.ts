import crypto from 'node:crypto';
import { expect, test } from '@playwright/test';

test.describe('Core DB-free flows', () => {
  test('landing page persists EN/BM cookie across reload and computes stamp duty in RM', async ({
    page,
  }) => {
    await page.goto('/');
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();

    // Switch to Bahasa Malaysia
    await page.getByRole('button', { name: 'BM', exact: true }).click();
    await expect(page.getByRole('link', { name: 'Log Masuk' }).first()).toBeVisible();

    const cookies = await page.context().cookies();
    expect(cookies.find((c) => c.name === 're_lang')?.value).toBe('ms');

    // Reload and confirm server-rendered BM preference persists from cookie
    await page.reload();
    await expect(page.getByRole('link', { name: 'Log Masuk' }).first()).toBeVisible();

    // Live LHDN Stamp Duty Calculator updates RM output
    await page.locator('#sd-rent').fill('2400');
    await page.locator('#sd-duration').fill('12');
    await page.locator('#sd-copies').fill('1');
    await expect(page.locator('#calculator')).toContainText(/RM\s+\d+\.\d{2}/);
  });

  test('renders /privacy and /terms with Malaysian statutory disclosures', async ({ page }) => {
    await page.goto('/privacy');
    await expect(page.locator('main')).toContainText(/PDPA 2010/i);
    await expect(page.locator('main')).toContainText(/MyKad|IC/i);

    await page.goto('/terms');
    await expect(page.locator('main')).toContainText(/Terms/i);
  });

  test('serves SEO routes, icons, and sitemap links with 200 OK', async ({ request }) => {
    for (const path of [
      '/robots.txt',
      '/sitemap.xml',
      '/icon',
      '/apple-icon',
      '/opengraph-image',
    ]) {
      const res = await request.get(path);
      expect(res.status(), `Expected 200 for ${path}`).toBe(200);
    }

    const sitemapXml = await (await request.get('/sitemap.xml')).text();
    expect(sitemapXml).toContain('/verify');
    expect(sitemapXml).toContain('/privacy');
    expect(sitemapXml).toContain('/terms');
  });

  test('/verify computes client-side SHA-256 matching node:crypto without uploading file', async ({
    page,
  }) => {
    const sampleContent = Buffer.from('RentalEase E2E zero-upload SHA-256 verification sample\n');
    const expectedHash = crypto.createHash('sha256').update(sampleContent).digest('hex');

    let capturedPayload: { query?: string } | null = null;
    await page.route('**/api/verify/public', async (route) => {
      capturedPayload = (await route.request().postDataJSON()) as { query?: string };
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          found: false,
          queryType: 'sha256',
          recordType: null,
          label: null,
          referenceCode: null,
          payloadHash: expectedHash,
          anchorStatus: null,
          recordedAt: null,
          chain: null,
        }),
      });
    });

    await page.goto('/verify');
    const verifyRequestPromise = page.waitForRequest(
      (req) => req.url().includes('/api/verify/public') && req.method() === 'POST',
    );
    await page.locator('input[type="file"]').setInputFiles({
      name: 'sample-agreement.txt',
      mimeType: 'text/plain',
      buffer: sampleContent,
    });

    await expect(page.locator('main')).toContainText(expectedHash);
    const verifyRequest = await verifyRequestPromise;
    expect(verifyRequest.postDataJSON()).toEqual({ query: expectedHash });
    expect(capturedPayload).toEqual({ query: expectedHash });
  });

  test('redirects unauthenticated dashboard routes to /login', async ({ page }) => {
    await page.goto('/dashboard/landlord/maintenance');
    await expect(page).toHaveURL(/\/login/);

    await page.goto('/dashboard/tenant/payments');
    await expect(page).toHaveURL(/\/login/);
  });

  test('/login BM toggle switches button to Log Masuk and persists across reload', async ({
    page,
  }) => {
    await page.goto('/login');
    await page.getByRole('button', { name: 'BM', exact: true }).click();
    await expect(page.getByRole('button', { name: 'Log Masuk' })).toBeVisible();

    await page.reload();
    await expect(page.getByRole('button', { name: 'Log Masuk' })).toBeVisible();
  });

  test('/register blocks submission without Terms/PDPA consent checkbox', async ({ page }) => {
    let registerCalls = 0;
    await page.route('**/api/register', async (route) => {
      registerCalls += 1;
      await route.abort();
    });

    await page.goto('/register');
    await page.locator('input[name="name"]').fill('E2E Test User');
    await page.locator('input[name="email"]').fill('e2e-test@example.com');
    await page.locator('input[name="phone"]').fill('012-3456789');
    await page.locator('input[name="icNumber"]').fill('900101145678');
    await page.locator('input[name="password"]').fill('StrongPass123!');
    await page.locator('input[name="confirmPassword"]').fill('StrongPass123!');
    // Intentionally leave acceptedTerms unchecked
    await page.locator('button[type="submit"]').click();

    await expect(
      page.getByText(/You must agree to the Terms of Service and Privacy Policy/i),
    ).toBeVisible();
    expect(registerCalls).toBe(0);
  });

  test('/register BM toggle switches submit button to Daftar Akaun and persists across reload', async ({
    page,
  }) => {
    await page.goto('/register');
    await page.getByRole('button', { name: 'BM', exact: true }).click();
    await expect(page.getByRole('button', { name: 'Daftar Akaun' })).toBeVisible();

    await page.reload();
    await expect(page.getByRole('button', { name: 'Daftar Akaun' })).toBeVisible();
  });
});
