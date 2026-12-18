<script setup lang="ts">
/** 记忆系统管理 → 记忆性能分析：三层存储与流动拓扑、质量指标与趋势、召回耗时、每日维护、审计日志。冷层存储在「长期记忆」页，降流状态在「记忆降流与偏好」页。 */
import { computed, onMounted, ref } from 'vue'
import { ReloadOutlined } from '@ant-design/icons-vue'
import { useI18n } from 'vue-i18n'
import type { EChartsOption } from 'echarts'
import { memoryApi } from '@/api/robot'
import type { MemoryAuditRow, MemoryGovernance } from '@/types/models'
import type { MemoryTiers } from '@/types/memorySystem'
import MemoryTierTopology from './MemoryTierTopology.vue'
import BaseChart from '@/components/BaseChart.vue'
import { fmtDateTime, fmtNumber, fmtPercent } from '@/utils/format'

defineOptions({ name: 'MemoryPerformance' })
const { t } = useI18n()

const gov = ref<MemoryGovernance | null>(null)
const loading = ref(false)
async function load() {
  loading.value = true
  try {
    gov.value = await memoryApi.governance()
  } catch {
    gov.value = null
  } finally {
    loading.value = false
  }
}


/** 指标卡：值 + 是否需要关注（超过经验阈值时标红） */
const metrics = computed(() => {
  const e = gov.value?.eval
  if (!e) return []
  return [
    { key: 'usedRatio', value: fmtPercent(e.usedRatio), warn: e.total > 20 && e.usedRatio < 0.2 },
    { key: 'extractedDeletedRatio', value: fmtPercent(e.extractedDeletedRatio), warn: e.extracted > 10 && e.extractedDeletedRatio > 0.2 },
    { key: 'contradictionRatio', value: fmtPercent(e.contradictionRatio), warn: false },
    { key: 'recallP95Ms', value: `${e.recallP95Ms} ms`, warn: false },
    { key: 'cacheHitRatio', value: fmtPercent(e.cacheHitRatio), warn: false },
    { key: 'llmTokens', value: fmtNumber(e.llmTokens), warn: false },
  ]
})

const trendOption = computed<EChartsOption | null>(() => {
  const h = gov.value?.history ?? []
  if (!h.length) return null
  const pct = (v: number) => Math.round(v * 1000) / 10
  return {
    tooltip: { trigger: 'axis', valueFormatter: (v: any) => `${v}%` },
    legend: { data: [t('robot.memory.gov.m.usedRatio'), t('robot.memory.gov.m.extractedDeletedRatio')] },
    xAxis: { type: 'category', data: h.map((p) => p.date.slice(5)), boundaryGap: false },
    yAxis: { type: 'value', max: 100, axisLabel: { formatter: '{value}%' } },
    series: [
      { name: t('robot.memory.gov.m.usedRatio'), type: 'line', smooth: true, showSymbol: false, data: h.map((p) => pct(p.usedRatio)) },
      { name: t('robot.memory.gov.m.extractedDeletedRatio'), type: 'line', smooth: true, showSymbol: false, data: h.map((p) => pct(p.extractedDeletedRatio)) },
    ],
  }
})

/** 召回耗时与缓存命中率：每日快照里的 P50 / P95（毫秒）+ 命中率（右轴） */
const latencyOption = computed<EChartsOption | null>(() => {
  const h = gov.value?.history ?? []
  if (!h.length) return null
  return {
    tooltip: { trigger: 'axis' },
    legend: { data: ['P50', 'P95', t('robot.memory.gov.m.cacheHitRatio')] },
    xAxis: { type: 'category', data: h.map((p) => p.date.slice(5)), boundaryGap: false },
    yAxis: [
      { type: 'value', axisLabel: { formatter: '{value} ms' } },
      { type: 'value', max: 100, axisLabel: { formatter: '{value}%' }, splitLine: { show: false } },
    ],
    series: [
      { name: 'P50', type: 'line', smooth: true, showSymbol: false, data: h.map((p) => p.recallP50Ms ?? null) },
      { name: 'P95', type: 'line', smooth: true, showSymbol: false, data: h.map((p) => p.recallP95Ms) },
      { name: t('robot.memory.gov.m.cacheHitRatio'), type: 'line', yAxisIndex: 1, smooth: true, showSymbol: false, lineStyle: { type: 'dashed' }, data: h.map((p) => Math.round(p.cacheHitRatio * 1000) / 10) },
    ],
  }
})

