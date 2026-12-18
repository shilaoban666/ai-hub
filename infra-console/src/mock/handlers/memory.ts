import type { ArchiveFile, ArchiveFiles, ArchiveStats, MemoryTiers } from '@/types/memorySystem'
import type { MemoryAuditRow, MemoryConfig, MemoryEntry, MemoryEval, MemoryKind, MemoryReviewRow, MemorySource } from '@/types/models'
import { employees } from '../data/org'
import { createRng, daysAgo, ymd } from '../random'
import { MockError, on } from '../router'
import { verifyReauth } from './auth'

let config: MemoryConfig = {
  enabled: true,
  autoExtract: true,
  autoConfirm: 0.8,
  reviewThreshold: 0.5,
  notifyAuto: true,
  groupChats: false,
  maxItems: 50,
  budgetTokens: 300,
  semanticRecall: true,
  semanticMinSim: 0.55,
  rollingSummary: true,
  ttlDays: 180,
  blockedWords: [],
  optOutUsers: [],
  pilotUsers: [],
  extractModelId: '',
  mode: 'normal',
  reflect: true,
  reflectLLM: false,
  reflectMinFacts: 15,
  reflectModelId: '',
  decayDays: 60,
  archiveAfterDays: 30,
  chatArchiveDays: 0,
  writesPerHour: 30,
  llmDailyTokens: 200000,
  alertUserIds: [],
  alertRecallP95Ms: 50,
}

const SAMPLES: Array<[MemoryKind, string | null, string]> = [
  ['preference', 'pref.length', '偏好简短回答'],
  ['preference', 'pref.order', '偏好先给结论再展开'],
  ['work', 'work.role', '负责华东区渠道销售'],
  ['work', 'work.project', '在做星河 CRM 升级项目'],
  ['work', 'work.region', '杭州'],
  ['fact', null, '常用金蝶报销系统'],
  ['fact', null, '经常出差，报销以差旅为主'],
  ['fact', null, '负责新员工入职培训'],
  ['avoid', null, '加班'],
]

const store = new Map<string, MemoryEntry[]>()
const rng = createRng(20261009)
employees.slice(0, 18).forEach((e, n) => {
  const picks = SAMPLES.filter(() => rng.bool(0.45))
  if (!picks.length) picks.push(SAMPLES[n % SAMPLES.length])
  store.set(
    e.id,
    picks.map(([kind, slot, content], i) => {
      const created = daysAgo(rng.int(1, 90)).toISOString()
      const source: MemorySource = kind === 'fact' && rng.bool(0.4) ? 'extracted' : 'explicit'
      const used = rng.int(0, 30)
      return {
        id: `m${n}x${i}`, kind, slot, value: null, content, source,
        confidence: source === 'explicit' ? 1 : 0.8, useCount: used,
        lastUsedAt: used ? daysAgo(rng.int(0, 10)).toISOString() : null,
        expiresAt: kind === 'preference' ? null : daysAgo(-180).toISOString(),
        createdAt: created, updatedAt: created,
      }
    }),
  )
})

function count(fn: (m: MemoryEntry) => string) {
  const out: Record<string, number> = {}
  for (const list of store.values()) for (const m of list) out[fn(m)] = (out[fn(m)] ?? 0) + 1
  return out
}

