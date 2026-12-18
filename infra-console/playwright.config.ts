import { defineConfig, devices } from '@playwright/test'

/**
 * E2E 使用 preview 演示包（生产级构建 + 浏览器端 Mock），不依赖后端。
 * 首次运行前：npx playwright install chromium
 */
export default defineConfig({
  testDir: 'tests/e2e',
  timeout: 60_000,
  expect: { timeout: 10_000 },
  fullyParallel: false,
  workers: 1,
  // 容器里偶发 Node 工作进程崩溃（SIGSEGV，与用例无关）：CI 重试一次，报告里记为 flaky 而不是掩盖
  retries: process.env.CI ? 1 : 0,
  reporter: [['list'], ['html', { open: 'never' }]],
  use: {
    baseURL: 'http://localhost:4173/',
    testIdAttribute: 'data-test',
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
    viewport: { width: 1440, height: 900 },
    locale: 'zh-CN',
    // WSL 测试脚本用系统自带的 Chromium（PW_CHROMIUM_PATH）；本机开发仍用 npx playwright install 下载的浏览器
    launchOptions: process.env.PW_CHROMIUM_PATH ? { executablePath: process.env.PW_CHROMIUM_PATH, args: ['--no-sandbox', '--disable-dev-shm-usage'] } : {},
  },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'], viewport: { width: 1440, height: 900 } } }],
  webServer: {
    command: 'npm run build:preview && npm run serve:demo',
    url: 'http://localhost:4173/',
    reuseExistingServer: true,
    timeout: 180_000,
  },
})