const dailyText = computed(() => {
  const r = gov.value?.lastDaily?.result as Record<string, any> | undefined
  if (!r) return ''
  const a = r.archive ?? {}
  const f = r.reflect ?? {}
  return t('robot.memory.gov.dailyResult', {
    archived: (a.memoryArchived ?? 0) + (a.chatArchived ?? 0), deduped: f.deduped ?? 0, decayed: f.decayed ?? 0, merged: f.merged ?? 0,
  })
})

// ---------- 审计 ----------
const ACTIONS = ['memory.add', 'memory.update', 'memory.delete', 'memory.admin_delete', 'memory.view', 'memory.archive', 'memory.restore', 'memory.reflect', 'memory.cold_purge', 'memory.alert']
const action = ref<string>()
const auditRows = ref<MemoryAuditRow[]>([])
const auditTotal = ref(0)
const auditPage = ref(1)
const auditLoading = ref(false)
async function loadAudit() {
  auditLoading.value = true
  try {
    const res = await memoryApi.audit({ action: action.value, page: auditPage.value, pageSize: 10 })
    auditRows.value = res.list
    auditTotal.value = res.total
  } finally {
    auditLoading.value = false
  }
}
function onAuditPage(p: number) {
  auditPage.value = p
  loadAudit()
}
function onAction() {
  auditPage.value = 1
  loadAudit()
}
const auditColumns = computed(() => [
  { title: t('robot.memory.gov.at'), key: 'createdAt', width: 170 },
  { title: t('robot.memory.gov.action'), dataIndex: 'actionName', key: 'actionName', width: 110 },
  { title: t('robot.memory.gov.target'), dataIndex: 'target', key: 'target', ellipsis: true },
  { title: t('robot.memory.gov.account'), dataIndex: 'account', key: 'account', width: 110 },
  { title: t('robot.memory.gov.detail'), key: 'detail', ellipsis: true },
])
const detailText = (d: Record<string, unknown>) => Object.entries(d).map(([k, v]) => `${k}=${typeof v === 'object' ? JSON.stringify(v) : v}`).join('  ')

// 三层存储与流动（与指标分开加载，任一失败不影响另一个）
const tiers = ref<MemoryTiers | null>(null)
async function loadTiers() {
  tiers.value = await memoryApi.tiers().catch(() => tiers.value)
}

onMounted(() => {
  load()
  loadTiers()
  loadAudit()
})
</script>

