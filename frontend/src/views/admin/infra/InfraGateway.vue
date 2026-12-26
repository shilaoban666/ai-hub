<template>
  <div class="gateway">
    <section class="explain">
      <div>
        <h3>流量策略在网关生效</h3>
        <p>Agent 沙箱只持有一次性 Run 凭证，所有平台模型调用都经过这里。暂停的模型直接返回 <code>503 MODEL_PAUSED</code>；超过每分钟上限返回 <code>429 MODEL_RATE_LIMITED</code>，计数存放在 Redis，多实例共享。改动 5 秒内生效，无需重启。</p>
      </div>
      <dl class="explain-stats">
        <div><dt>经网关的模型</dt><dd>{{ gatewayCount }}</dd></div>
        <div><dt>已暂停</dt><dd :class="{ warn: pausedCount }">{{ pausedCount }}</dd></div>
        <div><dt>设置了限流</dt><dd>{{ limitedCount }}</dd></div>
      </dl>
    </section>

    <el-alert v-if="error" :title="error" type="error" :closable="false" show-icon class="block-gap" />

    <div v-loading="loading" class="model-table" role="table" aria-label="模型网关">
      <div class="row head" role="row">
        <span role="columnheader">模型</span>
        <span role="columnheader">{{ windowText }}请求走势</span>
        <span role="columnheader" class="num">请求</span>
        <span role="columnheader" class="num">成功率</span>
        <span role="columnheader" class="num">P95 延迟</span>
        <span role="columnheader" class="num">P95 首字</span>
        <span role="columnheader" class="num">吞吐</span>
        <span role="columnheader">网关策略</span>
      </div>
      <div v-for="m in items" :key="m.id" class="row" :class="{ paused: m.via_gateway && !m.policy.enabled, direct: !m.via_gateway }" role="row">
        <div class="cell-model" role="cell">
          <div class="model-title">
            <strong :title="m.name">{{ m.name }}</strong>
            <span v-if="m.via_gateway && !m.policy.enabled" class="tag paused-tag">已暂停</span>
          </div>
          <span class="meta">{{ m.provider || '未知来源' }}<template v-if="isAdmin"> · {{ m.endpoint_host || '无' }}</template></span>
          <span class="route" :class="{ via: m.via_gateway }">{{ m.via_gateway ? '经网关转发' : '直连上游' }}</span>
        </div>
        <div role="cell"><Sparkline :values="m.sparkline" /></div>
        <span role="cell" class="num">{{ count(m.stats.requests) }}</span>
        <span role="cell" class="num" :class="successTone(m.stats.success_rate)">{{ percent(m.stats.success_rate) }}</span>
        <span role="cell" class="num">{{ ms(m.stats.latency_p95_ms) }}</span>
        <span role="cell" class="num">{{ ms(m.stats.ttft_p95_ms) }}</span>
        <span role="cell" class="num">{{ tps(m.stats.decode_tps) }}</span>
        <div role="cell" class="policy">
          <template v-if="m.via_gateway && !isAdmin">
            <span class="policy-state" :class="{ off: !m.policy.enabled }"><i />{{ m.policy.enabled ? '接收流量' : '已暂停' }}</span>
            <span class="rpm-hint">{{ m.policy.rpm_limit ? `每分钟最多 ${m.policy.rpm_limit} 次，超过返回 429` : '不限制每分钟请求数' }}</span>
          </template>
          <template v-else-if="m.via_gateway">
            <label class="policy-switch">
              <el-switch :model-value="drafts[m.id].enabled" :loading="saving[m.id]" size="small"
                :aria-label="`${m.name} 接收流量`" @change="value => toggle(m, value)" />
              <span>{{ drafts[m.id].enabled ? '接收流量' : '已暂停' }}</span>
            </label>
            <div class="rpm">
              <el-input-number v-model="drafts[m.id].rpm_limit" :min="0" :max="100000" :step="10" size="small"
                controls-position="right" :aria-label="`${m.name} 每分钟请求上限`" />
              <span class="rpm-unit">次/分钟</span>
              <el-button v-if="rpmDirty(m)" size="small" type="primary" :loading="saving[m.id]" @click="saveRpm(m)">保存</el-button>
            </div>
            <span class="rpm-hint">{{ drafts[m.id].rpm_limit ? `超过 ${drafts[m.id].rpm_limit} 次/分钟返回 429` : '0 表示不限制' }}</span>
          </template>
          <span v-else class="direct-note">该模型不走 Anthropic 协议网关，策略对它不生效</span>
        </div>
      </div>
      <p v-if="!loading && !items.length" class="empty">还没有模型。{{ isAdmin ? '到「自定义模型」或「默认助手设置」添加平台模型后会出现在这里。' : '管理员添加平台模型后会出现在这里。' }}</p>
    </div>
  </div>
