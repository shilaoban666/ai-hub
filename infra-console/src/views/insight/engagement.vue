<script setup lang="ts">
/** 驾驶舱 → 员工投入度：四象限（活跃度 × 提问质量，组内分位）、需要关注的信号清单（可跟进 / 备注 / 导出）、新人上手曲线。
 *  定位是「辅导与改进知识库的线索」：每条信号附证据与可能原因，不做评价性结论。 */
import { computed, onMounted, ref, watch } from 'vue'
import { useRouter } from 'vue-router'
import { message } from 'ant-design-vue'
import { useI18n } from 'vue-i18n'
import type { EChartsOption } from 'echarts'
import BaseChart from '@/components/BaseChart.vue'
import DeptTreeSelect from '@/components/DeptTreeSelect.vue'
import { insightApi } from '@/api/insight'
import type { InsightSignal, Onboarding, ScatterPoint, SignalCode, SignalPage, SignalStatus } from '@/types/insight'
import { downloadText, fmtDate } from '@/utils/format'

defineOptions({ name: 'InsightEngagement' })
const { t } = useI18n()
const router = useRouter()
const CODES: SignalCode[] = ['silent', 'chitchat', 'repeat', 'slow_onboarding', 'poor_experience', 'high_potential']

const dept = ref<string>()
const points = ref<ScatterPoint[]>([])
const loading = ref(false)
async function loadScatter() {
  loading.value = true
  try {
    points.value = (await insightApi.scatter({ dept: dept.value })).points
  } finally {
    loading.value = false
  }
}

const scatterOption = computed<EChartsOption>(() => {
  const byDept = new Map<string, ScatterPoint[]>()
  for (const p of points.value) byDept.set(p.deptName || '-', [...(byDept.get(p.deptName || '-') ?? []), p])
  const quadrant = (x: number, y: number) => t(`insight.quadrant.${x >= 0.5 ? (y >= 0.5 ? 'core' : 'shallow') : y >= 0.5 ? 'precise' : 'attention'}`)
  return {
    tooltip: {
      formatter: (p: any) => {
        const d = p.data.raw as ScatterPoint
        return `${d.name}（${d.deptName}）<br/>${t('insight.engage.index')} ${d.index}<br/>${t('insight.engage.biz')} ${d.bizQuestions}<br/>${quadrant(d.activity, d.quality)}`
      },
    },
    legend: { type: 'scroll' },
    grid: { left: 8, right: 24, top: 40, bottom: 8, containLabel: true },
    xAxis: { type: 'value', min: 0, max: 1, name: t('insight.engage.activity'), nameLocation: 'middle', nameGap: 24 },
    yAxis: { type: 'value', min: 0, max: 1, name: t('insight.engage.quality') },
    series: [...byDept.entries()].map(([name, list], i) => ({
      name, type: 'scatter',
      symbolSize: (v: number[]) => Math.max(6, Math.min(26, Math.sqrt(v[2] || 1) * 3)),
      data: list.map((p) => ({ value: [p.activity, p.quality, p.bizQuestions], raw: p })),
      // 四象限分界线与标注只画一次
      ...(i === 0 ? {
        markLine: { silent: true, symbol: 'none', lineStyle: { type: 'dashed', opacity: 0.5 }, data: [{ xAxis: 0.5 }, { yAxis: 0.5 }] },
        markArea: {
          silent: true, itemStyle: { opacity: 0.04 },
          label: { color: 'inherit', opacity: 0.6 },
          data: [
            [{ name: t('insight.quadrant.core'), coord: [0.5, 0.5] }, { coord: [1, 1] }],
            [{ name: t('insight.quadrant.precise'), coord: [0, 0.5] }, { coord: [0.5, 1] }],
            [{ name: t('insight.quadrant.shallow'), coord: [0.5, 0] }, { coord: [1, 0.5] }],
            [{ name: t('insight.quadrant.attention'), coord: [0, 0] }, { coord: [0.5, 0.5] }],
          ],
        },
      } : {}),
    })) as any,
  }
})
function openUser(p: any) {
  const id = p?.data?.raw?.userId
  if (id) router.push({ name: 'analysis-user-profile', params: { userId: id } })
}

