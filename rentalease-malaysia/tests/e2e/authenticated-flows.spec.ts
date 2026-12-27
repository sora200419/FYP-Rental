import { expect, test } from '@playwright/test';

const email = process.env.E2E_LANDLORD_EMAIL;
const password = process.env.E2E_LANDLORD_PASSWORD;

test.describe('Authenticated landlord flows', () => {
  test.skip(
    !email || !password,
    'Set E2E_LANDLORD_EMAIL and E2E_LANDLORD_PASSWORD to run authenticated E2E checks.',
  );

  test('signs in and loads landlord dashboard, payments, maintenance, and profile cleanly', async ({
    page,
  }) => {
    const pageErrors: string[] = [];
    page.on('pageerror', (err) => pageErrors.push(err.message));

    await page.goto('/login');
    await page.locator('input[type="email"]').fill(email ?? '');
    await page.locator('input[type="password"]').fill(password ?? '');
    await page.locator('button[type="submit"]').click();

    await page.waitForURL('**/dashboard/**', { timeout: 15_000 });

    for (const route of [
      '/dashboard/landlord',
      '/dashboard/landlord/payments',
      '/dashboard/landlord/maintenance',
      '/dashboard/profile',
    ]) {
      const response = await page.goto(route);
      expect(response?.status(), `Unexpected HTTP status on ${route}`).toBeLessThan(400);
      await expect(page.locator('body')).not.toBeEmpty();
    }

    expect(pageErrors, `Uncaught page errors: ${pageErrors.join(' | ')}`).toEqual([]);
  });
});
