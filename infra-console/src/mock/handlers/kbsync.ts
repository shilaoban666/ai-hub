/** 知识库同步、版本、公告、发布记录的演示数据（与后端 admin/routes_knowledge.py 同结构）。 */
import type { DoctorRun, DoctorStatus, IndexRelease, KbTree, KbVersion, ReconcileResult, SyncEvent, SyncItem, SyncJob, SyncRun, SyncRunDetail, SyncSchedule, SyncSettings } from '@/types/models'
import type { Contribution, ContributionStatus } from '@/types/insight'
import { documents, knowledgeBases, newDocId, refreshKbCounts, startProcessing } from '../data/knowledge'
import { nthEmployee } from '../data/org'
import { createRng, daysAgo, hashString } from '../random'
import { MockError, on, paginate } from '../router'

// ---------- OSS 目录 ----------
const CATEGORY_DIR: Record<string, string> = { policy: '制度', manual: '手册', sop: '操作规范', faq: 'FAQ', announcement: '公告' }
function prefixOf(kbId: string) {
  const kb = knowledgeBases.find((k) => k.id === kbId)
  return kb ? `KB/${CATEGORY_DIR[kb.category] ?? '其他'}/${kb.name}/` : 'KB/'
}
function stampOf(d: Date) {
  return d.toISOString().replace(/[-:]/g, '').slice(0, 15)
}

// ---------- 版本 ----------
const versionMap = new Map<string, KbVersion[]>()
function versionsOf(docId: string): KbVersion[] {
  let list = versionMap.get(docId)
  if (list) return list
  const doc = documents.find((d) => d.id === docId)
  if (!doc) throw new MockError(404, '文档不存在')
  const r = createRng(hashString(docId))
  const n = doc.name.includes('2026') || r.int(0, 3) === 0 ? 2 : 1
  list = Array.from({ length: n }, (_, i) => {
    const date = daysAgo(30 + (n - i) * 180)
    return {
      id: `${docId}_v${i}`, documentId: docId, name: doc.name, path: '制度', ext: doc.name.split('.').pop() ?? '', size: doc.size,
      modifiedAt: date.toISOString(), versionDate: date.toISOString().slice(0, 10), versionNo: '', label: date.toISOString().slice(0, 10),
      source: i === 0 && n > 1 ? 'modified' : 'filename', confidence: i === 0 && n > 1 ? 0.4 : 0.9, status: 'ready', failCode: '', failReason: '',
      chunkCount: doc.chunkCount, charCount: doc.chunkCount * 400, current: i === n - 1, pinned: false, createdAt: date.toISOString(),
      ossKey: `${prefixOf(doc.kbId)}制度/${doc.name}/${stampOf(date)}/${doc.name}`, ossState: 'uploaded', origin: doc.source === 'upload' ? 'upload' : 'dingtalk',
      uploadedAt: date.toISOString(), uploader: doc.source === 'upload' ? 'admin' : '',
    } as KbVersion
  }).reverse()
  versionMap.set(docId, list)
  return list
}
// 演示：一个「版本待确认」的文档
const review = documents.find((d) => d.name === '员工手册 2026版.pdf')
if (review) Object.assign(review, { review: 'pending', versionCount: 2 })
for (const d of documents) {
  const vs = versionsOf(d.id)
  Object.assign(d, { versionCount: vs.length, versionLabel: vs.find((v) => v.current)?.label ?? '' })
}

on('GET', '/knowledge/documents/:id/versions', ({ params }) => versionsOf(params.id))
on('POST', '/knowledge/documents/:id/versions/:vid/pin', ({ params }) => {
  const list = versionsOf(params.id)
  const doc = documents.find((d) => d.id === params.id)!
  const target = params.vid === 'none' ? list[0] : list.find((v) => v.id === params.vid)
  if (!target) throw new MockError(404, '版本不存在')
  list.forEach((v) => Object.assign(v, { current: v === target, pinned: params.vid !== 'none' && v === target }))
  Object.assign(doc, { versionLabel: target.label, review: 'ok' })
  return { changed: true, document: doc }
})
on('PUT', '/knowledge/versions/:vid/label', ({ params, body }) => {
  const v = [...versionMap.values()].flat().find((x) => x.id === params.vid)
  if (!v) throw new MockError(404, '版本不存在')
  if (body?.versionDate && !/^\d{4}-\d{2}-\d{2}$/.test(body.versionDate)) throw new MockError(400, '日期格式为 YYYY-MM-DD')
  Object.assign(v, { versionDate: body?.versionDate || null, versionNo: String(body?.versionNo || '').replace(/^v/i, ''), source: 'manual', confidence: 1 })
  v.label = [v.versionDate, v.versionNo && `v${v.versionNo}`].filter(Boolean).join(' · ')
  return v
})
on('POST', '/knowledge/versions/:vid/move', () => ({ documentId: newDocId() }))
on('GET', '/knowledge/versions/:vid/download', ({ params }) => ({ url: null, name: `${params.vid}.pdf`, expiresIn: 0, file: null }))

