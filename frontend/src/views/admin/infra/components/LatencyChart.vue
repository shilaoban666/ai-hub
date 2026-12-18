<template>
  <figure class="latency-chart">
    <figcaption class="legend">
      <span><i class="sw band" />P50–P95 延迟区间</span>
      <span><i class="sw line" />P50 延迟</span>
      <span><i class="sw dash" />首字时间 P50</span>
      <span><i class="sw bar" />请求量</span>
      <span><i class="sw err" />失败与拒绝</span>
    </figcaption>
    <div ref="box" class="plot" @mouseleave="hover = null">
      <div v-if="!hasData" class="empty">
        <strong>这个时间范围内没有经过网关的调用</strong>
        <span>在工作台用平台模型发起一次对话，或运行 <code>python backend/seed_infra_traffic.py</code> 生成演示流量。</span>
      </div>
      <svg v-else :viewBox="`0 0 ${width} ${H}`" :width="width" :height="H" role="img"
        :aria-label="`延迟与请求量，${series.length} 个时间段`" @mousemove="onMove">
        <g class="grid">
          <g v-for="tick in latencyTicks" :key="`l${tick}`">
            <line :x1="PAD_L" :x2="width - PAD_R" :y1="yLat(tick)" :y2="yLat(tick)" />
            <text :x="PAD_L - 8" :y="yLat(tick) + 4" text-anchor="end">{{ ms(tick) }}</text>
          </g>
          <line :x1="PAD_L" :x2="width - PAD_R" :y1="VOL_TOP + VOL_H" :y2="VOL_TOP + VOL_H" class="base" />
          <text :x="PAD_L - 8" :y="VOL_TOP + 8" text-anchor="end">{{ count(volumeMax) }}</text>
        </g>
        <path v-for="(d, i) in bandPaths" :key="`b${i}`" :d="d" class="band" />
        <path v-for="(d, i) in linePaths('latency_p95_ms')" :key="`p95${i}`" :d="d" class="p95" />
        <path v-for="(d, i) in linePaths('latency_p50_ms')" :key="`p50${i}`" :d="d" class="p50" />
        <path v-for="(d, i) in linePaths('ttft_p50_ms')" :key="`t${i}`" :d="d" class="ttft" />
        <g class="bars">
          <g v-for="(b, i) in series" :key="`v${i}`">
            <rect v-if="b.requests - b.errors > 0" :x="xCenter(i) - barW / 2" :width="barW"
              :y="yVol(b.requests)" :height="yVol(b.errors) - yVol(b.requests)" class="vol" />
            <rect v-if="b.errors > 0" :x="xCenter(i) - barW / 2" :width="barW"
              :y="yVol(b.errors)" :height="VOL_TOP + VOL_H - yVol(b.errors)" class="vol-err" />
          </g>
        </g>
        <g class="axis">
          <text v-for="label in xLabels" :key="label.i" :x="xCenter(label.i)" :y="H - 4" text-anchor="middle">{{ label.text }}</text>
        </g>
        <g v-if="hover !== null" class="cursor">
          <line :x1="xCenter(hover)" :x2="xCenter(hover)" :y1="TOP" :y2="VOL_TOP + VOL_H" />
          <circle v-if="series[hover].latency_p95_ms != null" :cx="xCenter(hover)" :cy="yLat(series[hover].latency_p95_ms)" r="3.5" class="dot-p95" />
          <circle v-if="series[hover].latency_p50_ms != null" :cx="xCenter(hover)" :cy="yLat(series[hover].latency_p50_ms)" r="3.5" class="dot-p50" />
        </g>
      </svg>
      <div v-if="hover !== null && hasData" class="tip" :style="tipStyle">
        <div class="tip-time">{{ bucketLabel(series[hover].t) }}</div>
        <dl>
          <dt>请求</dt><dd>{{ count(series[hover].requests) }}</dd>
          <dt>失败与拒绝</dt><dd :class="{ bad: series[hover].errors }">{{ count(series[hover].errors) }}</dd>
          <dt>P50 延迟</dt><dd>{{ ms(series[hover].latency_p50_ms) }}</dd>
          <dt>P95 延迟</dt><dd>{{ ms(series[hover].latency_p95_ms) }}</dd>
          <dt>首字 P50</dt><dd>{{ ms(series[hover].ttft_p50_ms) }}</dd>
        </dl>
      </div>
    </div>
  </figure>
