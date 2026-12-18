<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { message } from 'ant-design-vue'
import { PlusCircleOutlined } from '@ant-design/icons-vue'
import { useI18n } from 'vue-i18n'
import type { EChartsOption } from 'echarts'
import { analysisApi } from '@/api/analysis'
import { knowledgeApi } from '@/api/knowledge'
import type { DeptOverview, DeptStatRow, HeatmapData, HotWord, RankItem, SeriesTrend, TopQuestion } from '@/types/models'
import StatCard from '@/components/StatCard.vue'
import BaseChart from '@/components/BaseChart.vue'
import TagCloud from '@/components/TagCloud.vue'
import { useAnalysisQuery } from './useAnalysisQuery'
import { downloadText, fmtCompact, fmtNumber, fmtPercent, toCsv } from '@/utils/format'
import { usePermission } from '@/composables/usePermission'
import { isCanceled } from '@/utils/request'
import { useAppStore } from '@/stores/app'

defineOptions({ name: 'AnalysisDept' })
const { t } = useI18n()
const route = useRoute()
const router = useRouter()
const { has } = usePermission()
const query = useAnalysisQuery()
const app = useAppStore()

const overview = ref<DeptOverview | null>(null)
const trend = ref<SeriesTrend | null>(null)
const ranking = ref<RankItem[]>([])
const heatmap = ref<HeatmapData | null>(null)
const topQs = ref<TopQuestion[]>([])
const words = ref<HotWord[]>([])
const unanswered = ref<TopQuestion[]>([])
const rows = ref<DeptStatRow[]>([])
const loading = ref(false)
const selectedDepts = ref<string[]>([])
const focusDept = ref<string | null>(null)

async function load() {
  loading.value = true
  overview.value = null
  const q = query.value
  try {
    const [o, tr, rk, hm, tq, hw, un, tb] = await Promise.all([
      analysisApi.deptOverview(q),
      analysisApi.deptTrend(q),
      analysisApi.deptRanking(q),
      analysisApi.deptHeatmap(q),
      analysisApi.topQuestions(q),
      analysisApi.hotWords(q),
      analysisApi.unanswered(q),
      analysisApi.deptTable(q),
    ])
    overview.value = o
    trend.value = tr
    ranking.value = rk
    heatmap.value = hm
    topQs.value = tq
    words.value = hw
    unanswered.value = un
    rows.value = tb
    // 默认对比前 5 个部门
    selectedDepts.value = rk.slice(0, 5).map((r) => r.id)
  } catch (e) {
    if (!isCanceled(e)) throw e
  } finally {
    loading.value = false
  }
}
watch(query, load, { immediate: true, deep: true })

const deptOptions = computed(() => (trend.value?.series ?? []).map((s) => ({ label: s.name, value: s.id })))
function onSelectDepts(value: unknown) {
  const v = value as string[]
  if (v.length > 5) {
    message.warning(t('analysis.dept.max5'))
    return
  }
  selectedDepts.value = v
}
const trendOption = computed<EChartsOption | null>(() => {
  if (!trend.value) return null
  const series = trend.value.series.filter((s) => selectedDepts.value.includes(s.id))
  return {
    tooltip: { trigger: 'axis' },
    legend: { data: series.map((s) => s.name) },
    xAxis: { type: 'category', data: trend.value.dates.map((d) => d.slice(5)), boundaryGap: false },
    yAxis: { type: 'value', minInterval: 1 },
    series: series.map((s) => ({ name: s.name, type: 'line', smooth: true, showSymbol: false, data: s.data })),
  }
})

const rankOption = computed<EChartsOption>(() => {
  const list = [...ranking.value].reverse()
  return {
    tooltip: { trigger: 'axis', axisPointer: { type: 'shadow' } },
    grid: { left: 8, right: 40, top: 8, bottom: 8, containLabel: true },
    xAxis: { type: 'value', minInterval: 1 },
    yAxis: { type: 'category', data: list.map((r) => r.name) },
    series: [
      {
        type: 'bar',
        data: list.map((r) => ({ value: r.value, itemStyle: { opacity: !focusDept.value || focusDept.value === r.id ? 1 : 0.35 } })),
        barWidth: 14,
        itemStyle: { borderRadius: [0, 4, 4, 0] },
        label: { show: true, position: 'right' },
      },
    ],
  }
})
function onRankClick(p: any) {
  const item = [...ranking.value].reverse()[p.dataIndex]
  if (!item) return
  focusDept.value = focusDept.value === item.id ? null : item.id
}