</template>

<script setup>
import { computed, inject, onMounted, reactive, ref, watch } from 'vue'
import { ElMessage, ElMessageBox } from 'element-plus'
import { infraApi } from '@/api/infra'
import { count, ms, percent, tps, WINDOW_OPTIONS } from '@/utils/infra-format'
import Sparkline from './components/Sparkline.vue'

const state = inject('infraState')
const isAdmin = inject('infraIsAdmin')
const items = ref([])
const drafts = reactive({})
const saving = reactive({})
const loading = ref(false)
const error = ref('')

const windowText = computed(() => WINDOW_OPTIONS.find(o => o.value === state.window)?.label || '')
const gatewayCount = computed(() => items.value.filter(m => m.via_gateway).length)
const pausedCount = computed(() => items.value.filter(m => m.via_gateway && !m.policy.enabled).length)
const limitedCount = computed(() => items.value.filter(m => m.via_gateway && m.policy.rpm_limit > 0).length)
const successTone = r => (r === null || r === undefined ? '' : r >= 0.99 ? 'good' : r >= 0.95 ? 'warn' : 'bad')
const rpmDirty = m => Number(drafts[m.id]?.rpm_limit || 0) !== Number(m.policy.rpm_limit || 0)

async function load() {
  loading.value = true
  error.value = ''
  try {
    const body = await infraApi.models({ window: state.window, include_synthetic: state.includeSynthetic })
    items.value = body.items
    for (const m of body.items) drafts[m.id] = { enabled: m.policy.enabled, rpm_limit: m.policy.rpm_limit }
  } catch (e) {
    error.value = e?.response?.data?.detail || '加载模型列表失败'
  } finally {
    loading.value = false
  }
}

async function save(m, patch, message) {
  saving[m.id] = true
  try {
    const policy = await infraApi.updatePolicy(m.id, {
      enabled: drafts[m.id].enabled,
      rpm_limit: Number(drafts[m.id].rpm_limit || 0),
      note: m.policy.note,
      ...patch,
    })
    m.policy = policy
    drafts[m.id] = { enabled: policy.enabled, rpm_limit: policy.rpm_limit }
    ElMessage.success(message)
  } catch (e) {
    ElMessage.error(e?.response?.data?.detail || '保存失败')
  } finally {
    saving[m.id] = false
  }
}

async function toggle(m, value) {
  if (!value) {
    try {
      await ElMessageBox.confirm(
        `暂停后，使用「${m.name}」的运行会立刻收到 503 错误，直到你恢复。正在生成的回复不受影响。`,
        '暂停这个模型的流量？',
        { confirmButtonText: '暂停流量', cancelButtonText: '取消', type: 'warning' },
      )
    } catch {
      return
    }
  }
  drafts[m.id].enabled = value
  await save(m, { enabled: value }, value ? `已恢复「${m.name}」的流量` : `已暂停「${m.name}」的流量`)
}

