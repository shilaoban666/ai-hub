import { test, expect } from '@playwright/test'
import { appPath, realData, realLogin, uiEnabled } from './helpers'

test('本地同步任务：调度保存、暂停恢复、手动派发与明细', async ({ page, context }) => {
  test.skip(!uiEnabled() || process.env.LOCAL_E2E_FAKE_DRIVE !== '1' || !process.env.LOCAL_E2E_SYNC_KB_ID, 'Requires an explicitly enabled, isolated local fake-drive backend')
  const kbId = process.env.LOCAL_E2E_SYNC_KB_ID!
  const headers = await realLogin(page)
  const jobs = await realData(await context.request.get('/api/knowledge/sync/jobs', { headers }))
  const job = jobs.find((item: { id: string }) => item.id === kbId)
  expect(!!job, 'fake-drive knowledge base must exist').toBe(true)
  const original = job.schedule
  const previousRuns = await realData(await context.request.get('/api/knowledge/sync/runs', { headers, params: { kbId, pageSize: 100 } }))
  const previousIds = new Set(previousRuns.list.map((run: { id: string }) => run.id))
  try {
    await page.goto(appPath('/knowledge/sync'))
    const row = page.getByTestId('sync-jobs').locator('tr.ant-table-row').filter({ hasText: job.name })
    await row.getByTestId('job-schedule').click()
    const modal = page.getByRole('dialog', { name: `同步调度 · ${job.name}` })
    await modal.getByRole('radio', { name: '按间隔', exact: true }).check()
    await modal.getByRole('spinbutton').first().fill('60')
    await modal.getByRole('checkbox', { name: '暂停自动同步', exact: true }).uncheck()
    const saved = page.waitForResponse((response) => response.request().method() === 'PUT' && new URL(response.url()).pathname === `/api/knowledge/bases/${kbId}/schedule`)
    await modal.locator('.ant-modal-footer .ant-btn-primary').click()
    expect((await (await saved).json()).data.schedule.intervalMin).toBe(60)
    const pause = page.waitForResponse((response) => response.request().method() === 'PUT' && new URL(response.url()).pathname === `/api/knowledge/bases/${kbId}/schedule`)
    await row.getByRole('button', { name: '暂停', exact: true }).click()
    expect((await (await pause).json()).data.schedule.paused).toBe(true)
    const resume = page.waitForResponse((response) => response.request().method() === 'PUT' && new URL(response.url()).pathname === `/api/knowledge/bases/${kbId}/schedule`)
    await row.getByRole('button', { name: '恢复', exact: true }).click()
    expect((await (await resume).json()).data.schedule.paused).toBe(false)
    const dispatched = page.waitForResponse((response) => response.request().method() === 'POST' && new URL(response.url()).pathname === `/api/knowledge/bases/${kbId}/sync`)
    await row.getByTestId('job-run').click()
    expect((await (await dispatched).json()).code).toBe(0)
    let runId = ''
    await expect.poll(async () => {
      const runs = await realData(await context.request.get('/api/knowledge/sync/runs', { headers, params: { kbId, pageSize: 100 } }))
      runId = runs.list.find((run: { id: string; trigger: string }) => !previousIds.has(run.id) && run.trigger === 'manual')?.id ?? ''
      return !!runId
    }, { timeout: 90_000 }).toBe(true)
    await row.getByRole('button', { name: '同步记录', exact: true }).click()
    await page.getByTestId('sync-runs').locator(`tr[data-row-key="${runId}"]`).getByTestId('sync-run-detail').click()
    await expect(page.getByTestId('sync-run-drawer')).toBeVisible()
    await expect(page.getByTestId('sync-pipeline')).toBeVisible()
    await expect(page.getByTestId('sync-items')).toBeVisible()
    const retry = page.getByTestId('item-retry').first()
    if (process.env.LOCAL_E2E_REQUIRE_RETRY === '1') {
      await expect(retry, 'fixture must contain a failed file item').toBeVisible()
      const response = page.waitForResponse((result) => result.request().method() === 'POST' && /\/api\/knowledge\/sync\/items\/\d+\/retry$/.test(new URL(result.url()).pathname))
      await retry.click()
      expect((await (await response).json()).code).toBe(0)
    }
    // This proves accepted manual dispatch/UI state only, never real DingTalk cloud synchronization.
  } finally { await realData(await context.request.put(`/api/knowledge/bases/${kbId}/schedule`, { headers, data: original })) }
})
