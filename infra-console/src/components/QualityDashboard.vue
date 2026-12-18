<script setup lang="ts">
/**
 * 线上问答质量（docs/25 §6、docs/27 B1，测评页唯一的质量面板）：一行结论 → 指标卡（样本数 + 环比）→ 30 天趋势 → 按部门 →
 * 知识库覆盖；最差问题与线上抽检在紧接着的 OnlineQualityCard（compact）里。满意度 = 整段对话评价，与原面板同口径。
 * 样本少于 lowSample 的指标显示灰色「样本不足，仅供参考」；幻觉率在抽检没开忠实度评分时显示「未开启」。
 */
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import type { EChartsOption } from 'echarts'
import { evalApi } from '@/api/eval'
import type { BoardMetric, QualityBoard } from '@/types/eval'
import BaseChart from '@/components/BaseChart.vue'

const { t } = useI18n()
const days = ref(7)
const data = ref<QualityBoard | null>(null)
const loading = ref(false)
watch(days, async () => {
  loading.value = true
  try {
    data.value = await evalApi.dashboard(days.value)
  } catch {
    data.value = null
  } finally {
    loading.value = false
  }
}, { immediate: true })

type CardKey = keyof QualityBoard['cards']
const CARDS: { key: CardKey; kind: 'count' | 'pct' | 'ms'; inverse?: boolean }[] = [
  { key: 'questions', kind: 'count' }, { key: 'found', kind: 'pct' }, { key: 'satisfaction', kind: 'pct' },
  { key: 'ratedShare', kind: 'pct' }, { key: 'unresolved', kind: 'count', inverse: true }, { key: 'latency', kind: 'ms', inverse: true },
  { key: 'citeCoverage', kind: 'pct' }, { key: 'hallucination', kind: 'pct', inverse: true },
]
const pct = (v: number | null | undefined, digits = 0) => (v == null ? '-' : `${(v * 100).toFixed(digits)}%`)
function show(m: BoardMetric, kind: string): string {
  if (m.off) return t('evalPage.board.off')
  if (m.value == null) return '-'
  if (kind === 'pct') return pct(m.value, m.value < 0.1 ? 1 : 0)
  if (kind === 'ms') return `${(m.value / 1000).toFixed(1)} s`
  return String(m.value)
}
function delta(m: BoardMetric, kind: string): string {
  if (m.delta == null || m.delta === 0) return ''
  const arrow = m.delta > 0 ? '↑' : '↓'
  if (kind === 'pct') return `${arrow}${Math.abs(m.delta * 100).toFixed(1)} ${t('evalPage.board.pp')}`
  if (kind === 'ms') return `${arrow}${Math.abs(m.delta / 1000).toFixed(1)} s`
  return `${arrow}${Math.abs(m.delta)}`
}
const good = (m: BoardMetric, inverse?: boolean) => (m.delta == null || m.delta === 0 ? '' : (m.delta > 0) !== !!inverse ? 'up' : 'down')

const trendOption = computed<EChartsOption | null>(() => {
  const rows = data.value?.trend ?? []
  if (!rows.length) return null
  return {
    tooltip: { trigger: 'axis' }, legend: { top: 0 }, grid: { left: 40, right: 48, top: 32, bottom: 28 },
    xAxis: { type: 'category', data: rows.map((r) => r.day.slice(5)) },
    yAxis: [{ type: 'value', minInterval: 1 }, { type: 'value', min: 0, max: 100, axisLabel: { formatter: '{value}%' }, splitLine: { show: false } }],
    series: [
      { name: t('evalPage.board.questions'), type: 'bar', barMaxWidth: 14, data: rows.map((r) => r.questions) },
      { name: t('evalPage.board.found'), type: 'line', smooth: true, yAxisIndex: 1, connectNulls: true,
        data: rows.map((r) => (r.found == null ? null : Math.round(r.found * 1000) / 10)) },
    ],
  }
})

const deptColumns = computed(() => [
  { title: t('evalPage.board.dept'), dataIndex: 'dept', key: 'dept' },
  { title: t('evalPage.board.questions'), dataIndex: 'questions', key: 'q', width: 80 },
  { title: t('evalPage.board.found'), key: 'found', width: 100 },
  { title: t('evalPage.board.thumbRate'), key: 'sat', width: 110 },
])
const coverageColumns = computed(() => [
  { title: t('evalPage.board.kb'), dataIndex: 'name', key: 'name' },
  { title: t('evalPage.board.docs'), dataIndex: 'docs', key: 'docs', width: 80 },
  { title: t('evalPage.board.cites'), dataIndex: 'cites', key: 'cites', width: 90 },
  { title: t('evalPage.board.uncited'), dataIndex: 'uncited', key: 'uncited', width: 110 },
])
</script>