</template>

<script setup>
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { count, ms } from '@/utils/infra-format'

const props = defineProps({
  series: { type: Array, default: () => [] },
  bucketSeconds: { type: Number, default: 3600 },
})

const H = 300
const PAD_L = 62
const PAD_R = 12
const TOP = 12
const LAT_H = 168
const VOL_TOP = TOP + LAT_H + 30
const VOL_H = 58

const box = ref(null)
const width = ref(800)
const hover = ref(null)
let observer

onMounted(() => {
  observer = new ResizeObserver(([entry]) => {
    if (entry.contentRect.width) width.value = Math.max(320, Math.floor(entry.contentRect.width))
  })
  if (box.value) observer.observe(box.value)
})
onBeforeUnmount(() => observer?.disconnect())

const hasData = computed(() => props.series.some(b => b.requests > 0))
const step = computed(() => (width.value - PAD_L - PAD_R) / Math.max(1, props.series.length))
const barW = computed(() => Math.max(2, Math.min(18, step.value * 0.58)))
const xCenter = i => PAD_L + (i + 0.5) * step.value

function niceCeil(value) {
  if (value <= 0) return 1000
  const mag = 10 ** Math.floor(Math.log10(value))
  for (const m of [1, 1.5, 2, 2.5, 3, 4, 5, 6, 8, 10]) if (m * mag >= value) return m * mag
  return 10 * mag
}
const latencyMax = computed(() => niceCeil(Math.max(0, ...props.series.flatMap(b => [b.latency_p95_ms || 0, b.ttft_p50_ms || 0])) * 1.08))
const latencyTicks = computed(() => [0, 0.25, 0.5, 0.75, 1].map(f => latencyMax.value * f))
const volumeMax = computed(() => Math.max(1, ...props.series.map(b => b.requests)))
const yLat = v => TOP + LAT_H - (Math.min(v, latencyMax.value) / latencyMax.value) * LAT_H
const yVol = v => VOL_TOP + VOL_H - (v / volumeMax.value) * VOL_H

function runs(fields) {
  const out = []
  let current = []
  props.series.forEach((b, i) => {
    if (fields.every(f => b[f] !== null && b[f] !== undefined)) current.push(i)
    else if (current.length) { out.push(current); current = [] }
  })
  if (current.length) out.push(current)
  return out
}
function linePaths(field) {
  return runs([field]).map(idx => {
    if (idx.length === 1) {
      const x = xCenter(idx[0]); const y = yLat(props.series[idx[0]][field])
      return `M${x - 3},${y}L${x + 3},${y}`
    }
    return idx.map((i, k) => `${k ? 'L' : 'M'}${xCenter(i).toFixed(1)},${yLat(props.series[i][field]).toFixed(1)}`).join('')
  })
}
const bandPaths = computed(() => runs(['latency_p50_ms', 'latency_p95_ms']).filter(idx => idx.length > 1).map(idx => {
  const top = idx.map((i, k) => `${k ? 'L' : 'M'}${xCenter(i).toFixed(1)},${yLat(props.series[i].latency_p95_ms).toFixed(1)}`).join('')
  const bottom = [...idx].reverse().map(i => `L${xCenter(i).toFixed(1)},${yLat(props.series[i].latency_p50_ms).toFixed(1)}`).join('')
  return `${top}${bottom}Z`
}))

const multiDay = computed(() => props.bucketSeconds * props.series.length > 86400)
function bucketLabel(iso) {
  const d = new Date(iso)
  const pad = v => String(v).padStart(2, '0')
  const time = `${pad(d.getHours())}:${pad(d.getMinutes())}`
  return multiDay.value ? `${d.getMonth() + 1}月${d.getDate()}日 ${time}` : time
}
const xLabels = computed(() => {
  const n = props.series.length
  const wanted = Math.max(2, Math.min(7, Math.floor(width.value / 120)))
  const every = Math.max(1, Math.round(n / wanted))
  const labels = []
  for (let i = 0; i < n; i += every) {
    const d = new Date(props.series[i].t)
    const pad = v => String(v).padStart(2, '0')
    labels.push({ i, text: multiDay.value ? `${d.getMonth() + 1}/${d.getDate()} ${pad(d.getHours())}时` : `${pad(d.getHours())}:${pad(d.getMinutes())}` })
  }
  return labels
})

