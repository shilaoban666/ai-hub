<template>
  <div class="health">
    <el-alert v-if="error" :title="error" type="error" :closable="false" show-icon class="block-gap" />

    <section v-loading="loading" class="components" aria-label="组件状态">
      <article v-for="c in health?.components || []" :key="c.key" class="component" :class="c.status">
        <header>
          <span class="name">{{ c.name }}</span>
          <span class="state"><i class="dot" />{{ HEALTH_TEXT[c.status] || c.status }}</span>
        </header>
        <p class="detail">{{ c.detail || '无' }}</p>
        <span class="latency">{{ c.latency_ms != null ? (c.key === 'gateway' ? `P95 ${ms(c.latency_ms)}` : `响应 ${c.latency_ms} ms`) : '' }}</span>
      </article>
    </section>
    <p class="checked">检查于 {{ dateTime(health?.generated_at) }}<template v-if="instanceText"> · 运行实例：{{ instanceText }}</template></p>

    <section v-if="health?.preflight?.items?.length" class="preflight">
      <div class="baseline-head">
        <div>
          <h3>启动自检与修复建议</h3>
          <p>自动排查密钥、Redis、沙箱系统兼容、运行时镜像、模型解析放行与默认助手状态，无需翻看后端日志。</p>
        </div>
        <div class="score">
          <span class="score-num">{{ health.preflight.passed_count }}<small>/{{ health.preflight.total_count }}</small></span>
          <span class="score-label">
            项通过<template v-if="health.preflight.blocking_count">，<b>{{ health.preflight.blocking_count }} 项阻断</b></template>
          </span>
        </div>
      </div>
      <ul class="preflight-list">
        <li v-for="item in health.preflight.items" :key="item.key" class="preflight-item" :class="item.status">
          <div class="preflight-main">
            <div class="preflight-head">
              <span class="preflight-badge" :class="item.status">
                {{ item.status === 'ok' ? '正常' : (item.status === 'error' ? '阻断' : '提示') }}
              </span>
              <strong>{{ item.name }}</strong>
              <span class="preflight-summary">{{ item.summary }}</span>
            </div>
            <p class="preflight-detail">{{ item.detail }}</p>
            <ol v-if="item.fix_steps?.length" class="fix-steps">
              <li v-for="(step, idx) in item.fix_steps" :key="idx">{{ step }}</li>
            </ol>
          </div>
          <router-link v-if="item.action_path && item.status !== 'ok'" class="preflight-link" :to="item.action_path">
            {{ item.action_label || '去处理' }} →
          </router-link>
        </li>
      </ul>
    </section>

    <section class="alerts">
      <h3>告警</h3>
      <ul v-if="health?.alerts?.length">
        <li v-for="(a, i) in health.alerts" :key="i" :class="a.level">
          <span class="level">{{ LEVEL_TEXT[a.level] || a.level }}</span>
          <div>
            <strong>{{ a.title }}</strong>
            <p>{{ a.detail || '管理员可以看到原因和处理建议' }}</p>
            <p v-if="a.run_ids?.length" class="ids">
              <router-link v-for="id in a.run_ids.slice(0, 5)" :key="id" :to="{ path: '/admin/infra/traces', query: { run: id } }">{{ id.slice(0, 12) }}</router-link>
            </p>
          </div>
        </li>
      </ul>
      <p v-else-if="health" class="calm"><i class="dot ok-dot" />所有组件运行正常，没有需要处理的告警。</p>
    </section>

    <section v-if="guard" class="baseline">
      <div class="baseline-head">
        <div>
          <h3>安全基线</h3>
          <p v-if="guard.score">读取当前部署的真实配置逐项检查。修改 <code>.env</code> 后重启后端即可重新评估。</p>
          <p v-else>平台会对照真实配置逐项检查这些防护。检查结果只对管理员显示，避免暴露薄弱点。</p>
        </div>
        <div v-if="guard.score" class="score">
          <span class="score-num">{{ guard.score.passed }}<small>/{{ guard.score.total }}</small></span>
          <span class="score-label">项通过<template v-if="guard.score.critical">，<b>{{ guard.score.critical }} 项高风险</b></template></span>
        </div>
      </div>
      <div v-if="guard.score" class="meter" role="img" :aria-label="`安全基线通过 ${guard.score.passed} 项，共 ${guard.score.total} 项`">
        <span v-for="item in flatItems" :key="item.key" :class="item.status" :title="item.name" />
      </div>
      <div class="groups">
        <section v-for="g in guard.groups" :key="g.key" class="group">
          <h4>{{ g.name }}</h4>
          <ul>
            <li v-for="item in g.items" :key="item.key" :class="item.status">
              <span class="mark" aria-hidden="true">{{ MARK[item.status] || '•' }}</span>
              <div class="item-body">
                <div class="item-line">
                  <span class="item-name">{{ item.name }}</span>
                  <span v-if="item.value" class="item-value">{{ item.value }}</span>
                </div>
                <p>{{ item.detail }}</p>
              </div>
            </li>
          </ul>
        </section>
      </div>
    </section>
  </div>