// ---------- 信号 ----------
const code = ref<SignalCode | ''>('')
const status = ref<SignalStatus | ''>('')
const signals = ref<SignalPage | null>(null)
async function loadSignals() {
  signals.value = await insightApi.signals({ dept: dept.value, signal: code.value || undefined, status: status.value || undefined, pageSize: 200 })
}
async function setStatus(s: InsightSignal, value: SignalStatus, note?: string) {
  const res = await insightApi.updateSignal(s.id, { status: value, note })
  Object.assign(s, res)
  message.success(t('common.saved'))
}
const noting = ref<InsightSignal | null>(null)
const noteText = ref('')
function openNote(s: InsightSignal) {
  noting.value = s
  noteText.value = s.note
}
async function exportSignals() {
  const res = await insightApi.exportCsv('signals')
  downloadText(res.filename, res.content)
}
const columns = computed(() => [
  { title: t('common.name'), key: 'name', width: 150 },
  { title: t('insight.engage.signal'), key: 'code', width: 120 },
  { title: t('insight.engage.evidence'), key: 'evidence' },
  { title: t('insight.engage.advice'), dataIndex: 'advice', key: 'advice', width: 240 },
  { title: t('insight.engage.firstAt'), key: 'firstAt', width: 110 },
  { title: t('common.status'), key: 'status', width: 130 },
  { title: t('common.actions'), key: 'actions', width: 90 },
])
const CODE_COLOR: Record<SignalCode, string> = {
  silent: 'orange', chitchat: 'gold', repeat: 'purple', slow_onboarding: 'cyan', poor_experience: 'red', high_potential: 'green',
}

// ---------- 新人上手曲线 ----------
const onboarding = ref<Onboarding | null>(null)
const onboardingOption = computed<EChartsOption | null>(() => {
  const o = onboarding.value
  if (!o) return null
  const pct = (v: number | null) => (v == null ? null : Math.round(v * 100))
  return {
    tooltip: { trigger: 'axis' },
    legend: {},
    xAxis: { type: 'category', data: o.points.map((n) => t('insight.engage.dayN', { n })) },
    yAxis: { type: 'value', max: 100, axisLabel: { formatter: '{value}%' } },
    series: [
      { name: 'P25', type: 'line', data: o.band.p25.map(pct), lineStyle: { opacity: 0 }, stack: 'band', symbol: 'none' },
      { name: 'P25 ~ P75', type: 'line', data: o.band.p75.map((v, i) => (v == null || o.band.p25[i] == null ? null : pct(v - (o.band.p25[i] ?? 0)))),
        lineStyle: { opacity: 0 }, areaStyle: { opacity: 0.15 }, stack: 'band', symbol: 'none' },
      ...o.users.map((u) => ({ name: u.name, type: 'line' as const, smooth: true, data: u.curve.map(pct) })),
    ],
  }
})

async function loadAll() {
  await Promise.all([loadScatter(), loadSignals()])
}
watch(dept, loadAll)
watch([code, status], loadSignals)
onMounted(async () => {
  await loadAll()
  onboarding.value = await insightApi.onboarding().catch(() => null)
})
</script>

