/**
 * Mock ⇄ 后端契约测试（docs/15 §14.2「mock handlers 与后端同结构断言」）。
 *
 * 后端唯一依据：`fancyqube_robot/admin/routes_kb_files.py`
 * （字段最终落在 `admin/kb_views.py` 的 doc_dto / run_dto、`kbsync/uploads.py`、
 *  `kbsync/objstore.py` · `kbsync/oss_store.py` 的 `status()` 上）。
 *
 * 做法沿用 `tests/unit/mock.spec.ts`：直接经 `src/mock/router.ts` 的 `match` 派发 handler，
 * 不经过 axios / 真实网络 / 计时器，结果完全确定；handler 由 `src/mock/index.ts` 统一注册
 * （与 dev 的 mock 模式同一套路由，因此也验证了接线）。
 *
 * 字段清单一律写成字面量并 `satisfies` models.ts 接口的 keyof：
 * - mock / 后端任一侧改名 → 运行期 expect 失败；
 * - models.ts 接口改名或字段写错 → `vue-tsc --noEmit` 失败。
 */
import { describe, expect, it } from 'vitest'
import '@/mock'
import { match } from '@/mock/router'
import type {
  DoctorCheck,
  DoctorRun,
  DoctorStatus,
  KbDocument,
  KbTree,
  KbTreeVersion,
  PageResult,
  ReconcileResult,
  SyncEvent,
  SyncItem,
  SyncJob,
  SyncOverview,
  SyncRun,
  SyncSchedule,
  UploadSession,
} from '@/types/models'

// ============================================================ 后端字段清单
const JOB_KEYS = [
  'id', 'name', 'category', 'sourceType', 'sourceName', 'enabled', 'schedule', 'scheduleText',
  'nextSyncAt', 'lastSyncAt', 'lastStatus', 'running', 'idleRuns', 'lastRun', 'ossPrefix',
] as const satisfies readonly (keyof SyncJob & string)[]

const SCHEDULE_KEYS = [
  'mode', 'intervalMin', 'adaptive', 'maxIntervalMin', 'dailyAt', 'workHours', 'paused',
] as const satisfies readonly (keyof SyncSchedule & string)[]

const RUN_KEYS = [
  'id', 'kbId', 'kbName', 'trigger', 'status', 'startedAt', 'finishedAt', 'durationMs',
  'counts', 'apiCalls', 'apiFailed', 'bytes', 'error', 'operator',
] as const satisfies readonly (keyof SyncRun & string)[]

const SAVE_SCHEDULE_KEYS = ['schedule', 'scheduleText', 'nextSyncAt'] as const

const ITEM_KEYS = [
  'id', 'versionId', 'path', 'name', 'action', 'stage', 'status', 'bytes', 'error', 'createdAt',
  'finishedAt', 'ossKey', 'ossState', 'versionStatus', 'uploadAttempts',
] as const satisfies readonly (keyof SyncItem & string)[]

const RUN_ITEMS_KEYS = [
  'list', 'total', 'page', 'pageSize', 'summary',
] as const satisfies readonly ((keyof PageResult<SyncItem> & string) | 'summary')[]

const OVERVIEW_KEYS = ['store', 'outbox', 'events', 'uploads'] as const satisfies readonly (keyof SyncOverview & string)[]

const OUTBOX_KEYS = [
  'files', 'bytes', 'maxGb', 'minFreeGb', 'freeGb', 'paused', 'local', 'failed', 'uploading',
  'oldestAt', 'maxAttempts',
] as const satisfies readonly (keyof SyncOverview['outbox'] & string)[]

const EVENT_INFO_KEYS = [
  'mode', 'queue', 'running', 'lastReceiveAt', 'lastError', 'backlog', 'last24h', 'avgLatencyS',
] as const satisfies readonly (keyof SyncOverview['events'] & string)[]

const UPLOADS_KEYS = ['open'] as const satisfies readonly (keyof SyncOverview['uploads'] & string)[]

