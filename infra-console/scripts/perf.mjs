/**
 * 性能验证脚本：
 *  1. 统计首屏（登录页）需要加载的 JS/CSS 体积（gzip）
 *  2. 用 Playwright 测登录页 LCP / CLS、路由切换耗时、长会话滚动帧率
 * 前置：npm run build:preview（产物在 dist-preview）；npx playwright install chromium
 * 运行：npm run perf
 */
import { readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs'
import { join, extname } from 'node:path'
import { gzipSync } from 'node:zlib'
import { spawn } from 'node:child_process'
import { chromium, selectors } from '@playwright/test'

selectors.setTestIdAttribute('data-test')

const DIST = 'dist-preview'
const PORT = 4174
const BASE = `http://localhost:${PORT}/`
const TARGET = { firstScreenJsKB: 300, lcpMs: 1500, routeSwitchMs: 300, fps: 50 }

function gz(file) {
  return gzipSync(readFileSync(file), { level: 9 }).length
}
function walk(dir) {
  return readdirSync(dir).flatMap((f) => {
    const p = join(dir, f)
    return statSync(p).isDirectory() ? walk(p) : [p]
  })
}

// ---------- 1. 包体积 ----------
const html = readFileSync(join(DIST, 'index.html'), 'utf8')
const entryRefs = [...html.matchAll(/(?:src|href)="\.?\/?(assets\/[^"]+\.(?:js|css))"/g)].map((m) => m[1])
const all = walk(join(DIST, 'assets')).filter((f) => ['.js', '.css'].includes(extname(f)))
let firstScreen = 0
for (const ref of new Set(entryRefs)) firstScreen += gz(join(DIST, ref))
const allSizes = all.map((f) => ({ file: f.replace(/\\/g, '/').split('/').pop(), gzipKB: +(gz(f) / 1024).toFixed(1) })).sort((a, b) => b.gzipKB - a.gzipKB)
const totalGz = allSizes.reduce((s, x) => s + x.gzipKB, 0)

// ---------- 2. 运行时 ----------
const server = spawn(process.platform === 'win32' ? 'npx.cmd' : 'npx', ['vite', 'preview', '--mode', 'preview', '--outDir', DIST, '--port', String(PORT), '--strictPort'], {
  stdio: 'ignore',
  shell: process.platform === 'win32',
})
const wait = (ms) => new Promise((r) => setTimeout(r, ms))
for (let i = 0; i < 60; i++) {
  try {
    const r = await fetch(BASE)
    if (r.ok) break
  } catch {
    /* not ready */
  }
  await wait(500)
}

const browser = await chromium.launch()
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } })
const page = await ctx.newPage()
// 模拟一般办公网络：40ms RTT、10Mbps
const cdp = await ctx.newCDPSession(page)
await cdp.send('Network.emulateNetworkConditions', { offline: false, latency: 40, downloadThroughput: (10 * 1024 * 1024) / 8, uploadThroughput: (5 * 1024 * 1024) / 8 })
await cdp.send('Network.setCacheDisabled', { cacheDisabled: true })

await page.goto(`${BASE}#/login`, { waitUntil: 'load' })
await page.getByTestId('login-page').waitFor()
await wait(1500)
const vitals = await page.evaluate(() => window.__vitals || {})
const transferred = await page.evaluate(() =>
  performance
    .getEntriesByType('resource')
    .filter((e) => /\.(js|css)$/.test(e.name))
    .reduce((s, e) => s + (e.transferSize || e.encodedBodySize || 0), 0),
)

// 登录
await cdp.send('Network.setCacheDisabled', { cacheDisabled: false })
await page.getByTestId('login-mode').getByText(/账号密码|Password/).click()
await page.locator('input[data-test="login-account"], [data-test="login-account"] input').first().fill('admin')
await page.locator('input[data-test="login-password"], [data-test="login-password"] input').first().fill('Admin@123')
await page.getByTestId('login-submit').click()
await page.getByTestId('agent-wall').waitFor()
await wait(800)

// 路由切换耗时（点击菜单 → 目标页主体可见），首次（含懒加载）与二次（缓存）
const routes = [
  ['menu-analysis', 'chat-table'],
  ['menu-memory', 'memory-performance'],
  ['menu-knowledge', 'kb-list'],
  ['menu-agents', 'agent-wall'],
]
const switches = []
for (const round of ['first', 'cached']) {
  for (const [menu, target] of routes) {
    const t0 = Date.now()
    await page.getByTestId(menu).click()
    await page.getByTestId(target).waitFor({ state: 'visible' })
    switches.push({ round, page: target, ms: Date.now() - t0 })
    await wait(300)
  }
}

// 长会话（400 条消息）滚动帧率
await page.goto(`${BASE}#/analysis/records?session=s_long`)
await page.getByTestId('session-drawer').locator('.vl').waitFor()
const fps = await page.evaluate(async () => {
  const el = document.querySelector('[data-test="session-drawer"] .vl')
  let frames = 0
  let running = true
  const count = () => {
    frames++
    if (running) requestAnimationFrame(count)
  }
  requestAnimationFrame(count)
  const start = performance.now()
  for (let i = 0; i < 120; i++) {
    el.scrollTop += 180
    await new Promise((r) => requestAnimationFrame(r))
  }
  running = false
  return Math.round((frames / (performance.now() - start)) * 1000)
})
const domNodes = await page.evaluate(() => document.querySelectorAll('[data-test="session-drawer"] .vl [data-index]').length)

await browser.close()
server.kill()

const route = {
  first: Math.max(...switches.filter((s) => s.round === 'first').map((s) => s.ms)),
  cached: Math.max(...switches.filter((s) => s.round === 'cached').map((s) => s.ms)),
}
const report = {
  bundle: {
    firstScreenGzipKB: +(firstScreen / 1024).toFixed(1),
    firstScreenTransferredKB: +(transferred / 1024).toFixed(1),
    totalGzipKB: +totalGz.toFixed(1),
    largest: allSizes.slice(0, 8),
  },
  vitals,
  routeSwitchMs: switches,
  routeSwitchMax: route,
  longList: { fps, renderedRows: domNodes, totalMessages: 400 },
  checks: {
    firstScreenJs: { target: `< ${TARGET.firstScreenJsKB} KB`, pass: firstScreen / 1024 < TARGET.firstScreenJsKB },
    lcp: { target: `< ${TARGET.lcpMs} ms`, value: vitals.LCP, pass: (vitals.LCP ?? 99999) < TARGET.lcpMs },
    cls: { target: '< 0.1', value: vitals.CLS ?? 0, pass: (vitals.CLS ?? 0) < 0.1 },
    routeSwitch: { target: `< ${TARGET.routeSwitchMs} ms (cached)`, value: route.cached, pass: route.cached < TARGET.routeSwitchMs },
    scrollFps: { target: `>= ${TARGET.fps}`, value: fps, pass: fps >= TARGET.fps },
  },
}
writeFileSync('perf-report.json', JSON.stringify(report, null, 2))
console.log(JSON.stringify(report, null, 2))
const failed = Object.entries(report.checks).filter(([, v]) => !v.pass)
console.log(failed.length ? `\n❌ 未达标：${failed.map(([k]) => k).join(', ')}` : '\n✅ 全部性能指标达标')
process.exit(failed.length ? 1 : 0)
