<template>
  <div class="overview">
    <el-alert v-if="error" :title="error" type="error" :closable="false" show-icon class="block-gap" />

    <section class="pulse" aria-label="组件状态">
      <router-link v-for="c in components" :key="c.key" class="pulse-item" :to="{ path: '/admin/infra/health' }">
        <i class="dot" :class="c.status" />
        <span class="pulse-name">{{ c.name }}</span>
        <span class="pulse-state">{{ HEALTH_TEXT[c.status] || c.status }}</span>
      </router-link>
      <router-link v-if="health" class="pulse-alerts" :class="{ calm: !alertCount }" to="/admin/infra/health">
        {{ alertCount ? `${alertCount} 条告警` : '没有告警' }}
      </router-link>
    </section>

    <p v-if="data && !data.summary.requests && state.window !== '7d'" class="quiet" role="status">
      {{ windowText }}内没有模型调用。
      <button type="button" @click="state.window = '7d'">看最近 7 天</button>
    </p>

    <dl v-loading="loading" class="kpis">
      <div v-for="k in kpis" :key="k.label" class="kpi">
        <dt>{{ k.label }}</dt>
        <dd>
          <span class="kpi-value">{{ k.value }}</span>
          <span v-if="k.delta" class="kpi-delta" :class="k.delta.tone">{{ k.delta.text }}</span>
        </dd>
        <p class="kpi-note">{{ k.note }}</p>
      </div>
    </dl>

    <section class="panel hero">
      <div class="panel-head">
        <div>
          <h3>延迟与流量</h3>
          <p>每 {{ bucketText }} 统计一次；延迟只计成功的调用，首字时间只计流式调用。</p>
        </div>
        <span v-if="data?.has_synthetic" class="pill">含模拟流量</span>
      </div>
      <LatencyChart :series="data?.series || []" :bucket-seconds="data?.bucket_seconds || 3600" />
    </section>

    <div class="split">
      <section class="panel">
        <div class="panel-head">
          <div>
            <h3>模型流量</h3>
            <p>按请求量排序，点击查看该模型的调用{{ isAdmin ? '' : '（只含你自己的和模拟流量）' }}。</p>
          </div>
          <router-link class="text-link" :to="{ path: '/admin/infra/gateway', query: route.query }">{{ isAdmin ? '管理策略' : '查看网关策略' }}</router-link>
        </div>
        <ol v-if="data?.models?.length" class="model-list">
          <li v-for="m in data.models" :key="m.model_id ?? m.name">
            <router-link :to="{ path: '/admin/infra/traces', query: { ...route.query, model: m.model_id ?? undefined } }" class="model-row">
              <div class="model-name">
                <strong>{{ m.name }}</strong>
                <span>{{ m.provider || '未知来源' }}</span>
              </div>
              <div class="share">
                <span class="share-bar"><span :style="{ width: `${Math.max(2, m.share * 100)}%` }" /></span>
                <span>{{ percent(m.share, 0) }}</span>
              </div>
              <dl class="model-stats">
                <div><dt>请求</dt><dd>{{ count(m.requests) }}</dd></div>
                <div><dt>成功率</dt><dd :class="toneOfSuccess(m.success_rate)">{{ percent(m.success_rate) }}</dd></div>
                <div><dt>P95</dt><dd>{{ ms(m.latency_p95_ms) }}</dd></div>
                <div><dt>吞吐</dt><dd>{{ tps(m.decode_tps) }}</dd></div>
              </dl>
            </router-link>
          </li>
        </ol>
        <p v-else class="muted">这个时间范围内没有模型调用。</p>
      </section>

      <div class="side">
        <section class="panel">
          <div class="panel-head">
            <div>
              <h3>Agent 运行</h3>
              <p>{{ windowText }}内开始的运行。</p>
            </div>
          </div>
          <div class="run-live">
            <div><span class="big">{{ data?.runs?.running ?? 0 }}</span><span>运行中</span></div>
            <div><span class="big">{{ data?.runs?.queued ?? 0 }}</span><span>排队中</span></div>
            <div><span class="big">{{ ms(data?.runs?.duration_p95_ms) }}</span><span>P95 运行时长</span></div>
          </div>
          <div class="chips">
            <span v-for="(n, s) in data?.runs?.by_status || {}" :key="s" class="chip" :class="s">{{ RUN_STATUS[s] || s }} {{ n }}</span>
            <span v-if="!data?.runs?.total" class="muted">还没有运行记录</span>
          </div>
          <div v-if="data?.runs?.total" class="sources">
            <span v-for="(n, s) in data.runs.by_source" :key="s">{{ SOURCE_TEXT[s] || s }}<b>{{ n }}</b></span>
          </div>
        </section>

        <section class="panel">
          <div class="panel-head">
            <div>
              <h3>主要错误</h3>
              <p>按出现次数排序。</p>
            </div>
            <router-link v-if="data?.errors?.length" class="text-link" :to="{ path: '/admin/infra/traces', query: { ...route.query, status: 'error' } }">{{ isAdmin ? '查看失败调用' : '查看我的失败调用' }}</router-link>
          </div>
          <ul v-if="data?.errors?.length" class="errors">
            <li v-for="e in data.errors" :key="e.code">
              <code>{{ e.code }}</code>
              <span class="err-count">{{ count(e.count) }}</span>
              <span class="muted">最近 {{ clock(e.last_at, true) }}</span>
            </li>
          </ul>
          <p v-else class="ok-note"><i class="dot ok" />这个时间范围内没有失败的调用。</p>
        </section>
      </div>
    </div>

    <section v-if="uxMetrics" class="panel ux-panel">
      <div class="panel-head">
        <div>
          <h3>体验指标（近 {{ uxMetrics.days }} 天）</h3>
          <p>汇总首次对话耗时、引导完成、页面错误分布与轻量问答输入 Token 效率。</p>
        </div>
        <router-link class="text-link" to="/admin/setup">开始使用清单</router-link>
      </div>
      <div class="ux-grid">
        <div class="ux-stat">
          <span class="ux-label">首次对话平均耗时</span>
          <strong>{{ uxMetrics.first_chat?.avg_ms != null ? ms(uxMetrics.first_chat.avg_ms) : '无' }}</strong>
          <small>记录 {{ uxMetrics.first_chat?.count || 0 }} 次 · 导览完成 {{ uxMetrics.tour_completed || 0 }} 次</small>
        </div>
        <div class="ux-stat">
          <span class="ux-label">页面报错次数</span>
          <strong>{{ count(uxMetrics.errors?.total || 0) }}</strong>
          <small v-if="uxMetrics.errors?.by_code?.length">
            高频：{{ uxMetrics.errors.by_code.slice(0, 2).map(e => `${e.code}(${e.count})`).join('、') }}
          </small>
          <small v-else>近期无前端上报错误</small>
        </div>
        <div class="ux-stat">
          <span class="ux-label">轻量调用占比（≤ 5K 输入）</span>
          <strong>
            {{ uxMetrics.gateway_efficiency?.total_ok_calls
              ? percent(uxMetrics.gateway_efficiency.lightweight_calls / uxMetrics.gateway_efficiency.total_ok_calls, 0)
              : '无' }}
          </strong>
          <small>平均输入 {{ uxMetrics.gateway_efficiency?.avg_input_tokens != null ? count(uxMetrics.gateway_efficiency.avg_input_tokens) : '无' }} Token</small>
        </div>
        <div class="ux-stat">
          <span class="ux-label">平均首字时间</span>
          <strong>{{ uxMetrics.gateway_efficiency?.avg_ttft_ms != null ? ms(uxMetrics.gateway_efficiency.avg_ttft_ms) : '无' }}</strong>
          <small>目标：问候类 &lt; 1.5 s</small>
        </div>
      </div>
    </section>
  </div>
