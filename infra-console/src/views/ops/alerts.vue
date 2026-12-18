<script setup lang="ts">
/** 告警性能管理 → 系统实时告警：告警概况、系统拓扑（组件健康 + 告警分布）、组件健康明细、近 7 天趋势、告警列表（触发中排最前，可确认）。页面可见时每 15 秒刷新。 */
import { computed, onMounted, reactive, ref, type Component } from 'vue'
import { message } from 'ant-design-vue'
import {
  ApiOutlined,
  CheckCircleFilled,
  CloseCircleFilled,
  CloudServerOutlined,
  ClusterOutlined,
  DatabaseOutlined,
  DingtalkOutlined,
  ExclamationCircleFilled,
  EyeFilled,
  InfoCircleFilled,
  MinusCircleFilled,
  NodeIndexOutlined,
  ReloadOutlined,
  RobotOutlined,
  SafetyCertificateFilled,
  SyncOutlined,
  ThunderboltOutlined,
  WarningFilled,
} from '@ant-design/icons-vue'
import { useI18n } from 'vue-i18n'
import type { EChartsOption } from 'echarts'
import { opsApi } from '@/api/ops'
import type { AlertLevel, AlertStatus, AlertTrendPoint, HealthComponent, HealthStatus, OpsAlert } from '@/types/ops'
import BaseChart from '@/components/BaseChart.vue'
import SystemTopology from './SystemTopology.vue'
import { useTable } from '@/composables/useTable'
import { usePolling } from '@/composables/usePolling'
import { usePermission } from '@/composables/usePermission'
import { fmtDateTime } from '@/utils/format'

defineOptions({ name: 'OpsAlerts' })
const { t } = useI18n()
const { has } = usePermission()

/** 组件图标、状态图标、告警级别 / 状态的图标与色调（色调对应全局 --color-* 变量） */
const COMPONENT_ICON: Record<string, Component> = {
  database: DatabaseOutlined, redis: ThunderboltOutlined, cold: CloudServerOutlined,
  dingtalk: DingtalkOutlined, llm: RobotOutlined, embedding: NodeIndexOutlined, vector: ClusterOutlined, kbsync: SyncOutlined,
}
const HEALTH: Record<HealthStatus, { icon: Component; tone: string }> = {
  ok: { icon: CheckCircleFilled, tone: 'success' },
  warn: { icon: ExclamationCircleFilled, tone: 'warning' },
  down: { icon: CloseCircleFilled, tone: 'error' },
  off: { icon: MinusCircleFilled, tone: 'muted' },
}
const LEVEL: Record<AlertLevel, { icon: Component; tone: string }> = {
  critical: { icon: CloseCircleFilled, tone: 'error' },
  warning: { icon: WarningFilled, tone: 'warning' },
  info: { icon: InfoCircleFilled, tone: 'primary' },
}
const STATUS: Record<AlertStatus, { icon: Component; tone: string }> = {
  firing: { icon: ExclamationCircleFilled, tone: 'error' },
  acked: { icon: EyeFilled, tone: 'warning' },
  resolved: { icon: CheckCircleFilled, tone: 'success' },
}

const health = ref<HealthComponent[] | null>(null)
const trend = ref<AlertTrendPoint[] | null>(null)
/** 触发中的告警（拓扑图角标用，与列表筛选无关） */
const firing = ref<OpsAlert[]>([])
async function loadSide() {
  const [h, tr, f] = await Promise.allSettled([opsApi.health(), opsApi.trend(7), opsApi.alerts({ status: 'firing', page: 1, pageSize: 100 })])
  if (h.status === 'fulfilled') health.value = h.value
  else health.value ??= []
  if (tr.status === 'fulfilled') trend.value = tr.value
  if (f.status === 'fulfilled') firing.value = f.value.list
}

const filter = reactive<{ status?: AlertStatus | ''; level?: AlertLevel; source?: string }>({ status: '' })
const counts = ref<Record<AlertStatus, number>>({ firing: 0, acked: 0, resolved: 0 })
const table = useTable(async (q) => {
  const res = await opsApi.alerts({ ...q, status: q.status || undefined })
  counts.value = res.counts
  return res
}, () => ({ ...filter }))