const saveRpm = m => save(m, {}, drafts[m.id].rpm_limit ? `已设置每分钟 ${drafts[m.id].rpm_limit} 次上限` : '已取消限流')

watch(() => [state.window, state.includeSynthetic, state.refreshKey], load)
onMounted(load)
</script>

<style scoped>
.block-gap { margin-bottom: 16px; }
.explain { display: flex; align-items: flex-start; justify-content: space-between; flex-wrap: wrap; gap: 20px 40px; margin-bottom: 24px; padding: 18px 22px; border-left: 3px solid var(--infra-series); border-radius: 0 10px 10px 0; background: #f4f6fd; }
.explain h3 { margin: 0 0 6px; font-size: 15px; font-weight: 650; }
.explain p { max-width: 70ch; margin: 0; color: #4b515b; font-size: 13px; line-height: 1.7; }
.explain code { padding: 1px 5px; border-radius: 4px; background: #fff; font-size: 12px; }
.explain-stats { display: flex; gap: 28px; margin: 0; }
.explain-stats dt { color: var(--infra-muted); font-size: 12px; }
.explain-stats dd { margin: 4px 0 0; font-size: 22px; font-weight: 650; }
.explain-stats dd.warn { color: var(--infra-warn); }

.model-table { border: 1px solid var(--infra-line); border-radius: 12px; background: var(--infra-surface); overflow-x: auto; }
.row { display: grid; grid-template-columns: minmax(200px, 1.6fr) 116px repeat(5, minmax(72px, 0.6fr)) minmax(250px, 1.5fr); align-items: center; gap: 14px; min-width: 1040px; padding: 16px 20px; }
.row + .row { border-top: 1px solid #f0f1f3; }
.row.head { padding-top: 12px; padding-bottom: 12px; color: var(--infra-muted); font-size: 12px; background: #fafbfc; border-radius: 12px 12px 0 0; }
.row.paused { background: #fffaf2; }
.row.paused .cell-model strong, .row.paused .num { color: var(--infra-muted); }
.num { text-align: right; font-size: 13px; white-space: nowrap; }
.cell-model { display: flex; flex-direction: column; gap: 3px; min-width: 0; }
.model-title { display: flex; align-items: center; gap: 8px; min-width: 0; }
.model-title strong { overflow: hidden; font-size: 14px; font-weight: 600; text-overflow: ellipsis; white-space: nowrap; }
.meta { overflow: hidden; color: var(--infra-faint); font-size: 12px; text-overflow: ellipsis; white-space: nowrap; }
.route { align-self: flex-start; margin-top: 2px; padding: 1px 7px; border-radius: 4px; background: var(--infra-sunk); color: var(--infra-muted); font-size: 11px; }
.route.via { background: #eaeefc; color: var(--infra-series); }
.tag { flex-shrink: 0; padding: 1px 7px; border-radius: 4px; font-size: 11px; }
.paused-tag { background: #fdf0dc; color: var(--infra-warn); }
.policy { display: flex; flex-direction: column; gap: 6px; }
.policy-state { display: inline-flex; align-items: center; gap: 7px; font-size: 13px; }
.policy-state i { width: 7px; height: 7px; border-radius: 50%; background: var(--infra-ok); }
.policy-state.off { color: var(--infra-warn); }
.policy-state.off i { background: var(--infra-warn); }
.policy-switch { display: inline-flex; align-items: center; gap: 8px; font-size: 13px; cursor: pointer; }
.rpm { display: flex; align-items: center; gap: 8px; }
.rpm :deep(.el-input-number) { width: 112px; }
.rpm-unit { color: var(--infra-muted); font-size: 12px; }
.rpm-hint, .direct-note { color: var(--infra-faint); font-size: 12px; }
.good { color: var(--infra-ok); }
.warn { color: var(--infra-warn); }
.bad { color: var(--infra-bad); }
.empty { margin: 0; padding: 40px 20px; color: var(--infra-muted); font-size: 13px; text-align: center; }
</style>