/** 后端 `_store_status()`：base / local / oss 三种 store.status() 都会带 configured，oss 另带 breakerOpen */
const BACKEND_STORE_KEYS = ['backend', 'configured', 'available', 'location', 'lastError', 'breakerOpen'] as const
/** mock 实际返回（缺口见「已知差异」用例） */
const MOCK_STORE_KEYS = [
  'backend', 'available', 'location', 'lastError', 'breakerOpen',
] as const satisfies readonly (keyof SyncOverview['store'] & string)[]

const TREE_KEYS = ['kbId', 'prefix', 'path', 'drive', 'folders', 'files'] as const satisfies readonly (keyof KbTree & string)[]
const FOLDER_KEYS = ['name', 'path', 'files', 'driveUrl'] as const satisfies readonly (keyof KbTree['folders'][number] & string)[]
const FILE_KEYS = [
  'name', 'documentId', 'title', 'versions',
] as const satisfies readonly (keyof KbTree['files'][number] & string)[]
const TREE_VERSION_KEYS = [
  'id', 'stamp', 'key', 'size', 'ossState', 'status', 'current', 'pinned', 'origin', 'label',
  'createdAt', 'uploadedAt', 'failReason', 'modifiedAt', 'uploader', 'driveUrl',
] as const satisfies readonly (keyof KbTreeVersion & string)[]

/** 后端上传会话（uploads.py create）：single / multipart 两种分支 */
const CREATE_SINGLE_KEYS = [
  'uploadId', 'key', 'mode', 'expiresAt', 'url', 'method', 'headers',
] as const satisfies readonly (keyof UploadSession & string)[]
const BACKEND_CREATE_KEYS = [...CREATE_SINGLE_KEYS, 'partSize', 'partCount'] as const

/** 后端 uploads.py status()：14 个字段（uploadedParts 仅在 status === 'created' 时追加） */
const BACKEND_UPLOAD_STATUS_KEYS = [
  'uploadId', 'status', 'key', 'size', 'name', 'kbId', 'folder', 'versionDate', 'expiresAt',
  'documentId', 'versionId', 'error', 'mode', 'partSize',
] as const
const MOCK_UPLOAD_STATUS_KEYS = ['status', 'uploadedParts'] as const

const PART_URL_KEYS = ['urls'] as const
const PART_URL_ITEM_KEYS = ['partNumber', 'url'] as const

/** 后端 complete = `_doc(...) | {"versionId", "key"}`，`_doc` 即 doc_dto */
const DOC_KEYS = [
  'id', 'kbId', 'name', 'title', 'type', 'size', 'source', 'status', 'progress', 'chunkCount',
  'updatedAt', 'failReason', 'failCode', 'versionLabel', 'versionDate', 'versionCount', 'folderPath',
  'review', 'enabled', 'currentVersionId', 'pinnedVersionId',
] as const satisfies readonly (keyof KbDocument & string)[]
const BACKEND_COMPLETE_KEYS = [...DOC_KEYS, 'versionId', 'key'] as const
/** mock 实际返回（缺口见「已知差异」用例） */
const MOCK_COMPLETE_KEYS = [
  'id', 'kbId', 'name', 'type', 'size', 'source', 'status', 'progress', 'chunkCount', 'updatedAt',
  'folder', 'failReason', 'startedAt', 'willFail', 'versionId', 'key',
] as const

const EVENTS_PAGE_KEYS = ['list', 'total', 'page', 'pageSize'] as const
const BACKEND_EVENT_ROW_KEYS = [
  'id', 'event', 'key', 'etag', 'size', 'status', 'versionId', 'detail', 'receivedAt',
] as const satisfies readonly (keyof SyncEvent & string)[]
/** 后端 router.reconcile(deep=True)：数据库侧 3 项 + OSS 列举 3 项 */
const RECONCILE_KEYS = [
  'checked', 'routed', 'missing', 'scanned', 'adopted', 'unknown',
] as const satisfies readonly (keyof ReconcileResult & string)[]
const CLAIM_KEYS = ['status', 'versionId', 'documentId'] as const

