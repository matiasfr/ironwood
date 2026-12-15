import { defineConfig } from '@playwright/test'

export default defineConfig({
  testDir: './tests/e2e',
  timeout: 60_000,
  fullyParallel: true,
  workers: process.env.CI ? 2 : 4,
  reporter: 'list',
  expect: { timeout: 12_000 },
  use: {
    baseURL: 'http://127.0.0.1:4173/',
    viewport: { width: 1366, height: 768 },
    screenshot: 'only-on-failure',
    trace: 'retain-on-failure',
    actionTimeout: 10_000,
  },
  projects: [
    { name: 'webkit', use: { browserName: 'webkit' } },
    { name: 'chromium', use: {
      browserName: 'chromium',
      launchOptions: { args: process.platform === 'win32' ? ['--enable-gpu', '--use-angle=d3d11'] : [] },
    } },
    { name: 'firefox', use: { browserName: 'firefox' } },
  ],
  webServer: {
    command: 'npm run verify:serve',
    url: 'http://127.0.0.1:4173/tests/visual/fixture.html',
    reuseExistingServer: !process.env.CI,
    timeout: 60_000,
  },
})
