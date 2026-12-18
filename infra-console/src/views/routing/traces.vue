<script setup lang="ts">
/** 路由管理 → 流量追踪：调用量 / 耗时分布 / 路由原因三张图 + 每次调用的路由明细与耗时瀑布图。不展示对话内容，内容到聊天记录查询看。 */
import { computed, onMounted, reactive, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { routingApi } from '@/api/routing'
import type { EChartsOption } from 'echarts'
import type { RouteTarget, RouteTrace, TraceStats, TraceStatus } from '@/types/routing'
import BaseChart from '@/components/BaseChart.vue'
import { useTable } from '@/composables/useTable'
import { usePermission } from '@/composables/usePermission'
import { fmtDateTime, fmtNumber } from '@/utils/format'

defineOptions({ name: 'RoutingTraces' })
const { t } = useI18n()
const { has } = usePermission()

const STATUS_BADGE: Record<TraceStatus, 'success' | 'warning' | 'error'> = { ok: 'success', fallback: 'warning', error: 'error' }

const filter = reactive<{ target?: RouteTarget; status?: TraceStatus; keyword: string }>({ keyword: '' })
const query = () => ({ target: filter.target, status: filter.status, keyword: filter.keyword.trim() || undefined })
const table = useTable((q) => routingApi.traces(q), query)

// 统计图与列表共用同一组筛选；连续触发时只保留最后一次结果
const stats = ref<TraceStats | null>(null)
let statsSeq = 0
async function loadStats() {
  const my = ++statsSeq
  const res = await routingApi.traceStats(query()).catch(() => null)
  if (my === statsSeq) stats.value = res
}
function search() {
  table.search()
  loadStats()
}
onMounted(() => {
  table.load()
  loadStats()
})

const hourOption = computed<EChartsOption | null>(() => {
  const h = stats.value?.byHour
  if (!h?.length) return null
  const bar = (key: 'local' | 'cloud') => ({ name: t(`routing.target.${key}`), type: 'bar' as const, stack: 'calls', barMaxWidth: 14, data: h.map((p) => p[key]) })
  return {
    tooltip: { trigger: 'axis' },
    legend: { data: [t('routing.target.local'), t('routing.target.cloud'), t('routing.traceStatus.error')] },
    xAxis: { type: 'category', data: h.map((p) => p.t.slice(11, 13) + ':00') },
    yAxis: { type: 'value', minInterval: 1 },
    series: [
      bar('local'),
      bar('cloud'),
      { name: t('routing.traceStatus.error'), type: 'line', smooth: true, showSymbol: false, itemStyle: { color: '#f5222d' }, data: h.map((p) => p.errors) },
    ],
  }
})
const latencyOption = computed<EChartsOption | null>(() => {
  const l = stats.value?.latency
  if (!l?.length) return null
  return {
    tooltip: { trigger: 'axis' },
    xAxis: { type: 'category', data: l.map((b) => b.bucket) },
    yAxis: { type: 'value', minInterval: 1 },
    series: [{ name: t('routing.trace.calls'), type: 'bar', barMaxWidth: 32, data: l.map((b) => b.count) }],
  }
})
const reasonOption = computed<EChartsOption | null>(() => {
  const r = stats.value?.reasons
  if (!r?.length) return null
  return {
    tooltip: { trigger: 'item', formatter: '{b}：{c}（{d}%）' },
    legend: { orient: 'vertical', right: 0, top: 'middle' },
    series: [{
      type: 'pie', radius: ['48%', '72%'], center: ['36%', '50%'], label: { show: false },
      data: r.map((x) => ({ name: t(`routing.reason.${x.reason}`), value: x.count })),
    }],
  }
})

const current = ref<RouteTrace | null>(null)
const rowProps = (r: RouteTrace) => ({ onClick: () => (current.value = r), style: 'cursor: pointer' })
/** 瀑布图：每段按占总耗时的比例定位 */
const spans = computed(() => {
  const tr = current.value
  if (!tr) return []
  const total = Math.max(1, tr.latencyMs)
  return tr.spans.map((s) => ({ ...s, left: (s.startMs / total) * 100, width: Math.max(0.5, (s.durMs / total) * 100) }))
})

const columns = computed(() => [
  { title: t('routing.trace.at'), key: 'at', width: 150 },
  { title: t('routing.trace.user'), key: 'user', width: 160 },
  { title: t('routing.trace.target'), key: 'target', width: 90 },
  { title: t('routing.trace.model'), key: 'model' },
  { title: t('routing.trace.reason'), key: 'reason', width: 110 },
  { title: 'Token', key: 'tokens', width: 90, align: 'right' as const },
  { title: t('routing.trace.latency'), key: 'latency', width: 100, align: 'right' as const },
  { title: t('common.status'), key: 'status', width: 90 },
])
</script>

<template>
  <div class="traces-page" data-test="routing-traces">
    <section class="card toolbar">
      <a-select v-model:value="filter.target" allow-clear size="small" :placeholder="$t('routing.trace.target')" style="width: 120px" @change="search">
        <a-select-option v-for="v in ['local', 'cloud']" :key="v" :value="v">{{ $t(`routing.target.${v}`) }}</a-select-option>
      </a-select>
      <a-select v-model:value="filter.status" allow-clear size="small" :placeholder="$t('common.status')" style="width: 120px" @change="search">
        <a-select-option v-for="v in ['ok', 'fallback', 'error']" :key="v" :value="v">{{ $t(`routing.traceStatus.${v}`) }}</a-select-option>
      </a-select>
      <a-input-search v-model:value="filter.keyword" size="small" allow-clear :placeholder="$t('routing.trace.keyword')" style="width: 260px" @search="search" />
      <span class="kpis text-3 small" data-test="trace-kpis">
        <template v-if="stats">
          {{ $t('routing.trace.calls') }} <b>{{ fmtNumber(stats.total) }}</b> · P50 <b>{{ fmtNumber(stats.p50Ms) }}</b> ms · P95 <b>{{ fmtNumber(stats.p95Ms) }}</b> ms ·
          {{ $t('routing.kpi.errorRate') }} <b>{{ (stats.errorRate * 100).toFixed(2) }}%</b>
        </template>
      </span>
    </section>

    <div class="charts">
      <section class="card">
        <h3 class="card-title">{{ $t('routing.trace.byHour') }}</h3>
        <BaseChart :option="hourOption" :loading="!stats" :empty="!!stats && !stats.total" :height="220" export-name="trace-hourly" />
      </section>
      <section class="card">
        <h3 class="card-title">{{ $t('routing.trace.latencyDist') }}</h3>
        <BaseChart :option="latencyOption" :loading="!stats" :empty="!!stats && !stats.total" :height="220" export-name="trace-latency" />
      </section>
      <section class="card">
        <h3 class="card-title">{{ $t('routing.trace.reasonDist') }}</h3>
        <BaseChart :option="reasonOption" :loading="!stats" :empty="!!stats && !stats.total" :height="220" export-name="trace-reasons" />
      </section>
    </div>

    <section class="card">
    <a-table
      row-key="id"
      size="middle"
      :columns="columns"
      :data-source="table.list.value"
      :loading="table.loading.value"
      :pagination="table.pagination.value"
      :custom-row="rowProps"
      data-test="trace-table"
      @change="table.onChange"
    >
      <template #bodyCell="{ column, record }">
        <template v-if="column.key === 'at'">{{ fmtDateTime(record.at) }}</template>
        <template v-else-if="column.key === 'user'">{{ record.userName }} <span class="text-3 small">{{ record.deptName }}</span></template>
        <template v-else-if="column.key === 'target'"><a-tag :color="record.target === 'local' ? 'green' : 'blue'">{{ $t(`routing.target.${record.target}`) }}</a-tag></template>
        <template v-else-if="column.key === 'model'">
          <span class="mono">{{ record.modelName }}</span>
          <span v-if="record.nodeName" class="text-3 small"> @ {{ record.nodeName }}</span>
        </template>
        <template v-else-if="column.key === 'reason'">{{ $t(`routing.reason.${record.reason}`) }}</template>
        <template v-else-if="column.key === 'tokens'">{{ fmtNumber(record.tokens) }}</template>
        <template v-else-if="column.key === 'latency'">{{ fmtNumber(record.latencyMs) }} ms</template>
        <template v-else-if="column.key === 'status'"><a-badge :status="STATUS_BADGE[record.status as TraceStatus]" :text="$t(`routing.traceStatus.${record.status}`)" /></template>
      </template>
    </a-table>

    <a-drawer :open="!!current" :width="560" :title="$t('routing.trace.detail')" @close="current = null">
      <template v-if="current">
        <a-descriptions :column="2" size="small" bordered>
          <a-descriptions-item :label="$t('routing.trace.id')" :span="2"><span class="mono">{{ current.id }}</span></a-descriptions-item>
          <a-descriptions-item :label="$t('routing.trace.at')">{{ fmtDateTime(current.at) }}</a-descriptions-item>
          <a-descriptions-item :label="$t('routing.trace.agent')">{{ current.agent }}</a-descriptions-item>
          <a-descriptions-item :label="$t('routing.trace.user')">{{ current.userName }} · {{ current.deptName }}</a-descriptions-item>
          <a-descriptions-item :label="$t('routing.trace.reason')">{{ $t(`routing.reason.${current.reason}`) }}</a-descriptions-item>
          <a-descriptions-item :label="$t('routing.trace.model')" :span="2">
            <span class="mono">{{ current.modelName }}</span><span v-if="current.nodeName" class="text-3"> @ {{ current.nodeName }}</span>
          </a-descriptions-item>
        </a-descriptions>
        <h4 class="sub">{{ $t('routing.trace.waterfall') }} · {{ fmtNumber(current.latencyMs) }} ms</h4>
        <div class="waterfall" data-test="trace-waterfall">
          <div v-for="s in spans" :key="s.name" class="span-row">
            <span class="span-name small">{{ $t(`routing.span.${s.name}`) }}</span>
            <div class="track">
              <div class="span-bar" :class="s.name" :style="{ left: `${s.left}%`, width: `${s.width}%` }" />
            </div>
            <span class="span-ms small text-3">{{ fmtNumber(s.durMs) }} ms</span>
          </div>
        </div>
        <p class="text-3 small">{{ $t('routing.trace.noContent') }}</p>
        <router-link v-if="has('chat:view')" :to="{ name: 'analysis-records', query: { userIds: current.userId } }">{{ $t('routing.trace.toRecords') }} →</router-link>
      </template>
    </a-drawer>
    </section>
  </div>
</template>

<style scoped lang="less">
.traces-page {
  display: flex;
  flex-direction: column;
  gap: var(--space-4);
  .card {
    margin: 0;
  }
}
.toolbar {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--space-2);
  .kpis {
    margin-left: auto;
    b {
      color: var(--color-text-1);
      font-variant-numeric: tabular-nums;
    }
  }
}
.charts {
  display: grid;
  grid-template-columns: minmax(0, 2fr) minmax(0, 1.2fr) minmax(0, 1.2fr);
  gap: var(--space-4);
}
@media (max-width: 1200px) {
  .charts {
    grid-template-columns: minmax(0, 1fr);
  }
}
.sub {
  margin: var(--space-4) 0 var(--space-2);
}
.waterfall {
  display: flex;
  flex-direction: column;
  gap: var(--space-2);
  margin-bottom: var(--space-3);
}
.span-row {
  display: grid;
  grid-template-columns: 96px 1fr 72px;
  align-items: center;
  gap: var(--space-2);
}
.span-ms {
  text-align: right;
}
.track {
  position: relative;
  height: 10px;
  border-radius: var(--radius-sm, 4px);
  background: var(--color-bg-sunken);
}
.span-bar {
  position: absolute;
  top: 0;
  height: 100%;
  border-radius: inherit;
  background: var(--color-primary);
  &.local_failed {
    background: var(--color-error);
  }
  &.queue {
    background: var(--color-warning);
  }
  &.stream {
    background: var(--color-success);
  }
}
</style>
