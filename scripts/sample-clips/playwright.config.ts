import { defineConfig, devices } from '@playwright/test';

// npm run samples:make — regenerates public/sample-clips/ (needs `npm run build` first).
export default defineConfig({
  testDir: '.',
  testMatch: '*.gen.ts',
  workers: 1,
  webServer: { command: 'npm run preview -- --port 4173', port: 4173, reuseExistingServer: true, cwd: '../..' },
  use: { baseURL: 'http://localhost:4173', ...devices['Desktop Chrome'] },
});
