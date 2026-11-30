import { defineConfig, devices } from '@playwright/test';

export default defineConfig({
  testDir: './e2e',
  retries: 1,
  timeout: 20_000,
  expect: { timeout: 5_000 },
  reporter: [
    ['list'],
    // JSON lives in results/ because the HTML reporter wipes playwright-report/ on every run.
    ['json', { outputFile: 'results/report.json' }],
    ['html', { open: 'never' }],
  ],
  use: {
    baseURL: 'https://www.saucedemo.com',
    actionTimeout: 5_000,
    trace: 'on-first-retry',
    screenshot: 'only-on-failure',
  },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
});