on('GET', '/robot/memory/config', () => structuredClone(config))
on('PUT', '/robot/memory/config', ({ body }) => {
  if (body.maxItems != null && (body.maxItems < 1 || body.maxItems > 200)) throw new MockError(400, 'maxItems 取值范围 1–200')
  if (body.mode != null && !['normal', 'readonly', 'off'].includes(body.mode)) throw new MockError(400, 'mode 只能是 normal / readonly / off')
  if (body.chatArchiveDays > 0 && body.chatArchiveDays < 90) throw new MockError(400, '对话归档天数为 0（不归档）或至少 90 天')
  for (const k of ['autoConfirm', 'reviewThreshold'] as const) {
    if (body[k] != null && !(Number(body[k]) >= 0 && Number(body[k]) <= 1)) throw new MockError(400, `${k} 取值范围 0 ~ 1`)
  }
  if ((body.reviewThreshold ?? config.reviewThreshold) > (body.autoConfirm ?? config.autoConfirm)) {
    throw new MockError(400, '进待审核的置信度不能高于直接生效的置信度')
  }
  config = { ...config, ...body }
  return structuredClone(config)
})
on('GET', '/robot/memory/stats', () => {
  const all = [...store.values()].flat()
  return {
    total: all.length,
    users: [...store.values()].filter((l) => l.length).length,
    optOut: config.optOutUsers.length,
    used: all.filter((m) => m.useCount > 0).length,
    byKind: { preference: 0, work: 0, fact: 0, avoid: 0, ...count((m) => m.kind) },
    bySource: { explicit: 0, extracted: 0, backfill: 0, admin: 0, ...count((m) => m.source) },
    quality: {
      pending: pending.length, reviewed: reviewed.approved + reviewed.rejected, autoAdded: 42,
      accuracy: reviewed.approved + reviewed.rejected ? reviewed.approved / (reviewed.approved + reviewed.rejected) : null, deleteRate: 0.048,
    },
    runtime: { recalls: 1280, recall_errors: 0, cache_hits: 1105, commands: 46, flushes: 320 },
    extract: { segments: 0, skipped: 0, llm_calls: 0, added: 0, deleted: 0, rejected: 0, failed: 0 },
    lastCleanup: daysAgo(0).toISOString(),
    hotStore: { backend: 'redis', available: true, configured: true },
  }
})
on('GET', '/robot/memory/users', ({ query }) => {
  const kw = String(query.keyword ?? '').trim()
  const page = Number(query.page ?? 1)
  const size = Number(query.pageSize ?? 20)
  const rows = employees
    .filter((e) => store.get(e.id)?.length)
    .filter((e) => !kw || e.name.includes(kw) || e.id.includes(kw))
    .map((e) => {
      const list = store.get(e.id)!
      return {
        userId: e.id, name: e.name, deptName: e.deptName, count: list.length,
        updatedAt: list.map((m) => m.updatedAt ?? '').sort().at(-1) ?? null,
      }
    })
  return { list: rows.slice((page - 1) * size, page * size), total: rows.length, page, pageSize: size }
})
on('POST', '/robot/memory/users/:uid/items', async (req) => {
  await verifyReauth(req)
  const { params } = req
  const e = employees.find((x) => x.id === params.uid)
  return {
    userId: params.uid, name: e?.name ?? '', deptName: e?.deptName ?? '',
    optOut: config.optOutUsers.includes(params.uid), items: structuredClone(store.get(params.uid) ?? []),
    archived: structuredClone(archived.get(params.uid) ?? []),
    recalls: (store.get(params.uid) ?? []).filter((m) => m.useCount).slice(0, 3)
      .map((m, i) => ({ messageId: 9000 + i, at: m.lastUsedAt ?? daysAgo(1).toISOString(), memoryIds: [m.id] })),
  }
})
on('POST', '/robot/memory/users/:uid/restore', ({ params, body }) => {
  const item = archived.get(params.uid)?.find((a) => a.key === body?.key)?.items.find((m) => m.id === body?.id)
  if (!item) throw new MockError(400, '归档里没有这条记忆')
  const list = store.get(params.uid) ?? []
  const old = list.findIndex((m) => item.slot && m.slot === item.slot)
  const restored: MemoryEntry = { ...item, id: `r${Date.now()}`, source: 'admin', updatedAt: new Date().toISOString() }
  if (old >= 0) list.splice(old, 1, restored)
  else list.push(restored)
  store.set(params.uid, list)
  audit.unshift(auditRow('memory.restore', params.uid, { id: item.id }))
  return { status: old >= 0 ? 'updated' : 'added', id: restored.id }
})
on('DELETE', '/robot/memory/users/:uid/items/:id', ({ params }) => {
  const list = store.get(params.uid) ?? []
  const i = list.findIndex((m) => m.id === params.id)
  if (i < 0) throw new MockError(404, '记忆不存在或已删除')
  list.splice(i, 1)
  return { deleted: 1 }
})
on('DELETE', '/robot/memory/users/:uid', ({ params }) => {
  const n = store.get(params.uid)?.length ?? 0
  store.set(params.uid, [])
  return { deleted: n }
})