function refresh() {
  loadSide()
  table.load()
}
onMounted(refresh)
usePolling(refresh, 15_000)

const acking = ref<number>()
async function ack(row: OpsAlert) {
  acking.value = row.id
  try {
    await opsApi.ack(row.id)
    message.success(t('ops.alerts.acked'))
    refresh() // 列表、概况和拓扑角标一起更新
  } finally {
    acking.value = undefined
  }
}

const healthyCount = computed(() => (health.value ?? []).filter((c) => c.status === 'ok' || c.status === 'off').length)
const summary = computed(() => [
  { key: 'firing', icon: STATUS.firing.icon, tone: 'error', value: counts.value.firing },
  { key: 'acked', icon: STATUS.acked.icon, tone: 'warning', value: counts.value.acked },
  { key: 'resolved', icon: STATUS.resolved.icon, tone: 'success', value: counts.value.resolved },
  { key: 'health', icon: SafetyCertificateFilled, tone: healthyCount.value === (health.value?.length ?? 0) ? 'success' : 'warning', value: health.value ? `${healthyCount.value}/${health.value.length}` : '-' },
])

const trendOption = computed<EChartsOption | null>(() => {
  const points = trend.value
  if (!points?.length) return null
  const levels: AlertLevel[] = ['critical', 'warning', 'info']
  const colors: Record<AlertLevel, string> = { critical: '#f5222d', warning: '#fa8c16', info: '#1677ff' }
  return {
    tooltip: { trigger: 'axis' },
    legend: { data: levels.map((l) => t(`ops.alerts.levels.${l}`)) },
    xAxis: { type: 'category', data: points.map((p) => p.date.slice(5)) },
    yAxis: { type: 'value', minInterval: 1 },
    series: levels.map((l) => ({ name: t(`ops.alerts.levels.${l}`), type: 'bar' as const, stack: 'alerts', barMaxWidth: 28, itemStyle: { color: colors[l] }, data: points.map((p) => p[l]) })),
  }
})

const statusOptions = computed(() => [
  { value: '', label: t('common.all') },
  ...(['firing', 'acked', 'resolved'] as const).map((s) => ({ value: s, label: `${t(`ops.alerts.status.${s}`)} ${counts.value[s]}` })),
])
const columns = computed(() => [
  { title: t('ops.alerts.level'), key: 'level', width: 100 },
  { title: t('ops.alerts.title'), key: 'title' },
  { title: t('ops.alerts.source'), key: 'source', width: 110 },
  { title: t('ops.alerts.count'), dataIndex: 'count', key: 'count', width: 80, align: 'right' as const },
  { title: t('ops.alerts.firstAt'), key: 'firstAt', width: 160 },
  { title: t('ops.alerts.lastAt'), key: 'lastAt', width: 160 },
  { title: t('common.status'), key: 'status', width: 110 },
  { title: t('common.actions'), key: 'actions', width: 90 },
])
</script>

