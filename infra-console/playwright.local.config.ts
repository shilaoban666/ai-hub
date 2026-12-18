import { defineConfig } from '@playwright/test'

/** Real backend only. No preview build, browser mocks, traces, credentials or signed-URL artifacts. */
export default defineConfig({
  testDir: 'tests/e2e-local',
  timeout: 15 * 60_000,
  expect: { timeout: 20_000 },
  workers: 1,
  retries: 0,
  reporter: [['list']],
  outputDir: '.testdata/local-browser-results',
  use: {
    baseURL: process.env.LOCAL_E2E_BASE_URL || 'http://127.0.0.1:5178',
    channel: process.env.LOCAL_E2E_BROWSER || 'chrome',
    headless: true,
    testIdAttribute: 'data-test',
    trace: 'off', screenshot: 'off', video: 'off',
    actionTimeout: 25_000, navigationTimeout: 30_000,
    locale: 'zh-CN', viewport: { width: 1440, height: 900 },
  },
  webServer: process.env.LOCAL_E2E_BASE_URL ? undefined : {
    command: `"${process.execPath}" node_modules/vite/bin/vite.js --host 127.0.0.1 --port 5178 --strictPort`,
    url: 'http://127.0.0.1:5178',
    reuseExistingServer: false,
    timeout: 120_000,
    env: { VITE_DATA_MODE: 'live', VITE_USE_MOCK: 'false', VITE_ROUTER_HISTORY: 'hash', VITE_API_PROXY: process.env.LOCAL_E2E_BACKEND || 'http://127.0.0.1:18080' },
  },
})
