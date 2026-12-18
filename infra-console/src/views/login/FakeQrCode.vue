<script setup lang="ts">
import { computed } from 'vue'

/** Mock 模式下的示意二维码（非真实可扫码），按内容生成稳定图案 */
const props = defineProps<{ content: string; size?: number }>()
const N = 25
const cells = computed(() => {
  let h = 2166136261
  for (const c of props.content) h = Math.imul(h ^ c.charCodeAt(0), 16777619)
  const rnd = () => {
    h ^= h << 13
    h ^= h >>> 17
    h ^= h << 5
    return ((h >>> 0) % 1000) / 1000
  }
  const out: Array<[number, number]> = []
  const finder = (x: number, y: number) => x < 8 && y < 8
  for (let y = 0; y < N; y++)
    for (let x = 0; x < N; x++) {
      if (finder(x, y) || finder(N - 1 - x, y) || finder(x, N - 1 - y)) continue
      if (rnd() > 0.52) out.push([x, y])
    }
  return out
})
const finders = [
  [0, 0],
  [N - 7, 0],
  [0, N - 7],
]
</script>

<template>
  <svg :width="size ?? 180" :height="size ?? 180" :viewBox="`-1 -1 ${N + 2} ${N + 2}`" shape-rendering="crispEdges" role="img" aria-label="QR code">
    <rect x="-1" y="-1" :width="N + 2" :height="N + 2" fill="#fff" />
    <rect v-for="([x, y], i) in cells" :key="i" :x="x" :y="y" width="1" height="1" fill="#171a1d" />
    <g v-for="([fx, fy], i) in finders" :key="`f${i}`">
      <rect :x="fx" :y="fy" width="7" height="7" fill="#171a1d" />
      <rect :x="fx + 1" :y="fy + 1" width="5" height="5" fill="#fff" />
      <rect :x="fx + 2" :y="fy + 2" width="3" height="3" fill="#0089ff" />
    </g>
  </svg>
</template>
