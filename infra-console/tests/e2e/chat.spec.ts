import { expect, test } from '@playwright/test'
import { go, login, watchErrors, field } from './helpers'

test.describe('聊天记录查询', () => {
  test('关键词检索 + 高亮 + URL 同步 + 详情抽屉', async ({ page }) => {
    const errors = watchErrors(page)
    await login(page)
    await go(page, '/analysis/records')
    await expect(page.getByTestId('chat-table').locator('tbody tr.ant-table-row').first()).toBeVisible()
    await field(page, 'filter-keyword').fill('年假')
    await page.getByTestId('search-btn').click()
    await expect(page).toHaveURL(/keyword=/)
    const firstRow = page.getByTestId('chat-table').locator('tbody tr.ant-table-row').first()
    await expect(firstRow.locator('mark.hl')).toContainText('年假')
    await firstRow.getByTestId('view-session').click()
    await expect(page).toHaveURL(/session=/)
    const drawer = page.getByTestId('session-drawer')
    await expect(drawer.getByTestId('chat-bubbles')).toBeVisible()
    await expect(drawer.locator('mark.hl').first()).toBeVisible()
    // 刷新后筛选条件与抽屉都能还原
    await page.reload()
    await expect(field(page, 'filter-keyword')).toHaveValue('年假')
    await expect(page.getByTestId('session-drawer').getByTestId('chat-bubbles')).toBeVisible()
    expect(errors).toEqual([])
  })

  test('高级筛选：未命中 + 踩', async ({ page }) => {
    await login(page)
    await go(page, '/analysis/records')
    await page.getByTestId('toggle-advanced').click()
    await page.getByTestId('filter-hit').click()
    await page.locator('.ant-select-item-option').filter({ hasText: '未命中' }).click()
    await page.getByTestId('search-btn').click()
    await expect(page).toHaveURL(/hit=miss/)
    const tags = page.getByTestId('chat-table').locator('tbody tr.ant-table-row .ant-tag')
    await expect(tags.first()).toContainText('未命中')
  })

  test('超长会话使用虚拟滚动', async ({ page }) => {
    await login(page)
    await go(page, '/analysis/records?session=s_long')
    const drawer = page.getByTestId('session-drawer')
    await expect(drawer.locator('.vl')).toBeVisible()
    const rendered = await drawer.locator('.vl [data-index]').count()
    expect(rendered).toBeLessThan(60) // 400 条消息只渲染可视区附近
  })

  test('导出 CSV', async ({ page }) => {
    await login(page)
    await go(page, '/analysis/records')
    await page.getByTestId('export-btn').click()
    const done = page.locator('.ant-notification-notice').filter({ hasText: '导出完成' })
    await expect(done).toBeVisible({ timeout: 15000 })
    const download = page.waitForEvent('download')
    await done.click()
    expect((await download).suggestedFilename()).toMatch(/\.csv$/)
  })
})
