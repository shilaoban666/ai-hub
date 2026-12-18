import type { PageResult } from './models'

/** 组件状态：正常 / 降级 / 不可用 / 未启用 */
export type HealthStatus = 'ok' | 'warn' | 'down' | 'off'
export interface HealthComponent {
  key: string
  status: HealthStatus
  detail: string
  latencyMs?: number
  connections?: number
}

export type AlertLevel = 'critical' | 'warning' | 'info'
export type AlertStatus = 'firing' | 'acked' | 'resolved'
export interface OpsAlert {
  id: number
  source: string
  kind: string
  level: AlertLevel
  title: string
  detail: string
  status: AlertStatus
  count: number
  notified: number
  firstAt: string
  lastAt: string
  resolvedAt: string | null
  ackedBy: string | null
}
export interface AlertPage extends PageResult<OpsAlert> {
  counts: Record<AlertStatus, number>
}
export interface AlertQuery {
  status?: AlertStatus
  level?: AlertLevel
  source?: string
  page: number
  pageSize: number
}

/** 每天新出现的告警数（按级别） */
export type AlertTrendPoint = { date: string } & Record<AlertLevel, number>

export interface StageStat {
  n: number
  p50: number
  p95: number
  p99: number
  avg: number
}
/** 分钟趋势里会出现的阶段（与后端 metrics.TREND_STAGES 一致） */
export const TREND_STAGES = ['total', 'first_token', 'llm', 'memory.recall'] as const
export type TrendStage = (typeof TREND_STAGES)[number]
export type TrendPoint = { t: number; errors: number } & Partial<Record<TrendStage, { n: number; p50: number; p95: number }>>
export interface OpsPerformance {
  stages: Record<string, StageStat>
  trend: TrendPoint[]
  process: { host: string; pid: number; uptimeSeconds: number; leader: boolean; dbPool: string }
}