const heatOption = computed<EChartsOption | null>(() => {
  const h = heatmap.value
  if (!h) return null
  const max = Math.max(1, ...h.data.map((d) => d[2]))
  return {
    tooltip: { position: 'top', formatter: (p: any) => `${h.y[p.value[1]]} · ${h.x[p.value[0]]}<br/>${p.value[2]}` },
    grid: { left: 8, right: 8, top: 8, bottom: 48, containLabel: true },
    xAxis: { type: 'category', data: h.x, splitArea: { show: true } },
    yAxis: { type: 'category', data: h.y, splitArea: { show: true } },
    visualMap: { min: 0, max, calculable: true, orient: 'horizontal', left: 'center', bottom: 0, itemHeight: 120, inRange: { color: app.isDark ? ['#1c2733', '#3aa0ff'] : ['#e6f3ff', '#0089ff'] }, textStyle: { color: app.isDark ? '#a9adb3' : '#5f6368' } },
    series: [{ type: 'heatmap', data: h.data, label: { show: true, fontSize: 11 }, emphasis: { itemStyle: { shadowBlur: 6 } } }],
  }
})

const tableRows = computed(() => rows.value.filter((r) => !focusDept.value || r.deptId === focusDept.value))
const columns = computed(() => [
  { title: t('analysis.col.dept'), dataIndex: 'deptName', key: 'deptName', fixed: 'left' as const },
  { title: t('analysis.col.members'), dataIndex: 'members', key: 'members', align: 'right' as const, sorter: (a: DeptStatRow, b: DeptStatRow) => a.members - b.members },
  { title: t('analysis.col.active'), dataIndex: 'activeMembers', key: 'activeMembers', align: 'right' as const, sorter: (a: DeptStatRow, b: DeptStatRow) => a.activeMembers - b.activeMembers },
  { title: t('analysis.col.sessions'), dataIndex: 'sessions', key: 'sessions', align: 'right' as const, sorter: (a: DeptStatRow, b: DeptStatRow) => a.sessions - b.sessions, defaultSortOrder: 'descend' as const },
  { title: t('analysis.col.hitRate'), dataIndex: 'hitRate', key: 'hitRate', align: 'right' as const, sorter: (a: DeptStatRow, b: DeptStatRow) => a.hitRate - b.hitRate },
  { title: t('analysis.col.satisfaction'), dataIndex: 'satisfaction', key: 'satisfaction', align: 'right' as const, sorter: (a: DeptStatRow, b: DeptStatRow) => a.satisfaction - b.satisfaction },
  { title: t('analysis.col.tokens'), dataIndex: 'tokens', key: 'tokens', align: 'right' as const, sorter: (a: DeptStatRow, b: DeptStatRow) => a.tokens - b.tokens },
  { title: t('common.actions'), key: 'actions', width: 110 },
])
function drill(row: DeptStatRow) {
  router.push({ name: 'analysis-user-detail', query: { ...route.query, deptIds: row.deptId } })
}
function exportTable() {
  const csv = toCsv(
    rows.value.map((r) => ({ ...r, hitRate: fmtPercent(r.hitRate), satisfaction: fmtPercent(r.satisfaction) })) as any,
    columns.value.filter((c) => c.dataIndex).map((c) => ({ key: c.dataIndex as string, title: c.title })),
  )
  downloadText(`dept-analysis-${Date.now()}.csv`, csv)
}

async function addPending(q: string) {
  await knowledgeApi.addPending(q, 'analysis')
  message.success(t('chat.detail.pendingAdded'))
}
function searchWord(w: string) {
  if (has('chat:view')) router.push({ name: 'analysis-records', query: { keyword: w, start: route.query.start as string, end: route.query.end as string } })
}
</script>

