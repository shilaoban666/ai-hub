import { expect, test } from '@playwright/test'
import { go, login, watchErrors } from './helpers'

test.describe('知识库同步与版本', () => {
  test('同步任务 tab：预算卡片、同步记录、详情里的流水线', async ({ page }) => {
    const errors = watchErrors(page)
    await login(page)
    await go(page, '/knowledge/sync')
    await expect(page.getByTestId('sync-budget')).toContainText('本月钉钉调用量')
    const runs = page.getByTestId('sync-runs')
    await expect(runs.locator('tr.ant-table-row').first()).toBeVisible()
    await runs.getByTestId('sync-run-detail').first().click()
    await expect(page.getByTestId('sync-pipeline').getByTestId('pipeline-node')).toHaveCount(4)
    await page.keyboard.press('Escape')
    await expect(page.getByTestId('index-releases').locator('tr.ant-table-row').first()).toBeVisible()
    expect(errors).toEqual([])
  })

  test('同步设置可保存', async ({ page }) => {
    await login(page)
    await go(page, '/knowledge/sync')
    await page.getByTestId('sync-settings').click()
    await page.locator('.ant-modal-footer:visible .ant-btn-primary').click()
    await expect(page.locator('.ant-message')).toContainText('设置已保存')
  })

  test('版本抽屉：待确认文档设为当前后标签变化', async ({ page }) => {
    await login(page)
    await go(page, '/knowledge/base/kb1')
    const row = page.getByTestId('doc-table').locator('tr.ant-table-row', { has: page.getByTestId('doc-review') }).first()
    await expect(row).toBeVisible()
    await row.getByTestId('doc-versions').click()
    const drawer = page.getByTestId('version-drawer')
    await expect(drawer.getByTestId('version-item')).toHaveCount(2)
    await drawer.getByTestId('version-pin').first().click()
    await expect(page.locator('.ant-message')).toContainText('已设为当前版本')
    await expect(drawer.getByTestId('version-current')).toHaveCount(1)
  })

  test('审计员只读：没有设置与同步按钮', async ({ page }) => {
    await login(page, 'audit')
    await go(page, '/knowledge/sync')
    await expect(page.getByTestId('sync-budget')).toBeVisible()
    await expect(page.getByTestId('sync-settings')).toHaveCount(0)
  })
})