<template>
  <div class="ops-alerts" data-test="ops-alerts">
    <section class="summary">
      <div v-for="s in summary" :key="s.key" class="sum card" :data-test="`alert-sum-${s.key}`">
        <span class="sum-icon" :class="`tone-${s.tone}`"><component :is="s.icon" /></span>
        <div>
          <div class="text-3 small">{{ s.key === 'health' ? $t('ops.alerts.healthy') : $t(`ops.alerts.status.${s.key}`) }}</div>
          <strong class="sum-value">{{ s.value }}</strong>
        </div>
      </div>
    </section>

    <section class="card">
      <div class="card-head">
        <h3 class="card-title">{{ $t('ops.topo.title') }}</h3>
        <span class="text-3 small">{{ $t('ops.topo.tip') }}</span>
      </div>
      <SystemTopology v-if="health" :health="health" :firing="firing" />
      <a-skeleton v-else active :paragraph="{ rows: 5 }" />
    </section>

    <div class="row">
      <section class="card">
        <h3 class="card-title">{{ $t('ops.alerts.components') }}</h3>
        <a-skeleton v-if="!health" active :paragraph="{ rows: 3 }" />
        <div v-else class="health" data-test="ops-health">
          <div v-for="c in health" :key="c.key" class="comp" :data-status="c.status">
            <span class="comp-icon"><component :is="COMPONENT_ICON[c.key] ?? ApiOutlined" /></span>
            <div class="comp-body">
              <div class="comp-head">
                <strong>{{ $t(`ops.health.${c.key}`) }}</strong>
                <span class="pill" :class="`tone-${HEALTH[c.status].tone}`">
                  <component :is="HEALTH[c.status].icon" /> {{ $t(`ops.health.status.${c.status}`) }}
                </span>
              </div>
              <a-tooltip :title="c.detail">
                <span class="text-3 small ellipsis">{{ c.detail || '-' }}<template v-if="c.latencyMs != null"> · {{ c.latencyMs }} ms</template></span>
              </a-tooltip>
            </div>
          </div>
        </div>
      </section>
      <section class="card">
        <h3 class="card-title">{{ $t('ops.alerts.trend') }}</h3>
        <BaseChart :option="trendOption" :loading="!trend" :height="236" export-name="alert-trend" />
      </section>
    </div>

    <section class="card">
      <div class="toolbar">
        <a-radio-group v-model:value="filter.status" button-style="solid" size="small" :options="statusOptions" option-type="button" data-test="alert-status" @change="table.search()" />
        <a-select v-model:value="filter.level" allow-clear size="small" :placeholder="$t('ops.alerts.level')" style="width: 120px" @change="table.search()">
          <a-select-option v-for="l in ['critical', 'warning', 'info']" :key="l" :value="l">{{ $t(`ops.alerts.levels.${l}`) }}</a-select-option>
        </a-select>
        <a-select v-model:value="filter.source" allow-clear size="small" :placeholder="$t('ops.alerts.source')" style="width: 120px" @change="table.search()">
          <a-select-option v-for="s in ['system', 'memory', 'quota']" :key="s" :value="s">{{ $t(`ops.alerts.sources.${s}`) }}</a-select-option>
        </a-select>
        <span class="spacer text-3 small">{{ $t('ops.alerts.autoRefresh') }}</span>
        <a-button size="small" :loading="table.loading.value" @click="refresh"><ReloadOutlined /></a-button>
      </div>
      <a-table
        row-key="id"
        size="middle"
        :columns="columns"
        :data-source="table.list.value"
        :loading="table.loading.value"
        :pagination="table.pagination.value"
        :row-class-name="(r: OpsAlert) => (r.status === 'firing' ? 'row-firing' : '')"
        data-test="alert-table"
        @change="table.onChange"
      >
        <template #bodyCell="{ column, record }">
          <template v-if="column.key === 'level'">
            <span class="pill" :class="`tone-${LEVEL[record.level as AlertLevel].tone}`">
              <component :is="LEVEL[record.level as AlertLevel].icon" /> {{ $t(`ops.alerts.levels.${record.level}`) }}
            </span>
          </template>
          <template v-else-if="column.key === 'title'">
            <div class="title-cell">
              <strong>{{ record.title }}</strong>
              <span class="text-3 small">{{ record.detail }}</span>
            </div>
          </template>
          <template v-else-if="column.key === 'source'">{{ $t(`ops.alerts.sources.${record.source}`) }}</template>
          <template v-else-if="column.key === 'firstAt'">{{ fmtDateTime(record.firstAt) }}</template>
          <template v-else-if="column.key === 'lastAt'">{{ fmtDateTime(record.resolvedAt ?? record.lastAt) }}</template>
          <template v-else-if="column.key === 'status'">
            <a-tooltip :title="record.ackedBy ? $t('ops.alerts.ackedBy', { who: record.ackedBy }) : undefined">
              <span class="status" :class="`tone-${STATUS[record.status as AlertStatus].tone}`">
                <component :is="STATUS[record.status as AlertStatus].icon" /> {{ $t(`ops.alerts.status.${record.status}`) }}
              </span>
            </a-tooltip>
          </template>
          <template v-else-if="column.key === 'actions'">
            <a-button
              v-if="record.status === 'firing' && has('ops:edit')"
              type="link"
              size="small"
              :loading="acking === record.id"
              data-test="alert-ack"
              @click="ack(record as OpsAlert)"
            >{{ $t('ops.alerts.ack') }}</a-button>
          </template>
        </template>
      </a-table>
    </section>
  </div>