// ============================================================ 工具
/** 与后端同结构：字段集合完全一致（排序后比较，与顺序无关） */
function expectSameKeys(body: unknown, expected: readonly string[]) {
  expect(Object.keys(body as object).sort()).toEqual([...expected].sort())
}
const keysOf = (body: unknown) => Object.keys(body as object)
/** 后端有、mock 没有的字段 */
const missingFields = (backend: readonly string[], actual: readonly string[]) => backend.filter((k) => !actual.includes(k))
/** mock 多出来、后端没有的字段 */
const extraFields = (backend: readonly string[], actual: readonly string[]) => actual.filter((k) => !backend.includes(k))

/** 直接派发 mock 路由（同 mock.spec.ts），不走 axios / 网络 / sleep */
async function call(method: string, url: string, body?: unknown): Promise<any> {
  const [path, qs] = url.split('?')
  const hit = match(method, path)
  if (!hit) throw new Error(`mock 路由未注册：${method} ${path}`)
  return hit.route.handler({
    params: hit.params,
    query: Object.fromEntries(new URLSearchParams(qs)),
    body,
    headers: {},
    userId: 'admin',
  })
}

const KB = 'kb1'

// ============================================================ 用例
describe('mock · kbsync 与后端同结构（docs/15 §14.2）', () => {
  it('kbsync handler 经 src/mock/index.ts + router.ts 注册后可命中', () => {
    for (const [method, path] of [
      ['GET', '/knowledge/sync/jobs'],
      ['PUT', '/knowledge/bases/kb1/schedule'],
      ['GET', '/knowledge/sync/runs/run_kb1_0/items'],
      ['GET', '/knowledge/sync/overview'],
      ['GET', '/knowledge/sync/events'],
      ['POST', '/knowledge/sync/events/1/claim'],
      ['POST', '/knowledge/sync/reconcile'],
      ['GET', '/knowledge/bases/kb1/tree'],
      ['POST', '/knowledge/bases/kb1/uploads'],
      ['GET', '/knowledge/uploads/up_x'],
      ['POST', '/knowledge/uploads/up_x/parts'],
      ['POST', '/knowledge/uploads/up_x/complete'],
      ['DELETE', '/knowledge/uploads/up_x'],
    ] as const) {
      expect(match(method, path), `${method} ${path}`).toBeTruthy()
    }
  })

  it('GET /knowledge/sync/jobs：任务、调度与 lastRun 字段与后端一致', async () => {
    const jobs = (await call('GET', '/knowledge/sync/jobs')) as SyncJob[]
    expect(jobs.length).toBeGreaterThan(0)
    // 后端只返回远端来源（REMOTE_SOURCES），upload 知识库（kb6）不在其中
    expect(jobs.some((j) => j.sourceType === 'upload')).toBe(false)
    expect(jobs.some((j) => j.id === 'kb6')).toBe(false)

    let withRun = 0
    for (const job of jobs) {
      expectSameKeys(job, JOB_KEYS)
      expectSameKeys(job.schedule, SCHEDULE_KEYS)
      expect(['interval', 'daily', 'manual']).toContain(job.schedule.mode)
      expect(typeof job.schedule.intervalMin).toBe('number')
      expect(typeof job.schedule.adaptive).toBe('boolean')
      expect(Array.isArray(job.schedule.dailyAt)).toBe(true)
      expect(typeof job.schedule.paused).toBe('boolean')
      expect(job.schedule.workHours === null || typeof job.schedule.workHours === 'object').toBe(true)
      expect(typeof job.scheduleText).toBe('string')
      expect(job.nextSyncAt === null || typeof job.nextSyncAt === 'string').toBe(true)
      expect(job.lastSyncAt === null || typeof job.lastSyncAt === 'string').toBe(true)
      expect(typeof job.enabled).toBe('boolean')
      expect(typeof job.running).toBe('boolean')
      expect(Number.isInteger(job.idleRuns)).toBe(true)
      expect(job.ossPrefix.startsWith('KB/')).toBe(true)
      if (job.lastRun) {
        withRun++
        // lastRun 是后端 views.run_dto(run) 的原样输出
        expectSameKeys(job.lastRun, RUN_KEYS)
        expect(job.lastRun.kbId).toBe(job.id)
      }
    }
    expect(withRun).toBeGreaterThan(0) // mock 每个远端知识库都造了同步记录
  })

  it('PUT /knowledge/bases/{kbId}/schedule：返回三字段、schedule 七字段，校验与后端一致', async () => {
    const body = await call('PUT', `/knowledge/bases/${KB}/schedule`, {
      mode: 'interval', intervalMin: 60, adaptive: true, maxIntervalMin: 240, dailyAt: [], paused: false,
    })
    expectSameKeys(body, SAVE_SCHEDULE_KEYS)
    expectSameKeys(body.schedule, SCHEDULE_KEYS)
    expect(body.scheduleText).toBe('每 1 小时（无变化时逐步放宽，最长 4 小时）')
    expect(typeof body.nextSyncAt === 'string').toBe(true)

    const paused = await call('PUT', `/knowledge/bases/${KB}/schedule`, {
      mode: 'interval', intervalMin: 60, adaptive: false, maxIntervalMin: 240, dailyAt: [], paused: true,
    })
    expectSameKeys(paused, SAVE_SCHEDULE_KEYS)
    expectSameKeys(paused.schedule, SCHEDULE_KEYS)
    expect(paused.scheduleText).toBe('已暂停')
    expect(paused.nextSyncAt).toBeNull()

    const work = await call('PUT', `/knowledge/bases/${KB}/schedule`, {
      mode: 'interval', intervalMin: 120, adaptive: false, maxIntervalMin: 240, dailyAt: [], paused: false,
      workHours: { from: '08:30', to: '19:00', intervalMin: 15 },
    })
    expectSameKeys(work.schedule, SCHEDULE_KEYS)
    expect(work.schedule.workHours).toEqual({ from: '08:30', to: '19:00', intervalMin: 15 })
    expect(work.scheduleText).toBe('每 2 小时；工作时间 08:30-19:00 每 15 分钟')   // 与后端 schedule.describe 同文案
    await expect(call('PUT', `/knowledge/bases/${KB}/schedule`, { workHours: { from: '09:00', to: '09:00' } })).rejects.toThrow('不能相同')

    // 与后端 sync_schedule.validate 同样的边界：间隔 5 分钟 ~ 7 天
    await expect(call('PUT', `/knowledge/bases/${KB}/schedule`, { mode: 'interval', intervalMin: 1 })).rejects.toThrow('间隔范围')
    await expect(call('PUT', `/knowledge/bases/${KB}/schedule`, { mode: 'daily', dailyAt: [] })).rejects.toThrow('每日模式')
  })

  it('GET /knowledge/sync/runs/{runId}/items：分页信封、明细、summary 字段与后端一致', async () => {
    const runs = (await call('GET', '/knowledge/sync/runs?page=1&pageSize=200')) as PageResult<SyncRun>
    expect(runs.list.length).toBeGreaterThan(0)

    let rows = 0
    for (const run of runs.list) {
      const body = (await call('GET', `/knowledge/sync/runs/${run.id}/items?page=1&pageSize=200`)) as
        PageResult<SyncItem> & { summary: Record<string, number> }
      expectSameKeys(body, RUN_ITEMS_KEYS)
      expect(Array.isArray(body.list)).toBe(true)
      expect(Number.isInteger(body.total)).toBe(true)
      expect(Number.isInteger(body.page)).toBe(true)
      expect(Number.isInteger(body.pageSize)).toBe(true)
      expect(body.list.length).toBe(body.total) // pageSize 200 一次取全
      for (const item of body.list) {
        rows++
        expectSameKeys(item, ITEM_KEYS)
        expect(Number.isInteger(item.id)).toBe(true)
        expect(['new', 'changed', 'deleted']).toContain(item.action)
        expect(['fetch', 'upload', 'ingest', 'done']).toContain(item.stage)
        expect(['pending', 'done', 'failed', 'skipped']).toContain(item.status)
        expect(Number.isInteger(item.bytes)).toBe(true)
        expect(Number.isInteger(item.uploadAttempts)).toBe(true)
        expect(item.createdAt === null || typeof item.createdAt === 'string').toBe(true)
        expect(item.finishedAt === null || typeof item.finishedAt === 'string').toBe(true)
      }
      // summary 是「状态 → 整数计数」的映射，且统计整个 run（不受分页影响）
      for (const [status, n] of Object.entries(body.summary)) {
        expect(['pending', 'done', 'failed', 'skipped']).toContain(status)
        expect(Number.isInteger(n)).toBe(true)
        expect(n).toBeGreaterThan(0)
      }
      const sum = Object.values(body.summary).reduce((s, n) => s + n, 0)
      expect(sum).toBeGreaterThanOrEqual(body.list.length)
    }
    expect(rows).toBeGreaterThan(0)

    // status 过滤与 summary 同一口径
    const failed = (await call('GET', `/knowledge/sync/runs/${runs.list[0].id}/items?status=failed&pageSize=200`)) as
      PageResult<SyncItem> & { summary: Record<string, number> }
    expectSameKeys(failed, RUN_ITEMS_KEYS)
    expect(failed.list.every((i) => i.status === 'failed')).toBe(true)
    expect(failed.list.length).toBe(failed.summary.failed ?? 0)

    await expect(call('GET', '/knowledge/sync/runs/run_nope/items')).rejects.toThrow('同步记录不存在')
  })

  it('GET /knowledge/sync/overview：store/outbox/events/uploads 四段字段与后端一致', async () => {
    const body = (await call('GET', '/knowledge/sync/overview')) as SyncOverview
    expectSameKeys(body, OVERVIEW_KEYS)
    expectSameKeys(body.store, MOCK_STORE_KEYS)
    expectSameKeys(body.outbox, OUTBOX_KEYS)
    expectSameKeys(body.events, EVENT_INFO_KEYS)
    expectSameKeys(body.uploads, UPLOADS_KEYS)

    expect(typeof body.store.backend).toBe('string')
    expect(typeof body.store.available).toBe('boolean')
    expect(typeof body.store.location).toBe('string')
    expect(typeof body.store.lastError).toBe('string')
    expect(typeof body.store.breakerOpen).toBe('boolean')
    expect(Number.isInteger(body.outbox.files)).toBe(true)
    expect(Number.isInteger(body.outbox.bytes)).toBe(true)
    expect(typeof body.outbox.freeGb).toBe('number')
    expect(typeof body.outbox.paused).toBe('string')
    expect(body.outbox.oldestAt === null || typeof body.outbox.oldestAt === 'string').toBe(true)
    expect(['mns', 'direct']).toContain(body.events.mode)
    expect(typeof body.events.queue).toBe('string')
    expect(typeof body.events.running).toBe('boolean')
    expect(body.events.lastReceiveAt === null || typeof body.events.lastReceiveAt === 'string').toBe(true)
    expect(typeof body.events.backlog).toBe('object')
    for (const n of Object.values(body.events.backlog)) expect(Number.isInteger(n)).toBe(true)
    for (const n of Object.values(body.events.last24h)) expect(Number.isInteger(n)).toBe(true)
    expect(body.events.avgLatencyS === null || typeof body.events.avgLatencyS === 'number').toBe(true)
    expect(Number.isInteger(body.uploads.open)).toBe(true)
  })

  it('已知差异：overview.store 缺少后端字段 configured（三种 store.status() 都会返回）', async () => {
    const body = (await call('GET', '/knowledge/sync/overview')) as SyncOverview
    const actual = keysOf(body.store)
    expectSameKeys(body.store, MOCK_STORE_KEYS)
    // 缺口写死在这里：不因为 mock 缺失就把断言放宽，改名或补齐后本用例会立刻失败
    expect(missingFields(BACKEND_STORE_KEYS, actual)).toEqual(['configured'])
    expect(extraFields(BACKEND_STORE_KEYS, actual)).toEqual([])
  })

  it('GET /knowledge/bases/{kbId}/tree：目录树三层字段与后端一致', async () => {
    const root = (await call('GET', `/knowledge/bases/${KB}/tree?path=`)) as KbTree
    expectSameKeys(root, TREE_KEYS)
    expect(root.kbId).toBe(KB)
    expect(root.path).toBe('')
    expect(root.prefix).toBe('KB/制度/人事制度/')
    expect(root.files).toEqual([]) // 前端 demo 数据都挂在「制度」目录下
    expect(root.folders.length).toBeGreaterThan(0)
    for (const folder of root.folders) {
      expectSameKeys(folder, FOLDER_KEYS)
      expect(folder.path).toBe(folder.name)
      expect(Number.isInteger(folder.files)).toBe(true)
      expect(folder.files).toBeGreaterThan(0)
    }

    const folderName = root.folders[0].name
    const dir = (await call('GET', `/knowledge/bases/${KB}/tree?path=${folderName}`)) as KbTree
    expectSameKeys(dir, TREE_KEYS)
    expect(dir.path).toBe(folderName)
    expect(dir.files.length).toBeGreaterThan(0)
    let versions = 0
    for (const file of dir.files) {
      expectSameKeys(file, FILE_KEYS)
      expect(typeof file.name).toBe('string')
      expect(typeof file.documentId).toBe('string')
      expect(typeof file.title).toBe('string')
      expect(Array.isArray(file.versions)).toBe(true)
      for (const version of file.versions) {
        versions++
        expectSameKeys(version, TREE_VERSION_KEYS)
        expect(typeof version.id).toBe('string')
        expect(typeof version.stamp).toBe('string')
        expect(typeof version.key).toBe('string')
        expect(Number.isInteger(version.size)).toBe(true)
        expect(typeof version.ossState).toBe('string')
        expect(typeof version.status).toBe('string')
        expect(typeof version.current).toBe('boolean')
        expect(typeof version.pinned).toBe('boolean')
        expect(typeof version.origin).toBe('string')
        expect(typeof version.label).toBe('string')
        expect(version.createdAt === null || typeof version.createdAt === 'string').toBe(true)
        expect(version.uploadedAt === null || typeof version.uploadedAt === 'string').toBe(true)
        expect(typeof version.failReason).toBe('string')
      }
    }
    expect(versions).toBeGreaterThan(0)
    // 每个文件恰好一个 current 版本
    for (const file of dir.files.filter((f) => f.versions.length))
      expect(file.versions.filter((v) => v.current)).toHaveLength(1)
  })

  it('POST /knowledge/bases/{kbId}/uploads：single 模式字段与 UploadSession 一致', async () => {
    const body = (await call('POST', `/knowledge/bases/${KB}/uploads`, {
      name: '合同扫描件.pdf', size: 1024 * 1024, mime: 'application/pdf', folder: '制度/附件', versionDate: '2026-01-01',
    })) as UploadSession
    expectSameKeys(body, CREATE_SINGLE_KEYS)
    expect(body.mode).toBe('single')
    expect(typeof body.uploadId).toBe('string')
    expect(body.key.startsWith('KB/制度/人事制度/')).toBe(true)
    expect(typeof body.url).toBe('string')
    expect(body.method).toBe('PUT')
    expect(typeof body.headers).toBe('object')
    expect(typeof body.expiresAt).toBe('string')
    // 后端 create 对文件名 / 大小做校验（文件名不合法、超过 maxFileMb）
    await expect(call('POST', `/knowledge/bases/${KB}/uploads`, { name: 'a/b.pdf', size: 1 })).rejects.toThrow('文件名不正确')
    await expect(call('POST', `/knowledge/bases/${KB}/uploads`, { name: 'big.pdf', size: 101 * 1024 * 1024 })).rejects.toThrow('文件超过 100MB')
  })

  it('已知差异：POST …/uploads 永远返回 single，multipart 的 partSize/partCount 无法验证', async () => {
    // 后端 SINGLE_PUT_BYTES = 32MB：40MB 的文件后端会走 multipart 并返回 partSize/partCount
    const body = (await call('POST', `/knowledge/bases/${KB}/uploads`, {
      name: '大会手册.pdf', size: 40 * 1024 * 1024, mime: 'application/pdf', folder: '',
    })) as UploadSession
    expectSameKeys(body, CREATE_SINGLE_KEYS)
    expect(body.mode).toBe('single')
    expect(missingFields(BACKEND_CREATE_KEYS, keysOf(body))).toEqual(['partSize', 'partCount'])
  })

  it('GET /knowledge/uploads/{uploadId}：mock 只返回 {status, uploadedParts}（缺口见下个用例）', async () => {
    const created = (await call('POST', `/knowledge/bases/${KB}/uploads`, { name: '待续传.pdf', size: 2048 })) as UploadSession
    const body = await call('GET', `/knowledge/uploads/${created.uploadId}`)
    expectSameKeys(body, MOCK_UPLOAD_STATUS_KEYS)
    expect(body.status).toBe('created')

    // 未登记的会话：mock 直接给出 completed（后端只认库里的状态并返回完整字段）
    const unknown = await call('GET', '/knowledge/uploads/up_unknown')
    expectSameKeys(unknown, MOCK_UPLOAD_STATUS_KEYS)
    expect(unknown.status).toBe('completed')
  })

  it('已知差异：GET /knowledge/uploads/{uploadId} 缺 13 个后端字段，且 completed 时仍返回 uploadedParts', async () => {
    const created = (await call('POST', `/knowledge/bases/${KB}/uploads`, { name: '续传缺口.pdf', size: 2048 })) as UploadSession
    const body = await call('GET', `/knowledge/uploads/${created.uploadId}`)
    const actual = keysOf(body)
    expect(missingFields(BACKEND_UPLOAD_STATUS_KEYS, actual)).toEqual([
      'uploadId', 'key', 'size', 'name', 'kbId', 'folder', 'versionDate', 'expiresAt',
      'documentId', 'versionId', 'error', 'mode', 'partSize',
    ])
    expect(extraFields(BACKEND_UPLOAD_STATUS_KEYS, actual)).toEqual(['uploadedParts'])

    // 后端 uploadedParts 只在 status === 'created' 时追加；mock 无条件返回
    const gone = await call('GET', '/knowledge/uploads/up_missing')
    expect(gone.status).toBe('completed')
    expect(keysOf(gone)).toContain('uploadedParts')
  })

  it('POST /knowledge/uploads/{uploadId}/parts：返回 {urls}（前端断点续传依赖它）', async () => {
    const body = await call('POST', '/knowledge/uploads/up_x/parts', { partNumbers: [1, 2] })
    expectSameKeys(body, PART_URL_KEYS)
    expect(Array.isArray(body.urls)).toBe(true)
    // 缺口：mock 从不返回签名地址（也不产生 multipart 会话），urls[] 的 {partNumber,url} 无法在 mock 侧验证
    expect(body.urls).toEqual([])
    expect(PART_URL_ITEM_KEYS).toEqual(['partNumber', 'url'])
  })

  it('POST /knowledge/uploads/{uploadId}/complete：返回文档 + versionId/key，字段与后端一致（缺口见标注）', async () => {
    const created = (await call('POST', `/knowledge/bases/${KB}/uploads`, {
      name: '完成直传.docx', size: 4096, mime: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', folder: '制度',
    })) as UploadSession
    const body = (await call('POST', `/knowledge/uploads/${created.uploadId}/complete`, { parts: [] })) as
      KbDocument & { versionId: string; key: string }

    const actual = keysOf(body)
    expectSameKeys(body, MOCK_COMPLETE_KEYS)
    // 缺口：mock 的 done 文档只带 KbDocument 的必填字段 + 内部字段（folder/startedAt/willFail 泄漏），
    // 缺 title/failCode/versionLabel/versionDate/versionCount/folderPath/review/enabled/currentVersionId/pinnedVersionId
    expect(missingFields(BACKEND_COMPLETE_KEYS, actual)).toEqual([
      'title', 'failCode', 'versionLabel', 'versionDate', 'versionCount', 'folderPath', 'review',
      'enabled', 'currentVersionId', 'pinnedVersionId',
    ])
    expect(extraFields(BACKEND_COMPLETE_KEYS, actual)).toEqual(['folder', 'startedAt', 'willFail'])

    expect(body.kbId).toBe(KB)
    expect(body.source).toBe('upload')
    expect(body.status).toBe('queued')
    expect(body.versionId).toBe(`${body.id}_v0`)
    expect(typeof body.key).toBe('string')

    await expect(call('POST', '/knowledge/uploads/up_missing/complete')).rejects.toThrow('上传会话不存在')
  })

  it('DELETE /knowledge/uploads/{uploadId}：返回 {ok}', async () => {
    const created = (await call('POST', `/knowledge/bases/${KB}/uploads`, { name: '取消直传.txt', size: 128 })) as UploadSession
    const body = await call('DELETE', `/knowledge/uploads/${created.uploadId}`)
    expectSameKeys(body, ['ok'])
    expect(body.ok).toBe(true)
    expect((await call('GET', `/knowledge/uploads/${created.uploadId}`)).status).toBe('completed')
  })

  it('GET /knowledge/sync/events：分页信封与 9 个行字段与后端一致，可按状态过滤', async () => {
    const body = (await call('GET', '/knowledge/sync/events?page=1&pageSize=20')) as PageResult<SyncEvent>
    expectSameKeys(body, EVENTS_PAGE_KEYS)
    expect(Number.isInteger(body.total)).toBe(true)
    expect(body.list.length).toBeGreaterThan(0)
    for (const row of body.list) {
      expectSameKeys(row, BACKEND_EVENT_ROW_KEYS)
      expect(Number.isInteger(row.id)).toBe(true)
      expect(Number.isInteger(row.size)).toBe(true)
      expect(row.receivedAt === null || typeof row.receivedAt === 'string').toBe(true)
    }
    const unknown = (await call('GET', '/knowledge/sync/events?status=unknown')) as PageResult<SyncEvent>
    expect(unknown.list.length).toBeGreaterThan(0)
    expect(unknown.list.every((e) => e.status === 'unknown')).toBe(true)
  })

  it('POST /knowledge/sync/reconcile 与 /sync/events/{id}/claim：字段与后端一致，只认领未知对象', async () => {
    expectSameKeys(await call('POST', '/knowledge/sync/reconcile'), RECONCILE_KEYS)
    const [row] = ((await call('GET', '/knowledge/sync/events?status=unknown')) as PageResult<SyncEvent>).list
    await expect(call('POST', `/knowledge/sync/events/${row.id}/claim`, {})).rejects.toThrow('请选择知识库')
    const claimed = await call('POST', `/knowledge/sync/events/${row.id}/claim`, { kbId: KB, folder: '散落' })
    expectSameKeys(claimed, CLAIM_KEYS)
    await expect(call('POST', `/knowledge/sync/events/${row.id}/claim`, { kbId: KB })).rejects.toThrow('未知对象')
    await expect(call('POST', '/knowledge/sync/events/999999/claim', { kbId: KB })).rejects.toThrow('不存在')
  })

  it('GET /knowledge/doctor 与 POST /knowledge/doctor/run：字段与后端 kbsync/doctor.py 的 _dto 一致', async () => {
    const RUN_KEYS = ['id', 'trigger', 'startedAt', 'finishedAt', 'counts', 'repaired', 'healthy', 'error'] as const satisfies readonly (keyof DoctorRun)[]
    const CHECK_KEYS = ['cache', 'milvus', 'objects', 'overdue'] as const satisfies readonly DoctorCheck[]
    const status = (await call('GET', '/knowledge/doctor')) as DoctorStatus
    expectSameKeys(status, ['latest', 'history', 'running'])
    expectSameKeys(status.latest!, RUN_KEYS)
    expectSameKeys(status.latest!.counts, CHECK_KEYS)
    expectSameKeys(status.latest!.repaired, CHECK_KEYS)
    const ran = await call('POST', '/knowledge/doctor/run', { repair: true })
    expectSameKeys(ran, ['running', 'latest'])
    expect(ran.latest.trigger).toBe('manual')
    expect(((await call('GET', '/knowledge/doctor')) as DoctorStatus).history[0].id).toBe(ran.latest.id)
  })
})