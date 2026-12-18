/** 路由管理演示数据：4 台 GPU 节点、10 个本地模型、6 个云模型、约 500 条路由追踪（固定种子，刷新不变） */
import type { CloudModel, GpuNode, K8sPod, K8sService, LocalModel, RouteReason, RouteTrace, TraceSpan } from '@/types/routing'
import { employees } from './org'
import { createRng, daysAgo } from '../random'

const NODES: Omit<GpuNode, 'pods'>[] = [
  { id: 'n1', name: 'gpu-node-01', gpu: 'A100 80G', gpuCount: 8, namespace: 'ai-serving', status: 'healthy', gpuUtil: 0.62, memUsedGb: 412, memTotalGb: 640, tempC: 63, cpuUsed: 74, cpuTotal: 128, ramUsedGb: 690, ramTotalGb: 1024, qps: 0, modelIds: [] },
  { id: 'n2', name: 'gpu-node-02', gpu: 'A100 80G', gpuCount: 8, namespace: 'ai-serving', status: 'busy', gpuUtil: 0.86, memUsedGb: 566, memTotalGb: 640, tempC: 71, cpuUsed: 101, cpuTotal: 128, ramUsedGb: 842, ramTotalGb: 1024, qps: 0, modelIds: [] },
  { id: 'n3', name: 'gpu-node-03', gpu: 'L40S 48G', gpuCount: 4, namespace: 'ai-serving', status: 'healthy', gpuUtil: 0.48, memUsedGb: 96, memTotalGb: 192, tempC: 58, cpuUsed: 30, cpuTotal: 64, ramUsedGb: 210, ramTotalGb: 512, qps: 0, modelIds: [] },
  { id: 'n4', name: 'gpu-node-04', gpu: 'RTX 4090 24G', gpuCount: 4, namespace: 'ai-embedding', status: 'degraded', gpuUtil: 0.31, memUsedGb: 38, memTotalGb: 96, tempC: 79, cpuUsed: 21, cpuTotal: 32, ramUsedGb: 98, ramTotalGb: 128, qps: 0, modelIds: [] },
]

const local = (id: string, name: string, kind: LocalModel['kind'], base: string, version: string, nodes: string[], replicas: number,
  status: LocalModel['status'], weight: number, qps: number, p95Ms: number, gpuMemGb: number, daysOld: number, note: string): LocalModel =>
  ({ id, name, kind, base, version, nodes, replicas, status, weight, qps, p95Ms, gpuMemGb, updatedAt: daysAgo(daysOld).toISOString(), note })

export const LOCAL_MODELS: LocalModel[] = [
  local('lm1', 'hq-qwen2.5-14b-sft', 'finetuned', 'Qwen2.5-14B-Instruct', 'v3', ['gpu-node-01', 'gpu-node-02'], 4, 'running', 80, 9.6, 1850, 160, 12, '公司制度问答主力模型（全量）'),
  local('lm2', 'hq-qwen2.5-14b-sft', 'finetuned', 'Qwen2.5-14B-Instruct', 'v4', ['gpu-node-02'], 1, 'running', 20, 2.3, 1790, 40, 2, 'v4 灰度：补充了 2026 年新制度语料'),
  local('lm3', 'hq-hr-policy-7b-lora', 'finetuned', 'Qwen2.5-7B-Instruct', 'v2', ['gpu-node-03'], 2, 'running', 100, 3.1, 980, 36, 20, '人事制度专用 LoRA'),
  local('lm4', 'hq-it-support-7b-lora', 'finetuned', 'Qwen2.5-7B-Instruct', 'v1', ['gpu-node-03'], 1, 'running', 100, 1.4, 1020, 18, 35, 'IT 支持专用 LoRA'),
  local('lm5', 'qwen2.5-32b-instruct', 'base', 'Qwen2.5-32B-Instruct', 'base', ['gpu-node-01'], 2, 'running', 100, 2.2, 2650, 160, 40, '复杂问题、长上下文'),
  local('lm6', 'deepseek-r1-distill-qwen-14b', 'base', 'DeepSeek-R1-Distill-Qwen-14B', 'base', ['gpu-node-02'], 0, 'stopped', 0, 0, 0, 0, 18, '推理评测用，暂停'),
  local('lm7', 'glm-4-9b-chat', 'base', 'GLM-4-9B-Chat', 'base', ['gpu-node-04'], 1, 'deploying', 0, 0, 0, 20, 0, '对比评测，部署中'),
  local('lm8', 'hq-sales-7b-lora', 'finetuned', 'Qwen2.5-7B-Instruct', 'v1', ['gpu-node-03'], 0, 'stopped', 0, 0, 0, 0, 50, '销售话术 LoRA，待重训'),
  local('lm9', 'bge-m3', 'embedding', 'BAAI/bge-m3', 'base', ['gpu-node-04'], 2, 'running', 100, 18.5, 45, 6, 60, '知识库与记忆向量化'),
  local('lm10', 'bge-reranker-v2-m3', 'rerank', 'BAAI/bge-reranker-v2-m3', 'base', ['gpu-node-04'], 1, 'running', 100, 7.2, 120, 4, 60, '检索重排'),
]

