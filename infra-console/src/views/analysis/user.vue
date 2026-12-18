<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { useI18n } from 'vue-i18n'
import type { EChartsOption } from 'echarts'
import { analysisApi } from '@/api/analysis'
import type { HeatmapData, SeriesTrend, TopicShare, TopUser, UserOverview } from '@/types/models'
import StatCard from '@/components/StatCard.vue'
import BaseChart from '@/components/BaseChart.vue'
import { useAnalysisQuery } from './useAnalysisQuery'
import { fmtPercent } from '@/utils/format'
import { isCanceled } from '@/utils/request'
import { useAppStore } from '@/stores/app'

/** 员工总体分析：整体提问与对话统计 */
defineOptions({ name: 'AnalysisUser' })
const { t } = useI18n()
const route = useRoute()
const router = useRouter()
const app = useAppStore()
const query = useAnalysisQuery()

const overview = ref<UserOverview | null>(null)
const trend = ref<SeriesTrend | null>(null)
const topics = ref<TopicShare[] | null>(null)
const top = ref<TopUser[] | null>(null)
const heat = ref<HeatmapData | null>(null)
const dist = ref<{ buckets: string[]; counts: number[] } | null>(null)
const loading = ref(false)

// 兼容旧链接 /analysis/user?userId=xxx（旧版画像抽屉）→ 员工画像页
if (typeof route.query.userId === 'string' && route.query.userId) {
  const { userId, ...rest } = route.query
  router.replace({ name: 'analysis-user-profile', params: { userId: String(userId) }, query: rest })
}

async function load() {
  loading.value = true
  overview.value = null
  try {
    const q = query.value
    const [o, tr, tp, tu, hm, ds] = await Promise.all([
      analysisApi.userOverview(q),
      analysisApi.userTrend(q),
      analysisApi.userTopics(q),
      analysisApi.userTop({ ...q, limit: 10 }),
      analysisApi.userHeatmap(q),
      analysisApi.userDistribution(q),
    ])
    overview.value = o
    trend.value = tr
    topics.value = tp
    top.value = tu
    heat.value = hm
    dist.value = ds
  } catch (e) {
    if (!isCanceled(e)) throw e
  } finally {
    loading.value = false
  }
}
watch(query, load, { immediate: true, deep: true })

const series = (id: string) => trend.value?.series.find((s) => s.id === id)?.data ?? []
const trendOption = computed<EChartsOption | null>(() =>
  trend.value
    ? {
        tooltip: { trigger: 'axis' },
        legend: { top: 0 },
        grid: { left: 8, right: 8, top: 36, bottom: 8, containLabel: true },
        xAxis: { type: 'category', data: trend.value.dates.map((d) => d.slice(5)), boundaryGap: false },
        yAxis: [
          { type: 'value', minInterval: 1, name: t('analysis.user.people') },
          { type: 'value', minInterval: 1, name: t('analysis.user.questionsUnit'), splitLine: { show: false } },
        ],
        series: [
          { name: t('analysis.user.activeUsers'), type: 'line', smooth: true, showSymbol: false, areaStyle: { opacity: 0.12 }, data: series('active') },
          { name: t('analysis.user.questions'), type: 'line', smooth: true, showSymbol: false, yAxisIndex: 1, data: series('questions') },
        ],
      }
    : null,
)
const topicEmpty = computed(() => !!topics.value && topics.value.every((x) => !x.value))
const topicOption = computed<EChartsOption | null>(() =>
  topics.value
    ? {
        tooltip: { trigger: 'item', formatter: (p: any) => `${p.name}<br/>${p.value}（${fmtPercent(p.data.ratio)}）` },
        legend: { orient: 'vertical', right: 8, top: 'middle' },
        series: [
          {
            type: 'pie',
            radius: ['45%', '72%'],
            center: ['38%', '50%'],
            itemStyle: { borderRadius: 4, borderColor: app.isDark ? '#141414' : '#fff', borderWidth: 2 },
            label: { formatter: (p: any) => (p.data.ratio >= 0.05 ? fmtPercent(p.data.ratio) : '') },
            data: topics.value.filter((x) => x.value > 0),
          },
        ],
      }
    : null,
)
const topOption = computed<EChartsOption | null>(() => {
  if (!top.value) return null
  const rows = [...top.value].reverse()
  return {
    tooltip: { trigger: 'axis', axisPointer: { type: 'shadow' }, formatter: (p: any) => `${p[0].name}（${rows[p[0].dataIndex].deptName || '-'}）<br/>${t('analysis.user.questions')}：${p[0].value}` },
    grid: { left: 8, right: 32, top: 8, bottom: 8, containLabel: true },
    xAxis: { type: 'value', minInterval: 1 },
    yAxis: { type: 'category', data: rows.map((r) => r.userName) },
    series: [{ type: 'bar', data: rows.map((r) => r.questions), barWidth: '55%', itemStyle: { borderRadius: [0, 4, 4, 0] }, label: { show: true, position: 'right' } }],
  }
})
function onTopClick(p: any) {
  const rows = [...(top.value ?? [])].reverse()
  const row = rows[p?.dataIndex]
  if (row) openProfile(row.userId)
}
function openProfile(userId: string) {
  router.push({ name: 'analysis-user-profile', params: { userId }, query: { start: route.query.start, end: route.query.end } })
}