</template>

<script setup>
import { computed, inject, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useRoute } from 'vue-router'
import { infraApi } from '@/api/infra'
import { clock, count, delta, HEALTH_TEXT, ms, percent, tps, WINDOW_OPTIONS } from '@/utils/infra-format'
import LatencyChart from './components/LatencyChart.vue'

const RUN_STATUS = { succeeded: '成功', failed: '失败', cancelled: '取消', running: '运行中', queued: '排队', unknown: '未知' }
const SOURCE_TEXT = { web: '工作台', open_api: '开放接口', dingtalk: '钉钉', weixin: '微信', channel: '渠道' }

const route = useRoute()
const state = inject('infraState')
const isAdmin = inject('infraIsAdmin')
const data = ref(null)
const health = ref(null)
const uxMetrics = ref(null)
const loading = ref(false)
const error = ref('')
let timer

const components = computed(() => health.value?.components || [])
const alertCount = computed(() => (health.value?.alerts || []).filter(a => a.level !== 'info').length)
const windowText = computed(() => WINDOW_OPTIONS.find(o => o.value === state.window)?.label || state.window)
const bucketText = computed(() => {
  const s = data.value?.bucket_seconds || 3600
  return s >= 3600 ? `${s / 3600} 小时` : `${s / 60} 分钟`
})

