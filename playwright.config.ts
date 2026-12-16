import { defineConfig } from '@playwright/test'
import { createHash } from 'node:crypto'

// Deterministic per-checkout port so parallel git worktrees never collide and
// reuseExistingServer only matches this checkout's own verification server.
const port = Number(process.env.PW_PORT ||
  (4200 + (parseInt(createHash('sha256').update(process.cwd()).digest('hex').slice(0, 4), 16) % 700)))
const baseURL = `http://127.0.0.1:${port}/`

export default defineConfig({
  testDir: './tests/e2e',
  timeout: 60_000,
  fullyParallel: true,
  // Cap macOS to 2 parallel GPU browser workers so overnight WebKit/Chromium Metal
  // sweeps do not exhaust WindowServer IOSurface limits.
  workers: process.env.CI || process.platform === 'darwin' ? 2 : 4,
  reporter: 'list',
  expect: { timeout: 12_000 },
  use: {
    baseURL,
    viewport: { width: 1366, height: 768 },
    screenshot: 'only-on-failure',
    trace: 'retain-on-failure',
    actionTimeout: 10_000,
  },
  projects: [
    { name: 'webkit', use: { browserName: 'webkit' } },
    { name: 'chromium', use: {
      browserName: 'chromium',
      launchOptions: {
        args: process.platform === 'win32'
          ? ['--enable-gpu', '--use-angle=d3d11']
          : process.platform === 'darwin'
            ? ['--use-gl=angle', '--use-angle=metal']
            : [],
      },
    } },
    { name: 'firefox', use: { browserName: 'firefox' } },
  ],
  webServer: {
    command: `node tools/verify-serve.mjs --port ${port}`,
    url: `${baseURL}tests/visual/fixture.html`,
    reuseExistingServer: !process.env.CI,
    timeout: 60_000,
  },
})