</template>

<style scoped lang="less">
.ops-alerts {
  display: flex;
  flex-direction: column;
  gap: var(--space-4);
  .card {
    margin: 0;
  }
}
/* 色调：图标底色 / 文字色，统一取全局变量，暗色模式自动适配 */
.tone-success {
  color: var(--color-success);
  --tone-bg: var(--color-success-bg);
}
.tone-warning {
  color: var(--color-warning);
  --tone-bg: var(--color-warning-bg);
}
.tone-error {
  color: var(--color-error);
  --tone-bg: var(--color-error-bg);
}
.tone-primary {
  color: var(--color-primary);
  --tone-bg: var(--color-primary-bg);
}
.tone-muted {
  color: var(--color-text-3);
  --tone-bg: var(--color-bg-sunken);
}
.summary {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: var(--space-3);
}
.sum {
  display: flex;
  align-items: center;
  gap: var(--space-3);
}
.sum-icon {
  width: 44px;
  height: 44px;
  border-radius: var(--radius-md);
  background: var(--tone-bg);
  display: inline-flex;
  align-items: center;
  justify-content: center;
  font-size: 22px;
  flex-shrink: 0;
}
.sum-value {
  font-size: 24px;
  line-height: 1.2;
  color: var(--color-text-1);
  font-variant-numeric: tabular-nums;
}
.card-head {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: var(--space-3);
  margin-bottom: var(--space-3);
  .card-title {
    margin: 0;
  }
}
.row {
  display: grid;
  grid-template-columns: minmax(0, 3fr) minmax(0, 2fr);
  gap: var(--space-4);
}
.health {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: var(--space-2) var(--space-3);
}
.comp {
  display: flex;
  align-items: center;
  gap: var(--space-3);
  padding: var(--space-2) var(--space-3);
  border: 1px solid var(--color-border-light);
  border-radius: var(--radius-md);
  min-width: 0;
  &[data-status='down'] {
    border-color: var(--color-error);
    background: var(--color-error-bg);
  }
  &[data-status='warn'] {
    border-color: var(--color-warning);
  }
}
.comp-icon {
  width: 32px;
  height: 32px;
  border-radius: var(--radius-sm);
  background: var(--color-bg-sunken);
  color: var(--color-text-2);
  display: inline-flex;
  align-items: center;
  justify-content: center;
  font-size: 16px;
  flex-shrink: 0;
}
.comp-body {
  min-width: 0;
  flex: 1;
  display: flex;
  flex-direction: column;
}
.comp-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-2);
}
.ellipsis {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.pill {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  padding: 0 8px;
  border-radius: 10px;
  font-size: 12px;
  line-height: 20px;
  background: var(--tone-bg);
  white-space: nowrap;
}
.status {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  :deep(.anticon) {
    font-size: 14px;
  }
}
.toolbar {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--space-2);
  margin-bottom: var(--space-3);
  .spacer {
    flex: 1;
    text-align: right;
  }
}
.title-cell {
  display: flex;
  flex-direction: column;
}
:deep(.row-firing) td:first-child {
  box-shadow: inset 3px 0 0 var(--color-error);
}
@media (max-width: 1200px) {
  .row {
    grid-template-columns: minmax(0, 1fr);
  }
}
@media (max-width: 900px) {
  .summary,
  .health {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}
</style>