function change(current, previous, { lowerIsBetter = false, points = false } = {}) {
  if (current === null || current === undefined || previous === null || previous === undefined) return null
  if (points) {
    const diff = (current - previous) * 100
    if (Math.abs(diff) < 0.05) return { text: '与上一周期持平', tone: 'flat' }
    return { text: `较上一周期 ${diff > 0 ? '+' : ''}${diff.toFixed(1)} 个百分点`, tone: diff > 0 ? 'good' : 'bad' }
  }
  const d = delta(current, previous)
  if (d === null) return null
  if (Math.abs(d) < 0.005) return { text: '与上一周期持平', tone: 'flat' }
  const better = lowerIsBetter ? d < 0 : d > 0
  return { text: `较上一周期 ${d > 0 ? '+' : ''}${(d * 100).toFixed(0)}%`, tone: lowerIsBetter === null ? 'flat' : better ? 'good' : 'bad' }
}

const kpis = computed(() => {
  const s = data.value?.summary || {}
  const p = data.value?.previous || {}
  return [
    { label: '网关请求', value: count(s.requests ?? 0), delta: change(s.requests, p.requests, { lowerIsBetter: null }),
      note: `失败 ${count(s.errors ?? 0)} · 网关拒绝 ${count(s.rejected ?? 0)}` },
    { label: '成功率', value: percent(s.success_rate, 2), delta: change(s.success_rate, p.success_rate, { points: true }),
      note: '不含用户主动取消' },
    { label: 'P95 延迟', value: ms(s.latency_p95_ms), delta: change(s.latency_p95_ms, p.latency_p95_ms, { lowerIsBetter: true }),
      note: `P50 ${ms(s.latency_p50_ms)} · P99 ${ms(s.latency_p99_ms)}` },
    { label: 'P95 首字时间', value: ms(s.ttft_p95_ms), delta: change(s.ttft_p95_ms, p.ttft_p95_ms, { lowerIsBetter: true }),
      note: `P50 ${ms(s.ttft_p50_ms)}` },
    { label: '解码吞吐', value: tps(s.decode_tps), delta: change(s.decode_tps, p.decode_tps),
      note: '输出 token ÷ 首字后的生成时间' },
    { label: 'Token 用量', value: count(s.total_tokens ?? 0), delta: change(s.total_tokens, p.total_tokens, { lowerIsBetter: null }),
      note: `输入 ${count(s.input_tokens ?? 0)} · 输出 ${count(s.output_tokens ?? 0)}` },
  ]
})

const toneOfSuccess = rate => (rate === null || rate === undefined ? '' : rate >= 0.99 ? 'good' : rate >= 0.95 ? 'warn' : 'bad')

async function load() {
  loading.value = true
  error.value = ''
  try {
    const [overview, healthBody, uxBody] = await Promise.all([
      infraApi.overview({ window: state.window, include_synthetic: state.includeSynthetic }),
      infraApi.health().catch(() => null),
      isAdmin.value ? infraApi.uxMetrics({ days: 7 }).catch(() => null) : null,
    ])
    data.value = overview
    health.value = healthBody
    uxMetrics.value = uxBody
  } catch (e) {
    error.value = e?.response?.data?.detail || '加载 AI Infra 数据失败，请确认后端已启动并已升级到包含 /api/infra 的版本'
  } finally {
    loading.value = false
  }
}

watch(() => [state.window, state.includeSynthetic, state.refreshKey], load)
onMounted(() => {
  load()
  timer = setInterval(() => { if (!document.hidden) load() }, 60_000)
})
onBeforeUnmount(() => clearInterval(timer))
</script>