function onMove(event) {
  const rect = event.currentTarget.getBoundingClientRect()
  const x = event.clientX - rect.left
  const i = Math.floor((x - PAD_L) / step.value)
  hover.value = i >= 0 && i < props.series.length ? i : null
}
const tipStyle = computed(() => {
  if (hover.value === null) return {}
  const x = xCenter(hover.value)
  const flip = x > width.value - 200
  return { left: `${flip ? x - 186 : x + 14}px`, top: '14px' }
})
</script>

<style scoped>
.latency-chart { margin: 0; }
.legend { display: flex; flex-wrap: wrap; gap: 6px 18px; margin-bottom: 10px; color: var(--infra-muted, #6b717c); font-size: 12px; }
.legend span { display: inline-flex; align-items: center; gap: 6px; }
.sw { display: inline-block; width: 16px; height: 10px; border-radius: 2px; }
.sw.band { background: color-mix(in srgb, var(--infra-series, #3a5bd9) 16%, transparent); border: 1px solid color-mix(in srgb, var(--infra-series, #3a5bd9) 45%, transparent); }
.sw.line { height: 2px; background: var(--infra-series, #3a5bd9); }
.sw.dash { height: 0; border-top: 2px dashed var(--infra-series-2, #0e94a8); border-radius: 0; }
.sw.bar { width: 8px; background: #c4c9d2; }
.sw.err { width: 8px; background: var(--infra-bad, #c03a2b); }
.plot { position: relative; min-height: 300px; }
svg { display: block; overflow: visible; }
.grid line { stroke: #eceef1; }
.grid line.base { stroke: #d9dce1; }
.grid text, .axis text { fill: var(--infra-faint, #9aa0a9); font-size: 11px; }
.band { fill: color-mix(in srgb, var(--infra-series, #3a5bd9) 14%, transparent); }
.p95 { fill: none; stroke: color-mix(in srgb, var(--infra-series, #3a5bd9) 50%, transparent); stroke-width: 1; }
.p50 { fill: none; stroke: var(--infra-series, #3a5bd9); stroke-width: 2; stroke-linejoin: round; stroke-linecap: round; }
.ttft { fill: none; stroke: var(--infra-series-2, #0e94a8); stroke-width: 1.5; stroke-dasharray: 4 4; }
.vol { fill: #c4c9d2; }
.vol-err { fill: var(--infra-bad, #c03a2b); }
.cursor line { stroke: var(--infra-ink, #1d2127); stroke-opacity: 0.35; }
.dot-p50 { fill: var(--infra-series, #3a5bd9); stroke: #fff; stroke-width: 1.5; }
.dot-p95 { fill: #fff; stroke: var(--infra-series, #3a5bd9); stroke-width: 1.5; }
.tip { position: absolute; z-index: 2; width: 172px; padding: 10px 12px; border: 1px solid var(--infra-line, #e6e7ea); border-radius: 8px; background: #fff; box-shadow: 0 6px 20px rgba(29, 33, 39, 0.1); pointer-events: none; font-size: 12px; }
.tip-time { margin-bottom: 6px; font-weight: 600; }
.tip dl { display: grid; grid-template-columns: 1fr auto; gap: 3px 10px; margin: 0; }
.tip dt { color: var(--infra-muted, #6b717c); }
.tip dd { margin: 0; text-align: right; }
.tip dd.bad { color: var(--infra-bad, #c03a2b); font-weight: 600; }
.empty { display: flex; flex-direction: column; justify-content: center; gap: 8px; min-height: 300px; padding: 0 8%; border: 1px dashed #d9dce1; border-radius: 10px; color: var(--infra-muted, #6b717c); font-size: 13px; line-height: 1.6; }
.empty strong { color: var(--infra-ink, #1d2127); font-size: 15px; font-weight: 600; }
.empty code { padding: 1px 6px; border-radius: 4px; background: var(--infra-sunk, #f3f4f6); font-size: 12px; }
</style>
