<script setup lang="ts">
/**
 * 通用拓扑图（纯 SVG，viewBox 等比缩放）：节点卡片（标题 / 文字行 / 进度条 / 角标）、分组框、带流量的连线。
 * 连线粗细按 value 归一；animated 的连线叠一层流动虚线（只用 CSS 动画，系统「减少动态效果」时停止）。
 * 坐标由调用方排版，本组件只负责画，不依赖图表库。
 */
import { computed, useId } from 'vue'
import type { EdgeTone, TopoEdge, TopoGroup, TopoNode } from '@/types/topo'
import { TOPO_ROW } from '@/types/topo'

const props = withDefaults(
  defineProps<{
    width: number
    height: number
    nodes: TopoNode[]
    edges: TopoEdge[]
    groups?: TopoGroup[]
    /** 最粗的线宽 */
    maxEdgeWidth?: number
    label?: string
    /** 小屏时横向滚动的最小显示宽度（px） */
    minWidth?: number
  }>(),
  { groups: () => [], maxEdgeWidth: 9, label: '', minWidth: 720 },
)

const uid = useId()
const TONES: EdgeTone[] = ['primary', 'cloud', 'muted', 'ok', 'warn', 'down']

/** 粗略估算文字宽度后截断（中文按 1 个字号宽，其余按 0.58 个） */
function clip(text: string, maxPx: number, font = 12) {
  let w = 0
  for (let i = 0; i < text.length; i++) {
    w += /[　-鿿＀-￯]/.test(text[i]) ? font : font * 0.58
    if (w > maxPx) return `${text.slice(0, Math.max(1, i - 1))}…`
  }
  return text
}

const byId = computed(() => new Map(props.nodes.map((n) => [n.id, n])))

const paths = computed(() => {
  const maxValue = Math.max(0, ...props.edges.map((e) => e.value ?? 0))
  return props.edges.flatMap((e, i) => {
    const a = byId.value.get(e.from)
    const b = byId.value.get(e.to)
    if (!a || !b) return []
    const bend = e.bend ?? 0
    let sx: number, sy: number, tx: number, ty: number, c1: [number, number], c2: [number, number]
    if (b.x >= a.x + a.w || b.x + b.w <= a.x) {
      // 左右排列：从一侧中点连到另一侧中点
      const forward = b.x >= a.x + a.w
      sx = forward ? a.x + a.w : a.x
      tx = forward ? b.x : b.x + b.w
      sy = a.y + a.h / 2
      ty = b.y + b.h / 2
      const dx = (tx - sx) * 0.5
      c1 = [sx + dx, sy + bend]
      c2 = [tx - dx, ty + bend]
    } else {
      // 上下排列
      const down = b.y >= a.y
      sx = a.x + a.w / 2
      tx = b.x + b.w / 2
      sy = down ? a.y + a.h : a.y
      ty = down ? b.y : b.y + b.h
      const dy = (ty - sy) * 0.5
      c1 = [sx + bend, sy + dy]
      c2 = [tx + bend, ty - dy]
    }
    const width = e.value != null && maxValue > 0 ? 1.2 + (e.value / maxValue) * (props.maxEdgeWidth - 1.2) : 1.5
    // 贝塞尔中点（t = 0.5）
    const mx = (sx + 3 * c1[0] + 3 * c2[0] + tx) / 8
    const my = (sy + 3 * c1[1] + 3 * c2[1] + ty) / 8
    return [{
      key: `${e.from}>${e.to}#${i}`, edge: e, width, mx, my,
      d: `M${sx},${sy} C${c1[0]},${c1[1]} ${c2[0]},${c2[1]} ${tx},${ty}`,
      tone: e.tone ?? 'primary',
    }]
  })
})

