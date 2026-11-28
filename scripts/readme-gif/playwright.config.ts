import { defineConfig, devices } from '@playwright/test';

// npm run readme:gif — captures the six steps for docs/images/six-steps.gif (needs `npm run build` first).
export default defineConfig({
  testDir: '.',
  testMatch: '*.gen.ts',
  workers: 1,
  timeout: 120_000,
  webServer: { command: 'npm run preview -- --port 4173', port: 4173, reuseExistingServer: true, cwd: '../..' },
  use: { baseURL: 'http://localhost:4173', ...devices['Desktop Chrome'] },
});
