<script setup lang="ts">
/** 告警性能分析 → 系统性能：近 24 小时分钟趋势、各阶段耗时分位、进程信息。数据来自处理本次请求的那个副本。 */
import { computed, onMounted, ref } from 'vue'
import { ReloadOutlined } from '@ant-design/icons-vue'
import { useI18n } from 'vue-i18n'
import type { EChartsOption } from 'echarts'
import { opsApi } from '@/api/ops'
import { TREND_STAGES, type OpsPerformance, type TrendStage } from '@/types/ops'
import BaseChart from '@/components/BaseChart.vue'
import { usePolling } from '@/composables/usePolling'
import { fmtNumber, fmtTime } from '@/utils/format'

defineOptions({ name: 'OpsPerformance' })
const { t, te } = useI18n()

const perf = ref<OpsPerformance | null>(null)
const loading = ref(false)
async function load() {
  loading.value = true
  try {
    perf.value = await opsApi.performance()
  } catch {
    // 刷新失败时保留上次的数据
  } finally {
    loading.value = false
  }
}
onMounted(load)
usePolling(load, 60_000)

const uptime = (sec: number) => t('ops.perf.uptimeValue', { d: Math.floor(sec / 86400), h: Math.floor((sec % 86400) / 3600), m: Math.floor((sec % 3600) / 60) })

const stage = ref<TrendStage>('total')
/** 阶段名里的点在 i18n 里是层级分隔符，换成下划线再查文案；没有文案就显示原名 */
const stageLabel = (key: string) => {
  const k = `ops.perf.stages.${key.replace(/\./g, '_')}`
  return te(k) ? t(k) : key
}

const trendOption = computed<EChartsOption | null>(() => {
  const points = perf.value?.trend ?? []
  if (!points.length) return null
  const s = stage.value
  return {
    tooltip: { trigger: 'axis' },
    legend: { data: ['P50', 'P95', t('ops.perf.requests'), t('ops.perf.errors')] },
    xAxis: { type: 'category', data: points.map((p) => fmtTime(p.t * 1000).slice(0, 5)), boundaryGap: false },
    yAxis: [
      { type: 'value', axisLabel: { formatter: '{value} ms' } },
      { type: 'value', minInterval: 1, splitLine: { show: false } },
    ],
    dataZoom: [{ type: 'inside' }],
    series: [
      { name: 'P50', type: 'line', showSymbol: false, data: points.map((p) => p[s]?.p50 ?? null) },
      { name: 'P95', type: 'line', showSymbol: false, data: points.map((p) => p[s]?.p95 ?? null) },
      { name: t('ops.perf.requests'), type: 'bar', yAxisIndex: 1, barMaxWidth: 6, itemStyle: { opacity: 0.35 }, data: points.map((p) => p[s]?.n ?? 0) },
      { name: t('ops.perf.errors'), type: 'bar', yAxisIndex: 1, barMaxWidth: 6, itemStyle: { color: '#f5222d' }, data: points.map((p) => p.errors) },
    ],
  }
})

/** 关键阶段排前面，其余按名称 */
const rows = computed(() => {
  const stages = perf.value?.stages ?? {}
  const rank = (k: string) => {
    const i = (TREND_STAGES as readonly string[]).indexOf(k)
    return i < 0 ? TREND_STAGES.length : i
  }
  return Object.entries(stages)
    .map(([key, v]) => ({ key, ...v }))
    .sort((a, b) => rank(a.key) - rank(b.key) || a.key.localeCompare(b.key))
})
const columns = computed(() => [
  { title: t('ops.perf.stage'), key: 'stage' },
  { title: t('ops.perf.samples'), dataIndex: 'n', key: 'n', width: 100, align: 'right' as const },
  ...(['p50', 'p95', 'p99', 'avg'] as const).map((k) => ({ title: k.toUpperCase(), dataIndex: k, key: k, width: 100, align: 'right' as const })),
])
</script>

<template>
  <div class="ops-perf" data-test="ops-performance">
    <a-alert type="info" show-icon :message="$t('ops.perf.replicaTip')" />

    <section class="card">
      <div class="head">
        <h3 class="card-title">{{ $t('ops.perf.trend') }}</h3>
        <a-segmented v-model:value="stage" size="small" :options="TREND_STAGES.map((s) => ({ value: s, label: stageLabel(s) }))" data-test="perf-stage" />
        <a-button size="small" :loading="loading" @click="load"><ReloadOutlined /></a-button>
      </div>
      <BaseChart :option="trendOption" :loading="!perf && loading" :empty="!!perf && !trendOption" :height="280" export-name="ops-trend" />
    </section>

    <div class="grid">
      <section class="card">
        <h3 class="card-title">{{ $t('ops.perf.stagesTitle') }}</h3>
        <a-table row-key="key" size="small" :columns="columns" :data-source="rows" :loading="!perf && loading" :pagination="false" :scroll="{ y: 420 }" data-test="perf-stages">
          <template #bodyCell="{ column, record, text }">
            <template v-if="column.key === 'stage'">
              <span>{{ stageLabel(record.key) }}</span>
              <span v-if="stageLabel(record.key) !== record.key" class="mono text-3 small"> {{ record.key }}</span>
            </template>
            <template v-else-if="column.key === 'n'">{{ fmtNumber(text) }}</template>
            <template v-else-if="record.key.endsWith('%')">{{ text }}%</template>
            <template v-else>{{ text }} ms</template>
          </template>
        </a-table>
      </section>
      <section class="card">
        <h3 class="card-title">{{ $t('ops.perf.process') }}</h3>
        <a-descriptions v-if="perf" :column="1" size="small" data-test="perf-process">
          <a-descriptions-item :label="$t('ops.perf.host')"><span class="mono">{{ perf.process.host }}</span></a-descriptions-item>
          <a-descriptions-item label="PID"><span class="mono">{{ perf.process.pid }}</span></a-descriptions-item>
          <a-descriptions-item :label="$t('ops.perf.uptime')">{{ uptime(perf.process.uptimeSeconds) }}</a-descriptions-item>
          <a-descriptions-item :label="$t('ops.perf.leader')">{{ perf.process.leader ? $t('ops.perf.yes') : $t('ops.perf.no') }}</a-descriptions-item>
          <a-descriptions-item :label="$t('ops.perf.dbPool')"><span class="mono small">{{ perf.process.dbPool || '-' }}</span></a-descriptions-item>
        </a-descriptions>
        <a-skeleton v-else active />
      </section>
    </div>
  </div>
</template>

<style scoped lang="less">
.ops-perf {
  display: flex;
  flex-direction: column;
  gap: var(--space-4);
  .card {
    margin: 0;
  }
}
.head {
  display: flex;
  align-items: center;
  gap: var(--space-3);
  margin-bottom: var(--space-3);
  .card-title {
    flex: 1;
    margin: 0;
  }
}
.grid {
  display: grid;
  grid-template-columns: minmax(0, 2fr) minmax(260px, 1fr);
  gap: var(--space-4);
  align-items: start;
}
@media (max-width: 1100px) {
  .grid {
    grid-template-columns: minmax(0, 1fr);
  }
}
</style>