<style scoped>
.block-gap { margin-bottom: 16px; }
.quiet { display: flex; flex-wrap: wrap; align-items: center; gap: 10px; margin: 0 0 18px; padding: 12px 16px; border-radius: 10px; color: var(--infra-muted); background: var(--infra-sunk); font-size: 13px; }
.quiet button { padding: 0; border: 0; color: var(--infra-info); background: none; font: inherit; font-weight: 500; cursor: pointer; }
.quiet button:hover { text-decoration: underline; }
.quiet button:focus-visible { outline: 2px solid var(--infra-info); outline-offset: 2px; border-radius: 3px; }
.pulse { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; margin-bottom: 26px; }
.pulse-item { display: inline-flex; align-items: center; gap: 7px; padding: 6px 12px 6px 10px; border: 1px solid var(--infra-line); border-radius: 999px; background: var(--infra-surface); color: var(--infra-ink); font-size: 13px; text-decoration: none; }
.pulse-item:hover { border-color: #cfd3d9; }
.pulse-state { color: var(--infra-muted); }
.pulse-alerts { margin-left: auto; color: var(--infra-bad); font-size: 13px; font-weight: 600; text-decoration: none; }
.pulse-alerts.calm { color: var(--infra-muted); font-weight: 400; }
.dot { display: inline-block; width: 8px; height: 8px; flex-shrink: 0; border-radius: 50%; background: var(--infra-faint); }
.dot.ok { background: var(--infra-ok); box-shadow: 0 0 0 3px color-mix(in srgb, var(--infra-ok) 16%, transparent); }
.dot.warn { background: var(--infra-warn); box-shadow: 0 0 0 3px color-mix(in srgb, var(--infra-warn) 18%, transparent); }
.dot.down { background: var(--infra-bad); box-shadow: 0 0 0 3px color-mix(in srgb, var(--infra-bad) 18%, transparent); }
.dot.idle { background: #b8bec8; }

.kpis { display: grid; grid-template-columns: repeat(6, minmax(0, 1fr)); margin: 0 0 28px; border-top: 1px solid var(--infra-line); border-bottom: 1px solid var(--infra-line); }
.kpi { min-width: 0; padding: 18px 18px 16px; border-left: 1px solid var(--infra-line); }
.kpi:first-child { padding-left: 2px; border-left: 0; }
.kpi dt { color: var(--infra-muted); font-size: 13px; }
.kpi dd { display: flex; flex-direction: column; gap: 4px; margin: 8px 0 0; }
.kpi-value { font-size: 26px; font-weight: 650; line-height: 1.15; letter-spacing: -0.01em; overflow-wrap: anywhere; }
.kpi-delta { font-size: 12px; }
.kpi-delta.good { color: var(--infra-ok); }
.kpi-delta.bad { color: var(--infra-bad); }
.kpi-delta.flat { color: var(--infra-faint); }
.kpi-note { margin: 8px 0 0; color: var(--infra-faint); font-size: 12px; line-height: 1.5; }

.panel { min-width: 0; margin-bottom: 22px; padding: 20px 22px; border: 1px solid var(--infra-line); border-radius: 12px; background: var(--infra-surface); }
.panel.hero { padding-bottom: 14px; }
.panel-head { display: flex; align-items: flex-start; justify-content: space-between; gap: 12px; margin-bottom: 16px; }
.panel-head h3 { margin: 0; font-size: 16px; font-weight: 650; }
.panel-head p { margin: 4px 0 0; color: var(--infra-muted); font-size: 12px; line-height: 1.5; }
.pill { flex-shrink: 0; padding: 3px 9px; border-radius: 999px; background: #fdf3e1; color: var(--infra-warn); font-size: 12px; }
.text-link { flex-shrink: 0; color: var(--infra-series); font-size: 13px; text-decoration: none; }
.text-link:hover { text-decoration: underline; }

.split { display: grid; grid-template-columns: minmax(0, 1.55fr) minmax(300px, 1fr); gap: 22px; align-items: start; }
.split > .panel { margin-bottom: 0; }
.side .panel:last-child { margin-bottom: 0; }

.model-list { margin: 0; padding: 0; list-style: none; }
.model-list li + li { border-top: 1px solid #f0f1f3; }
.model-row { display: grid; grid-template-columns: minmax(120px, 1.1fr) minmax(90px, 0.8fr) minmax(0, 1.9fr); align-items: center; gap: 16px; margin: 0 -10px; padding: 12px 10px; border-radius: 8px; color: inherit; text-decoration: none; }
.model-row:hover { background: #f7f8fa; }
.model-name { display: flex; flex-direction: column; min-width: 0; }
.model-name strong { overflow: hidden; font-size: 14px; font-weight: 600; text-overflow: ellipsis; white-space: nowrap; }
.model-name span { color: var(--infra-faint); font-size: 12px; }
.share { display: flex; align-items: center; gap: 8px; color: var(--infra-muted); font-size: 12px; }
.share-bar { position: relative; flex: 1; height: 6px; overflow: hidden; border-radius: 3px; background: var(--infra-sunk); }
.share-bar span { position: absolute; inset: 0 auto 0 0; border-radius: 3px; background: var(--infra-series); }
.model-stats { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 8px; margin: 0; }
.model-stats dt { color: var(--infra-faint); font-size: 11px; }
.model-stats dd { margin: 2px 0 0; font-size: 13px; white-space: nowrap; }
.good { color: var(--infra-ok); }
.warn { color: var(--infra-warn); }
.bad { color: var(--infra-bad); }

.run-live { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 12px; margin-bottom: 14px; }
.run-live div { display: flex; flex-direction: column; gap: 2px; color: var(--infra-muted); font-size: 12px; }
.run-live .big { color: var(--infra-ink); font-size: 22px; font-weight: 650; }
.chips { display: flex; flex-wrap: wrap; gap: 6px; }
.chip { padding: 3px 9px; border-radius: 999px; background: var(--infra-sunk); color: var(--infra-muted); font-size: 12px; }
.chip.succeeded { background: #e7f4ee; color: var(--infra-ok); }
.chip.failed { background: #fbeceb; color: var(--infra-bad); }
.sources { display: flex; flex-wrap: wrap; gap: 6px 16px; margin-top: 12px; padding-top: 12px; border-top: 1px solid #f0f1f3; color: var(--infra-muted); font-size: 12px; }
.sources b { margin-left: 6px; color: var(--infra-ink); font-weight: 600; }

.errors { margin: 0; padding: 0; list-style: none; }
.errors li { display: grid; grid-template-columns: minmax(0, 1fr) auto auto; align-items: center; gap: 12px; padding: 8px 0; font-size: 13px; }
.errors li + li { border-top: 1px solid #f0f1f3; }
.errors code { overflow: hidden; color: var(--infra-bad); font-size: 12px; text-overflow: ellipsis; white-space: nowrap; }
.err-count { font-weight: 600; }
.muted { color: var(--infra-muted); font-size: 12px; }
.ok-note { display: flex; align-items: center; gap: 8px; margin: 0; color: var(--infra-muted); font-size: 13px; }
.ux-panel { margin-top: 22px; margin-bottom: 0; }
.ux-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(190px, 1fr)); gap: 16px; }
.ux-stat { display: flex; flex-direction: column; gap: 4px; padding: 12px 14px; border-radius: 8px; background: var(--infra-sunk); }
.ux-label { font-size: 12px; color: var(--infra-muted); }
.ux-stat strong { font-size: 20px; font-weight: 650; color: var(--infra-ink); }
.ux-stat small { font-size: 12px; color: var(--infra-faint); overflow-wrap: anywhere; }

@media (max-width: 1180px) {
  .kpis { grid-template-columns: repeat(3, minmax(0, 1fr)); }
  .kpi:nth-child(4) { padding-left: 2px; border-left: 0; }
  .kpi:nth-child(n + 4) { border-top: 1px solid var(--infra-line); }
  .split { grid-template-columns: 1fr; }
}
@media (max-width: 640px) {
  .kpis { grid-template-columns: repeat(2, minmax(0, 1fr)); }
  .kpi { padding-left: 2px; border-left: 0; }
  .kpi:nth-child(n + 3) { border-top: 1px solid var(--infra-line); }
  .model-row { grid-template-columns: 1fr; gap: 8px; }
  .panel { padding: 16px; }
}
</style>
