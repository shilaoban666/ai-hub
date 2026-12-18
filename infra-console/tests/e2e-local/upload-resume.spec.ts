import { test, expect, type Page, type Request, type Response, type APIResponse } from '@playwright/test'
import { mkdir, open, rm, writeFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { appPath } from './helpers'

const BYTES = 500 * 1024 * 1024
const field = (page: Page, name: string) => page.locator(`input[data-test="${name}"], [data-test="${name}"] input`).first()
function partOf(request: Request) {
  // Decode in memory only; tokens/URLs must never be included in failure messages or reports.
  const url = new URL(request.url())
  if (request.method() !== 'PUT' || url.pathname !== '/api/knowledge/blob') return undefined
  const token = url.searchParams.get('token')
  if (!token) return undefined
  try { return Number(JSON.parse(Buffer.from(token.split('.')[0]!, 'base64url').toString()).part) || undefined } catch { return undefined }
}
async function data(response: APIResponse) {
  expect(response.status(), 'real backend response status').toBe(200)
  const body = await response.json()
  expect(body.code, 'real backend business status').toBe(0)
  return body.data
}

test('本地真实后端：500 MB 上传中刷新，重选文件只传缺片', async ({ page, context }, testInfo) => {
  test.skip(process.env.LOCAL_E2E_RUN_UPLOAD !== '1', 'Set LOCAL_E2E_RUN_UPLOAD=1 after the local deployment is ready; this writes a real 500 MB file.')
  const account = process.env.LOCAL_E2E_ACCOUNT
  const password = process.env.LOCAL_E2E_PASSWORD
  if (!account || !password) throw new Error('Use scripts/run-local-e2e.mjs or provide local acceptance credentials')
  const nonce = Date.now().toString(36)
  const evidenceDirectory = resolve('deliverables', 'local-browser')
  await mkdir(evidenceDirectory, { recursive: true })
  const evidence: Record<string, unknown> = { startedAt: new Date().toISOString(), bytes: BYTES, nonce }
  const checkpoint = async (stage: string, details: Record<string, unknown> = {}) => {
    Object.assign(evidence, details, { stage, updatedAt: new Date().toISOString() })
    await writeFile(resolve(evidenceDirectory, 'resume-summary-20261015.json'), JSON.stringify(evidence, null, 2))
    console.log(`[local acceptance] ${stage}`)
  }
  const directory = resolve('.testdata', 'real-upload')
  const file = resolve(directory, `browser-resume-${nonce}.txt`)
  await mkdir(directory, { recursive: true })
  const handle = await open(file, 'w')
  try {
    const header = Buffer.from(`# Real browser resume ${nonce}\n\n` + 'This local acceptance document verifies browser refresh and missing-part recovery.\n'.repeat(200))
    await handle.write(header)
    const padding = Buffer.alloc(1024 * 1024, 32)
    for (let left = BYTES - header.length; left > 0; left -= padding.length) await handle.write(padding.subarray(0, Math.min(left, padding.length)))
  } finally { await handle.close() }

  let kbId = ''
  let headers: Record<string, string> = {}
  let originalSettings: Record<string, unknown> | undefined
  let resuming = false
  const gates: Array<() => void> = []
  const resumedPuts: number[] = []
  let abortRequests = 0
  let createdSessions = 0
  const failedBrowserStatuses: number[] = []
  const failedPollingStatuses: number[] = []
  const failedUiRequests: Array<{ kind: string; method: string; status: number }> = []
  page.on('response', (response: Response) => {
    const path = new URL(response.url()).pathname
    if (response.status() >= 500 && path.startsWith('/api/knowledge/')) {
      if (/^\/api\/knowledge\/uploads\/[^/]+$/.test(path)) failedBrowserStatuses.push(response.status())
      failedUiRequests.push({ kind: path === '/api/knowledge/blob' ? 'blob' : path.startsWith('/api/knowledge/uploads/') ? 'upload-session' : 'knowledge-ui', method: response.request().method(), status: response.status() })
    }
  })
  page.on('request', (request) => {
    if (request.method() === 'DELETE' && /\/api\/knowledge\/uploads\//.test(new URL(request.url()).pathname)) abortRequests++
    if (request.method() === 'POST' && new URL(request.url()).pathname === `/api/knowledge/bases/${kbId}/uploads`) createdSessions++
  })
  await page.route('**/api/knowledge/blob?**', async (route) => {
    const part = partOf(route.request())
    if (!part) throw new Error('Expected a local multipart proxy request')
    if (!resuming && part > 3) {
      await new Promise<void>((release) => gates.push(release))
      await route.abort('aborted').catch(() => undefined)
      return
    }
    if (resuming) resumedPuts.push(part)
    await route.continue()
  })

  try {
    await page.goto(appPath('/login'))
    await page.getByTestId('login-mode').getByText(/账号密码|Password/).click()
    await field(page, 'login-account').fill(account)
    await field(page, 'login-password').fill(password)
    await page.getByTestId('login-submit').click()
    await expect(page.getByTestId('sidebar')).toBeVisible()
    const token = await page.evaluate(() => JSON.parse(sessionStorage.getItem('fancyqube-token') || 'null')?.accessToken)
    expect(typeof token, 'real login must issue a backend session').toBe('string')
    headers = { Authorization: `Bearer ${token}` }
    const settings = await data(await context.request.get('/api/knowledge/sync/settings', { headers }))
    if (settings.maxFileMb < 500) {
      originalSettings = settings
      await data(await context.request.put('/api/knowledge/sync/settings', { headers, data: { ...settings, maxFileMb: 500 } }))
    }
    await checkpoint('configured', { originalMaxFileMb: settings.maxFileMb, temporaryMaxFileMb: Math.max(settings.maxFileMb, 500) })
    const kb = await data(await context.request.post('/api/knowledge/bases', { headers, data: { name: `浏览器续传${nonce}`, category: 'policy', sourceType: 'upload', syncStrategy: 'manual', chunkRule: { mode: 'paragraph', size: 500, overlap: 50 }, visibility: { mode: 'all', deptIds: [] } } }))
    kbId = kb.id
    await page.goto(appPath(`/knowledge/base/${kbId}`))
    await page.getByRole('tab', { name: '文件目录' }).click()
    const created = page.waitForResponse((response) => response.request().method() === 'POST' && new URL(response.url()).pathname === `/api/knowledge/bases/${kbId}/uploads`)
    await page.getByTestId('ft-upload').locator('input[type=file]').setInputFiles(file)
    const sessionBody = await (await created).json()
    expect(sessionBody.code, '500 MB upload session accepted').toBe(0)
    const uploadId: string = sessionBody.data.uploadId
    expect(sessionBody.data.mode).toBe('multipart')
    const partCount = Math.ceil(BYTES / sessionBody.data.partSize)
    await checkpoint('multipart-created', { partCount, partSize: sessionBody.data.partSize })
    let accepted: number[] = []
    await expect.poll(async () => {
      const status = await data(await context.request.get(`/api/knowledge/uploads/${uploadId}`, { headers }))
      accepted = (status.uploadedParts ?? []).map((part: { partNumber: number }) => part.partNumber)
      return accepted.length
    }, { timeout: 120_000, intervals: [1000, 2000] }).toBe(3)
    await checkpoint('three-parts-accepted', { acceptedBeforeRefresh: accepted })
    const before = await page.evaluate(() => Object.keys(localStorage).filter((key) => key.startsWith('fancyqube-upload:v1:')).length)
    expect(before).toBe(1)
    const reload = page.reload()
    gates.splice(0).forEach((release) => release())
    await reload
    resuming = true
    await page.getByRole('tab', { name: '文件目录' }).click()
    const resumed = page.waitForResponse((response) => response.request().method() === 'GET' && new URL(response.url()).pathname === `/api/knowledge/uploads/${uploadId}`)
    await page.getByTestId('ft-upload').locator('input[type=file]').setInputFiles(file)
    expect((await (await resumed).json()).data.status).toBe('created')
    await expect.poll(async () => {
      const response = await context.request.get(`/api/knowledge/uploads/${uploadId}`, { headers })
      if (response.status() >= 500) {
        failedPollingStatuses.push(response.status())
        await checkpoint('upload-status-server-error', { failedPollingStatuses, failedBrowserStatuses, resumedParts: resumedPuts, abortRequests, createdSessions })
      }
      return (await data(response)).status
    }, { timeout: 8 * 60_000, intervals: [1000, 2000, 5000] }).toBe('completed')
    const expected = Array.from({ length: partCount }, (_, index) => index + 1).filter((part) => !accepted.includes(part))
    await checkpoint('upload-completed', { resumedParts: resumedPuts, expectedMissingParts: expected, abortRequests, createdSessions, failedPollingStatuses, failedBrowserStatuses })
    expect(failedPollingStatuses, 'upload status polling has no server errors').toHaveLength(0)
    expect(failedBrowserStatuses, 'browser upload status reads have no server errors').toHaveLength(0)
    expect([...resumedPuts].sort((a, b) => a - b), 'only missing parts are transmitted after reload').toEqual(expected)
    expect(abortRequests, 'reload must not cancel the server upload session').toBe(0)
    expect(createdSessions, 'refresh must reuse the original upload session').toBe(1)
    await expect.poll(() => page.evaluate(() => Object.keys(localStorage).filter((key) => key.startsWith('fancyqube-upload:v1:')).length)).toBe(0)
    await checkpoint('resume-assertions-passed', { persistedRecords: 0 })
    const completed = await data(await context.request.get(`/api/knowledge/uploads/${uploadId}`, { headers }))
    expect(typeof completed.documentId, 'completed upload returns its document identifier').toBe('string')
    expect(typeof completed.versionId, 'completed upload returns its version identifier').toBe('string')
    await expect.poll(async () => {
      const docs = await data(await context.request.get(`/api/knowledge/bases/${kbId}/documents`, { headers }))
      return docs.list.find((doc: { id: string }) => doc.id === completed.documentId)?.status
    }, { timeout: 4 * 60_000, intervals: [1000, 2000, 5000] }).toBe('ready')
    const versions = await data(await context.request.get(`/api/knowledge/documents/${completed.documentId}/versions`, { headers }))
    expect(versions, 'refresh must create exactly one document version').toHaveLength(1)
    await checkpoint('document-ready', { versions: versions.length, documentReady: true })
    await expect.poll(async () => {
      const hits = await data(await context.request.post(`/api/knowledge/bases/${kbId}/hit-test`, { headers, data: { question: 'browser refresh missing-part recovery', topK: 5 } }))
      return hits.some((hit: { chunk: { docId: string; content: string } }) => hit.chunk.docId === completed.documentId && hit.chunk.content.includes('browser refresh'))
    }, { timeout: 120_000, intervals: [2000, 5000] }).toBe(true)
    await checkpoint('content-search-passed', { contentSearch: true })
    await page.getByTestId('ft-file').getByRole('button', { name: '版本', exact: true }).click()
    await expect(page.getByTestId('version-item')).toHaveCount(1)
    await expect(page.getByTestId('version-oss')).toContainText('KB/')
    expect(failedUiRequests, 'knowledge UI requests have no server errors').toHaveLength(0)
    await checkpoint('passed', { versionDrawer: true, failedUiRequests, finishedAt: new Date().toISOString() })
    await writeFile(testInfo.outputPath('resume-summary.json'), JSON.stringify({ bytes: BYTES, acceptedBeforeRefresh: accepted, resumedParts: resumedPuts, partCount, abortRequests, createdSessions, versions: versions.length, documentReady: true, contentSearch: true }, null, 2))
  } finally {
    gates.splice(0).forEach((release) => release())
    await checkpoint(String(evidence.stage), { resumedParts: [...resumedPuts], abortRequests, createdSessions, failedPollingStatuses: [...failedPollingStatuses], failedBrowserStatuses: [...failedBrowserStatuses], failedUiRequests: [...failedUiRequests] })
    try {
      try {
        if (kbId) {
          await data(await context.request.delete(`/api/knowledge/bases/${kbId}`, { headers }))
          await checkpoint(String(evidence.stage), { testKnowledgeBaseSoftDeleted: true })
        }
      } finally {
        if (originalSettings) await data(await context.request.put('/api/knowledge/sync/settings', { headers, data: originalSettings }))
        const restored = await data(await context.request.get('/api/knowledge/sync/settings', { headers }))
        expect(restored.maxFileMb, 'temporary upload size limit is restored').toBe(evidence.originalMaxFileMb)
        await checkpoint(String(evidence.stage), { maxFileMbRestored: true, restoredMaxFileMb: restored.maxFileMb })
      }
    } finally { await rm(file, { force: true }); await checkpoint(String(evidence.stage), { windowsTemporaryFileRemoved: true }) }
  }
})