// ---------- 待审核（与后端 /robot/memory/review/list、/review 同结构） ----------
const REVIEW_SAMPLES: Array<[string | null, MemoryKind, string, number, string]> = [
  ['work.customer', 'work', '主要对接连锁商超', 0.72, '我这边主要对接连锁商超，账期一般怎么谈？'],
  ['work.system', 'work', '常用金蝶云星空', 0.66, '我们部门报销都在金蝶云星空里走，审批卡住了找谁？'],
  [null, 'fact', '经常去华东仓盘点', 0.58, '我下周又要去华东仓盘点，出差补贴怎么算？'],
  ['work.reports_to', 'work', '汇报给区域销售总监', 0.61, '我汇报给区域销售总监，周报格式有模板吗？'],
]
const pending: MemoryReviewRow[] = employees.slice(2, 8).map((e, n) => {
  const [slot, kind, content, confidence, said] = REVIEW_SAMPLES[n % REVIEW_SAMPLES.length]
  const at = daysAgo(n % 5).toISOString()
  return {
    id: `pv${n}`, kind, slot, value: null, content, source: n === 5 ? 'backfill' : 'extracted', confidence, useCount: 0,
    lastUsedAt: null, expiresAt: null, createdAt: at, updatedAt: at,
    userId: e.id, name: e.name, deptName: e.deptName, segmentId: `seg${n}`, evidence: [said],
  }
})
const reviewed = { approved: 17, rejected: 3 }
on('POST', '/robot/memory/review/list', async (req) => {
  await verifyReauth(req)
  const { body } = req
  const kw = String(body?.keyword ?? '').trim()
  const page = Number(body?.page ?? 1)
  const size = Number(body?.pageSize ?? 20)
  const rows = pending.filter((r) => !kw || r.name.includes(kw) || r.content.includes(kw))
  return { list: structuredClone(rows.slice((page - 1) * size, page * size)), total: rows.length, page, pageSize: size }
})
on('POST', '/robot/memory/review', ({ body }) => {
  const ids: string[] = Array.isArray(body?.ids) ? body.ids : []
  if (!ids.length || !['approve', 'reject'].includes(body?.action)) throw new MockError(400, '请选择记忆，并指定通过（approve）或驳回（reject）')
  const out = { approved: 0, rejected: 0, kept: 0 }
  for (const id of ids) {
    const i = pending.findIndex((r) => r.id === id)
    if (i < 0) continue
    const [row] = pending.splice(i, 1)
    if (body.action === 'reject') {
      out.rejected += 1
      continue
    }
    const list = store.get(row.userId) ?? []
    const entry: MemoryEntry = {
      id: row.id, kind: row.kind, slot: row.slot, value: row.value, content: row.content, source: row.source, confidence: row.confidence,
      useCount: 0, lastUsedAt: null, expiresAt: row.kind === 'preference' ? null : daysAgo(-180).toISOString(),
      createdAt: row.createdAt, updatedAt: new Date().toISOString(),
    }
    store.set(row.userId, [...list.filter((m) => !row.slot || m.slot !== row.slot), entry])
    out.approved += 1
  }
  reviewed.approved += out.approved
  reviewed.rejected += out.rejected
  return out
})

// ---------- 冷层历史版本 / 治理（与后端 /robot/memory/governance、/audit、/cold/test 同结构） ----------
const archived = new Map<string, Array<{ key: string; items: Array<MemoryEntry & { status: string }> }>>()
employees.slice(0, 4).forEach((e, n) => {
  const at = daysAgo(40 + n).toISOString()
  archived.set(e.id, [{
    key: `memory/${e.id}/20260901-m${n}old-1.jsonl.gz`,
    items: [{
      id: `m${n}old`, kind: 'work', slot: 'work.role', value: null, content: '负责华南区大客户', source: 'explicit',
      confidence: 1, useCount: 3, lastUsedAt: at, expiresAt: null, createdAt: at, updatedAt: at, status: 'superseded',
    }],
  }])
})