// ---------- 公告 / 重处理 / 连接测试 ----------
on('POST', '/knowledge/bases/:id/announcements', ({ params, body }) => {
  if (!body?.title || !body?.content) throw new MockError(400, '标题与正文必填')
  const doc = {
    id: newDocId(), kbId: params.id, name: `${body.title}.md`, type: 'md' as const, size: String(body.content).length * 3, source: 'announcement' as const,
    status: 'ready' as const, progress: 100, chunkCount: 1, updatedAt: new Date().toISOString(), versionLabel: body.effectiveDate || '', versionCount: 1,
  }
  documents.unshift(doc)
  refreshKbCounts()
  return doc
})
on('POST', '/knowledge/bases/:id/reprocess', ({ params }) => ({ count: documents.filter((d) => d.kbId === params.id).length }))
on('POST', '/knowledge/bases/:id/probe', () => ({ ok: true, checks: [{ name: 'list', ok: true, detail: '根目录可读' }] }))

// ---------- 同步记录 ----------
const runs: SyncRun[] = knowledgeBases
  .filter((k) => k.sourceType !== 'upload')
  .flatMap((kb, i) =>
    Array.from({ length: 4 }, (_, j) => {
      const r = createRng(hashString(kb.id + j))
      const started = daysAgo(j).getTime() - r.int(0, 3600) * 1000
      const partial = i === 1 && j === 0
      return {
        id: `run_${kb.id}_${j}`, kbId: kb.id, kbName: kb.name, trigger: j === 0 && i % 2 ? 'manual' : 'schedule', status: partial ? 'partial' : 'success',
        startedAt: new Date(started).toISOString(), finishedAt: new Date(started + 42_000).toISOString(), durationMs: r.int(8, 90) * 1000,
        counts: { listed: r.int(30, 200), unchanged: r.int(20, 150), new: r.int(0, 4), changed: r.int(0, 3), deleted: r.int(0, 1), failed: partial ? 1 : 0 },
        apiCalls: r.int(4, 40), apiFailed: 0, bytes: r.int(1, 30) * 1024 * 1024, error: '', operator: j === 0 ? 'admin' : '',
      } as SyncRun
    }),
  )
  .sort((a, b) => (a.startedAt < b.startedAt ? 1 : -1))

on('GET', '/knowledge/sync/runs', ({ query }) => {
  const list = runs.filter((r) => (!query.kbId || r.kbId === query.kbId) && (!query.status || r.status === query.status))
  return paginate(list, query.page, query.pageSize)
})
on('GET', '/knowledge/sync/runs/:id', ({ params }): SyncRunDetail => {
  const run = runs.find((r) => r.id === params.id)
  if (!run) throw new MockError(404, '同步记录不存在')
  const c = run.counts
  const n = (c.new ?? 0) + (c.changed ?? 0)
  const dead = c.failed ?? 0
  return {
    ...run,
    pipeline: { listed: c.listed ?? 0, unchanged: c.unchanged ?? 0, new: c.new ?? 0, changed: c.changed ?? 0, deleted: c.deleted ?? 0,
      stages: { download: { done: n }, process: { done: n - dead, dead }, index: { done: n - dead } } },
    tasks: dead ? [{ id: 1, stage: 'process', status: 'dead', attempts: 3, error: 'encrypted: 文档已加密，无法解析', versionId: 'v1', name: '竞品对比.pptx', updatedAt: run.finishedAt ?? '' }] : [],
    plan: [],
  }
})
on('POST', '/knowledge/sync/runs/:id/cancel', () => ({ cancelled: 0 }))

