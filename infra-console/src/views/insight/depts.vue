<script setup lang="ts">
/** 驾驶舱 → 部门对比：部门雷达（活跃、有效解决、跨部门输出、知识覆盖、满意度）+ 可排序的部门排行。人数不足的部门不显示指标。 */
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import type { EChartsOption } from 'echarts'
import BaseChart from '@/components/BaseChart.vue'
import { insightApi } from '@/api/insight'
import type { DeptCompare, DeptCompareRow } from '@/types/insight'
import { downloadText, fmtNumber, fmtPercent } from '@/utils/format'
import RangeSwitch from './RangeSwitch.vue'
import { useInsightRange } from './useInsightRange'

defineOptions({ name: 'InsightDepts' })
const { t } = useI18n()
const { range } = useInsightRange()
const data = ref<DeptCompare | null>(null)
const picked = ref<string[]>([])
const loading = ref(false)
watch(range, async () => {
  loading.value = true
  try {
    data.value = await insightApi.compare(range.value)
    if (!picked.value.length) picked.value = data.value.list.filter((d) => !d.hidden).slice(0, 4).map((d) => d.deptId)
  } finally {
    loading.value = false
  }
}, { immediate: true })

const AXES = ['activeRate', 'effectiveRate', 'crossOut', 'kbCoverage', 'satisfaction'] as const
const radarOption = computed<EChartsOption | null>(() => {
  const rows = (data.value?.list ?? []).filter((d) => picked.value.includes(d.deptId) && d.radar)
  if (!rows.length) return null
  return {
    tooltip: {},
    legend: { bottom: 0, top: 'auto' },
    radar: { indicator: AXES.map((k) => ({ name: t(`insight.dept.${k}`), max: 100 })), radius: '62%' },
    series: [{ type: 'radar', areaStyle: { opacity: 0.12 }, data: rows.map((d) => ({ name: d.name, value: AXES.map((k) => d.radar![k]) })) }],
  }
})
const pct = (v: number | null) => (v == null ? '—' : fmtPercent(v))
const sorter = (k: keyof DeptCompareRow) => (a: DeptCompareRow, b: DeptCompareRow) => Number(a[k] ?? -1) - Number(b[k] ?? -1)
const columns = computed(() => [
  { title: t('insight.flow.dept'), dataIndex: 'name', key: 'name' },
  { title: t('insight.dept.members'), dataIndex: 'members', key: 'members', sorter: sorter('members'), width: 90 },
  ...(['activeRate', 'effectiveRate', 'kbCoverage', 'satisfaction'] as const).map((k) => ({ title: t(`insight.dept.${k}`), key: k, sorter: sorter(k), width: 120 })),
  { title: t('insight.dept.crossOut'), key: 'crossOut', sorter: sorter('crossOut'), width: 120 },
  { title: t('insight.dept.biz'), key: 'bizQuestions', sorter: sorter('bizQuestions'), width: 110 },
])
async function exportDepts() {
  const res = await insightApi.exportCsv('depts')
  downloadText(res.filename, res.content)
}
</script>

<template>
  <div class="insight-depts" data-test="insight-depts">
    <div class="toolbar"><RangeSwitch /><span class="text-3 small">{{ $t('insight.dept.hint', { n: data?.minGroup ?? 5 }) }}</span></div>
    <section class="card">
      <div class="head">
        <h3 class="card-title">{{ $t('insight.dept.radar') }}</h3>
        <a-select v-model:value="picked" mode="multiple" size="small" :max-tag-count="4" style="min-width: 320px"
                  :options="(data?.list ?? []).filter((d) => !d.hidden).map((d) => ({ value: d.deptId, label: d.name }))" />
      </div>
      <BaseChart :option="radarOption" :height="360" :loading="loading" :empty="!loading && !radarOption" export-name="insight-radar" />
    </section>
    <section class="card">
      <div class="head">
        <h3 class="card-title">{{ $t('insight.dept.ranking') }}</h3>
        <a-button size="small" @click="exportDepts">{{ $t('common.export') }}</a-button>
      </div>
      <a-table :columns="columns" :data-source="data?.list ?? []" row-key="deptId" size="small" :pagination="false" :loading="loading">
        <template #bodyCell="{ column, record }">
          <template v-if="column.key === 'name'">
            {{ record.name }} <a-tag v-if="record.hidden" class="ml">{{ $t('insight.dept.hidden') }}</a-tag>
          </template>
          <template v-else-if="['activeRate', 'effectiveRate', 'kbCoverage', 'satisfaction'].includes(String(column.key))">{{ pct(record[column.key as string]) }}</template>
          <template v-else-if="column.key === 'crossOut' || column.key === 'bizQuestions'">{{ record[column.key] == null ? '—' : fmtNumber(record[column.key]) }}</template>
        </template>
      </a-table>
    </section>
  </div>
</template>

<style scoped lang="less">
.toolbar {
  display: flex;
  align-items: center;
  gap: var(--space-3);
  margin-bottom: var(--space-4);
}
.card + .card {
  margin-top: var(--space-4);
}
.head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-2);
  flex-wrap: wrap;
}
.ml {
  margin-left: 6px;
}
</style>
