import { test, expect } from '@playwright/test'
import { appPath, enableLocalLiveMode, realData, realLogin, uiEnabled } from './helpers'

test('真实目录逐层进入与同名文件版本、时间戳和对象键', async ({ page, context }) => {
  test.skip(!uiEnabled(), 'Enable local UI acceptance explicitly')
  const headers = await realLogin(page)
  await enableLocalLiveMode(context.request, headers)
  const nonce = Date.now().toString(36)
  const kb = await realData(await context.request.post('/api/knowledge/bases', { headers, data: { name: `目录验收${nonce}`, category: 'policy', sourceType: 'upload', syncStrategy: 'manual', visibility: { mode: 'all', deptIds: [] } } }))
  try {
    await page.goto(appPath(`/knowledge/base/${kb.id}`))
    await page.getByRole('tab', { name: '文件目录' }).click()
    for (const folder of ['制度目录', '假勤子目录']) {
      await page.getByTestId('ft-new-folder').click()
      const modal = page.getByRole('dialog', { name: '新建文件夹', exact: true })
      await modal.getByRole('textbox').fill(folder)
      await modal.locator('.ant-modal-footer .ant-btn-primary').click()
      await expect(modal).toBeHidden()
    }
    let docId = ''
    for (const version of [1, 2]) {
      const complete = page.waitForResponse((response) => response.request().method() === 'POST' && /\/api\/knowledge\/uploads\/[^/]+\/complete$/.test(new URL(response.url()).pathname))
      await page.getByTestId('ft-upload').locator('input[type=file]').setInputFiles({ name: '假勤制度.md', mimeType: 'text/markdown', buffer: Buffer.from(`# 假勤制度\n\n本地浏览器目录验收 ${nonce}，第 ${version} 版：员工可按制度申请年假与调休。\n`.repeat(30)) })
      const body = await (await complete).json()
      expect(body.code).toBe(0)
      docId = body.data.id
      await expect.poll(async () => (await realData(await context.request.get(`/api/knowledge/documents/${docId}/versions`, { headers }))).find((item: { id: string }) => item.id === body.data.versionId)?.status, { timeout: 90_000 }).toBe('ready')
    }
    // Reload discards locally invented empty folders, so these rows now prove the persisted object tree.
    await page.reload()
    await page.getByRole('tab', { name: '文件目录' }).click()
    await page.getByTestId('ft-folder').filter({ hasText: '制度目录' }).click()
    await page.getByTestId('ft-folder').filter({ hasText: '假勤子目录' }).click()
    await page.getByTestId('ft-file').locator('.ant-collapse-header').click()
    await expect(page.getByTestId('ft-version')).toHaveCount(2)
    const versions = await realData(await context.request.get(`/api/knowledge/documents/${docId}/versions`, { headers }))
    expect(versions).toHaveLength(2)
    expect(new Set(versions.map((version: { ossKey: string }) => version.ossKey)).size).toBe(2)
    for (const row of await page.getByTestId('ft-version').all()) {
      await expect(row).toContainText(/\d{8}T\d{6}/)
      await expect(row).toContainText('/制度目录/假勤子目录/')
    }
    await page.getByTestId('ft-file').getByRole('button', { name: '版本', exact: true }).click()
    await expect(page.getByTestId('version-item')).toHaveCount(2)
    await expect(page.getByTestId('version-oss').first()).toContainText('/制度目录/假勤子目录/')
    await expect.poll(async () => {
      const result = await realData(await context.request.post(`/api/knowledge/bases/${kb.id}/hit-test`, { headers, data: { question: '员工如何申请年假与调休', topK: 5 } }))
      expect(Array.isArray(result)).toBe(true)
      return result.some((hit: { chunk: { docId: string; content: string } }) => hit.chunk.docId === docId && hit.chunk.content.includes('申请年假'))
    }, { timeout: 120_000, intervals: [1000, 2000, 5000] }).toBe(true)
  } finally { await context.request.delete(`/api/knowledge/bases/${kb.id}`, { headers }) }
})
