import { expect, test } from '@playwright/test'
import { go, login, watchErrors, field } from './helpers'

test.describe('知识库管理', () => {
  test('新建知识库 → 上传文档 → 状态流转到已生效 → 命中测试', async ({ page }) => {
    const errors = watchErrors(page)
    await login(page)
    await go(page, '/knowledge/base')
    await page.getByTestId('kb-create').click()
    await field(page, 'kb-name').fill('E2E 测试库')
    await page.getByTestId('kb-source-type').getByText('手动上传').click()
    await page.locator('.ant-modal-footer .ant-btn-primary').click()
    await expect(page.getByTestId('kb-detail')).toBeVisible()
    await expect(page.locator('h1')).toContainText('E2E 测试库')

    await page.getByTestId('uploader').locator('input[type=file]').setInputFiles({
      name: '报销制度.md',
      mimeType: 'text/markdown',
      buffer: Buffer.from('# 报销制度\n差旅报销标准：一线城市住宿 600 元/晚。'.repeat(2000)),
    })
    const row = page.getByTestId('doc-table').locator('tr', { hasText: '报销制度.md' })
    await expect(row).toBeVisible({ timeout: 15000 })
    await expect(row.locator('[data-status="ready"]')).toBeVisible({ timeout: 40000 })

    await page.getByRole('tab', { name: '命中测试' }).click()
    await field(page, 'hit-question').fill('差旅住宿标准')
    await page.getByTestId('hit-run').click()
    await expect(page.getByTestId('hit-item').first()).toBeVisible()
    expect(errors).toEqual([])
  })

  test('失败文档可批量重试；切片预览可编辑', async ({ page }) => {
    await login(page)
    await go(page, '/knowledge/base/kb3')
    const failedRow = page.getByTestId('doc-table').locator('tr.ant-table-row', { has: page.locator('[data-status="failed"]') }).first()
    await expect(failedRow).toBeVisible()
    await failedRow.locator('.ant-checkbox-input').check()
    await page.getByTestId('retry-failed').click()
    await expect(page.locator('.ant-message')).toContainText('重试')

    await page.getByTestId('doc-preview').first().click()
    const drawer = page.getByTestId('chunk-drawer')
    await expect(drawer.getByTestId('chunk-item').first()).toBeVisible()
    await drawer.getByTestId('chunk-edit').first().click()
    await field(drawer, 'chunk-draft').fill('已修改的切片内容')
    await drawer.getByTestId('chunk-save').click()
    await expect(drawer.getByTestId('chunk-item').first()).toContainText('已修改的切片内容')
  })

  test('卡片/列表视图切换并记忆', async ({ page }) => {
    await login(page)
    await go(page, '/knowledge/base')
    await expect(page.getByTestId('kb-card').first()).toBeVisible()
    await page.getByTestId('kb-view').locator('.ant-segmented-item').nth(1).click()
    await expect(page.getByTestId('kb-card')).toHaveCount(0)
    await page.reload()
    await expect(page.getByTestId('kb-card')).toHaveCount(0)
  })

  test('Milvus：连接测试、Collection 详情、检索调试、清空需输入名称', async ({ page }) => {
    await login(page)
    await go(page, '/knowledge/vector')
    await expect(page.getByTestId('milvus-conn')).toContainText('Milvus')
    await page.getByTestId('test-conn').click()
    await expect(page.locator('.ant-message')).toContainText('连接正常')

    await page.getByTestId('collection-table').locator('a.mono').first().click()
    await expect(page.getByTestId('collection-drawer')).toContainText('Schema')
    await page.keyboard.press('Escape')

    await page.getByTestId('search-collection').click()
    await page.locator('.ant-select-item-option:not(.ant-select-item-option-disabled)').first().click()
    await field(page, 'search-text').fill('年假')
    await page.getByTestId('search-run').click()
    await expect(page.getByTestId('vector-hit').first()).toBeVisible()

    await page.getByTestId('col-clear').first().click()
    await field(page, 'confirm-name').fill('wrong')
    await page.locator('.ant-modal-confirm-btns .ant-btn-dangerous').click()
    await expect(page.locator('.ant-message')).toContainText('名称不匹配')
  })
})
