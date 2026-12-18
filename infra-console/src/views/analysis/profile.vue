<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { useI18n } from 'vue-i18n'
import dayjs, { type Dayjs } from 'dayjs'
import type { EChartsOption } from 'echarts'
import { ArrowLeftOutlined, BulbOutlined } from '@ant-design/icons-vue'
import PageContainer from '@/components/PageContainer.vue'
import BaseChart from '@/components/BaseChart.vue'
import UserAvatar from '@/components/UserAvatar.vue'
import { analysisApi } from '@/api/analysis'
import type { RadarAxis, UserProfile } from '@/types/models'
import { useAnalysisQuery } from './useAnalysisQuery'
import { defaultRange, rangePresets } from '@/composables/useRangeQuery'
import { usePermission } from '@/composables/usePermission'
import { fmtCompact, fmtDateTime, fmtNumber, fmtPercent } from '@/utils/format'
import { isCanceled } from '@/utils/request'
import { useAppStore } from '@/stores/app'

/** 员工画像：基本信息 + 话题偏好雷达图 + 使用习惯雷达图 + 时段分布 + 常问问题 */
defineOptions({ name: 'AnalysisUserProfile' })
const { t } = useI18n()
const route = useRoute()
const router = useRouter()
const app = useAppStore()
const { has } = usePermission()
const query = useAnalysisQuery()

const userId = computed(() => String(route.params.userId || ''))
const profile = ref<UserProfile | null>(null)
const loading = ref(false)
const failed = ref(false)

async function load() {
  if (!userId.value) return
  loading.value = true
  failed.value = false
  try {
    profile.value = await analysisApi.userProfile(userId.value, { start: query.value.start, end: query.value.end })
  } catch (e) {
    if (!isCanceled(e)) {
      failed.value = true
      profile.value = null
    }
  } finally {
    loading.value = false
  }
}
watch([userId, () => query.value.start, () => query.value.end], load, { immediate: true })

// ---- 时间范围（写回 URL，和分析页共用）----
const range = ref<[Dayjs, Dayjs]>(defaultRange(30))
watch(
  () => [route.query.start, route.query.end],
  ([s, e]) => {
    if (typeof s === 'string' && typeof e === 'string') range.value = [dayjs(s), dayjs(e)]
  },
  { immediate: true },
)
function applyRange() {
  router.replace({ query: { ...route.query, start: range.value[0].format('YYYY-MM-DD'), end: range.value[1].format('YYYY-MM-DD') } })
}
const presets = computed(() => rangePresets())
function back() {
  if (window.history.state?.back) router.back()
  else router.push({ name: 'analysis-user-detail', query: { start: route.query.start, end: route.query.end } })
}

// ---- 雷达图 ----
const colors = computed(() => (app.isDark ? { user: '#3aa0ff', base: '#8a8f98' } : { user: '#0089ff', base: '#b0b6be' }))
function radarOption(axes: RadarAxis[], opts: { max: number; userName: string; baseName: string; fmt: (v: number) => string }): EChartsOption {
  return {
    tooltip: {
      trigger: 'item',
      formatter: (p: any) =>
        `${p.name}<br/>` + axes.map((a, i) => `${a.name}：${opts.fmt(p.value[i])}`).join('<br/>'),
    },
    legend: { bottom: 0, data: [opts.userName, opts.baseName] },
    radar: {
      radius: '62%',
      center: ['50%', '46%'],
      indicator: axes.map((a) => ({ name: a.name, max: opts.max })),
      axisName: { color: app.isDark ? '#c9cdd4' : '#4e5969' },
      splitArea: { areaStyle: { color: app.isDark ? ['#1a1d21', '#202329'] : ['#fafbfc', '#f3f5f8'] } },
    },
    series: [
      {
        type: 'radar',
        data: [
          { name: opts.baseName, value: axes.map((a) => a.baseline), lineStyle: { type: 'dashed', color: colors.value.base }, itemStyle: { color: colors.value.base }, areaStyle: { opacity: 0.08 }, symbol: 'none' },
          { name: opts.userName, value: axes.map((a) => a.user), lineStyle: { width: 2, color: colors.value.user }, itemStyle: { color: colors.value.user }, areaStyle: { opacity: 0.25, color: colors.value.user } },
        ],
      },
    ],
  }
}
const radar = computed(() => profile.value?.radar)
const topicOption = computed<EChartsOption | null>(() => {
  const axes = radar.value?.topics
  if (!axes?.length) return null
  // 取整体最大占比留一点余量，避免集中在一个话题时其余维度看不出差别
  const max = Math.min(1, Math.max(0.2, ...axes.map((a) => Math.max(a.user, a.baseline))) * 1.1)
  return radarOption(axes, { max, userName: profile.value!.user.name, baseName: t('analysis.profile.deptBaseline'), fmt: (v) => fmtPercent(v) })
})
const topicEmpty = computed(() => !!radar.value && radar.value.topics.every((a) => !a.count))
const behaviorOption = computed<EChartsOption | null>(() => {
  const axes = radar.value?.behavior
  if (!axes?.length) return null
  return radarOption(axes, { max: 100, userName: profile.value!.user.name, baseName: t('analysis.profile.median'), fmt: (v) => t('analysis.profile.pct', { n: v }) })
})
const hoursOption = computed<EChartsOption | null>(() => {
  const hours = profile.value?.hours
  if (!hours) return null
  return {
    tooltip: { trigger: 'axis', axisPointer: { type: 'shadow' }, formatter: (p: any) => `${p[0].name}:00 – ${p[0].name}:59<br/>${t('analysis.user.questions')}：${p[0].value}` },
    grid: { left: 8, right: 8, top: 16, bottom: 8, containLabel: true },
    xAxis: { type: 'category', data: hours.map((_, i) => String(i)) },
    yAxis: { type: 'value', minInterval: 1 },
    series: [{ type: 'bar', data: hours, barWidth: '60%', itemStyle: { borderRadius: [3, 3, 0, 0] } }],
  }
})