// ---------- 设置与预算 ----------
const settings: SyncSettings = {
  monthlyBudget: 0, downloadReserve: 0.3, quietHours: '21:00-07:00', downloadWorkers: 4, processWorkers: 2, qpsPerApi: 5, maxFileMb: 200,
  keepVersions: 5, ocrEnabled: true, ocrModel: 'qwen-vl-ocr', ocrMonthlyPages: 3000, ocrMaxPages: 50, ocrQps: 2, convertTimeoutS: 120, operatorUnionId: '', contextualChunks: false, contextModelId: '', imageText: false, visionModel: '', fileSummary: true,
  uploadWorkers: 3, outboxMaxGb: 20, outboxMinFreeGb: 5, reconcileIntervalMin: 10, signedUrlTtlMin: 15, cacheKeepDays: 30,
}
on('GET', '/knowledge/sync/settings', () => settings)
on('PUT', '/knowledge/sync/settings', ({ body }) => {
  if (body?.downloadWorkers > 16 || body?.qpsPerApi > 50) throw new MockError(400, '取值超出范围')
  Object.assign(settings, body)
  return settings
})
on('GET', '/knowledge/sync/budget', () => {
  const budget = settings.monthlyBudget || 8000
  const used = 5230
  return {
    used, budget, quota: 10000, ratio: used / budget, projected: Math.round((used / Math.max(1, new Date().getDate())) * 30), banned: false, failed: 3,
    byApi: [{ api: 'storage.listAll', count: 2410 }, { api: 'storage.downloadInfo', count: 1690 }, { api: 'blackboard.get', count: 620 }, { api: 'convFile.space', count: 12 }],
    ocr: { used: 214, limit: settings.ocrMonthlyPages, enabled: settings.ocrEnabled },
    bases: knowledgeBases.filter((k) => k.sourceType !== 'upload').map((k, i) => ({
      id: k.id, name: k.name, nextSyncAt: k.syncStrategy === 'manual' ? null : new Date(Date.now() + (i + 1) * 3600_000).toISOString(),
      lastStatus: i === 1 ? 'partial' : 'success', strategy: k.syncStrategy,
    })),
  }
})
const releases: IndexRelease[] = Array.from({ length: 10 }, (_, i) => ({
  id: 128 - i, kind: i % 4 === 3 ? 'toggle' : 'upsert', docs: (i % 3) + 1, chunks: 12 + i * 7, buildMs: 300 + i * 41, collection: 'kb_chunks',
  embeddingModel: 'text-embedding-v3', status: 'published', createdAt: new Date(Date.now() - i * 5 * 3600_000).toISOString(),
}))
on('GET', '/knowledge/index/releases', ({ query }) => paginate(releases, query.page, query.pageSize))

// ---------- 同步任务（调度 / 明细 / 传输概览）----------
function scheduleOf(strategy: string): SyncSchedule {
  const base = { mode: 'interval' as const, intervalMin: 30, adaptive: true, maxIntervalMin: 240, dailyAt: [] as string[], workHours: null, paused: false }
  if (strategy === 'daily') return { ...base, intervalMin: 1440, adaptive: false }
  if (strategy === 'manual') return { ...base, mode: 'manual' }
  return base
}
function describe(s: SyncSchedule) {
  if (s.paused) return '已暂停'
  if (s.mode === 'manual') return '只手动'
  if (s.mode === 'daily') return `每天 ${s.dailyAt.join('、')}`
  const span = (m: number) => (m % 1440 === 0 ? `${m / 1440} 天` : m % 60 === 0 ? `${m / 60} 小时` : `${m} 分钟`)
  const work = s.workHours ? `；工作时间 ${s.workHours.from}-${s.workHours.to} 每 ${span(s.workHours.intervalMin)}` : ''
  return `每 ${span(s.intervalMin)}${s.adaptive && s.maxIntervalMin > s.intervalMin ? `（无变化时逐步放宽，最长 ${span(s.maxIntervalMin)}）` : ''}${work}`
}
const schedules = new Map<string, SyncSchedule>()
const scheduleFor = (kbId: string, strategy: string) => schedules.get(kbId) ?? scheduleOf(strategy)

