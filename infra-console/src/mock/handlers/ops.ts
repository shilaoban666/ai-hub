/** 告警性能分析 Mock：与后端 /ops/* 同结构 */
import type { AlertLevel, AlertStatus, AlertTrendPoint, HealthComponent, OpsAlert, OpsPerformance, StageStat, TrendPoint } from '@/types/ops'
import { TREND_STAGES } from '@/types/ops'
import { createRng, ymd } from '../random'
import { MockError, on, paginate } from '../router'

const HEALTH: HealthComponent[] = [
  { key: 'database', status: 'ok', detail: '', latencyMs: 1.8 },
  { key: 'redis', status: 'ok', detail: '127.0.0.1:6379/0' },
  { key: 'cold', status: 'off', detail: '未启用冷存储' },
  { key: 'dingtalk', status: 'ok', detail: '2 条连接在线', connections: 2 },
  { key: 'llm', status: 'ok', detail: '通义千问 · qwen-plus' },
  { key: 'embedding', status: 'ok', detail: 'DashScope · text-embedding-v3' },
  { key: 'vector', status: 'ok', detail: 'Milvus · http://milvus:19530', latencyMs: 3.2 },
  { key: 'kbsync', status: 'ok', detail: '本月调用 5230/8000 · 待处理任务 3' },
]

const KINDS: Array<[string, string, string, AlertLevel]> = [
  ['system', 'dingtalk_down', '钉钉长连接全部断开，机器人收不到消息', 'critical'],
  ['system', 'llm_down', '主模型不可用', 'critical'],
  ['system', 'db_down', '数据库不可用', 'critical'],
  ['memory', 'redis_down', '记忆热层（Redis）连不上', 'warning'],
  ['memory', 'recall_slow', '记忆召回变慢', 'warning'],
  ['memory', 'recall_errors', '记忆召回频繁出错', 'critical'],
  ['memory', 'cold_down', '记忆归档到冷层失败', 'warning'],
  ['memory', 'extract_failing', '记忆自动整理频繁失败', 'warning'],
  ['quota', 'budget_80', '本月 Token 用量已达到预算的 80%', 'info'],
  ['system', 'kbsync_budget', '本月钉钉调用量即将用完（≥ 95%）', 'warning'],
]

const alerts: OpsAlert[] = (() => {
  const rng = createRng(2026)
  const now = Date.now()
  return Array.from({ length: 28 }, (_, i) => {
    const [source, kind, title, level] = rng.pick(KINDS)
    const status: AlertStatus = i < 2 ? 'firing' : i < 3 ? 'acked' : 'resolved'
    const first = now - (i * 9 + rng.int(1, 8)) * 3600_000
    const last = first + rng.int(5, 90) * 60_000
    return {
      id: 1000 - i, source, kind, level, title, detail: `连续 ${rng.int(2, 6)} 次检查失败`, status,
      count: rng.int(1, 12), notified: rng.int(1, 3),
      firstAt: new Date(first).toISOString(), lastAt: new Date(last).toISOString(),
      resolvedAt: status === 'resolved' ? new Date(last + 300_000).toISOString() : null,
      ackedBy: status === 'acked' ? 'admin' : null,
    }
  })
})()

on('GET', '/ops/health', () => HEALTH)

on('GET', '/ops/alerts', ({ query }) => {
  const rows = alerts
    .filter((a) => (!query.status || a.status === query.status) && (!query.level || a.level === query.level) && (!query.source || a.source === query.source))
    .sort((a, b) => Number(b.status === 'firing') - Number(a.status === 'firing') || b.lastAt.localeCompare(a.lastAt))
  const counts = { firing: 0, acked: 0, resolved: 0 }
  alerts.forEach((a) => counts[a.status]++)
  return { ...paginate(rows, query.page, query.pageSize), counts }
})

on('GET', '/ops/alerts/trend', ({ query }): AlertTrendPoint[] => {
  const days = Math.min(90, Math.max(1, Number(query.days) || 7))
  const out = Array.from({ length: days }, (_, i) => {
    const d = new Date()
    d.setHours(0, 0, 0, 0)
    d.setDate(d.getDate() - (days - 1 - i))
    return { date: ymd(d), critical: 0, warning: 0, info: 0 }
  })
  for (const a of alerts) {
    const p = out.find((x) => x.date === ymd(new Date(a.firstAt)))
    if (p) p[a.level]++
  }
  return out
})

on('POST', '/ops/alerts/:id/ack', ({ params }) => {
  const row = alerts.find((a) => a.id === Number(params.id))
  if (!row) throw new MockError(404, '告警不存在')
  if (row.status === 'firing') Object.assign(row, { status: 'acked', ackedBy: 'admin' })
  return row
})

const BASE_MS: Record<string, number> = {
  total: 2400, first_token: 900, llm: 1800, 'memory.recall': 12, 'retrieve.vector': 85, 'retrieve.bm25': 6,
  'retrieve.rerank': 140, precheck: 4, queue: 2, 'card.create': 210, 'card.push': 60, directory: 35,
}

function stat(rng: ReturnType<typeof createRng>, base: number): StageStat {
  const p50 = base * rng.float(0.85, 1.1)
  const r = (v: number) => Math.round(v * 10) / 10
  return { n: rng.int(800, 5000), p50: r(p50), p95: r(p50 * 2.1), p99: r(p50 * 3.4), avg: r(p50 * 1.2) }
}

on('GET', '/ops/performance', (): OpsPerformance => {
  const rng = createRng(7)
  const nowMin = Math.floor(Date.now() / 60_000)
  const trend: TrendPoint[] = []
  for (let m = nowMin - 24 * 60 + 1; m <= nowMin; m++) {
    const hour = new Date(m * 60_000).getHours()
    const busy = hour >= 9 && hour <= 19 ? 1 : 0.15
    if (rng.next() > busy + 0.05) continue // 没有请求的分钟不出现
    const point: TrendPoint = { t: m * 60, errors: rng.bool(0.02) ? 1 : 0 }
    for (const s of TREND_STAGES) {
      const p50 = BASE_MS[s] * rng.float(0.8, 1.25)
      point[s] = { n: rng.int(1, 12), p50: Math.round(p50), p95: Math.round(p50 * rng.float(1.6, 2.6)) }
    }
    trend.push(point)
  }
  return {
    stages: Object.fromEntries(Object.entries(BASE_MS).map(([k, v]) => [k, stat(rng, v)])),
    trend,
    process: { host: 'hq-robot-0', pid: 4120, uptimeSeconds: 3 * 86400 + 5 * 3600, leader: true, dbPool: 'Pool size: 10  Connections in pool: 3' },
  }
})