/** 节点内容的纵向排版 */
function layoutNode(n: TopoNode) {
  const x = n.x + TOPO_ROW.pad + 4
  const inner = n.w - TOPO_ROW.pad * 2 - 4
  let y = n.y + TOPO_ROW.pad + 13
  const tagW = n.tag ? Math.max(24, n.tag.length * 7 + 10) : 0
  const title = { x: x + (tagW ? tagW + 6 : 0), y, text: clip(n.title, inner - (tagW ? tagW + 6 : 0) - (n.badge ? 18 : 0), 13) }
  const tag = n.tag ? { x, y: y - 11, w: tagW, text: n.tag } : null
  y += TOPO_ROW.title - 13 + 2
  const lines = (n.lines ?? []).map((text) => {
    y += TOPO_ROW.line
    return { x, y: y - 4, text: clip(text, inner, 11) }
  })
  const trackX = x + 40
  const trackW = Math.max(30, inner - 40 - 36)
  const bars = (n.bars ?? []).map((b) => {
    y += TOPO_ROW.bar
    const v = Math.min(1, Math.max(0, b.value))
    return { label: b.label, x, y: y - 5, trackX, trackW, fillW: trackW * v, hot: v > 0.85, text: b.text ?? `${Math.round(v * 100)}%`, textX: trackX + trackW + 6 }
  })
  return { tag, title, lines, bars }
}
const laidOut = computed(() => props.nodes.map((n) => ({ node: n, ...layoutNode(n) })))
</script>

<template>
  <div class="topo-wrap">
    <svg class="topo" :viewBox="`0 0 ${width} ${height}`" :style="{ minWidth: `${minWidth}px` }" role="img" :aria-label="label">
      <defs>
        <marker v-for="t in TONES" :id="`${uid}-arrow-${t}`" :key="t" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
          <path d="M0,0 L10,5 L0,10 z" class="arrow" :class="t" />
        </marker>
      </defs>

      <!-- 分组框（如 K8s 集群、云模型） -->
      <g v-for="(g, i) in groups" :key="`g${i}`" class="group" :class="g.tone ?? 'neutral'">
        <rect :x="g.x" :y="g.y" :width="g.w" :height="g.h" rx="12" />
        <text :x="g.x + 12" :y="g.y + 21" class="t2">
          <tspan v-if="g.tag" class="group-tag">{{ g.tag }}</tspan>
          <tspan :dx="g.tag ? 8 : 0">{{ g.title }}</tspan>
        </text>
      </g>

      <!-- 连线（底层），有流量的再叠一层流动虚线 -->
      <g class="edges">
        <g v-for="p in paths" :key="p.key">
          <path
            :d="p.d"
            class="edge"
            :class="[p.tone, { dashed: p.edge.dashed }]"
            :stroke-width="p.width"
            :marker-end="p.edge.arrow ? `url(#${uid}-arrow-${p.tone})` : undefined"
          >
            <title v-if="p.edge.label">{{ p.edge.label }}</title>
          </path>
          <path v-if="p.edge.animated" :d="p.d" class="flow" :class="p.tone" :stroke-width="Math.max(1.4, p.width / 2.6)" />
          <text v-if="p.edge.label" :x="p.mx" :y="p.my - 5" class="edge-label" text-anchor="middle">{{ p.edge.label }}</text>
        </g>
      </g>

      <!-- 节点 -->
      <g v-for="l in laidOut" :key="l.node.id" class="node" :class="`tone-${l.node.tone ?? 'neutral'}`" :data-test="l.node.testId">
        <title v-if="l.node.tip">{{ l.node.tip }}</title>
        <rect :x="l.node.x" :y="l.node.y" :width="l.node.w" :height="l.node.h" rx="8" class="box" />
        <rect :x="l.node.x" :y="l.node.y" width="4" :height="l.node.h" rx="2" class="accent" />
        <template v-if="l.tag">
          <rect :x="l.tag.x" :y="l.tag.y" :width="l.tag.w" height="15" rx="4" class="tag-bg" />
          <text :x="l.tag.x + l.tag.w / 2" :y="l.tag.y + 11" class="tag" text-anchor="middle">{{ l.tag.text }}</text>
        </template>
        <text :x="l.title.x" :y="l.title.y" class="t1">{{ l.title.text }}</text>
        <text v-for="(ln, i) in l.lines" :key="`l${i}`" :x="ln.x" :y="ln.y" class="t3">{{ ln.text }}</text>
        <g v-for="(b, i) in l.bars" :key="`b${i}`">
          <text :x="b.x" :y="b.y + 6" class="t3 tiny">{{ b.label }}</text>
          <rect :x="b.trackX" :y="b.y" :width="b.trackW" height="6" rx="3" class="track" />
          <rect :x="b.trackX" :y="b.y" :width="b.fillW" height="6" rx="3" class="fill" :class="{ hot: b.hot }" />
          <text :x="b.textX" :y="b.y + 6" class="t3 tiny">{{ b.text }}</text>
        </g>
        <g v-if="l.node.badge">
          <circle :cx="l.node.x + l.node.w - 2" :cy="l.node.y + 2" r="9" class="badge" />
          <text :x="l.node.x + l.node.w - 2" :y="l.node.y + 6" class="badge-text" text-anchor="middle">{{ l.node.badge }}</text>
        </g>
      </g>
    </svg>
  </div>
