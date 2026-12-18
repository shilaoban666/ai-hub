import { describe, expect, it } from 'vitest'
import { countNodes, nodeType, traceTree } from '@/utils/trace'
import { demoTrace } from '@/mock/data/agentic'

describe('推理轨迹 → 展示树', () => {
  it('节点名转语言包键：去掉轮次、点号换下划线', () => {
    expect(nodeType('rag.execute#2')).toEqual({ type: 'rag_execute', round: 2 })
    expect(nodeType('synthesize')).toEqual({ type: 'synthesize', round: null })
  })

  it('RAG 子图节点挂到 rag 节点下面，节点总数不变', () => {
    const trace = demoTrace('rag', '年假')
    const tree = traceTree(trace.nodes)
    const rag = tree.find((i) => i.type === 'rag')!
    expect(rag.children.map((c) => c.type)).toContain('rag_execute')
    expect(tree.every((i) => !i.type.startsWith('rag_'))).toBe(true)
    expect(countNodes(tree)).toBe(trace.nodes.length)
  })

  it('瀑布条落在 0 ~ 100 之间，状态映射为健康色', () => {
    const tree = traceTree(demoTrace('revised', '年假').nodes)
    for (const item of tree) {
      expect(item.offset).toBeGreaterThanOrEqual(0)
      expect(item.offset + item.width).toBeLessThanOrEqual(100.5)
    }
    expect(tree.find((i) => i.type === 'verify_answer')!.health).toBe('degraded')
    expect(tree.find((i) => i.type === 'finalize')!.health).toBe('healthy')
  })

  it('空轨迹', () => {
    expect(traceTree([])).toEqual([])
  })
})
