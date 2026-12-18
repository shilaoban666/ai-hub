/** 路由管理（本期为演示数据，接口形状即后续模型网关 / K8s 对接的约定） */
import type { PageResult } from './models'

export type RouteTarget = 'local' | 'cloud'
export type NodeStatus = 'healthy' | 'busy' | 'degraded' | 'offline'

/** 节点上的一个模型部署（K8s 里对应一组 Pod） */
export interface NodePod {
  modelId: string
  name: string
  version: string
  kind: LocalModelKind
  status: DeployStatus
  /** 在这台节点上的副本数 */
  replicas: number
  qps: number
}

/** K8s 里的一台 GPU 节点 */
export interface GpuNode {
  id: string
  name: string
  gpu: string
  gpuCount: number
  namespace: string
  status: NodeStatus
  gpuUtil: number
  memUsedGb: number
  memTotalGb: number
  tempC: number
  /** CPU 核：已用 / 总量 */
  cpuUsed: number
  cpuTotal: number
  /** 内存 GB：已用 / 总量 */
  ramUsedGb: number
  ramTotalGb: number
  qps: number
  /** 部署在该节点上的本地模型 id */
  modelIds: string[]
  pods: NodePod[]
}

export type LocalModelKind = 'finetuned' | 'base' | 'embedding' | 'rerank'
export type DeployStatus = 'running' | 'stopped' | 'deploying'
export interface LocalModel {
  id: string
  name: string
  kind: LocalModelKind
  base: string
  version: string
  /** 部署到的节点名 */
  nodes: string[]
  replicas: number
  status: DeployStatus
  /** 灰度权重 0–100：同类请求里分给它的比例 */
  weight: number
  qps: number
  p95Ms: number
  gpuMemGb: number
  updatedAt: string
  note: string
}

/** direct 指定直连 · overflow 本地满载时溢出 · fallback 本地出错时兜底 */
export type CloudRole = 'direct' | 'overflow' | 'fallback'
export interface CloudModel {
  id: string
  provider: string
  code: string
  role: CloudRole
  enabled: boolean
  weight: number
  qps: number
  p95Ms: number
  tokensToday: number
  costToday: number
  errorRate: number
}

export interface RoutingKpi {
  qps: number
  tokensToday: number
  localShare: number
  p95Ms: number
  errorRate: number
  gpuUtil: number
}
export interface RoutingFlow {
  source: string
  target: string
  value: number
}
/** K8s Service：一个模型版本对应一个 Deployment + Service */
export interface K8sService {
  name: string
  modelId: string
  kind: LocalModelKind
  qps: number
  replicas: number
}
export type PodPhase = 'Running' | 'Pending'
/** K8s Pod：Service 下的一个副本，调度在某台 GPU 节点上 */
export interface K8sPod {
  name: string
  service: string
  node: string
  phase: PodPhase
  qps: number
  restarts: number
  gpus: number
}
/** 云模型供应商（按供应商汇总的流量） */
export interface CloudProvider {
  name: string
  qps: number
  models: string[]
  errorRate: number
}
export interface RoutingOverview {
  kpi: RoutingKpi
  /** K8s 集群信息 */
  cluster: { name: string; version: string }
  flows: RoutingFlow[]
  nodes: GpuNode[]
  services: K8sService[]
  pods: K8sPod[]
  providers: CloudProvider[]
  /** 近 24 小时每小时 Token 量（本地 / 云端） */
  trend: Array<{ t: string; local: number; cloud: number }>
}

export type RouteReason = 'default' | 'gray' | 'overflow' | 'fallback' | 'sensitive'
export type TraceStatus = 'ok' | 'fallback' | 'error'
export interface TraceSpan {
  name: string
  startMs: number
  durMs: number
}
export interface RouteTrace {
  id: string
  at: string
  userId: string
  userName: string
  deptName: string
  agent: string
  target: RouteTarget
  modelId: string
  modelName: string
  nodeName: string | null
  reason: RouteReason
  status: TraceStatus
  tokens: number
  latencyMs: number
  spans: TraceSpan[]
}
export interface TraceFilter {
  target?: RouteTarget
  status?: TraceStatus
  keyword?: string
}
export interface TraceQuery extends TraceFilter {
  page: number
  pageSize: number
}
export type TracePage = PageResult<RouteTrace>

/** 流量追踪统计（与列表同一组筛选条件） */
export interface TraceStats {
  total: number
  p50Ms: number
  p95Ms: number
  errorRate: number
  /** 按小时：本地 / 云端次数、失败次数 */
  byHour: Array<{ t: string; local: number; cloud: number; errors: number }>
  /** 总耗时分布 */
  latency: Array<{ bucket: string; count: number }>
  reasons: Array<{ reason: RouteReason; count: number }>
}