</template>

<script setup>
import { computed, inject, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { infraApi } from '@/api/infra'
import { dateTime, HEALTH_TEXT, ms } from '@/utils/infra-format'

const LEVEL_TEXT = { critical: '严重', warning: '警告', info: '提示' }
const MARK = { ok: '✓', warn: '!', critical: '!', info: 'i' }
const INSTANCE_TEXT = { running: '运行中', ready: '就绪', unprovisioned: '未创建', provisioning: '创建中', failed: '失败', stopped: '已停止' }

const state = inject('infraState')
const health = ref(null)
const guard = ref(null)
const loading = ref(false)
const error = ref('')
let timer

const flatItems = computed(() => (guard.value?.groups || []).flatMap(g => g.items))
const instanceText = computed(() => Object.entries(health.value?.runtime_instances || {})
  .map(([k, v]) => `${INSTANCE_TEXT[k] || k} ${v}`).join('，'))

async function load() {
  loading.value = true
  error.value = ''
  try {
    const [h, g] = await Promise.all([infraApi.health(), infraApi.guardrails()])
    health.value = h
    guard.value = g
  } catch (e) {
    error.value = e?.response?.data?.detail || '加载健康状态失败'
  } finally {
    loading.value = false
  }
}

watch(() => state.refreshKey, load)
onMounted(() => {
  load()
  timer = setInterval(() => { if (!document.hidden) load() }, 30_000)
})
onBeforeUnmount(() => clearInterval(timer))
</script>

<style scoped>
.block-gap { margin-bottom: 16px; }
.components { display: grid; grid-template-columns: repeat(auto-fit, minmax(200px, 1fr)); gap: 12px; }
.component { display: flex; flex-direction: column; gap: 8px; min-width: 0; padding: 16px 18px; border: 1px solid var(--infra-line); border-top: 3px solid var(--infra-faint); border-radius: 10px; background: var(--infra-surface); }
.component.ok { border-top-color: var(--infra-ok); }
.component.warn { border-top-color: var(--infra-warn); }
.component.down { border-top-color: var(--infra-bad); }
.component header { display: flex; align-items: center; justify-content: space-between; gap: 8px; }
.name { font-size: 14px; font-weight: 600; }
.state { display: inline-flex; align-items: center; gap: 6px; color: var(--infra-muted); font-size: 12px; }
.dot { width: 7px; height: 7px; border-radius: 50%; background: var(--infra-faint); }
.ok .dot { background: var(--infra-ok); }
.warn .dot { background: var(--infra-warn); }
.down .dot { background: var(--infra-bad); }
.down .state { color: var(--infra-bad); }
.detail { margin: 0; color: var(--infra-muted); font-size: 12px; line-height: 1.5; overflow-wrap: anywhere; }
.latency { margin-top: auto; color: var(--infra-faint); font-size: 12px; }
.checked { margin: 10px 0 30px; color: var(--infra-faint); font-size: 12px; }

h3 { margin: 0; font-size: 16px; font-weight: 650; }
.alerts { margin-bottom: 34px; }
.preflight { margin-bottom: 34px; }
.preflight-list { list-style: none; margin: 0; padding: 0; border: 1px solid var(--infra-line); border-radius: 10px; background: var(--infra-surface); }
.preflight-item { display: flex; justify-content: space-between; align-items: flex-start; gap: 16px; padding: 14px 18px; }
.preflight-item + .preflight-item { border-top: 1px solid #f0f1f3; }
.preflight-head { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
.preflight-badge { padding: 1px 7px; border-radius: 4px; font-size: 12px; font-weight: 600; }
.preflight-badge.ok { background: #e8f5ee; color: var(--infra-ok); }
.preflight-badge.warn { background: #fdf3e1; color: var(--infra-warn); }
.preflight-badge.error { background: #fbeceb; color: var(--infra-bad); }
.preflight-summary { color: var(--infra-muted); font-size: 13px; }
.preflight-detail { margin: 4px 0 0; color: var(--infra-muted); font-size: 12px; }
.fix-steps { margin: 8px 0 0; padding-left: 18px; color: #374151; font-size: 12px; line-height: 1.7; }
.preflight-link { flex: 0 0 auto; color: var(--infra-series); font-size: 13px; font-weight: 500; text-decoration: none; white-space: nowrap; }
.preflight-link:hover { text-decoration: underline; }
.alerts h3 { margin-bottom: 12px; }
.alerts ul { margin: 0; padding: 0; list-style: none; border: 1px solid var(--infra-line); border-radius: 10px; background: var(--infra-surface); }
.alerts li { display: grid; grid-template-columns: 52px minmax(0, 1fr); gap: 12px; padding: 14px 18px; }
.alerts li + li { border-top: 1px solid #f0f1f3; }
.level { align-self: start; padding: 2px 0; border-radius: 4px; font-size: 12px; font-weight: 600; text-align: center; }
.critical .level { background: #fbeceb; color: var(--infra-bad); }
.warning .level { background: #fdf3e1; color: var(--infra-warn); }
.info .level { background: #eaeefc; color: var(--infra-info); }
.alerts strong { font-size: 14px; font-weight: 600; }
.alerts p { margin: 3px 0 0; color: var(--infra-muted); font-size: 13px; }
.ids { display: flex; flex-wrap: wrap; gap: 8px; }
.ids a { color: var(--infra-series); font-family: ui-monospace, Consolas, monospace; font-size: 12px; }
.calm { display: flex; align-items: center; gap: 8px; margin: 0; padding: 16px 18px; border: 1px solid var(--infra-line); border-radius: 10px; background: var(--infra-surface); color: var(--infra-muted); font-size: 13px; }
.ok-dot { background: var(--infra-ok); }

.baseline-head { display: flex; align-items: flex-end; justify-content: space-between; flex-wrap: wrap; gap: 16px; margin-bottom: 14px; }
.baseline-head p { margin: 4px 0 0; color: var(--infra-muted); font-size: 12px; }
.baseline-head code { padding: 0 4px; border-radius: 3px; background: var(--infra-sunk); }
.score { display: flex; align-items: baseline; gap: 8px; }
.score-num { font-size: 32px; font-weight: 700; line-height: 1; }
.score-num small { color: var(--infra-faint); font-size: 18px; font-weight: 500; }
.score-label { color: var(--infra-muted); font-size: 13px; }
.score-label b { color: var(--infra-bad); font-weight: 600; }
.meter { display: flex; gap: 3px; margin-bottom: 22px; }
.meter span { flex: 1; height: 8px; border-radius: 2px; background: var(--infra-faint); }
.meter .ok { background: var(--infra-ok); }
.meter .warn { background: #e8b44c; }
.meter .critical { background: var(--infra-bad); }
.meter .info { background: #9fb0ee; }
.groups { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 16px; }
.group { padding: 16px 18px 6px; border: 1px solid var(--infra-line); border-radius: 10px; background: var(--infra-surface); }
.group h4 { margin: 0 0 6px; font-size: 14px; font-weight: 650; }
.group ul { margin: 0; padding: 0; list-style: none; }
.group li { display: grid; grid-template-columns: 22px minmax(0, 1fr); gap: 8px; padding: 10px 0; }
.group li + li { border-top: 1px solid #f3f4f6; }
.mark { display: grid; place-items: center; width: 18px; height: 18px; margin-top: 1px; border-radius: 50%; font-size: 11px; font-weight: 700; }
.ok .mark { background: #e7f4ee; color: var(--infra-ok); }
.warn .mark { background: #fdf3e1; color: var(--infra-warn); }
.critical .mark { background: var(--infra-bad); color: #fff; }
.info .mark { background: #eaeefc; color: var(--infra-info); }
.item-line { display: flex; align-items: baseline; justify-content: space-between; gap: 12px; }
.item-name { font-size: 13px; font-weight: 600; }
.item-value { flex-shrink: 0; max-width: 55%; overflow: hidden; color: var(--infra-muted); font-size: 12px; text-align: right; text-overflow: ellipsis; white-space: nowrap; }
.critical .item-value { color: var(--infra-bad); font-weight: 600; }
.group li p { margin: 3px 0 0; color: var(--infra-faint); font-size: 12px; line-height: 1.5; }
@media (max-width: 900px) { .groups { grid-template-columns: 1fr; } }
</style>