<template>
  <div class="perf-page" data-test="memory-performance">
    <section class="card">
      <div class="head">
        <div>
          <h3 class="card-title">{{ $t('robot.memory.topo.title') }}</h3>
          <p class="text-3 small desc">{{ $t('robot.memory.topo.desc') }}</p>
        </div>
        <a-button size="small" @click="loadTiers"><ReloadOutlined /></a-button>
      </div>
      <MemoryTierTopology v-if="tiers" :tiers="tiers" />
      <a-skeleton v-else active :paragraph="{ rows: 6 }" />
    </section>

    <section class="card" data-test="memory-governance">
      <div class="head">
        <div>
          <h3 class="card-title">{{ $t('robot.memory.gov.title') }}</h3>
          <p class="text-3 small desc">{{ $t('robot.memory.gov.desc') }}</p>
        </div>
        <a-button size="small" :loading="loading" @click="load"><ReloadOutlined /></a-button>
      </div>
      <a-skeleton v-if="!gov" active :paragraph="{ rows: 4 }" :loading="loading">
        <a-empty :description="$t('robot.memory.gov.unavailable')" />
      </a-skeleton>
      <template v-else>
        <div class="metrics">
          <div v-for="m in metrics" :key="m.key" class="metric" :class="{ warn: m.warn }" data-test="memory-metric">
            <span class="text-3 small">{{ $t(`robot.memory.gov.m.${m.key}`) }}</span>
            <strong>{{ m.value }}</strong>
          </div>
        </div>
        <div class="charts">
          <div>
            <h4 class="sub">{{ $t('robot.memory.gov.qualityTrend') }}</h4>
            <BaseChart v-if="trendOption" :option="trendOption" :height="220" export-name="memory-eval" />
          </div>
          <div>
            <h4 class="sub">{{ $t('robot.memory.gov.latencyTrend') }}</h4>
            <BaseChart v-if="latencyOption" :option="latencyOption" :height="220" export-name="memory-latency" />
          </div>
        </div>
        <ul class="stat-list">
          <li>
            <span>{{ $t('robot.memory.gov.lastDaily') }}</span>
            <span>{{ gov.lastDaily.at ? fmtDateTime(gov.lastDaily.at) : '-' }}</span>
          </li>
          <li v-if="dailyText" class="text-3 small"><span>{{ dailyText }}</span></li>
        </ul>
      </template>
    </section>

    <section class="card" data-test="memory-audit">
      <div class="head">
        <h3 class="card-title">{{ $t('robot.memory.gov.audit') }}</h3>
        <a-select v-model:value="action" allow-clear class="action" :placeholder="$t('robot.memory.gov.allActions')" @change="onAction">
          <a-select-option v-for="a in ACTIONS" :key="a" :value="a">{{ $t(`robot.memory.gov.actions.${a.slice(7)}`) }}</a-select-option>
        </a-select>
      </div>
      <p class="text-3 small">{{ $t('robot.memory.gov.auditHint') }}</p>
      <a-table
        :columns="auditColumns"
        :data-source="auditRows"
        row-key="id"
        size="small"
        :loading="auditLoading"
        :pagination="{ current: auditPage, pageSize: 10, total: auditTotal, showSizeChanger: false, onChange: onAuditPage }"
      >
        <template #bodyCell="{ column, record }">
          <template v-if="column.key === 'createdAt'">{{ fmtDateTime(record.createdAt) }}</template>
          <template v-else-if="column.key === 'detail'"><span class="text-3 small mono">{{ detailText(record.detail) }}</span></template>
        </template>
      </a-table>
    </section>
  </div>
</template>

<style scoped lang="less">
.charts {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: var(--space-4);
}
@media (max-width: 1000px) {
  .charts {
    grid-template-columns: 1fr;
  }
}
.card + .card {
  margin-top: var(--space-4);
}
.head {
  display: flex;
  justify-content: space-between;
  align-items: flex-start;
  gap: var(--space-4);
}
.desc {
  margin: 4px 0 var(--space-3);
}
.small {
  font-size: 12px;
}
.mono {
  font-family: var(--font-mono, monospace);
  word-break: break-all;
}
.metrics {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: var(--space-3);
  margin-bottom: var(--space-3);
}
.metric {
  display: flex;
  flex-direction: column;
  strong {
    font-size: var(--fs-md);
  }
  &.warn strong {
    color: var(--color-error, #f5222d);
  }
}
.stat-list {
  list-style: none;
  padding: 0;
  margin: var(--space-3) 0 0;
  li {
    display: flex;
    justify-content: space-between;
    align-items: center;
    gap: var(--space-2);
    padding: 6px 0;
    border-bottom: 1px dashed var(--color-border);
  }
}
.sub {
  margin: var(--space-3) 0 var(--space-2);
}
.alert + .alert {
  margin-top: var(--space-2);
}
.action {
  width: 160px;
}
</style>