const ACTION_NAMES: Record<string, string> = {
  'memory.add': '新增', 'memory.update': '替换', 'memory.delete': '员工删除', 'memory.view': '后台查看',
  'memory.archive': '归档到冷层', 'memory.restore': '从冷层恢复', 'memory.reflect': '反思整合', 'memory.alert': '告警',
}
let auditSeq = 1
function auditRow(action: string, target: string, detail: Record<string, unknown>, at = new Date()): MemoryAuditRow {
  return { id: auditSeq++, account: action === 'memory.add' ? 'system' : 'admin', action, actionName: ACTION_NAMES[action] ?? action, target, detail, createdAt: at.toISOString() }
}
const audit: MemoryAuditRow[] = employees.slice(0, 12).flatMap((e, n) => [
  auditRow('memory.add', e.id, { source: n % 3 ? 'explicit' : 'extracted', kind: 'fact' }, daysAgo(n)),
  ...(n % 4 === 0 ? [auditRow('memory.archive', e.id, { count: 1 }, daysAgo(n))] : []),
])
audit.push(auditRow('memory.alert', 'recall_slow', { text: '记忆召回变慢：P95 62 ms', notified: 1 }, daysAgo(2)))
audit.reverse()

function evalOf(day: number): MemoryEval {
  const r = createRng(day + 7)
  return {
    days: 7, total: 120 + day, usedRatio: 0.55 + r.int(0, 20) / 100, extracted: r.int(5, 20),
    extractedDeletedRatio: r.int(0, 8) / 100, contradictionRatio: r.int(2, 10) / 100, llmTokens: r.int(8000, 30000),
    recallP95Ms: 4 + r.int(0, 6), recallCount: 1280, cacheHitRatio: 0.86,
  }
}
on('GET', '/robot/memory/governance', () => ({
  eval: evalOf(0),
  history: Array.from({ length: 14 }, (_, i) => ({ date: daysAgo(13 - i).toISOString().slice(0, 10), ...evalOf(13 - i) })),
  limits: { mode: config.enabled ? config.mode : 'off', llmBudget: config.llmDailyTokens, llmUsedToday: 18620, recallPaused: false, limited: 2, breaker_opened: 0, budget_exhausted: 0 },
  cold: { backend: 'oss', configured: true, available: true, location: 'infra-memory · s3.oss-cn-hangzhou-internal.aliyuncs.com/infra/', lastError: '' },
  coldPurgePending: 0,
  lastDaily: { date: daysAgo(0).toISOString().slice(0, 10), at: daysAgo(0).toISOString(), result: { archive: { memoryArchived: 3, chatArchived: 0, failed: 0 }, reflect: { deduped: 2, decayed: 1, merged: 0 } } },
  alerts: audit.filter((a) => a.action === 'memory.alert').slice(0, 10),
}))
on('GET', '/robot/memory/audit', ({ query }) => {
  const page = Number(query.page ?? 1)
  const size = Number(query.pageSize ?? 20)
  const rows = audit.filter((a) => (!query.action || a.action === query.action) && (!query.userId || a.target === query.userId))
  return { list: rows.slice((page - 1) * size, page * size), total: rows.length, page, pageSize: size }
})
on('POST', '/robot/memory/cold/test', () => ({ ok: true, backend: 'oss', latencyMs: 38 }))

// ---------- 记忆系统总览：三层存储、冷层文件、归档趋势（与后端 /robot/memory/tiers、/archive/* 同结构） ----------
/** 冷层文件：前 4 位员工的历史版本（与上面 archived 一致）+ 记忆归档 + 对话归档，60 天内分布 */
const coldFiles: ArchiveFile[] = (() => {
  const r = createRng(20261012)
  const files: ArchiveFile[] = []
  for (const [uid, list] of archived) for (const a of list) files.push({ key: a.key, size: r.int(600, 2400), modified: daysAgo(r.int(30, 45)).toISOString(), kind: 'memory', userId: uid })
  employees.slice(0, 18).forEach((e, n) => {
    for (let i = 0; i < r.int(0, 3); i++) {
      const at = daysAgo(r.int(0, 59))
      files.push({ key: `memory/${e.id}/${ymd(at).replace(/-/g, '')}-m${n}a${i}-${r.int(1, 4)}.jsonl.gz`, size: r.int(500, 4000), modified: at.toISOString(), kind: 'memory', userId: e.id })
    }
    for (let i = 0; i < r.int(2, 8); i++) {
      const at = daysAgo(r.int(0, 59))
      files.push({ key: `chat/${e.id}/${ymd(at).slice(0, 7)}/s${n}c${i}.jsonl.gz`, size: r.int(3_000, 60_000), modified: at.toISOString(), kind: 'chat', userId: e.id })
    }
  })
  return files.sort((a, b) => b.modified.localeCompare(a.modified))
})()

