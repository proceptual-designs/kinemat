import { defineConfig, devices } from '@playwright/test';

// Run `npx playwright install` once, then `npm run build && npm run test:e2e`.
// To test a deployment instead of the local build: KINEMAT_URL=https://kinemat.pages.dev npm run test:e2e
const live = process.env.KINEMAT_URL?.replace(/\/$/, '');

export default defineConfig({
  testDir: 'e2e',
  webServer: live ? undefined : { command: 'npm run preview -- --port 4173', port: 4173, reuseExistingServer: true },
  use: { baseURL: live ?? 'http://localhost:4173' },
  projects: [
    { name: 'chromium', use: { ...devices['Desktop Chrome'] } },
    { name: 'firefox', use: { ...devices['Desktop Firefox'] } },
    { name: 'webkit', use: { ...devices['Desktop Safari'] } },
    { name: 'phone-android', use: { ...devices['Pixel 7'] } },
    { name: 'phone-ios', use: { ...devices['iPhone 14'] } },
  ],
});
