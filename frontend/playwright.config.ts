import { defineConfig, devices } from '@playwright/test';

/**
 * E2E tests. By default Playwright starts the Angular dev server on port 4321.
 * Set BASE_URL to an origin (e.g. http://localhost:8080 for the podman deployment) to test a
 * running app instead.
 * Set GEMINI_LIVE=1 to also run the test that calls the real Gemini API.
 */
const PORT = 4321;
const baseURL = process.env['BASE_URL'] ?? `http://localhost:${PORT}`;

export default defineConfig({
  testDir: './e2e',
  fullyParallel: true,
  forbidOnly: !!process.env['CI'],
  retries: process.env['CI'] ? 1 : 0,
  reporter: [['list'], ['html', { open: 'never', outputFolder: 'playwright-report' }]],
  outputDir: 'test-results',
  use: {
    baseURL,
    trace: 'retain-on-failure',
  },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
  webServer: process.env['BASE_URL']
    ? undefined
    : {
        command: `npm start -- --port ${PORT}`,
        url: baseURL,
        reuseExistingServer: !process.env['CI'],
        timeout: 120_000,
      },
});
