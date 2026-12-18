/** 路由管理 Mock（本期唯一数据来源） */
import type { CloudModel, CloudProvider, LocalModel, RouteReason, RouteTrace, RoutingFlow, RoutingOverview, TraceStats } from '@/types/routing'
import { allTraces, CLOUD_MODELS, CLUSTER, k8sView, LOCAL_MODELS, nodesView } from '../data/routing'
import { createRng } from '../random'
import { MockError, on, paginate } from '../router'

const GATEWAY = '模型网关'

// ---------- 修改持久化：后端未接入前，路由页的启停 / 副本 / 权重修改存在本浏览器（刷新后保留，可一键恢复） ----------
const STORE_KEY = 'fq-routing-demo'
const DEFAULTS = JSON.stringify({ local: LOCAL_MODELS, cloud: CLOUD_MODELS })
type Saved = { local?: Record<string, Partial<LocalModel>>; cloud?: Record<string, Partial<CloudModel>> }
function readSaved(): Saved {
  try {
    return JSON.parse(localStorage.getItem(STORE_KEY) || '{}') as Saved
  } catch {
    return {}
  }
}
function save(kind: 'local' | 'cloud', id: string, patch: object) {
  try {
    const saved = readSaved()
    saved[kind] = { ...(saved[kind] ?? {}), [id]: { ...(saved[kind]?.[id] ?? {}), ...patch } }
    localStorage.setItem(STORE_KEY, JSON.stringify(saved))
  } catch {
    // 浏览器禁用了本地存储：修改只在本次打开页面期间有效
  }
}
function restore() {
  const saved = readSaved()
  for (const m of LOCAL_MODELS) Object.assign(m, saved.local?.[m.id] ?? {})
  for (const m of CLOUD_MODELS) Object.assign(m, saved.cloud?.[m.id] ?? {})
}
restore()

on('POST', '/routing/reset', () => {
  try {
    localStorage.removeItem(STORE_KEY)
  } catch {
    // 忽略
  }
  const base = JSON.parse(DEFAULTS) as { local: LocalModel[]; cloud: CloudModel[] }
  base.local.forEach((m, i) => Object.assign(LOCAL_MODELS[i], m))
  base.cloud.forEach((m, i) => Object.assign(CLOUD_MODELS[i], m))
  return { ok: true }
})

on('GET', '/routing/overview', (): RoutingOverview => {
  // 每 10 秒一档的小幅波动，让大屏看起来是「活」的；同一档内结果稳定
  const rng = createRng(Math.floor(Date.now() / 10_000))
  const jitter = (v: number, pct = 0.08) => Math.round(v * rng.float(1 - pct, 1 + pct) * 10) / 10
  // 先给每个 Pod 的流量加波动，节点 / Service 的流量都由 Pod 汇总，数字处处一致
  const k8s = k8sView()
  const pods = k8s.pods.map((p) => ({ ...p, qps: p.qps ? jitter(p.qps) : 0 }))
  const sumQps = (list: Array<{ qps: number }>) => Math.round(list.reduce((s, x) => s + x.qps, 0) * 10) / 10
  const services = k8s.services.map((s) => ({ ...s, qps: sumQps(pods.filter((p) => p.service === s.name)) }))
  const nodes = nodesView(pods).map((n) =>
    n.status === 'offline' ? n : { ...n, gpuUtil: Math.min(0.99, jitter(n.gpuUtil, 0.05)), cpuUsed: Math.min(n.cpuTotal, Math.round(jitter(n.cpuUsed, 0.06))) },
  )
  const clouds = CLOUD_MODELS.filter((m) => m.enabled).map((m) => ({ ...m, qps: jitter(m.qps) }))
  const localQps = nodes.reduce((s, n) => s + n.qps, 0)
  const cloudQps = clouds.reduce((s, m) => s + m.qps, 0)
  const total = localQps + cloudQps

  const byProvider = new Map<string, CloudProvider>()
  for (const m of clouds) {
    const p = byProvider.get(m.provider) ?? { name: m.provider, qps: 0, models: [], errorRate: 0 }
    p.errorRate = Math.max(p.errorRate, m.errorRate)
    p.qps = Math.round((p.qps + m.qps) * 10) / 10
    p.models.push(m.code)
    byProvider.set(m.provider, p)
  }
  const providers = [...byProvider.values()]
  const flows: RoutingFlow[] = [
    { source: '钉钉 · 单聊', target: GATEWAY, value: Math.round(total * 0.62 * 10) / 10 },
    { source: '钉钉 · 群聊', target: GATEWAY, value: Math.round(total * 0.23 * 10) / 10 },
    { source: '知识库 / 记忆任务', target: GATEWAY, value: Math.round(total * 0.15 * 10) / 10 },
    ...nodes.filter((n) => n.qps > 0).map((n) => ({ source: GATEWAY, target: n.name, value: n.qps })),
    ...providers.map((p) => ({ source: GATEWAY, target: p.name, value: p.qps })),
  ]

  const trendRng = createRng(99)
  const hour = new Date()
  hour.setMinutes(0, 0, 0)
  const trend = Array.from({ length: 24 }, (_, i) => {
    const t = new Date(hour.getTime() - (23 - i) * 3600_000)
    const busy = t.getHours() >= 9 && t.getHours() <= 19 ? 1 : 0.18
    return { t: t.toISOString(), local: Math.round(busy * trendRng.int(160_000, 240_000)), cloud: Math.round(busy * trendRng.int(60_000, 130_000)) }
  })
  const used = nodes.reduce((s, n) => s + n.gpuUtil * n.gpuCount, 0)
  const gpus = nodes.reduce((s, n) => s + n.gpuCount, 0)
  return {
    kpi: {
      qps: Math.round(total * 10) / 10,
      tokensToday: trend.slice(-new Date().getHours() - 1).reduce((s, p) => s + p.local + p.cloud, 0),
      localShare: total ? localQps / total : 0,
      p95Ms: jitter(2100),
      errorRate: Math.round(0.004 * rng.float(0.7, 1.3) * 10_000) / 10_000, // jitter 只保留 1 位小数，比率要单独取整
      gpuUtil: gpus ? used / gpus : 0,
    },
    cluster: CLUSTER,
    flows,
    nodes,
    services,
    pods,
    providers,
    trend,
  }
})

