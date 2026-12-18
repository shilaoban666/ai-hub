// Number formatting shared by the AI Infra pages. Missing values render as "无" (project rule).

export const EMPTY = '无'

export function ms(value) {
  if (value === null || value === undefined || Number.isNaN(Number(value))) return EMPTY
  const n = Number(value)
  if (n >= 60_000) return `${(n / 60_000).toFixed(n >= 600_000 ? 0 : 1)} min`
  if (n >= 10_000) return `${(n / 1000).toFixed(1)} s`
  if (n >= 1000) return `${(n / 1000).toFixed(2)} s`
  return `${Math.round(n)} ms`
}

export function count(value) {
  if (value === null || value === undefined) return EMPTY
  const n = Number(value)
  if (Math.abs(n) >= 1e8) return `${(n / 1e8).toFixed(2)} 亿`
  if (Math.abs(n) >= 1e4) return `${(n / 1e4).toFixed(n >= 1e6 ? 0 : 1)} 万`
  return n.toLocaleString('zh-CN')
}

export function percent(value, digits = 1) {
  if (value === null || value === undefined) return EMPTY
  return `${(Number(value) * 100).toFixed(digits)}%`
}

export function tps(value) {
  if (value === null || value === undefined) return EMPTY
  return `${Number(value).toFixed(0)} tok/s`
}

/** Relative change vs. the previous window; null when it cannot be computed. */
export function delta(current, previous) {
  if (current === null || current === undefined || !previous) return null
  return (Number(current) - Number(previous)) / Number(previous)
}

export function clock(iso, withDate = false) {
  if (!iso) return EMPTY
  const d = new Date(iso)
  const pad = v => String(v).padStart(2, '0')
  const time = `${pad(d.getHours())}:${pad(d.getMinutes())}`
  return withDate ? `${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${time}` : time
}

export function dateTime(iso) {
  if (!iso) return EMPTY
  const d = new Date(iso)
  const pad = v => String(v).padStart(2, '0')
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`
}

export const STATUS_TEXT = {
  ok: '成功',
  error: '失败',
  rejected: '网关拒绝',
  cancelled: '已取消',
}

export const HEALTH_TEXT = { ok: '正常', warn: '注意', down: '异常', idle: '空闲', critical: '高风险', info: '提示' }

export const WINDOW_OPTIONS = [
  { label: '1 小时', value: '1h' },
  { label: '6 小时', value: '6h' },
  { label: '24 小时', value: '24h' },
  { label: '7 天', value: '7d' },
]