<template>
  <div data-test="analysis-dept">
    <div class="grid grid-5">
      <StatCard :title="$t('analysis.dept.activeDepts')" :value="overview?.activeDepts.value" :mom="overview?.activeDepts.mom" :loading="loading" />
      <StatCard :title="$t('analysis.dept.sessions')" :value="overview?.sessions.value" :mom="overview?.sessions.mom" :loading="loading" />
      <StatCard :title="$t('analysis.dept.qpu')" :value="overview?.questionsPerUser.value" format="decimal" :mom="overview?.questionsPerUser.mom" :loading="loading" />
      <StatCard :title="$t('analysis.dept.hitRate')" :value="overview?.hitRate.value" format="percent" :mom="overview?.hitRate.mom" :hint="$t('analysis.dept.hitRateHint')" :loading="loading" />
      <StatCard :title="$t('analysis.dept.satisfaction')" :value="overview?.satisfaction.value" format="percent" :mom="overview?.satisfaction.mom" :hint="$t('analysis.dept.satisfactionHint')" :loading="loading" />
    </div>

    <section class="card mt-16">
      <h3 class="card-title">
        {{ $t('analysis.dept.trend') }}
        <span class="extra">
          <a-select :value="selectedDepts" mode="multiple" :options="deptOptions" :max-tag-count="3" style="width: 360px" size="small" data-test="trend-depts" @change="onSelectDepts" />
        </span>
      </h3>
      <BaseChart :option="trendOption" :loading="loading" :height="300" export-name="dept-trend" />
    </section>

    <div class="grid grid-2 mt-16">
      <section class="card">
        <h3 class="card-title">
          {{ $t('analysis.dept.ranking') }}
          <span v-if="focusDept" class="extra"><a @click="focusDept = null">{{ $t('analysis.dept.clearFocus') }}</a></span>
        </h3>
        <BaseChart :option="rankOption" :loading="loading" :empty="!loading && !ranking.length" :height="320" export-name="dept-ranking" @click="onRankClick" />
        <p class="text-3 hint">{{ $t('analysis.dept.rankHint') }}</p>
      </section>
      <section class="card">
        <h3 class="card-title">{{ $t('analysis.dept.heatmap') }}</h3>
        <BaseChart :option="heatOption" :loading="loading" :empty="!loading && !heatmap?.y.length" :height="340" export-name="dept-heatmap" />
      </section>
    </div>

    <div class="grid grid-3 mt-16">
      <section class="card">
        <h3 class="card-title">{{ $t('analysis.dept.topQuestions') }}</h3>
        <a-skeleton v-if="loading" active />
        <ol v-else class="qlist">
          <li v-for="(q, i) in topQs" :key="q.question">
            <span class="idx" :class="{ top: i < 3 }">{{ i + 1 }}</span>
            <span class="qtext ellipsis" :title="q.question">{{ q.question }}</span>
            <a-tag v-if="!q.hit" color="warning">{{ $t('chat.detail.miss') }}</a-tag>
            <span class="cnt">{{ fmtNumber(q.count) }}</span>
          </li>
        </ol>
      </section>
      <section class="card">
        <h3 class="card-title">{{ $t('analysis.dept.hotWords') }}</h3>
        <a-skeleton v-if="loading" active />
        <TagCloud v-else :words="words" @select="searchWord" />
      </section>
      <section class="card">
        <h3 class="card-title">{{ $t('analysis.dept.unanswered') }}</h3>
        <a-skeleton v-if="loading" active />
        <a-empty v-else-if="!unanswered.length" />
        <ul v-else class="qlist">
          <li v-for="q in unanswered" :key="q.question" data-test="unanswered-item">
            <span class="qtext ellipsis" :title="q.question">{{ q.question }}</span>
            <span class="cnt">{{ fmtNumber(q.count) }}</span>
            <a-tooltip v-if="has('kb:edit')" :title="$t('chat.detail.addPending')">
              <a-button type="link" size="small" data-test="add-pending" @click="addPending(q.question)"><PlusCircleOutlined /></a-button>
            </a-tooltip>
          </li>
        </ul>
      </section>
    </div>

    <section class="card mt-16">
      <h3 class="card-title">
        {{ $t('analysis.dept.detail') }}
        <span class="extra"><a-button size="small" @click="exportTable">{{ $t('common.export') }}</a-button></span>
      </h3>
      <a-table :data-source="tableRows" :columns="columns" row-key="deptId" :loading="loading" :pagination="false" size="middle" :scroll="{ x: 900 }" data-test="dept-table">
        <template #bodyCell="{ column, record }">
          <template v-if="column.key === 'hitRate' || column.key === 'satisfaction'">{{ fmtPercent(record[column.key]) }}</template>
          <template v-else-if="column.key === 'tokens'">{{ fmtCompact(record.tokens) }}</template>
          <template v-else-if="column.key === 'actions'">
            <a-button type="link" size="small" data-test="drill-user" @click="drill(record as DeptStatRow)">{{ $t('analysis.dept.drill') }}</a-button>
          </template>
        </template>
      </a-table>
    </section>
  </div>
</template>

<style scoped lang="less">
.hint {
  font-size: 12px;
  margin: 4px 0 0;
}
.qlist {
  list-style: none;
  padding: 0;
  margin: 0;
  li {
    display: flex;
    align-items: center;
    gap: var(--space-2);
    padding: 7px 0;
    border-bottom: 1px dashed var(--color-border-light);
    &:last-child {
      border-bottom: 0;
    }
  }
}
.qtext {
  flex: 1;
  min-width: 0;
}
.cnt {
  color: var(--color-text-2);
  font-variant-numeric: tabular-nums;
}
.idx {
  width: 20px;
  height: 20px;
  border-radius: 50%;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  font-size: 12px;
  flex-shrink: 0;
  background: var(--color-bg-hover);
  color: var(--color-text-2);
  &.top {
    background: var(--color-primary);
    color: #fff;
  }
}
</style>
