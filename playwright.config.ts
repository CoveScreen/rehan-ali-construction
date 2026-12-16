import { defineConfig } from '@playwright/test'

// The workspace is a client-only Vite app. These tests start a dedicated Vite
// server on a fixed port so they never collide with `npm run dev`.
// On Windows the locally installed Chrome is used; elsewhere install the
// Playwright browsers with `npx playwright install chromium` (or set
// PLAYWRIGHT_CHANNEL=msedge / chromium).
const channel = process.env.PLAYWRIGHT_CHANNEL ?? (process.platform === 'win32' ? 'chrome' : undefined)

export default defineConfig({
  testDir: './e2e',
  timeout: 60_000,
  expect: { timeout: 10_000 },
  fullyParallel: false,
  workers: 1,
  reporter: [['list']],
  use: {
    baseURL: 'http://127.0.0.1:5173',
    ...(channel ? { channel } : {}),
    viewport: { width: 1440, height: 1000 },
    // The app honours prefers-reduced-motion; this also keeps scrollIntoView
    // instantaneous so pointer coordinates stay stable during tests.
    reducedMotion: 'reduce',
    trace: 'retain-on-failure'
  },
  webServer: {
    command: 'npx vite --host 127.0.0.1 --port 5173 --strictPort',
    url: 'http://127.0.0.1:5173',
    reuseExistingServer: true,
    timeout: 120_000
  }
})
