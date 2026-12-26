<template>
  <div class="traces">
    <p v-if="!isAdmin" class="scope-note">这里有你自己的真实调用和模拟流量。其他人的调用记录只有管理员能看到。</p>
    <div class="filters">
      <el-select v-model="filters.status" placeholder="全部状态" clearable class="w-status" aria-label="状态" @change="search">
        <el-option v-for="(label, value) in STATUS_TEXT" :key="value" :label="label" :value="value" />
      </el-select>
      <el-select v-model="filters.model" placeholder="全部模型" clearable filterable class="w-model" aria-label="模型" @change="search">
        <el-option v-for="m in modelOptions" :key="m.id" :label="m.name" :value="m.id" />
      </el-select>
      <el-select v-model="filters.origin" placeholder="全部来源" clearable class="w-origin" aria-label="来源" @change="search">
        <el-option label="真实流量" value="live" />
        <el-option label="模拟流量" value="synthetic" />
      </el-select>
      <el-input v-model="filters.runId" placeholder="按运行 ID 查找" clearable class="w-run" aria-label="运行 ID"
        @keyup.enter="search" @clear="search" />
      <label class="slow">
        <el-switch v-model="filters.slow" size="small" @change="search" />
        <span>只看慢调用（P95 以上）</span>
      </label>
    </div>

    <el-alert v-if="error" :title="error" type="error" :closable="false" show-icon class="block-gap" />

    <div class="table-wrap">
      <el-table v-loading="loading" :data="items" row-key="id" class="trace-table" :row-class-name="rowClass" @row-click="openRun"
        empty-text="没有符合条件的调用">
        <el-table-column label="时间" width="150">
          <template #default="{ row }"><span class="time">{{ dateTime(row.started_at).slice(5) }}</span></template>
        </el-table-column>
        <el-table-column label="运行" min-width="220">
          <template #default="{ row }">
            <div class="run-cell">
              <strong>{{ row.agent_name || (row.origin === 'synthetic' ? '模拟 Agent 运行' : '未关联运行') }}</strong>
              <span>
                <template v-if="row.user_name">{{ row.user_name }} · </template>
                <code>{{ (row.run_id || '无').slice(0, 12) }}</code>
                <span v-if="row.origin === 'synthetic'" class="syn">模拟</span>
              </span>
            </div>
          </template>
        </el-table-column>
        <el-table-column label="模型" min-width="160" show-overflow-tooltip>
          <template #default="{ row }">{{ row.model_name || '无' }}</template>
        </el-table-column>
        <el-table-column label="状态" min-width="170">
          <template #default="{ row }">
            <span class="status" :class="row.status"><i />{{ STATUS_TEXT[row.status] || row.status }}</span>
            <code v-if="row.error_code" class="err">{{ row.error_code }}</code>
          </template>
        </el-table-column>
        <el-table-column label="延迟（首字 + 生成）" min-width="200">
          <template #default="{ row }">
            <div class="lat">
              <span class="lat-bar" :style="{ width: `${barWidth(row.latency_ms)}px` }">
                <span v-if="row.ttft_ms && row.status === 'ok'" class="lat-wait" :style="{ width: `${Math.min(100, row.ttft_ms / Math.max(1, row.latency_ms) * 100)}%` }" />
              </span>
              <span class="lat-text">{{ ms(row.latency_ms) }}</span>
            </div>
            <span v-if="row.ttft_ms" class="sub">首字 {{ ms(row.ttft_ms) }}</span>
          </template>
        </el-table-column>
        <el-table-column label="Token 输入 / 输出" min-width="150" align="right">
          <template #default="{ row }">{{ count(row.input_tokens) }} / {{ count(row.output_tokens) }}</template>
        </el-table-column>
      </el-table>
    </div>

    <div class="pager">
      <span class="muted">共 {{ count(total) }} 次调用，点击一行查看整个运行的调用时间线</span>
      <el-pagination v-model:current-page="page" v-model:page-size="pageSize" :total="total" :page-sizes="[20, 50, 100]"
        layout="sizes, prev, pager, next" background @current-change="load" @size-change="search" />
    </div>

    <el-drawer v-model="drawer" :size="drawerSize" :title="drawerTitle" class="run-drawer" destroy-on-close>
      <div v-loading="runLoading" class="run-detail">
        <template v-if="run">
          <dl class="run-facts">
            <div><dt>状态</dt><dd>{{ RUN_STATUS[run.run.status] || (run.run.status ? run.run.status : '模拟运行') }}</dd></div>
            <div><dt>运行时长</dt><dd>{{ ms(run.run.duration_ms) }}</dd></div>
            <div><dt>模型调用</dt><dd>{{ run.calls.length }} 次</dd></div>
            <div><dt>模型耗时占比</dt><dd>{{ modelShare }}</dd></div>
            <div><dt>Token</dt><dd>{{ count(run.summary.input_tokens) }} / {{ count(run.summary.output_tokens) }}</dd></div>
            <div><dt>P95 首字</dt><dd>{{ ms(run.summary.ttft_p95_ms) }}</dd></div>
          </dl>
          <p class="run-meta">
            <template v-if="run.run.id.startsWith('syn')"><span>由 seed_infra_traffic.py 生成的模拟运行</span></template>
            <template v-else>
              <span>{{ run.run.user_name || '无用户' }}</span>
              <span>{{ SOURCE_TEXT[run.run.source] || run.run.source || '无来源' }}</span>
            </template>
            <span>开始于 {{ dateTime(run.run.started_at) }}</span>
            <code>{{ run.run.id }}</code>
          </p>
          <el-alert v-if="run.run.error_message" :title="run.run.error_code || '运行失败'" :description="run.run.error_message"
            type="error" :closable="false" show-icon class="block-gap" />
          <h4>调用时间线</h4>
          <RunWaterfall :calls="run.calls" :duration-ms="run.run.duration_ms" />
        </template>
      </div>
    </el-drawer>
  </div>