on('GET', '/knowledge/sync/jobs', (): SyncJob[] =>
  knowledgeBases.filter((k) => k.sourceType !== 'upload').map((k, i) => {
    const s = scheduleFor(k.id, k.syncStrategy)
    return {
      id: k.id, name: k.name, category: k.category, sourceType: k.sourceType, sourceName: k.sourceName, enabled: k.enabled, schedule: s,
      scheduleText: describe(s), nextSyncAt: s.mode === 'manual' || s.paused ? null : new Date(Date.now() + (i + 1) * 1800_000).toISOString(),
      lastSyncAt: k.lastSyncAt, lastStatus: i === 1 ? 'partial' : 'success', running: !!k.syncing, idleRuns: i % 3,
      lastRun: runs.find((r) => r.kbId === k.id) ?? null, ossPrefix: prefixOf(k.id),
    }
  }),
)
on('PUT', '/knowledge/bases/:id/schedule', ({ params, body }) => {
  const s = { ...scheduleOf('adaptive'), ...(body ?? {}) } as SyncSchedule
  if (s.mode === 'interval' && (s.intervalMin < 5 || s.intervalMin > 10080)) throw new MockError(400, '间隔范围 5 分钟 ~ 7 天')
  if (s.workHours && (!/^\d{2}:\d{2}$/.test(s.workHours.from) || !/^\d{2}:\d{2}$/.test(s.workHours.to))) throw new MockError(400, '工作时间格式为 HH:MM')
  if (s.workHours && s.workHours.from === s.workHours.to) throw new MockError(400, '工作时间的开始与结束不能相同')
  s.workHours = s.workHours ? { from: s.workHours.from, to: s.workHours.to, intervalMin: Number(s.workHours.intervalMin) || 15 } : null
  if (s.mode === 'daily' && !s.dailyAt.length) throw new MockError(400, '每日模式至少填一个时刻')
  schedules.set(params.id, s)
  return { schedule: s, scheduleText: describe(s), nextSyncAt: s.mode === 'manual' || s.paused ? null : new Date(Date.now() + s.intervalMin * 60_000).toISOString() }
})
on('GET', '/knowledge/sync/runs/:id/items', ({ params, query }) => {
  const run = runs.find((r) => r.id === params.id)
  if (!run) throw new MockError(404, '同步记录不存在')
  const docs = documents.filter((d) => d.kbId === run.kbId).slice(0, (run.counts.new ?? 0) + (run.counts.changed ?? 0) + (run.counts.deleted ?? 0))
  const all: SyncItem[] = docs.map((d, i) => {
    const failed = (run.counts.failed ?? 0) > 0 && i === 0
    return {
      id: hashString(run.id + d.id) % 100000, versionId: `${d.id}_v0`, path: '制度', name: d.name,
      action: i < (run.counts.new ?? 0) ? 'new' : i < (run.counts.new ?? 0) + (run.counts.changed ?? 0) ? 'changed' : 'deleted',
      stage: failed ? 'ingest' : 'done', status: failed ? 'failed' : 'done', bytes: d.size, error: failed ? 'encrypted: 文档已加密，无法解析' : '',
      createdAt: run.startedAt, finishedAt: run.finishedAt, ossKey: `${prefixOf(d.kbId)}制度/${d.name}/${stampOf(new Date(run.startedAt))}/${d.name}`,
      ossState: 'uploaded', versionStatus: failed ? 'failed' : 'ready', uploadAttempts: 0,
    }
  })
  const summary: Record<string, number> = {}
  all.forEach((x) => (summary[x.status] = (summary[x.status] ?? 0) + 1))
  return { ...paginate(all.filter((x) => !query.status || x.status === query.status), query.page, query.pageSize), summary }
})
on('POST', '/knowledge/sync/items/:id/retry', () => ({ ok: true }))
on('GET', '/knowledge/sync/overview', () => ({
  store: { backend: 'oss', available: true, location: 'oss://infra-dingtalk-agent（cn-shanghai）', lastError: '', breakerOpen: false },
  outbox: { files: 2, bytes: 3_276_800, maxGb: 20, minFreeGb: 5, freeGb: 182.4, paused: '', local: 2, failed: 0, uploading: 0, oldestAt: new Date(Date.now() - 40_000).toISOString(), maxAttempts: 0 },
  events: { mode: 'mns', queue: 'infra-dingtalk-agent-rag', running: true, lastReceiveAt: new Date().toISOString(), lastError: '', backlog: { ActiveMessages: 0, InactiveMessages: 1, DelayMessages: 0 }, last24h: { routed: 37, duplicate: 3, ignored: 1 }, avgLatencyS: 1.8 },
  uploads: { open: 0 },
}))
const syncEvents: SyncEvent[] = (() => {
  const at = (min: number) => new Date(Date.now() - min * 60_000).toISOString()
  const key = (kb: string, name: string, min: number) => `${prefixOf(kb)}制度/${name}/${stampOf(new Date(Date.now() - min * 60_000))}/${name}`
  return [
    { id: 105, event: 'ObjectCreated:PutObject', key: key('kb1', '员工手册.pdf', 3), etag: 'A055A709BB9C2F861AC08BA086E05502', size: 1_204_224, status: 'routed', versionId: 'doc1_v0', detail: '', receivedAt: at(3) },
    { id: 104, event: 'ObjectCreated:PutObject', key: key('kb1', '员工手册.pdf', 3), etag: 'A055A709BB9C2F861AC08BA086E05502', size: 1_204_224, status: 'duplicate', versionId: '', detail: '', receivedAt: at(3) },
    { id: 103, event: 'ObjectCreated:Reconcile', key: `${prefixOf('kb1')}散落/说明.docx`, etag: '', size: 20_480, status: 'unknown', versionId: '', detail: '没有对应的知识库或路径不是「…/文件名/时间戳/文件名」', receivedAt: at(42) },
    { id: 102, event: 'ObjectCreated:PostObject', key: 'memory/u1/2026-10.jsonl.gz', etag: '9F2C7E1B', size: 2048, status: 'ignored', versionId: '', detail: '不在 KB/ 目录下', receivedAt: at(95) },
    { id: 101, event: 'BadMessage', key: '(message 7C1D)', etag: '', size: 0, status: 'bad', versionId: '', detail: '消息体不是合法 JSON', receivedAt: at(180) },
  ]
})()
on('GET', '/knowledge/sync/events', ({ query }) =>
  paginate(syncEvents.filter((e) => !query.status || e.status === query.status), query.page, query.pageSize))