</template>

<style scoped lang="less">
.topo-wrap {
  overflow-x: auto;
}
.topo {
  display: block;
  width: 100%;
  height: auto;
  font-family: inherit;
}
.t1 {
  fill: var(--color-text-1);
  font-size: 13px;
  font-weight: 600;
}
.t2 {
  fill: var(--color-text-1);
  font-size: 13px;
}
.t3 {
  fill: var(--color-text-3);
  font-size: 11px;
}
.tiny {
  font-size: 10px;
}
.group {
  rect {
    fill: var(--color-bg-sunken);
    stroke: var(--color-border);
    stroke-dasharray: 5 4;
  }
  .group-tag {
    font-weight: 700;
  }
  &.k8s .group-tag {
    fill: #326ce5;
  }
  &.cloud .group-tag {
    fill: #722ed1;
  }
}
.node {
  --tone: var(--color-text-3);
  .box {
    fill: var(--color-bg-card);
    stroke: var(--color-border-light);
  }
  .accent {
    fill: var(--tone);
  }
  .tag-bg {
    fill: var(--tone);
    opacity: 0.14;
  }
  .tag {
    fill: var(--tone);
    font-size: 10px;
    font-weight: 600;
  }
  &.tone-ok {
    --tone: var(--color-success);
  }
  &.tone-primary {
    --tone: var(--color-primary);
  }
  &.tone-cloud {
    --tone: #722ed1;
  }
  &.tone-warn {
    --tone: var(--color-warning);
    .box {
      stroke: var(--color-warning);
    }
  }
  &.tone-down {
    --tone: var(--color-error);
    .box {
      stroke: var(--color-error);
      fill: var(--color-error-bg);
    }
  }
  &.tone-off {
    opacity: 0.55;
    .box {
      stroke-dasharray: 4 3;
    }
  }
}
.track {
  fill: var(--color-bg-sunken);
}
.fill {
  fill: var(--color-primary);
  &.hot {
    fill: var(--color-error);
  }
}
.badge {
  fill: var(--color-error);
}
.badge-text {
  fill: #fff;
  font-size: 10px;
  font-weight: 700;
}
.edge {
  fill: none;
  stroke-linecap: round;
  opacity: 0.3;
  &.dashed {
    stroke-dasharray: 4 4;
    opacity: 0.45;
  }
}
.flow {
  fill: none;
  stroke-linecap: round;
  stroke-dasharray: 2 14;
  animation: flow 1.1s linear infinite;
}
@keyframes flow {
  to {
    stroke-dashoffset: -16;
  }
}
@media (prefers-reduced-motion: reduce) {
  .flow {
    animation: none;
  }
}
.edge,
.flow,
.arrow {
  &.primary {
    stroke: var(--color-primary);
    fill: var(--color-primary);
  }
  &.cloud {
    stroke: #722ed1;
    fill: #722ed1;
  }
  &.muted {
    stroke: var(--color-text-3);
    fill: var(--color-text-3);
  }
  &.ok {
    stroke: var(--color-success);
    fill: var(--color-success);
  }
  &.warn {
    stroke: var(--color-warning);
    fill: var(--color-warning);
  }
  &.down {
    stroke: var(--color-error);
    fill: var(--color-error);
  }
}
/* 连线本身不填充：上面的 fill 只给箭头用 */
.edge,
.flow {
  fill: none !important;
}
.edge-label {
  font-size: 10px;
  fill: var(--color-text-2);
  paint-order: stroke;
  stroke: var(--color-bg-card);
  stroke-width: 3px;
}
</style>
