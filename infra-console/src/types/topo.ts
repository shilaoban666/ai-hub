/** 拓扑图（components/TopoGraph.vue）的数据结构：坐标都在 viewBox 里，由各页面自己排版 */

/** 节点色调：状态（ok / warn / down / off）或类别（primary 本地 · cloud 云 · neutral 普通） */
export type TopoTone = 'ok' | 'warn' | 'down' | 'off' | 'primary' | 'cloud' | 'neutral'
export type EdgeTone = 'primary' | 'cloud' | 'muted' | 'ok' | 'warn' | 'down'

export interface TopoBar {
  label: string
  /** 0–1 */
  value: number
  /** 右侧文字，默认百分比 */
  text?: string
}

export interface TopoNode {
  id: string
  x: number
  y: number
  w: number
  h: number
  title: string
  /** 标题前的小标签，如 K8s / Pod / Svc */
  tag?: string
  lines?: string[]
  bars?: TopoBar[]
  tone?: TopoTone
  /** 右上角红色角标（如触发中的告警数），0 / 空不显示 */
  badge?: number | string
  /** 悬停提示 */
  tip?: string
  testId?: string
}

export interface TopoEdge {
  from: string
  to: string
  /** 流量权重：决定线宽（按全图最大值归一） */
  value?: number
  label?: string
  tone?: EdgeTone
  /** 流动虚线动画（有流量时） */
  animated?: boolean
  dashed?: boolean
  /** 控制点垂直于连线方向的偏移，用于把同一对节点间的往返两条线分开 */
  bend?: number
  arrow?: boolean
}

export interface TopoGroup {
  x: number
  y: number
  w: number
  h: number
  title: string
  tag?: string
  tone?: 'k8s' | 'cloud' | 'neutral'
}

/** 节点内容排版的行高，供页面计算节点高度 */
export const TOPO_ROW = { pad: 10, title: 18, line: 16, bar: 15 }

/** 按内容估算节点高度：标题 + 文字行 + 进度条 */
export function topoNodeHeight(lines = 0, bars = 0) {
  return TOPO_ROW.pad * 2 + TOPO_ROW.title + lines * TOPO_ROW.line + bars * TOPO_ROW.bar + (lines || bars ? 2 : 0)
}