</template>

<script setup>
import { computed, inject, onMounted, reactive, ref, watch } from 'vue'
import { useRoute } from 'vue-router'
import { infraApi } from '@/api/infra'
import { count, dateTime, ms, STATUS_TEXT } from '@/utils/infra-format'
import RunWaterfall from './components/RunWaterfall.vue'

const RUN_STATUS = { succeeded: '成功', failed: '失败', cancelled: '已取消', running: '运行中', queued: '排队中', unknown: '未知' }
const SOURCE_TEXT = { web: '工作台', open_api: '开放接口', dingtalk: '钉钉', weixin: '微信' }

const route = useRoute()
const state = inject('infraState')
const isAdmin = inject('infraIsAdmin')
const filters = reactive({
  status: route.query.status || '',
  model: route.query.model ? Number(route.query.model) : null,
  origin: '',
  runId: route.query.run || '',
  slow: false,
})
const items = ref([])
const total = ref(0)
const page = ref(1)
const pageSize = ref(20)
const loading = ref(false)
const error = ref('')
const modelOptions = ref([])

const drawer = ref(false)
const run = ref(null)
const runLoading = ref(false)
const drawerSize = computed(() => (window.innerWidth < 900 ? '100%' : '760px'))
const drawerTitle = computed(() => run.value?.run?.agent_name || (run.value ? '运行详情' : '加载中'))
const modelShare = computed(() => {
  const d = run.value?.run?.duration_ms
  if (!d) return '无'
  const used = run.value.calls.reduce((sum, c) => sum + c.latency_ms, 0)
  return `${Math.min(100, (used / d) * 100).toFixed(0)}%`
})

const pageMax = computed(() => Math.max(1, ...items.value.map(r => r.latency_ms || 0)))
const barWidth = latency => Math.max(3, Math.round((latency / pageMax.value) * 96))
const rowClass = ({ row }) => (row.run_id ? 'clickable' : '')

async function load() {
  loading.value = true
  error.value = ''
  try {
    const body = await infraApi.traces({
      window: state.window,
      status: filters.status || undefined,
      model_id: filters.model ?? undefined,
      origin: filters.origin || (state.includeSynthetic ? undefined : 'live'),
      run_id: filters.runId.trim() || undefined,
      slow_only: filters.slow || undefined,
      page: page.value,
      page_size: pageSize.value,
    })
    items.value = body.items
    total.value = body.total
  } catch (e) {
    error.value = e?.response?.data?.detail || '加载调用记录失败'
  } finally {
    loading.value = false
  }
}
function search() {
  page.value = 1
  load()
}

