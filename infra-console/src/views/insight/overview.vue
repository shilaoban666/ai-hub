<script setup lang="ts">
/** 驾驶舱 → 总览：Agent 实时服务概况、北极星（有效解决率）+ 关键指标卡、近 12 周趋势、本周要点。 */
import { computed, onMounted, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import type { EChartsOption } from 'echarts'
import { BulbOutlined } from '@ant-design/icons-vue'
import BaseChart from '@/components/BaseChart.vue'
import StatCard from '@/components/StatCard.vue'
import { insightApi } from '@/api/insight'
import type { InsightAgent, InsightOverview, KpiKey } from '@/types/insight'
import RangeSwitch from './RangeSwitch.vue'
import { useInsightRange } from './useInsightRange'

defineOptions({ name: 'InsightOverview' })
const { t } = useI18n()
const { range } = useInsightRange()
const data = ref<InsightOverview | null>(null)
const loading = ref(false)

async function load() {
  loading.value = true
  try {
    data.value = await insightApi.overview(range.value)
  } finally {
    loading.value = false
  }
}
watch(range, load, { immediate: true })

// Agent 服务概况（实时，不随时间范围变化）：服务人数（30 天）、近 7 天提问（较前 7 天）、近 7 天有效解决率
const agent = ref<InsightAgent | null>(null)
const agentLoading = ref(true)
onMounted(async () => {
  try {
    agent.value = await insightApi.agent()
  } catch {
    agent.value = null
  } finally {
    agentLoading.value = false
  }
})
const agentMom = computed(() => {
  const a = agent.value
  return a?.questions7dPrev ? (a.questions7d - a.questions7dPrev) / a.questions7dPrev : null
})

const CARDS: Array<{ key: KpiKey; format: 'percent' | 'number' | 'decimal' }> = [
  { key: 'effectiveRate', format: 'percent' },
  { key: 'coverage', format: 'percent' },
  { key: 'crossDeptRate', format: 'percent' },
  { key: 'satisfaction', format: 'percent' },
  { key: 'savedHours', format: 'decimal' },
  { key: 'weeklyActive', format: 'number' },
]
/** 比率类指标的「较上期」用百分点差；数量类用相对变化 */
function mom(key: KpiKey): number | null {
  const k = data.value?.kpi[key]
  if (!k || k.value == null || k.prev == null) return null
  if (key === 'savedHours' || key === 'weeklyActive' || key === 'bizQuestions') return k.prev ? (k.value - k.prev) / k.prev : null
  return k.value - k.prev
}

const trendOption = computed<EChartsOption | null>(() => {
  const trend = data.value?.trend
  if (!trend) return null
  const pct = (v: number | null) => (v == null ? null : Math.round(v * 1000) / 10)
  return {
    tooltip: { trigger: 'axis' },
    legend: {},
    xAxis: { type: 'category', data: trend.map((w) => w.week.slice(5)) },
    yAxis: [{ type: 'value', axisLabel: { formatter: '{value}%' }, max: 100 }, { type: 'value', splitLine: { show: false } }],
    series: [
      { name: t('insight.kpi.effectiveRate'), type: 'line', smooth: true, data: trend.map((w) => pct(w.effectiveRate)) },
      { name: t('insight.kpi.crossDeptRate'), type: 'line', smooth: true, data: trend.map((w) => pct(w.crossDeptRate)) },
      { name: t('insight.kpi.weeklyActive'), type: 'bar', yAxisIndex: 1, barMaxWidth: 18, itemStyle: { opacity: 0.35 }, data: trend.map((w) => w.weeklyActive) },
    ],
  }
})
</script>

<template>
  <div class="insight-overview" data-test="insight-overview">
    <div class="toolbar">
      <RangeSwitch />
      <span v-if="data" class="text-3 small">{{ $t('insight.rangeText', { start: data.range.start, end: data.range.end, n: data.headcount }) }}</span>
    </div>
    <div v-if="agentLoading || agent" class="agent-strip" data-test="insight-agent-stats">
      <span class="agent-label text-3 small">{{ $t('insight.agentLive', { name: agent?.name ?? 'Agent' }) }}</span>
      <StatCard :title="$t('agents.stats.served')" :value="agent?.servedUsers ?? null" :loading="agentLoading" />
      <StatCard
        :title="$t('agents.stats.questions7d')"
        :value="agent?.questions7d ?? null"
        :mom="agentMom"
        :mom-label="$t('insight.vsPrev')"
        :loading="agentLoading"
      />
      <StatCard :title="$t('agents.stats.effective')" :value="agent?.effectiveRate ?? null" format="percent" :loading="agentLoading" />
    </div>
    <div class="cards">
      <StatCard
        v-for="c in CARDS"
        :key="c.key"
        :title="$t(`insight.kpi.${c.key}`)"
        :hint="$t(`insight.kpiHint.${c.key}`, { minutes: data?.savedMinutes ?? 8 })"
        :value="data?.kpi[c.key].value ?? null"
        :format="c.format"
        :mom="mom(c.key)"
        :mom-label="$t('insight.vsPrev')"
        :loading="loading"
        :data-test="`kpi-${c.key}`"
      />
    </div>
    <section class="card">
      <h3 class="card-title">{{ $t('insight.trend') }}</h3>
      <BaseChart :option="trendOption" :height="300" :loading="loading" export-name="insight-trend" />
    </section>
    <section class="card" data-test="insight-highlights">
      <h3 class="card-title"><BulbOutlined /> {{ $t('insight.highlights') }}</h3>
      <a-empty v-if="data && !data.highlights.length" :description="$t('insight.noHighlights')" />
      <ul v-else class="highlights">
        <li v-for="(h, i) in data?.highlights ?? []" :key="i">{{ h }}</li>
      </ul>
    </section>
  </div>
</template>

<style scoped lang="less">
.toolbar {
  display: flex;
  align-items: center;
  gap: var(--space-3);
  margin-bottom: var(--space-4);
  flex-wrap: wrap;
}
.agent-strip {
  display: grid;
  grid-template-columns: auto repeat(3, minmax(0, 1fr));
  align-items: center;
  gap: var(--space-4);
  margin-bottom: var(--space-4);
}
@media (max-width: 720px) {
  .agent-strip {
    grid-template-columns: 1fr;
  }
}
.cards {
  display: grid;
  grid-template-columns: repeat(6, minmax(0, 1fr));
  gap: var(--space-4);
  margin-bottom: var(--space-4);
}
@media (max-width: 1400px) {
  .cards {
    grid-template-columns: repeat(3, minmax(0, 1fr));
  }
}
@media (max-width: 720px) {
  .cards {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}
.card + .card {
  margin-top: var(--space-4);
}
.highlights {
  margin: 0;
  padding-left: 1.2em;
  line-height: 2;
}
</style>