on('POST', '/knowledge/sync/events/:id/claim', ({ params, body }) => {
  if (!body?.kbId) throw new MockError(400, '请选择知识库')
  const row = syncEvents.find((e) => e.id === Number(params.id))
  if (!row) throw new MockError(404, '事件或知识库不存在')
  if (row.status !== 'unknown') throw new MockError(400, '只有「未知对象」可以认领')
  Object.assign(row, { status: 'routed', versionId: `claim_${row.id}`, detail: '已认领' })
  return { status: 'routed', versionId: row.versionId, documentId: `doc_claim_${row.id}` }
})
// ---------- 健康体检（与后端 kbsync/doctor.py 同结构） ----------
const ZERO = { cache: 0, milvus: 0, objects: 0, overdue: 0 }
const doctorRuns: DoctorRun[] = [
  { id: 'dr_demo2', trigger: 'daily', startedAt: daysAgo(0).toISOString(), finishedAt: daysAgo(0).toISOString(), counts: { ...ZERO }, repaired: { ...ZERO }, healthy: true, error: '' },
  { id: 'dr_demo1', trigger: 'startup', startedAt: daysAgo(1).toISOString(), finishedAt: daysAgo(1).toISOString(),
    counts: { cache: 12, milvus: 1, objects: 0, overdue: 2 }, repaired: { cache: 12, milvus: 36, objects: 0, overdue: 2 }, healthy: false, error: '' },
]
on('GET', '/knowledge/doctor', (): DoctorStatus => ({ latest: doctorRuns[0] ?? null, history: doctorRuns.slice(0, 10), running: false }))
on('POST', '/knowledge/doctor/run', () => {
  const now = new Date().toISOString()
  doctorRuns.unshift({ id: `dr_${Date.now()}`, trigger: 'manual', startedAt: now, finishedAt: now, counts: { ...ZERO }, repaired: { ...ZERO }, healthy: true, error: '' })
  return { running: false, latest: doctorRuns[0] }
})