const meta = computed(() => {
  const u = profile.value?.user
  if (!u) return ''
  return [u.deptPath || u.deptName, u.title, u.jobNo].filter(Boolean).join(' · ')
})
function viewRecords() {
  if (!profile.value) return
  router.push({
    name: 'analysis-records',
    query: { userIds: profile.value.user.id, start: dayjs(query.value.start).format('YYYY-MM-DD'), end: dayjs(query.value.end).format('YYYY-MM-DD') },
  })
}
function openSession(id: string) {
  router.push({ name: 'analysis-records', query: { userIds: profile.value!.user.id, session: id } })
}
</script>

<template>
  <PageContainer :title="$t('analysis.user.profile')">
    <template #title-extra>
      <a-button size="small" data-test="profile-back" @click="back"><ArrowLeftOutlined /> {{ $t('common.back') }}</a-button>
    </template>
    <template #extra>
      <a-range-picker v-model:value="range" :presets="presets" :allow-clear="false" data-test="profile-range" @change="applyRange" />
    </template>

    <div data-test="user-profile">
      <a-result v-if="failed" status="404" :title="$t('analysis.profile.notFound')">
        <template #extra><a-button type="primary" @click="back">{{ $t('common.back') }}</a-button></template>
      </a-result>
      <template v-else>
        <!-- 基本信息 -->
        <section class="card head-card">
          <a-skeleton v-if="!profile" active avatar :paragraph="{ rows: 2 }" />
          <template v-else>
            <div class="head">
              <UserAvatar :name="profile.user.name" :color="profile.user.avatarColor" :size="56" />
              <div class="who">
                <div class="name">{{ profile.user.name }}</div>
                <div class="text-2">{{ meta || '-' }}</div>
                <div class="text-3 small">
                  <span v-if="profile.email">{{ profile.email }}</span>
                  <span v-if="profile.firstSeenAt">{{ $t('analysis.profile.firstSeen') }} {{ fmtDateTime(profile.firstSeenAt) }}</span>
                  <span v-if="profile.lastActiveAt">{{ $t('analysis.profile.lastActive') }} {{ fmtDateTime(profile.lastActiveAt) }}</span>
                </div>
              </div>
              <a-button v-if="has('chat:view')" type="primary" ghost class="go" data-test="view-records" @click="viewRecords">
                {{ $t('analysis.user.viewRecords') }}
              </a-button>
            </div>
            <div class="stats">
              <div><span class="text-3">{{ $t('analysis.user.questions') }}</span><strong>{{ fmtNumber(profile.questions ?? 0) }}</strong></div>
              <div><span class="text-3">{{ $t('analysis.col.sessions') }}</span><strong>{{ fmtNumber(profile.sessions) }}</strong></div>
              <div><span class="text-3">{{ $t('analysis.col.hitRate') }}</span><strong>{{ profile.hitRate != null && profile.sessions ? fmtPercent(profile.hitRate) : '-' }}</strong></div>
              <div><span class="text-3">{{ $t('analysis.col.satisfaction') }}</span><strong>{{ profile.sessions ? fmtPercent(profile.satisfaction) : '-' }}</strong></div>
              <div><span class="text-3">{{ $t('analysis.col.tokens') }}</span><strong>{{ fmtCompact(profile.tokens) }}</strong></div>
            </div>
            <a-alert v-if="radar?.insight" type="info" show-icon class="insight" data-test="profile-insight">
              <template #icon><BulbOutlined /></template>
              <template #message>{{ radar?.insight }}</template>
            </a-alert>
          </template>
        </section>

        <!-- 雷达图 -->
        <div class="grid grid-2 mt-16">
          <section class="card" data-test="radar-topics">
            <h3 class="card-title">
              {{ $t('analysis.profile.topicRadar') }}
              <span class="extra text-3">{{ $t('analysis.profile.topicRadarHint') }}</span>
            </h3>
            <BaseChart :option="topicOption" :loading="loading" :empty="topicEmpty" :height="340" export-name="profile-topics" />
          </section>
          <section class="card" data-test="radar-behavior">
            <h3 class="card-title">
              {{ $t('analysis.profile.behaviorRadar') }}
              <span class="extra text-3">{{ $t('analysis.profile.behaviorRadarHint') }}</span>
            </h3>
            <div v-if="radar?.insufficient && !loading" class="insufficient" data-test="radar-insufficient">
              <a-empty :description="$t('analysis.profile.insufficient', { n: radar?.minQuestions ?? 5, m: profile?.questions ?? 0 })" />
            </div>
            <BaseChart v-else :option="behaviorOption" :loading="loading || !profile" :height="340" export-name="profile-behavior" />
          </section>
        </div>

        <div class="grid grid-2 mt-16">
          <section class="card">
            <h3 class="card-title">{{ $t('analysis.profile.hours') }}</h3>
            <BaseChart :option="hoursOption" :loading="loading" :empty="!!profile && !profile.hours?.some((h) => h)" :height="240" export-name="profile-hours" />
          </section>
          <section class="card">
            <h3 class="card-title">{{ $t('analysis.user.portrait') }}</h3>
            <a-skeleton v-if="!profile" active :paragraph="{ rows: 3 }" />
            <template v-else>
              <p v-if="profile.summary" class="summary" data-test="profile-summary">{{ profile.summary }}</p>
              <p v-else class="text-3">{{ $t('analysis.profile.noSummary') }}</p>
              <div v-if="profile.tags?.length" class="tags">
                <a-tag v-for="tag in profile.tags" :key="tag" color="blue">{{ tag }}</a-tag>
              </div>
              <div v-if="profile.profileUpdatedAt" class="text-3 small">{{ $t('analysis.profile.updatedAt') }} {{ fmtDateTime(profile.profileUpdatedAt) }}</div>
            </template>
          </section>
        </div>

        <div class="grid grid-2 mt-16">
          <section class="card">
            <h3 class="card-title">{{ $t('analysis.user.frequent') }}</h3>
            <a-empty v-if="profile && !profile.frequentQuestions.length" />
            <ul v-else class="plain">
              <li v-for="q in profile?.frequentQuestions ?? []" :key="q.question">
                <span class="ellipsis">{{ q.question }}</span><span class="text-3">× {{ q.count }}</span>
              </li>
            </ul>
          </section>
          <section class="card">
            <h3 class="card-title">{{ $t('analysis.user.recent') }}</h3>
            <a-empty v-if="profile && !profile.recent.length" />
            <ul v-else class="plain">
              <li v-for="s in profile?.recent ?? []" :key="s.id" :class="{ clickable: has('chat:view') }" @click="has('chat:view') && openSession(s.id)">
                <span class="ellipsis">{{ s.firstQuestion }}</span><span class="text-3 nowrap">{{ fmtDateTime(s.startedAt) }}</span>
              </li>
            </ul>
          </section>
        </div>
      </template>
    </div>
  </PageContainer>
