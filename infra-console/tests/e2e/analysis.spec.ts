import { expect, test } from '@playwright/test'
import { go, login, watchErrors } from './helpers'

test.describe('部门/员工分析', () => {
  test('部门分析：指标卡、图表渲染、下钻到员工详细分析', async ({ page }) => {
    const errors = watchErrors(page)
    await login(page)
    await go(page, '/analysis/dept')
    await expect(page.getByTestId('stat-card')).toHaveCount(5)
    await expect(page.getByTestId('chart').first().locator('canvas')).toBeVisible()
    await expect(page.getByTestId('dept-table').locator('tbody tr.ant-table-row').first()).toBeVisible()
    await expect(page.getByTestId('tag-cloud')).toBeVisible()
    await page.getByTestId('drill-user').first().click()
    await expect(page).toHaveURL(/analysis\/user-detail.*deptIds=/)
    await expect(page.getByTestId('user-table').locator('tbody tr.ant-table-row').first()).toBeVisible()
    expect(errors).toEqual([])
  })

  test('员工总体分析：8 个指标、话题分布与提问排行', async ({ page }) => {
    const errors = watchErrors(page)
    await login(page)
    await go(page, '/analysis/user')
    await expect(page.getByTestId('stat-card')).toHaveCount(8)
    // 图表进入可视区才初始化（懒加载），先滚动到位
    await page.getByTestId('topic-dist').scrollIntoViewIfNeeded()
    await expect(page.getByTestId('topic-dist').locator('canvas')).toBeVisible()
    await page.getByTestId('top-users').scrollIntoViewIfNeeded()
    await expect(page.getByTestId('top-users').locator('canvas')).toBeVisible()
    expect(errors).toEqual([])
  })

  test('员工详细分析：筛选 → 详情进入员工画像（雷达图）→ 聊天记录', async ({ page }) => {
    const errors = watchErrors(page)
    await login(page)
    await go(page, '/analysis/user-detail')
    const rows = page.getByTestId('user-table').locator('tbody tr.ant-table-row')
    await expect(rows.first()).toBeVisible()
    await page.getByTestId('detail-status').click()
    await page.locator('.ant-select-item-option').nth(2).click() // 全部员工
    await expect(rows.first()).toBeVisible()
    await page.getByTestId('profile-btn').first().click()
    await expect(page).toHaveURL(/analysis\/profile\//)
    await page.getByTestId('radar-topics').scrollIntoViewIfNeeded()
    await expect(page.getByTestId('radar-topics').locator('canvas')).toBeVisible()
    await expect(page.getByTestId('profile-insight')).toBeVisible()
    await page.getByTestId('view-records').click()
    await expect(page).toHaveURL(/analysis\/records.*userIds=/)
    expect(errors).toEqual([])
  })

  test('未命中问题加入知识库待补充', async ({ page }) => {
    await login(page)
    await go(page, '/analysis/dept')
    const item = page.getByTestId('unanswered-item').first()
    await expect(item).toBeVisible()
    await item.getByTestId('add-pending').click()
    await expect(page.locator('.ant-message')).toContainText('待补充')
  })
})