on('POST', '/knowledge/sync/reconcile', (): ReconcileResult => ({
  checked: 3, routed: 0, missing: 0, scanned: 128, adopted: 0, unknown: syncEvents.filter((e) => e.status === 'unknown').length,
}))

// ---------- 目录树与直传 ----------
on('GET', '/knowledge/bases/:id/tree', ({ params, query }): KbTree => {
  const path = String(query.path ?? '').replace(/^\/+|\/+$/g, '')
  const docs = documents.filter((d) => d.kbId === params.id)
  const folderOf = (d: (typeof docs)[number]) => (d as any).folder ?? (d.source === 'upload' ? '' : '制度')
  const folders = new Map<string, number>()
  const files = docs.filter((d) => folderOf(d) === path).map((d) => ({
    name: d.name, documentId: d.id, title: d.name,
    versions: (d.status === 'ready' || d.status === 'failed' || d.status === 'disabled' ? versionsOf(d.id) : []).map((v) => ({
      id: v.id, stamp: (v.ossKey ?? '').split('/').slice(-2)[0] ?? '', key: v.ossKey ?? '', size: v.size, ossState: v.ossState ?? 'uploaded', status: v.status,
      current: v.current, pinned: v.pinned, origin: v.origin ?? 'dingtalk', label: v.label, createdAt: v.createdAt, uploadedAt: v.uploadedAt ?? null, failReason: v.failReason,
      modifiedAt: v.createdAt, uploader: d.source === 'upload' ? 'admin' : '王海莹', driveUrl: d.source === 'upload' ? '' : `https://qr.dingtalk.com/page/yunpan?route=previewDentry&spaceId=demo&fileId=${v.id}&type=file`,
    })),
  }))
  for (const d of docs) {
    const f = folderOf(d)
    if (f !== path && (!path || f.startsWith(`${path}/`))) {
      const name = (path ? f.slice(path.length + 1) : f).split('/')[0]
      folders.set(name, (folders.get(name) ?? 0) + 1)
    }
  }
  const synced = docs.some((d) => d.source !== 'upload')
  const drive = synced ? { source: '全员文件夹 / 公司制度文件', path: ['全员文件夹 / 公司制度文件', ...(path ? path.split('/') : [])].join(' / '), url: 'https://qr.dingtalk.com/page/yunpan?route=previewDentry&spaceId=demo&fileId=root&type=folder' } : null
  return { kbId: params.id, prefix: prefixOf(params.id), path, drive, folders: [...folders].map(([name, n]) => ({ name, path: path ? `${path}/${name}` : name, files: n, driveUrl: '' })), files }
})
const mockUploads = new Map<string, { kbId: string; name: string; size: number; folder: string }>()
on('POST', '/knowledge/bases/:id/uploads', ({ params, body }) => {
  if (!body?.name || /[\\/]/.test(body.name)) throw new MockError(400, '文件名不正确')
  if (body.size > 100 * 1024 * 1024) throw new MockError(3003, '文件超过 100MB')
  const uploadId = `up_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`
  const folder = String(body.folder ?? '').replace(/^\/+|\/+$/g, '')
  mockUploads.set(uploadId, { kbId: params.id, name: body.name, size: body.size, folder })
  const key = `${prefixOf(params.id)}${folder ? `${folder}/` : ''}${body.name}/${stampOf(new Date())}/${body.name}`
  return { uploadId, key, mode: 'single', url: 'mock://upload', method: 'PUT', headers: {}, expiresAt: new Date(Date.now() + 86400_000).toISOString() }
})
on('GET', '/knowledge/uploads/:id', ({ params }) => ({ status: mockUploads.has(params.id) ? 'created' : 'completed', uploadedParts: [] }))
on('POST', '/knowledge/uploads/:id/parts', () => ({ urls: [] }))
on('DELETE', '/knowledge/uploads/:id', ({ params }) => (mockUploads.delete(params.id), { ok: true }))
on('POST', '/knowledge/uploads/:id/complete', ({ params }) => {
  const u = mockUploads.get(params.id)
  if (!u) throw new MockError(404, '上传会话不存在')
  mockUploads.delete(params.id)
  const ext = u.name.split('.').pop()!.toLowerCase()
  const type = (({ pdf: 'pdf', doc: 'docx', docx: 'docx', xls: 'xlsx', xlsx: 'xlsx', ppt: 'pptx', pptx: 'pptx', md: 'md', png: 'image', jpg: 'image', jpeg: 'image', txt: 'txt' }) as Record<string, any>)[ext] ?? 'txt'
  const doc = { id: newDocId(), kbId: u.kbId, name: u.name, type, size: u.size, source: 'upload' as const, status: 'queued' as const, progress: 0, chunkCount: 0, updatedAt: new Date().toISOString(), folder: u.folder }
  documents.unshift(doc as any)
  startProcessing(doc as any, /fail/i.test(u.name))
  refreshKbCounts()
  return { ...doc, versionId: `${doc.id}_v0`, key: '' }
})