function coldSummary() {
  const byKind = { memory: { objects: 0, bytes: 0 }, chat: { objects: 0, bytes: 0 } }
  for (const f of coldFiles) if (f.kind !== 'other') {
    byKind[f.kind].objects++
    byKind[f.kind].bytes += f.size
  }
  return { objects: coldFiles.length, bytes: byKind.memory.bytes + byKind.chat.bytes, byKind, truncated: false }
}
const withinDays = (iso: string, days: number) => Date.now() - new Date(iso).getTime() <= days * 86400_000

on('GET', '/robot/memory/tiers', ({ query }): MemoryTiers => {
  const days = Math.min(90, Math.max(1, Number(query.days) || 7))
  const all = [...store.values()].flat()
  const recent = coldFiles.filter((f) => withinDays(f.modified, days))
  return {
    days,
    hot: { backend: 'redis', configured: true, available: true, address: '127.0.0.1:6379/0', usedMemory: '18.6M', maxMemory: '512M', hitRatio: 0.86 },
    warm: {
      total: all.length, users: [...store.values()].filter((l) => l.length).length, optOut: config.optOutUsers.length,
      used: all.filter((m) => m.useCount > 0).length, superseded: 23, chats: 1460, chatsArchived: coldSummary().byKind.chat.objects,
      byKind: { preference: 0, work: 0, fact: 0, avoid: 0, ...count((m) => m.kind) }, bySource: { explicit: 0, extracted: 0, admin: 0, ...count((m) => m.source) },
    },
    cold: { backend: 'oss', configured: true, available: true, location: 'infra-memory · s3.oss-cn-hangzhou-internal.aliyuncs.com/infra/', lastError: '', ...coldSummary() },
    flows: {
      written: audit.filter((a) => (a.action === 'memory.add' || a.action === 'memory.update') && withinDays(a.createdAt, days)).length + 31,
      archived: recent.filter((f) => f.kind === 'memory').length, restored: 2, purged: 0,
      chatsArchived: recent.filter((f) => f.kind === 'chat').length, recalled: 1280, recallP95Ms: 7,
    },
  }
})

on('GET', '/robot/memory/archive/files', ({ query }): ArchiveFiles => {
  const prefix = String(query.prefix ?? '').trim()
  if (prefix && !prefix.startsWith('memory/') && !prefix.startsWith('chat/')) throw new MockError(400, 'prefix 只能以 memory/ 或 chat/ 开头')
  const limit = Math.min(1000, Math.max(1, Number(query.limit) || 200))
  const rows = coldFiles.filter((f) => f.key.startsWith(prefix))
  return { list: rows.slice(0, limit), total: rows.length, truncated: false }
})

on('GET', '/robot/memory/archive/stats', ({ query }): ArchiveStats => {
  const days = Math.min(90, Math.max(1, Number(query.days) || 30))
  const byDay = Array.from({ length: days }, (_, i) => ({ date: ymd(daysAgo(days - 1 - i)), archived: 0, restored: 0, purged: 0, chats: 0 }))
  const index = new Map(byDay.map((d) => [d.date, d]))
  for (const f of coldFiles) {
    const d = index.get(ymd(new Date(f.modified)))
    if (d) d[f.kind === 'chat' ? 'chats' : 'archived']++
  }
  for (const back of [3, 9]) if (byDay.length > back) byDay[byDay.length - back].restored = 1
  return { byDay, backend: 'oss', ...coldSummary() }
})
