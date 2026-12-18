<template>
  <svg class="sparkline" :viewBox="`0 0 ${width} ${height}`" :width="width" :height="height" aria-hidden="true">
    <path v-if="area" :d="area" class="area" />
    <path v-if="line" :d="line" class="line" />
    <line v-else :x1="0" :x2="width" :y1="height - 1" :y2="height - 1" class="flat" />
  </svg>
</template>

<script setup>
import { computed } from 'vue'

const props = defineProps({
  values: { type: Array, default: () => [] },
  width: { type: Number, default: 104 },
  height: { type: Number, default: 26 },
})
const points = computed(() => {
  const max = Math.max(0, ...props.values)
  if (!max) return []
  const n = props.values.length
  return props.values.map((v, i) => [(i / Math.max(1, n - 1)) * props.width, props.height - 2 - (v / max) * (props.height - 4)])
})
const line = computed(() => points.value.map(([x, y], i) => `${i ? 'L' : 'M'}${x.toFixed(1)},${y.toFixed(1)}`).join(''))
const area = computed(() => (points.value.length ? `${line.value}L${props.width},${props.height}L0,${props.height}Z` : ''))
</script>

<style scoped>
.sparkline { display: block; color: var(--infra-series, #3a5bd9); }
.line { fill: none; stroke: currentColor; stroke-width: 1.5; stroke-linejoin: round; }
.area { fill: currentColor; opacity: 0.1; }
.flat { stroke: #d9dce1; stroke-dasharray: 2 3; }
</style>
