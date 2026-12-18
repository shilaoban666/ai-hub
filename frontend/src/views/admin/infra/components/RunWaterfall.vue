<template>
  <div class="waterfall">
    <div class="wf-legend">
      <span><i class="sw wait" />等待首字</span>
      <span><i class="sw gen" />生成输出</span>
      <span><i class="sw fail" />失败</span>
      <span class="hint">调用之间的空白是工具执行和上下文处理的时间</span>
    </div>
    <div class="wf-axis" aria-hidden="true">
      <span class="wf-label" />
      <div class="wf-track">
        <span v-for="tick in ticks" :key="tick" class="tick" :style="{ left: `${(tick / span) * 100}%` }">{{ ms(tick) }}</span>
      </div>
    </div>
    <ol class="wf-rows">
      <li v-for="(call, index) in calls" :key="call.id" class="wf-row">
        <span class="wf-label">
          <b>{{ index + 1 }}</b>
          <span class="name" :title="call.model_name">{{ call.model_name || '未识别模型' }}</span>
        </span>
        <div class="wf-track">
          <span v-for="tick in ticks" :key="tick" class="grid" :style="{ left: `${(tick / span) * 100}%` }" />
          <el-tooltip placement="top" :show-after="80">
            <template #content>
              <div class="wf-tip">
                <div>{{ STATUS_TEXT[call.status] || call.status }}<template v-if="call.error_code"> · {{ call.error_code }}</template></div>
                <div>开始于 +{{ ms(call.offset_ms) }}，耗时 {{ ms(call.latency_ms) }}</div>
                <div>首字 {{ ms(call.ttft_ms) }} · 输入 {{ count(call.input_tokens) }} · 输出 {{ count(call.output_tokens) }}</div>
              </div>
            </template>
            <span class="bar" :class="call.status" :style="barStyle(call)" tabindex="0" :aria-label="`第 ${index + 1} 次调用，耗时 ${ms(call.latency_ms)}`">
              <span v-if="call.status === 'ok' && call.ttft_ms" class="wait" :style="{ width: `${Math.min(100, (call.ttft_ms / Math.max(1, call.latency_ms)) * 100)}%` }" />
            </span>
          </el-tooltip>
          <span class="bar-meta" :style="metaStyle(call)">{{ ms(call.latency_ms) }}</span>
        </div>
      </li>
    </ol>
    <p v-if="!calls.length" class="wf-empty">这次运行没有经过模型网关的调用记录。</p>
  </div>
</template>

<script setup>
import { computed } from 'vue'
import { count, ms, STATUS_TEXT } from '@/utils/infra-format'

const props = defineProps({
  calls: { type: Array, default: () => [] },
  durationMs: { type: Number, default: null },
})
const span = computed(() => Math.max(
  1,
  props.durationMs || 0,
  ...props.calls.map(c => (c.offset_ms || 0) + (c.latency_ms || 0)),
))
const ticks = computed(() => {
  const raw = span.value / 4
  const mag = 10 ** Math.floor(Math.log10(raw))
  const stepSize = [1, 2, 2.5, 5, 10].map(m => m * mag).find(v => v >= raw) || raw
  const out = []
  for (let t = 0; t <= span.value; t += stepSize) out.push(t)
  return out
})
const barStyle = call => ({
  left: `${(Math.max(0, call.offset_ms) / span.value) * 100}%`,
  width: `${Math.max(0.6, (call.latency_ms / span.value) * 100)}%`,
})
const metaStyle = call => {
  const end = ((Math.max(0, call.offset_ms) + call.latency_ms) / span.value) * 100
  return end > 82 ? { right: `${100 - (Math.max(0, call.offset_ms) / span.value) * 100 + 1}%` } : { left: `calc(${end}% + 6px)` }
}
</script>

<style scoped>
.waterfall { font-size: 12px; }
.wf-legend { display: flex; flex-wrap: wrap; align-items: center; gap: 6px 16px; margin-bottom: 14px; color: var(--infra-muted, #6b717c); }
.wf-legend span { display: inline-flex; align-items: center; gap: 6px; }
.wf-legend .hint { color: var(--infra-faint, #9aa0a9); }
.sw { display: inline-block; width: 14px; height: 8px; border-radius: 2px; }
.sw.wait { background: color-mix(in srgb, var(--infra-series, #3a5bd9) 30%, #fff); }
.sw.gen { background: var(--infra-series, #3a5bd9); }
.sw.fail { background: var(--infra-bad, #c03a2b); }
.wf-axis, .wf-row { display: grid; grid-template-columns: 168px minmax(0, 1fr); align-items: center; gap: 12px; }
.wf-axis .wf-track { height: 18px; }
.tick { position: absolute; top: 0; transform: translateX(-50%); color: var(--infra-faint, #9aa0a9); font-size: 11px; white-space: nowrap; }
.tick:first-child { transform: none; }
.wf-rows { margin: 0; padding: 0; list-style: none; }
.wf-row { min-height: 30px; }
.wf-row:nth-child(odd) { background: #fafbfc; }
.wf-label { display: flex; align-items: center; gap: 8px; min-width: 0; padding-left: 8px; color: var(--infra-muted, #6b717c); }
.wf-label b { width: 18px; color: var(--infra-faint, #9aa0a9); font-weight: 500; text-align: right; }
.wf-label .name { overflow: hidden; color: var(--infra-ink, #1d2127); text-overflow: ellipsis; white-space: nowrap; }
.wf-track { position: relative; height: 30px; }
.grid { position: absolute; top: 0; bottom: 0; width: 1px; background: #eef0f3; }
.bar { position: absolute; top: 9px; height: 12px; overflow: hidden; border-radius: 3px; background: var(--infra-series, #3a5bd9); outline: none; cursor: default; }
.bar:focus-visible { box-shadow: 0 0 0 2px #fff, 0 0 0 4px var(--infra-series, #3a5bd9); }
.bar .wait { position: absolute; inset: 0 auto 0 0; background: color-mix(in srgb, var(--infra-series, #3a5bd9) 30%, #fff); }
.bar.error, .bar.rejected { background: var(--infra-bad, #c03a2b); }
.bar.cancelled { background: #b8bec8; }
.bar-meta { position: absolute; top: 7px; color: var(--infra-muted, #6b717c); white-space: nowrap; }
.wf-tip { line-height: 1.7; }
.wf-empty { margin: 16px 0 0; color: var(--infra-muted, #6b717c); }
@media (max-width: 640px) { .wf-axis, .wf-row { grid-template-columns: 96px minmax(0, 1fr); } }
</style>