export const CLOUD_MODELS: CloudModel[] = [
  { id: 'cm1', provider: '通义千问', code: 'qwen-plus', role: 'overflow', enabled: true, weight: 100, qps: 3.8, p95Ms: 2300, tokensToday: 1_860_000, costToday: 14.9, errorRate: 0.002 },
  { id: 'cm2', provider: '通义千问', code: 'qwen-max', role: 'overflow', enabled: true, weight: 30, qps: 0.6, p95Ms: 4100, tokensToday: 240_000, costToday: 9.6, errorRate: 0.004 },
  { id: 'cm3', provider: 'DeepSeek', code: 'deepseek-chat', role: 'fallback', enabled: true, weight: 100, qps: 0.9, p95Ms: 2900, tokensToday: 410_000, costToday: 1.2, errorRate: 0.006 },
  { id: 'cm4', provider: 'DeepSeek', code: 'deepseek-reasoner', role: 'overflow', enabled: false, weight: 0, qps: 0, p95Ms: 0, tokensToday: 0, costToday: 0, errorRate: 0 },
  { id: 'cm5', provider: '豆包', code: 'doubao-pro-32k', role: 'fallback', enabled: false, weight: 0, qps: 0, p95Ms: 0, tokensToday: 0, costToday: 0, errorRate: 0 },
  { id: 'cm6', provider: '通义千问', code: 'qwen-turbo', role: 'direct', enabled: true, weight: 100, qps: 1.2, p95Ms: 1100, tokensToday: 380_000, costToday: 0.5, errorRate: 0.001 },
]

export const CLUSTER = { name: 'hq-ai-prod', version: 'v1.30' }

/** 模型对应的 Deployment / Service 名：同名模型多个版本各自一个 */
export const deploymentName = (m: LocalModel) => (m.version === 'base' ? m.name : `${m.name}-${m.version}`)

/**
 * K8s 视图：每个未停止的模型版本一个 Service；副本轮流调度到它的部署节点上（Pod 名后缀固定，刷新不变）。
 * 部署中的模型 Pod 处于 Pending、不接流量。
 */
export function k8sView(): { services: K8sService[]; pods: K8sPod[] } {
  const rng = createRng(7)
  const services: K8sService[] = []
  const pods: K8sPod[] = []
  for (const m of LOCAL_MODELS) {
    if (m.status === 'stopped' || m.replicas <= 0) continue
    const name = deploymentName(m)
    const running = m.status === 'running'
    services.push({ name, modelId: m.id, kind: m.kind, qps: running ? m.qps : 0, replicas: m.replicas })
    for (let i = 0; i < m.replicas; i++) {
      const suffix = Math.floor(rng.next() * 36 ** 5).toString(36).padStart(5, '0')
      pods.push({
        name: `${name}-${suffix}`, service: name, node: m.nodes[i % m.nodes.length], phase: running ? 'Running' : 'Pending',
        qps: running ? Math.round((m.qps / m.replicas) * 10) / 10 : 0, restarts: rng.bool(0.15) ? rng.int(1, 3) : 0,
        gpus: m.kind === 'embedding' || m.kind === 'rerank' ? 1 : m.gpuMemGb >= 80 ? 2 : 1,
      })
    }
  }
  return { services, pods }
}

