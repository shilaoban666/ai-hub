/** 推理轨迹（agent_trace.nodes）→ 展示用的树：RAG 子图节点挂到 rag / mixed 节点下面，并算出瀑布条位置。 */
import type { TraceNode } from '@/types/models'

export interface TraceItem {
  key: string
  /** 节点类型（去掉 #轮次，点号换成下划线，用作语言包键） */
  type: string
  round: number | null
  node: TraceNode
  health: 'healthy' | 'degraded' | 'progressing' | 'missing'
  /** 瀑布条：相对总耗时的起点与宽度（0 ~ 100） */
  offset: number
  width: number
  children: TraceItem[]
}

const HEALTH: Record<string, TraceItem['health']> = { ok: 'healthy', adjusted: 'progressing', degraded: 'degraded', missing: 'missing' }

export function nodeType(name: string): { type: string; round: number | null } {
  const [base, round] = name.split('#')
  return { type: base.replace(/\./g, '_'), round: round ? Number(round) : null }
}

export function traceTree(nodes: TraceNode[]): TraceItem[] {
  const total = Math.max(1, nodes.filter((n) => !n.node.startsWith('rag.')).reduce((sum, n) => sum + (n.ms || 0), 0))
  const out: TraceItem[] = []
  let pending: TraceItem[] = []
  let cursor = 0
  nodes.forEach((n, i) => {
    const { type, round } = nodeType(n.node)
    const item: TraceItem = { key: `${i}-${n.node}`, type, round, node: n, health: HEALTH[n.status] ?? 'degraded', offset: 0, width: 0, children: [] }
    if (n.node.startsWith('rag.')) {
      pending.push(item)
      return
    }
    item.offset = (cursor / total) * 100
    item.width = Math.max(0.5, ((n.ms || 0) / total) * 100)
    if ((type === 'rag' || type === 'mixed') && pending.length) {
      let inner = cursor
      for (const c of pending) {
        c.offset = (inner / total) * 100
        c.width = Math.max(0.5, ((c.node.ms || 0) / total) * 100)
        inner += c.node.ms || 0
      }
      item.children = pending
      pending = []
    }
    cursor += n.ms || 0
    out.push(item)
  })
  return out.concat(pending)
}

/** 节点总数（含子节点），e2e 用来断言轨迹完整 */
export function countNodes(items: TraceItem[]): number {
  return items.reduce((n, i) => n + 1 + countNodes(i.children), 0)
}