on('GET', '/routing/local-models', () => LOCAL_MODELS)

on('PUT', '/routing/local-models/:id', ({ params, body }) => {
  const m = LOCAL_MODELS.find((x) => x.id === params.id)
  if (!m) throw new MockError(404, '模型不存在')
  const patch: Partial<LocalModel> = {}
  if (body.replicas != null) patch.replicas = Math.max(0, Math.min(16, Number(body.replicas)))
  if (body.weight != null) patch.weight = Math.max(0, Math.min(100, Number(body.weight)))
  if (body.status === 'running' || body.status === 'stopped') {
    patch.status = body.status
    if (body.status === 'stopped') patch.replicas = 0
    else if (!m.replicas && patch.replicas == null) patch.replicas = 1
  }
  Object.assign(m, patch, { updatedAt: new Date().toISOString() })
  save('local', m.id, { ...patch, updatedAt: m.updatedAt })
  return m
})

on('GET', '/routing/cloud-models', () => CLOUD_MODELS)

on('PUT', '/routing/cloud-models/:id', ({ params, body }) => {
  const m = CLOUD_MODELS.find((x) => x.id === params.id)
  if (!m) throw new MockError(404, '模型不存在')
  if (body.enabled != null) m.enabled = !!body.enabled
  if (body.weight != null) m.weight = Math.max(0, Math.min(100, Number(body.weight)))
  save('cloud', m.id, { enabled: m.enabled, weight: m.weight })
  return m
})

/** 列表和统计共用的筛选 */
function filterTraces(query: Record<string, any>): RouteTrace[] {
  const kw = String(query.keyword ?? '').trim().toLowerCase()
  return allTraces()
    .filter((r) => (!query.target || r.target === query.target) && (!query.status || r.status === query.status))
    .filter((r) => !kw || [r.id, r.userName, r.deptName, r.modelName, r.nodeName ?? ''].some((v) => v.toLowerCase().includes(kw)))
}

on('GET', '/routing/traces', ({ query }) => {
  const rows = filterTraces(query).sort((a, b) => b.at.localeCompare(a.at))
  return paginate(rows, query.page, query.pageSize)
})

const LATENCY_BUCKETS: Array<[string, number]> = [['<1s', 1000], ['1–2s', 2000], ['2–3s', 3000], ['3–5s', 5000], ['5–8s', 8000], ['≥8s', Infinity]]

on('GET', '/routing/traces/stats', ({ query }): TraceStats => {
  const rows = filterTraces(query)
  const sorted = rows.map((r) => r.latencyMs).sort((a, b) => a - b)
  const pct = (p: number) => (sorted.length ? sorted[Math.min(sorted.length - 1, Math.floor((p / 100) * sorted.length))] : 0)
  const hour = new Date()
  hour.setMinutes(0, 0, 0)
  const byHour = Array.from({ length: 24 }, (_, i) => ({ t: new Date(hour.getTime() - (23 - i) * 3600_000).toISOString(), local: 0, cloud: 0, errors: 0 }))
  const since = hour.getTime() - 23 * 3600_000
  for (const r of rows) {
    const at = new Date(r.at).getTime()
    if (at < since) continue
    const slot = byHour[Math.min(23, Math.floor((at - since) / 3600_000))]
    slot[r.target]++
    if (r.status === 'error') slot.errors++
  }
  const reasons = new Map<RouteReason, number>()
  rows.forEach((r) => reasons.set(r.reason, (reasons.get(r.reason) ?? 0) + 1))
  return {
    total: rows.length,
    p50Ms: pct(50),
    p95Ms: pct(95),
    errorRate: rows.length ? rows.filter((r) => r.status === 'error').length / rows.length : 0,
    byHour,
    latency: LATENCY_BUCKETS.map(([bucket, max], i) => ({ bucket, count: rows.filter((r) => r.latencyMs < max && r.latencyMs >= (i ? LATENCY_BUCKETS[i - 1][1] : 0)).length })),
    reasons: [...reasons].map(([reason, count]) => ({ reason, count })),
  }
})

on('GET', '/routing/traces/:id', ({ params }) => {
  const row = allTraces().find((r) => r.id === params.id)
  if (!row) throw new MockError(404, '追踪记录不存在')
  return row
})