</template>

<style scoped lang="less">
.head {
  display: flex;
  align-items: center;
  gap: var(--space-4);
}
.who {
  display: flex;
  flex-direction: column;
  gap: 2px;
}
.name {
  font-size: var(--fs-lg);
  font-weight: 600;
}
.small {
  font-size: 12px;
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-3);
}
.go {
  margin-left: auto;
}
.stats {
  display: grid;
  grid-template-columns: repeat(5, 1fr);
  gap: var(--space-3);
  margin-top: var(--space-4);
  div {
    background: var(--color-bg-sunken);
    border-radius: var(--radius-md);
    padding: var(--space-3);
    display: flex;
    flex-direction: column;
  }
  strong {
    font-size: var(--fs-lg);
  }
}
@media (max-width: 900px) {
  .stats {
    grid-template-columns: repeat(2, 1fr);
  }
}
.insight {
  margin-top: var(--space-4);
}
.insufficient {
  height: 340px;
  display: flex;
  align-items: center;
  justify-content: center;
}
.summary {
  margin: 0 0 var(--space-2);
  line-height: 1.7;
}
.tags {
  margin-bottom: var(--space-2);
}
.plain {
  list-style: none;
  padding: 0;
  margin: 0;
  li {
    display: flex;
    justify-content: space-between;
    gap: var(--space-3);
    padding: 8px 0;
    border-bottom: 1px dashed var(--color-border-light);
  }
  .clickable {
    cursor: pointer;
    &:hover {
      color: var(--color-primary);
    }
  }
}
.ellipsis {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.nowrap {
  white-space: nowrap;
}
</style>