const weekdays = computed(() => [1, 2, 3, 4, 5, 6, 7].map((d) => t(`analysis.weekday.${d}`)))
const heatOption = computed<EChartsOption | null>(() => {
  const h = heat.value
  if (!h) return null
  const max = Math.max(1, ...h.data.map((d) => d[2]))
  return {
    tooltip: { formatter: (p: any) => `${weekdays.value[p.value[1]]} ${p.value[0]}:00<br/>${p.value[2]}` },
    grid: { left: 8, right: 8, top: 8, bottom: 48, containLabel: true },
    xAxis: { type: 'category', data: h.x.map((x) => `${x}`), splitArea: { show: true } },
    yAxis: { type: 'category', data: weekdays.value, splitArea: { show: true } },
    visualMap: { min: 0, max, calculable: true, orient: 'horizontal', left: 'center', bottom: 0, itemHeight: 120, inRange: { color: app.isDark ? ['#1c2733', '#3aa0ff'] : ['#f0f7ff', '#0089ff'] }, textStyle: { color: app.isDark ? '#a9adb3' : '#5f6368' } },
    series: [{ type: 'heatmap', data: h.data }],
  }
})
const distOption = computed<EChartsOption | null>(() =>
  dist.value
    ? {
        tooltip: { trigger: 'axis', axisPointer: { type: 'shadow' } },
        xAxis: { type: 'category', data: dist.value.buckets.map((b) => t('analysis.user.bucket', { b })) },
        yAxis: { type: 'value', minInterval: 1, name: t('analysis.user.people') },
        series: [{ type: 'bar', data: dist.value.counts, barWidth: '45%', itemStyle: { borderRadius: [4, 4, 0, 0] }, label: { show: true, position: 'top' } }],
      }
    : null,
)
</script>

<template>
  <div data-test="analysis-user">
    <div class="grid grid-4">
      <StatCard :title="$t('analysis.user.activeUsers')" :value="overview?.activeUsers.value" :mom="overview?.activeUsers.mom" :loading="loading" />
      <StatCard :title="$t('analysis.user.penetration')" :value="overview?.penetration.value" format="percent" :mom="overview?.penetration.mom" :hint="$t('analysis.user.penetrationHint')" :loading="loading" />
      <StatCard :title="$t('analysis.user.questions')" :value="overview?.questions?.value" :mom="overview?.questions?.mom" :loading="loading" />
      <StatCard :title="$t('analysis.user.qpu')" :value="overview?.questionsPerUser?.value" format="decimal" :mom="overview?.questionsPerUser?.mom" :loading="loading" />
      <StatCard :title="$t('analysis.user.spu')" :value="overview?.sessionsPerUser.value" format="decimal" :mom="overview?.sessionsPerUser.mom" :loading="loading" />
      <StatCard :title="$t('analysis.user.newUsers')" :value="overview?.newUsers.value" :mom="overview?.newUsers.mom" :loading="loading" />
      <StatCard :title="$t('analysis.user.kbRatio')" :value="overview?.kbRatio?.value" format="percent" :mom="overview?.kbRatio?.mom" :hint="$t('analysis.user.kbRatioHint')" :loading="loading" />
      <StatCard :title="$t('analysis.dept.satisfaction')" :value="overview?.satisfaction.value" format="percent" :mom="overview?.satisfaction.mom" :hint="$t('analysis.dept.satisfactionHint')" :loading="loading" />
    </div>
    <section class="card mt-16">
      <h3 class="card-title">{{ $t('analysis.user.trend') }}</h3>
      <BaseChart :option="trendOption" :loading="loading" :height="280" export-name="user-trend" />
    </section>
    <div class="grid grid-2 mt-16">
      <section class="card" data-test="topic-dist">
        <h3 class="card-title">
          {{ $t('analysis.user.topicDist') }}
          <span class="extra text-3">{{ $t('analysis.user.topicHint') }}</span>
        </h3>
        <BaseChart :option="topicOption" :loading="loading" :empty="topicEmpty" :height="300" export-name="user-topics" />
      </section>
      <section class="card" data-test="top-users">
        <h3 class="card-title">
          {{ $t('analysis.user.topUsers') }}
          <span class="extra text-3">{{ $t('analysis.user.topHint') }}</span>
        </h3>
        <BaseChart :option="topOption" :loading="loading" :empty="!!top && !top.length" :height="300" export-name="user-top" @click="onTopClick" />
      </section>
    </div>
    <div class="grid grid-2 mt-16">
      <section class="card">
        <h3 class="card-title">{{ $t('analysis.user.heatmap') }}</h3>
        <BaseChart :option="heatOption" :loading="loading" :height="300" export-name="user-heatmap" />
      </section>
      <section class="card">
        <h3 class="card-title">{{ $t('analysis.user.distribution') }}</h3>
        <BaseChart :option="distOption" :loading="loading" :height="300" export-name="user-distribution" />
      </section>
    </div>
  </div>
</template>
