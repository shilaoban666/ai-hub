import { expect, test } from '@playwright/test'
import { go, login, watchErrors } from './helpers'

test.describe('布局、主题与语言', () => {
  test('所有页面可访问且无运行时错误', async ({ page }) => {
    const errors = watchErrors(page)
    await login(page)
    const pages: Array<[string, string]> = [
      ['/agents', 'agent-wall'],
      ['/agents/kb-assistant/model', 'robot-model'],
      ['/agents/kb-assistant/token', 'robot-token'],
      ['/dialog/attrs', 'robot-preference'],
      ['/dialog/language', 'robot-language'],
      ['/dialog/safety', 'robot-safety'],
      ['/analysis/records', 'chat-table'],
      ['/memory/settings', 'memory-settings'],
      ['/memory/limits', 'memory-limits'],
      ['/memory/items', 'robot-memory'],
      ['/memory/review', 'memory-review'],
      ['/insight/overview', 'insight-overview'],
      ['/insight/flow', 'insight-flow'],
      ['/insight/kb', 'insight-kb'],
      ['/insight/engagement', 'insight-engagement'],
      ['/insight/depts', 'insight-depts'],
      ['/org/employees', 'org-employees'],
      ['/org/families', 'org-families'],
      ['/knowledge/contributions', 'kb-contributions'],
      ['/memory/performance', 'memory-performance'],
      ['/routing/dashboard', 'routing-dashboard'],
      ['/routing/local-models', 'routing-local'],
      ['/routing/cloud-models', 'routing-cloud'],
      ['/routing/traces', 'routing-traces'],
      ['/ops/alerts', 'ops-alerts'],
      ['/ops/performance', 'ops-performance'],
      ['/harness/capabilities', 'robot-capabilities'],
      ['/analysis/dept', 'analysis-dept'],
      ['/analysis/user', 'analysis-user'],
      ['/knowledge/base', 'kb-list'],
      ['/knowledge/vector', 'vector-page'],
      ['/knowledge/base/kb1', 'kb-detail'],
    ]
    for (const [path, id] of pages) {
      await go(page, path)
      await expect(page.getByTestId(id)).toBeVisible()
    }
    await go(page, '/not-exist')
    await expect(page.getByTestId('page-404')).toBeVisible()
    expect(errors).toEqual([])
  })

  test('侧边栏菜单顺序', async ({ page }) => {
    await login(page)
    const keys = await page.getByTestId('sidebar').locator('[data-test^="menu-"]').evaluateAll((els) => els.map((e) => e.getAttribute('data-test')))
    expect(keys).toEqual(['agents', 'insight', 'analysis', 'org', 'dialog', 'memory', 'knowledge', 'harness', 'ops', 'routing', 'system'].map((k) => `menu-${k}`))
  })

  test('侧边栏菜单、多标签、收起', async ({ page }) => {
    await login(page)
    // 菜单进第一个 tab：记忆系统管理 → 记忆性能分析；部门/员工聊天分析 → 聊天记录查询
    await page.getByTestId('menu-memory').click()
    await expect(page).toHaveURL(/memory\/performance/)
    await page.getByTestId('menu-analysis').click()
    await expect(page).toHaveURL(/analysis\/records/)
    await expect(page.getByTestId('tab-memory-performance')).toBeVisible()
    await expect(page.getByTestId('tab-analysis-records')).toHaveClass(/active/)
    await page.getByTestId('tab-memory-performance').click()
    await expect(page).toHaveURL(/memory\/performance/)
    await page.getByTestId('tab-close-analysis-records').click()
    await expect(page.getByTestId('tab-analysis-records')).toHaveCount(0)
    const sidebar = page.getByTestId('sidebar')
    const w1 = (await sidebar.boundingBox())!.width
    await page.getByTestId('sidebar-toggle').click()
    await page.waitForTimeout(400)
    const w2 = (await sidebar.boundingBox())!.width
    expect(w1).toBeGreaterThan(200)
    expect(w2).toBeLessThan(80)
  })

  test('暗色模式切换并在刷新后保持', async ({ page }) => {
    await login(page)
    await page.getByTestId('theme-switch').click()
    await page.getByTestId('theme-dark').click()
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark')
    const bg = await page.evaluate(() => getComputedStyle(document.body).backgroundColor)
    expect(bg).toBe('rgb(20, 20, 20)')
    await page.reload()
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark')
    await page.getByTestId('theme-switch').click()
    await page.getByTestId('theme-light').click()
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'light')
  })

  test('中英文切换无需刷新，刷新后保持', async ({ page }) => {
    await login(page)
    await expect(page.getByTestId('menu-memory')).toContainText('记忆系统管理')
    await page.getByTestId('locale-switch').click()
    await page.getByTestId('locale-en-US').click()
    await expect(page.getByTestId('menu-memory')).toContainText('Memory System')
    await expect(page.locator('html')).toHaveAttribute('lang', 'en-US')
    await page.reload()
    await expect(page.getByTestId('menu-memory')).toContainText('Memory System')
    await page.getByTestId('locale-switch').click()
    await page.getByTestId('locale-zh-CN').click()
    await expect(page.getByTestId('menu-memory')).toContainText('记忆系统管理')
  })

  test('旧地址自动跳到新菜单，并保留查询参数', async ({ page }) => {
    await login(page)
    for (const [from, to] of [
      ['/robot/model', /agents\/kb-assistant\/model/],
      ['/robot/preference', /dialog\/attrs/],
      ['/robot/memory', /memory\/items/],
      ['/robot/capabilities', /harness\/capabilities/],
      ['/chat-records?keyword=年假', /analysis\/records\?keyword=/],
      ['/memory/records', /analysis\/records/],
      ['/dialog/preference', /dialog\/attrs/],
    ] as const) {
      await go(page, from)
      await expect(page).toHaveURL(to)
    }
    await go(page, '/agents/unknown/model')
    await expect(page.getByTestId('agent-not-found')).toBeVisible()
  })

  test('全局搜索跳转页面', async ({ page }) => {
    await login(page)
    await page.getByTestId('global-search').click()
    await page.keyboard.type('向量')
    await page.keyboard.press('Enter')
    await expect(page).toHaveURL(/knowledge\/vector/)
  })
})