<template>
  <div class="insight-engagement" data-test="insight-engagement">
    <div class="toolbar">
      <DeptTreeSelect v-model="dept" :multiple="false" style="width: 240px" />
      <span class="text-3 small">{{ $t('insight.engage.hint') }}</span>
    </div>
    <section class="card">
      <h3 class="card-title">{{ $t('insight.engage.scatter') }}</h3>
      <BaseChart :option="scatterOption" :height="420" :loading="loading" :empty="!loading && !points.length" export-name="insight-scatter" @click="openUser" />
    </section>
    <section class="card" data-test="insight-signals">
      <div class="head">
        <h3 class="card-title">{{ $t('insight.engage.signals') }}</h3>
        <span class="spacer" />
        <a-select v-model:value="code" size="small" style="width: 150px" :options="[{ value: '', label: $t('common.all') }, ...CODES.map((c) => ({ value: c, label: `${$t(`insight.signal.${c}`)} ${signals?.counts[c] ?? 0}` }))]" />
        <a-select v-model:value="status" size="small" style="width: 110px" :options="[{ value: '', label: $t('common.all') }, ...(['open', 'following', 'resolved'] as const).map((s) => ({ value: s, label: $t(`insight.signalStatus.${s}`) }))]" />
        <a-button size="small" @click="exportSignals">{{ $t('common.export') }}</a-button>
      </div>
      <p class="text-3 small">{{ $t('insight.engage.signalsHint') }}</p>
      <a-table :columns="columns" :data-source="signals?.list ?? []" row-key="id" size="small" :pagination="{ pageSize: 20 }">
        <template #emptyText><a-empty :description="$t('insight.engage.noSignals')" /></template>
        <template #bodyCell="{ column, record }">
          <template v-if="column.key === 'name'">
            <router-link :to="{ name: 'analysis-user-profile', params: { userId: record.userId } }">{{ record.name }}</router-link>
            <div class="text-3 small">{{ record.deptName }}<template v-if="record.jobFamily"> · {{ record.jobFamily }}</template></div>
          </template>
          <template v-else-if="column.key === 'code'"><a-tag :color="CODE_COLOR[record.code as SignalCode]">{{ $t(`insight.signal.${record.code}`) }}</a-tag></template>
          <template v-else-if="column.key === 'evidence'">
            {{ record.evidence }}
            <a-tag v-if="record.knowledgeGap" color="blue" class="ml">{{ $t('insight.engage.knowledgeGap') }}</a-tag>
            <div v-if="record.note" class="text-3 small">{{ $t('insight.engage.note') }}：{{ record.note }}</div>
          </template>
          <template v-else-if="column.key === 'firstAt'">{{ record.firstAt ? fmtDate(record.firstAt) : $t('insight.engage.new') }}</template>
          <template v-else-if="column.key === 'status'">
            <a-select :value="record.status" size="small" style="width: 110px" data-test="signal-status"
                      :options="(['open', 'following', 'resolved'] as const).map((s) => ({ value: s, label: $t(`insight.signalStatus.${s}`) }))"
                      @change="(v: any) => setStatus(record as InsightSignal, v)" />
          </template>
          <template v-else-if="column.key === 'actions'">
            <a-button type="link" size="small" @click="openNote(record as InsightSignal)">{{ $t('insight.engage.note') }}</a-button>
          </template>
        </template>
      </a-table>
    </section>
    <section class="card">
      <h3 class="card-title">{{ $t('insight.engage.onboarding') }}</h3>
      <p class="text-3 small">{{ $t('insight.engage.onboardingHint', { n: onboarding?.newbies ?? 0 }) }}</p>
      <BaseChart :option="onboardingOption" :height="300" :empty="!!onboarding && !onboarding.newbies" />
    </section>
    <a-modal :open="!!noting" :title="$t('insight.engage.note')" @cancel="noting = null" @ok="noting && setStatus(noting, noting.status, noteText).then(() => (noting = null))">
      <a-textarea v-model:value="noteText" :rows="3" :maxlength="500" show-count />
    </a-modal>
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
.card + .card {
  margin-top: var(--space-4);
}
.head {
  display: flex;
  align-items: center;
  gap: var(--space-2);
  flex-wrap: wrap;
}
.spacer {
  flex: 1;
}
.ml {
  margin-left: 6px;
}
</style>