async function openRun(row) {
  if (!row.run_id) return
  drawer.value = true
  run.value = null
  runLoading.value = true
  try {
    run.value = await infraApi.run(row.run_id)
  } catch (e) {
    drawer.value = false
    error.value = e?.response?.data?.detail || '加载运行详情失败'
  } finally {
    runLoading.value = false
  }
}

watch(() => [state.window, state.includeSynthetic, state.refreshKey], search)
onMounted(async () => {
  load()
  try {
    modelOptions.value = (await infraApi.models({ window: '1h' })).items.map(m => ({ id: m.id, name: m.name }))
  } catch {
    modelOptions.value = []
  }
})
</script>

<style scoped>
.block-gap { margin-bottom: 16px; }
.scope-note { margin: 0 0 14px; color: var(--infra-muted); font-size: 13px; }
.filters { display: flex; flex-wrap: wrap; align-items: center; gap: 10px; margin-bottom: 18px; }
.w-status { width: 130px; }
.w-model { width: 200px; }
.w-origin { width: 130px; }
.w-run { width: 220px; }
.slow { display: inline-flex; align-items: center; gap: 6px; color: var(--infra-muted); font-size: 13px; cursor: pointer; }
.table-wrap { overflow: hidden; border: 1px solid var(--infra-line); border-radius: 12px; background: var(--infra-surface); }
.trace-table { --el-table-header-bg-color: #fafbfc; --el-table-header-text-color: var(--infra-muted); --el-table-border-color: #f0f1f3; font-size: 13px; }
.trace-table :deep(.clickable) { cursor: pointer; }
.time { color: var(--infra-muted); white-space: nowrap; }
.run-cell { display: flex; flex-direction: column; gap: 2px; min-width: 0; }
.run-cell strong { overflow: hidden; font-weight: 600; text-overflow: ellipsis; white-space: nowrap; }
.run-cell > span { color: var(--infra-faint); font-size: 12px; }
.run-cell code { font-size: 11px; }
.syn { margin-left: 6px; padding: 0 5px; border-radius: 3px; background: #fdf3e1; color: var(--infra-warn); font-size: 11px; }
.status { display: inline-flex; align-items: center; gap: 6px; }
.status i { width: 7px; height: 7px; border-radius: 50%; background: var(--infra-faint); }
.status.ok i { background: var(--infra-ok); }
.status.error i, .status.rejected i { background: var(--infra-bad); }
.status.error, .status.rejected { color: var(--infra-bad); }
.err { display: block; margin-top: 2px; color: var(--infra-bad); font-size: 11px; }
.lat { display: flex; align-items: center; gap: 8px; }
.lat-bar { position: relative; height: 8px; overflow: hidden; border-radius: 2px; background: var(--infra-series); }
.lat-wait { position: absolute; inset: 0 auto 0 0; background: color-mix(in srgb, var(--infra-series) 30%, #fff); }
.lat-text { white-space: nowrap; }
.sub { color: var(--infra-faint); font-size: 12px; }
.pager { display: flex; align-items: center; justify-content: space-between; flex-wrap: wrap; gap: 12px; margin-top: 16px; }
.muted { color: var(--infra-muted); font-size: 12px; }

.run-detail { min-height: 200px; font-variant-numeric: tabular-nums; }
.run-facts { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 16px 20px; margin: 0 0 14px; }
.run-facts dt { color: #6b717c; font-size: 12px; }
.run-facts dd { margin: 4px 0 0; font-size: 18px; font-weight: 650; }
.run-meta { display: flex; flex-wrap: wrap; gap: 6px 14px; margin: 0 0 18px; padding-bottom: 16px; border-bottom: 1px solid #eceef1; color: #6b717c; font-size: 12px; }
.run-meta code { color: #9aa0a9; }
h4 { margin: 0 0 12px; font-size: 14px; font-weight: 650; }
@media (max-width: 640px) {
  .w-model, .w-run { width: 100%; }
  .run-facts { grid-template-columns: repeat(2, minmax(0, 1fr)); }
}
</style>
