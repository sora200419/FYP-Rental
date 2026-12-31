import { expect, test, type Page } from '@playwright/test';

const landlordEmail = process.env.E2E_LANDLORD_EMAIL;
const landlordPassword = process.env.E2E_LANDLORD_PASSWORD;
const tenantEmail = process.env.E2E_TENANT_EMAIL;
const tenantPassword = process.env.E2E_TENANT_PASSWORD;
const adminEmail = process.env.E2E_ADMIN_EMAIL;
const adminPassword = process.env.E2E_ADMIN_PASSWORD;

async function signIn(page: Page, email: string, password: string) {
  await page.goto('/login');
  await page.locator('input[type="email"]').fill(email);
  await page.locator('input[type="password"]').fill(password);
  await page.locator('button[type="submit"]').click();
  await page.waitForURL('**/dashboard/**', { timeout: 15_000 });
}

async function visitAndAssertClean(page: Page, routes: readonly string[]) {
  const pageErrors: string[] = [];
  page.on('pageerror', (err) => pageErrors.push(err.message));

  for (const route of routes) {
    const response = await page.goto(route);
    expect(response?.status(), `Unexpected HTTP status on ${route}`).toBeLessThan(400);
    await expect(page.locator('body')).not.toBeEmpty();
  }

  expect(pageErrors, `Uncaught page errors: ${pageErrors.join(' | ')}`).toEqual([]);
}

test.describe('Authenticated landlord flows', () => {
  test.skip(
    !landlordEmail || !landlordPassword,
    'Set E2E_LANDLORD_EMAIL and E2E_LANDLORD_PASSWORD to run authenticated landlord E2E checks.',
  );

  test('signs in and loads landlord portfolio, tenancy, payments, maintenance, messages, and profile cleanly', async ({
    page,
  }) => {
    await signIn(page, landlordEmail ?? '', landlordPassword ?? '');
    await visitAndAssertClean(page, [
      '/dashboard/landlord',
      '/dashboard/landlord/properties',
      '/dashboard/landlord/properties/seed-prop-kl-01',
      '/dashboard/landlord/tenancies',
      '/dashboard/landlord/tenancies/seed-tenancy-active-01',
      '/dashboard/landlord/payments',
      '/dashboard/landlord/maintenance',
      '/dashboard/landlord/messages',
      '/dashboard/profile',
    ]);
  });
});

test.describe('Authenticated tenant flows (Bahasa Malaysia)', () => {
  test.skip(
    !tenantEmail || !tenantPassword,
    'Set E2E_TENANT_EMAIL and E2E_TENANT_PASSWORD to run authenticated tenant E2E checks.',
  );

  test('signs in as BM tenant and loads dashboard, tenancy, payments, conditions, maintenance, messages, and profile cleanly', async ({
    page,
  }) => {
    await signIn(page, tenantEmail ?? '', tenantPassword ?? '');
    await expect(page.getByRole('navigation')).toContainText(/Papan Pemuka|Penyewaan Saya/i);

    await visitAndAssertClean(page, [
      '/dashboard/tenant',
      '/dashboard/tenant/tenancy/seed-tenancy-active-01',
      '/dashboard/tenant/payments',
      '/dashboard/tenant/conditions',
      '/dashboard/tenant/maintenance',
      '/dashboard/tenant/messages',
      '/dashboard/profile',
    ]);
  });
});

test.describe('Authenticated admin flows', () => {
  test.skip(
    !adminEmail || !adminPassword,
    'Set E2E_ADMIN_EMAIL and E2E_ADMIN_PASSWORD to run authenticated admin E2E checks.',
  );

  test('signs in as admin and loads dashboard, KYC, properties, users (with Revoke), and audit log cleanly', async ({
    page,
  }) => {
    await signIn(page, adminEmail ?? '', adminPassword ?? '');
    await visitAndAssertClean(page, [
      '/dashboard/admin',
      '/dashboard/admin/kyc',
      '/dashboard/admin/properties',
      '/dashboard/admin/users',
      '/dashboard/admin/audit-log',
    ]);

    await page.goto('/dashboard/admin/users');
    await expect(page.getByRole('button', { name: 'Revoke' }).first()).toBeVisible();
  });
});