/** 每台节点上的模型部署（按 K8s Pod 汇总）：副本数、流量与 k8sView() 一致，保证各页面数字对得上 */
export function nodesView(pods: K8sPod[] = k8sView().pods): GpuNode[] {
  const round = (v: number) => Math.round(v * 10) / 10
  return NODES.map((n) => {
    const onNode = pods.filter((p) => p.node === n.name)
    const deployments = LOCAL_MODELS.filter((m) => m.nodes.includes(n.name) && m.status !== 'stopped').flatMap((m) => {
      const mine = onNode.filter((p) => p.service === deploymentName(m))
      if (!mine.length) return []
      return [{ modelId: m.id, name: m.name, version: m.version, kind: m.kind, status: m.status, replicas: mine.length, qps: round(mine.reduce((s, p) => s + p.qps, 0)) }]
    })
    return { ...n, pods: deployments, modelIds: deployments.map((d) => d.modelId), qps: round(onNode.reduce((s, p) => s + p.qps, 0)) }
  })
}

const REASONS: RouteReason[] = ['default', 'gray', 'overflow', 'fallback', 'sensitive']
const AGENTS = ['企业AI知识库助手']

let traces: RouteTrace[] | null = null
/** 首次访问时再生成（员工数据此时已就绪） */
export function allTraces(): RouteTrace[] {
  if (traces) return traces
  const rng = createRng(20260928)
  const now = Date.now()
  const running = LOCAL_MODELS.filter((m) => m.status === 'running' && m.kind !== 'embedding' && m.kind !== 'rerank')
  const clouds = CLOUD_MODELS.filter((m) => m.enabled)
  traces = Array.from({ length: 500 }, (_, i) => {
    const user = rng.pick(employees)
    const reason = rng.weighted(REASONS, [62, 10, 16, 6, 6])
    const toCloud = reason === 'overflow' || reason === 'fallback'
    const lm = rng.pick(reason === 'gray' ? running.filter((m) => m.weight < 100 && m.weight > 0) : running)
    const cm = rng.pick(clouds)
    const status = reason === 'fallback' ? 'fallback' : rng.bool(0.02) ? 'error' : 'ok'
    const route = rng.int(2, 9)
    const queue = rng.int(0, toCloud ? 5 : 60)
    const firstToken = rng.int(toCloud ? 500 : 300, toCloud ? 1500 : 900)
    const stream = rng.int(600, 2600)
    const spans: TraceSpan[] = [{ name: 'route', startMs: 0, durMs: route }]
    let cursor = route
    if (reason === 'fallback') {
      const failed = rng.int(800, 3000)
      spans.push({ name: 'local_failed', startMs: cursor, durMs: failed })
      cursor += failed
    }
    spans.push({ name: 'queue', startMs: cursor, durMs: queue })
    cursor += queue
    spans.push({ name: 'first_token', startMs: cursor, durMs: firstToken })
    cursor += firstToken
    if (status !== 'error') {
      spans.push({ name: 'stream', startMs: cursor, durMs: stream })
      cursor += stream
    }
    return {
      id: `tr_${(100000 + i).toString(36)}`,
      at: new Date(now - i * rng.int(60, 600) * 1000).toISOString(),
      userId: user.id, userName: user.name, deptName: user.deptName, agent: AGENTS[0],
      target: toCloud ? 'cloud' : 'local',
      modelId: toCloud ? cm.id : lm.id,
      modelName: toCloud ? `${cm.provider} · ${cm.code}` : `${lm.name}:${lm.version}`,
      nodeName: toCloud ? null : lm.nodes[i % lm.nodes.length],
      reason, status, tokens: status === 'error' ? 0 : rng.int(400, 4200), latencyMs: cursor, spans,
    }
  })
  return traces
}