<template>
  <section class="board" data-test="quality-board">
    <div class="card head-card">
      <div class="head">
        <strong>{{ $t('evalPage.board.title') }}</strong>
        <a-segmented v-model:value="days" :options="[{ label: $t('evalPage.board.days', { n: 7 }), value: 7 }, { label: $t('evalPage.board.days', { n: 30 }), value: 30 }]" size="small" data-test="board-days" />
      </div>
      <a-skeleton v-if="loading && !data" active :paragraph="{ rows: 1 }" />
      <p v-else-if="data" class="headline" data-test="board-headline">{{ data.headline }}</p>
      <a-empty v-else :description="$t('evalPage.board.empty')" />
      <div v-if="data" class="cards" data-test="board-cards">
        <div v-for="c in CARDS" :key="c.key" class="metric" :class="{ low: data.cards[c.key].low || data.cards[c.key].off }" :data-test="`board-card-${c.key}`">
          <div class="label text-2">
            {{ $t(`evalPage.board.card.${c.key}`) }}
            <a-tooltip :title="$t(`evalPage.board.hint.${c.key}`)"><span class="dotted">?</span></a-tooltip>
          </div>
          <div class="big">{{ show(data.cards[c.key], c.kind) }}</div>
          <div v-if="data.cards[c.key].off" class="text-3 small">{{ $t('evalPage.board.offHint') }}</div>
          <template v-else>
            <div class="sub small">
              <span :class="good(data.cards[c.key], c.inverse)">{{ delta(data.cards[c.key], c.kind) }}</span>
              <span class="text-3">{{ $t('evalPage.board.sample', { n: data.cards[c.key].n }) }}</span>
            </div>
            <div v-if="data.cards[c.key].low" class="text-3 small">{{ $t('evalPage.board.low') }}</div>
          </template>
        </div>
      </div>
      <div v-if="data" class="text-3 small thumbs">{{ $t('evalPage.board.thumbs', { up: data.counts.up, down: data.counts.down }) }}</div>
    </div>

    <template v-if="data">
      <div class="card">
        <strong>{{ $t('evalPage.board.trend') }}</strong>
        <BaseChart :option="trendOption" :height="260" :loading="loading" export-name="quality-trend" />
      </div>

      <div class="grid2">
        <div class="card">
          <strong>{{ $t('evalPage.board.depts') }}</strong>
          <a-table :data-source="data.depts" row-key="dept" size="small" :pagination="false" :columns="deptColumns" data-test="board-depts">
            <template #bodyCell="{ column, record }">
              <span v-if="column.key === 'found'" :class="{ 'text-3': record.low }">{{ pct(record.found) }}</span>
              <span v-else-if="column.key === 'sat'" :class="{ 'text-3': record.low }">{{ pct(record.satisfaction) }}</span>
            </template>
          </a-table>
        </div>
        <div class="card">
          <strong>{{ $t('evalPage.board.coverage') }}</strong>
          <a-table :data-source="data.coverage" row-key="kbId" size="small" :pagination="false" :columns="coverageColumns" data-test="board-coverage" />
        </div>
      </div>
    </template>
  </section>
</template>

<style scoped lang="less">
.board {
  display: flex;
  flex-direction: column;
  gap: var(--space-4);
}
.board .card + .card {
  margin-top: 0;
}
.head {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: var(--space-2);
}
.headline {
  margin: var(--space-2) 0 0;
  font-size: 16px;
  line-height: 1.7;
}
.cards {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(140px, 1fr));
  gap: var(--space-3);
  margin-top: var(--space-4);
}
.metric {
  min-width: 0;
  padding: var(--space-3) var(--space-4);
  border: 1px solid var(--color-border);
  border-radius: var(--radius-md);
}
.thumbs {
  margin-top: var(--space-2);
}
.metric .big {
  font-size: 26px;
  font-weight: 600;
  margin: 4px 0;
}
.metric.low .big {
  color: var(--color-text-3);
}
.sub {
  display: flex;
  gap: var(--space-2);
}
.up {
  color: var(--color-success);
}
.down {
  color: var(--color-error);
}
.dotted {
  border-bottom: 1px dotted currentColor;
  cursor: help;
  margin-left: 2px;
}
.grid2 {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(380px, 1fr));
  gap: var(--space-4);
}
.small {
  font-size: 12px;
}
</style>