// ---------- 员工投稿审核（与后端 admin/routes_contributions.py 同结构） ----------
/** [文件名, 第几位员工, 知识库, 敏感项, 状态, 几天前] */
const CONTRIB_SAMPLES: Array<[string, number, string, string[], ContributionStatus, number]> = [
  ['采购合同模板（2026版）.docx', 3, '', [], 'pending', 3],
  ['新员工入职指引.pdf', 12, '', [], 'pending', 1],
  ['销售提成测算表.xlsx', 40, '', ['工资 / 绩效表'], 'pending', 0],
  ['仓库盘点 SOP.md', 25, '', [], 'approved', 5],
]
const contributions: Contribution[] = CONTRIB_SAMPLES.map(([name, nth, kbId, sensitive, status, ago], i) => {
  const e = nthEmployee(nth)
  const userId = e.id
  const kb = knowledgeBases.find((b) => b.sourceType === 'upload')
  return {
    id: `ct_${i}`, name, size: 20480 + i * 7000, note: '', folder: '员工投稿', userId,
    userName: e.name, deptName: e.deptName, kbId: kbId || (status === 'approved' ? kb?.id ?? '' : ''),
    kbName: status === 'approved' ? kb?.name ?? '' : '', status, reviewer: status === 'approved' ? 'admin' : '',
    reason: '', versionId: '', sensitive, available: status === 'pending',
    createdAt: daysAgo(ago).toISOString(), reviewedAt: status === 'approved' ? daysAgo(ago - 1).toISOString() : null,
  }
})
on('GET', '/knowledge/contributions', ({ query }) => {
  const status = String(query.status || 'pending')
  const rows = contributions.filter((c) => status === 'all' || c.status === status)
  const page = Number(query.page || 1)
  const size = Number(query.pageSize || 20)
  return { list: rows.slice((page - 1) * size, page * size), total: rows.length, page, pageSize: size,
    pending: contributions.filter((c) => c.status === 'pending').length }
})
function contributionOr404(id: string) {
  const c = contributions.find((x) => x.id === id)
  if (!c) throw new MockError(404, '投稿不存在')
  return c
}
on('GET', '/knowledge/contributions/:id/preview', ({ params }) => ({
  text: `# ${contributionOr404(params.id).name}\n\n（演示）第一章 总则\n1. 本文件适用于公司全体员工……\n2. 由相关部门负责解释。`,
}))
on('POST', '/knowledge/contributions/:id/approve', ({ params, body }) => {
  const c = contributionOr404(params.id)
  if (c.status !== 'pending') throw new MockError(400, '这条投稿已经处理过了')
  const kb = knowledgeBases.find((b) => b.id === (body?.kbId || c.kbId))
  if (!kb) throw new MockError(400, '请选择目标知识库')
  Object.assign(c, { status: 'approved', kbId: kb.id, kbName: kb.name, folder: body?.folder || c.folder, reviewer: 'admin', reviewedAt: new Date().toISOString(), versionId: `v_${Date.now()}` })
  return { status: 'approved', kbId: kb.id, documentId: newDocId(), versionId: c.versionId, duplicate: false }
})
on('POST', '/knowledge/contributions/:id/reject', ({ params, body }) => {
  const c = contributionOr404(params.id)
  if (!String(body?.reason ?? '').trim()) throw new MockError(400, '请填写驳回原因（会通知投稿人）')
  if (c.status !== 'pending') throw new MockError(400, '这条投稿已经处理过了')
  Object.assign(c, { status: 'rejected', reason: String(body.reason), reviewer: 'admin', reviewedAt: new Date().toISOString() })
  return { status: 'rejected' }
})
