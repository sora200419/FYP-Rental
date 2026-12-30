import fs from 'node:fs';
import { defineConfig, devices } from '@playwright/test';

const SYSTEM_CHROME = '/usr/bin/google-chrome';
const useSystemChrome = fs.existsSync(SYSTEM_CHROME);
const externalBaseUrl = process.env.PLAYWRIGHT_BASE_URL;
const baseURL = externalBaseUrl || 'http://127.0.0.1:3100';

export default defineConfig({
  testDir: './tests/e2e',
  fullyParallel: false,
  forbidOnly: Boolean(process.env.CI),
  retries: process.env.CI ? 1 : 0,
  workers: 1,
  reporter: process.env.CI ? [['github'], ['list']] : [['list'], ['html', { open: 'never' }]],
  use: {
    baseURL,
    trace: 'on-first-retry',
    screenshot: 'only-on-failure',
    launchOptions: {
      ...(useSystemChrome ? { executablePath: SYSTEM_CHROME } : {}),
      ...(process.env.CI ? { args: ['--no-sandbox'] } : {}),
    },
  },
  projects: [
    {
      name: 'chromium',
      use: { ...devices['Desktop Chrome'] },
    },
  ],
  webServer: externalBaseUrl
    ? undefined
    : {
        command: 'npm run start -- -p 3100 -H 127.0.0.1',
        url: 'http://127.0.0.1:3100/robots.txt',
        reuseExistingServer: !process.env.CI,
        timeout: 60_000,
        env: {
          ...process.env,
          DATABASE_URL:
            process.env.DATABASE_URL || 'postgresql://ci:ci@localhost:5432/rentalease_ci',
          NEXTAUTH_SECRET: process.env.NEXTAUTH_SECRET || 'playwright-local-ci-secret-32chars!',
          NEXTAUTH_URL: 'http://127.0.0.1:3100',
          REQUIRE_EMAIL_VERIFICATION: 'false',
        },
      },
});
