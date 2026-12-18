<script setup lang="ts">
/** 驾驶舱 → 知识流通：跨部门调用矩阵、知识流向、部门知识输出指数、知识缺口看板（指派 / 标记已补充 / 忽略）。 */
import { computed, ref, watch } from 'vue'
import { message } from 'ant-design-vue'
import { useI18n } from 'vue-i18n'
import type { EChartsOption } from 'echarts'
import BaseChart from '@/components/BaseChart.vue'
import DeptTreeSelect from '@/components/DeptTreeSelect.vue'
import { insightApi } from '@/api/insight'
import type { FlowMatrix, FlowSankey, GapPage, GapStatus, KnowledgeGap } from '@/types/insight'
import { downloadText, fmtDateTime } from '@/utils/format'
import RangeSwitch from './RangeSwitch.vue'
import { useInsightRange } from './useInsightRange'

defineOptions({ name: 'InsightFlow' })
const { t } = useI18n()
const { range } = useInsightRange()
const matrix = ref<FlowMatrix | null>(null)
const sankey = ref<FlowSankey | null>(null)
const loading = ref(false)

async function load() {
  loading.value = true
  try {
    ;[matrix.value, sankey.value] = await Promise.all([insightApi.matrix(range.value), insightApi.sankey(range.value)])
  } finally {
    loading.value = false
  }
}
watch(range, load, { immediate: true })

const heatOption = computed<EChartsOption | null>(() => {
  const m = matrix.value
  if (!m) return null
  const cells = m.rows.flatMap((r, i) => m.cols.map((c, j) => [j, i, m.matrix[i][j]] as [number, number, number | null]))
  const max = Math.max(1, ...cells.map((c) => c[2] ?? 0))
  return {
    tooltip: {
      formatter: (p: any) => {
        const [j, i, v] = p.value as [number, number, number | null]
        return `${m.rows[i].name} → ${m.cols[j].name}<br/>${v == null ? t('insight.flow.hidden', { n: m.minGroup }) : t('insight.flow.cell', { n: v })}`
      },
    },
    grid: { left: 8, right: 16, top: 16, bottom: 56, containLabel: true },
    xAxis: { type: 'category', data: m.cols.map((c) => c.name), name: t('insight.flow.source'), splitArea: { show: true } },
    yAxis: { type: 'category', data: m.rows.map((r) => r.name), name: t('insight.flow.asker'), splitArea: { show: true } },
    visualMap: { min: 0, max, calculable: true, orient: 'horizontal', left: 'center', bottom: 0, itemHeight: 120 },
    series: [{
      type: 'heatmap', label: { show: true, formatter: (p: any) => (p.value[2] == null ? '—' : String(p.value[2])) },
      // 对角线（本部门用本部门知识）淡化：领导关心的是对角线以外
      data: cells.map(([j, i, v]) => ({ value: [j, i, v ?? 0], itemStyle: m.rows[i].id === m.cols[j].id ? { opacity: 0.35 } : undefined })),
    }],
  }
})
const sankeyOption = computed<EChartsOption | null>(() => {
  const s = sankey.value
  if (!s?.links.length) return null
  return {
    tooltip: { trigger: 'item' },
    series: [{ type: 'sankey', data: s.nodes, links: s.links, emphasis: { focus: 'adjacency' }, lineStyle: { color: 'gradient', curveness: 0.5 }, label: { fontSize: 12 } }],
  }
})

// ---------- 知识缺口 ----------
const gapStatus = ref<GapStatus | ''>('open')
const gaps = ref<GapPage | null>(null)
const gapPage = ref(1)
const assigning = ref<KnowledgeGap | null>(null)
const assignDept = ref<string>()
async function loadGaps() {
  gaps.value = await insightApi.gaps({ status: gapStatus.value || 'open,filled,verified,ignored', page: gapPage.value, pageSize: 10 })
}
watch(gapStatus, () => {
  gapPage.value = 1
  loadGaps()
}, { immediate: true })
async function setGap(g: KnowledgeGap, body: { status?: 'open' | 'filled' | 'ignored'; ownerDeptId?: string }) {
  const res = await insightApi.updateGap(g.id, body)
  message.success(res.status === 'verified' ? t('insight.gap.verifiedNow') : t('common.saved'))
  assigning.value = null
  await loadGaps()
}
function openAssign(g: KnowledgeGap) {
  assigning.value = g
  assignDept.value = g.ownerDeptId || undefined
}
const gapColumns = computed(() => [
  { title: t('insight.gap.title'), dataIndex: 'title', key: 'title' },
  { title: t('insight.gap.unresolved'), dataIndex: 'unresolved', key: 'unresolved', width: 90 },
  { title: t('insight.gap.users'), dataIndex: 'users', key: 'users', width: 80 },
  { title: t('insight.gap.depts'), key: 'depts', width: 200 },
  { title: t('insight.gap.owner'), key: 'owner', width: 120 },
  { title: t('common.status'), key: 'status', width: 100 },
  { title: t('insight.gap.lastAt'), key: 'lastAt', width: 160 },
  { title: t('common.actions'), key: 'actions', width: 200 },
])
const STATUS_COLOR: Record<GapStatus, string> = { open: 'red', filled: 'blue', verified: 'green', ignored: 'default' }
async function exportGaps() {
  const res = await insightApi.exportCsv('gaps')
  downloadText(res.filename, res.content)
}
</script>

<template>
  <div class="insight-flow" data-test="insight-flow">
    <div class="toolbar"><RangeSwitch /><span class="text-3 small">{{ $t('insight.flow.hint') }}</span></div>
    <div class="grid">
      <section class="card">
        <h3 class="card-title">{{ $t('insight.flow.matrix') }}</h3>
        <BaseChart :option="heatOption" :height="420" :loading="loading" :empty="!!matrix && !matrix.rows.length" export-name="insight-matrix" />
      </section>
      <section class="card">
        <h3 class="card-title">{{ $t('insight.flow.sankey') }}</h3>
        <BaseChart :option="sankeyOption" :height="420" :loading="loading" :empty="!!sankey && !sankey.links.length" export-name="insight-sankey" />
      </section>
    </div>
    <section class="card">
      <h3 class="card-title">{{ $t('insight.flow.output') }}</h3>
      <a-table :data-source="matrix?.output ?? []" row-key="deptId" size="small" :pagination="false"
               :columns="[{ title: $t('insight.flow.dept'), dataIndex: 'name' }, { title: $t('insight.flow.cites'), dataIndex: 'cites' }, { title: $t('insight.flow.docs'), dataIndex: 'docs' }, { title: $t('insight.flow.index'), dataIndex: 'index' }]" />
    </section>
    <section class="card" data-test="insight-gaps">
      <div class="gap-head">
        <h3 class="card-title">{{ $t('insight.gap.board') }}</h3>
        <span class="text-3 small">{{ $t('insight.gap.hint') }}</span>
        <span class="spacer" />
        <a-radio-group v-model:value="gapStatus" size="small" button-style="solid">
          <a-radio-button value="open">{{ $t('insight.gap.status.open') }} {{ gaps?.counts.open ?? '' }}</a-radio-button>
          <a-radio-button value="filled">{{ $t('insight.gap.status.filled') }}</a-radio-button>
          <a-radio-button value="verified">{{ $t('insight.gap.status.verified') }}</a-radio-button>
          <a-radio-button value="">{{ $t('common.all') }}</a-radio-button>
        </a-radio-group>
        <a-button size="small" @click="exportGaps">{{ $t('common.export') }}</a-button>
      </div>
      <p v-if="gaps?.closeHoursP50 != null" class="text-3 small">{{ $t('insight.gap.closeP50', { h: gaps.closeHoursP50 }) }}</p>
      <a-table
        :columns="gapColumns"
        :data-source="gaps?.list ?? []"
        row-key="id"
        size="small"
        :pagination="{ current: gapPage, pageSize: 10, total: gaps?.total ?? 0, onChange: (p: number) => { gapPage = p; loadGaps() } }"
      >
        <template #emptyText><a-empty :description="$t('insight.gap.empty')" /></template>
        <template #bodyCell="{ column, record }">
          <template v-if="column.key === 'depts'">
            <a-tag v-for="d in record.depts.slice(0, 3)" :key="d.id">{{ d.name }} {{ d.count }}</a-tag>
          </template>
          <template v-else-if="column.key === 'owner'">{{ record.ownerDeptName || '-' }}</template>
          <template v-else-if="column.key === 'status'">
            <a-tag :color="STATUS_COLOR[record.status as GapStatus]">{{ $t(`insight.gap.status.${record.status}`) }}</a-tag>
            <div v-if="record.closeHours != null" class="text-3 small">{{ $t('insight.gap.closeHours', { h: record.closeHours }) }}</div>
          </template>
          <template v-else-if="column.key === 'lastAt'">{{ fmtDateTime(record.lastAt) }}</template>
          <template v-else-if="column.key === 'actions'">
            <a-button type="link" size="small" @click="openAssign(record as KnowledgeGap)">{{ $t('insight.gap.assign') }}</a-button>
            <a-button v-if="record.status === 'open'" type="link" size="small" data-test="gap-filled" @click="setGap(record as KnowledgeGap, { status: 'filled' })">{{ $t('insight.gap.markFilled') }}</a-button>
            <a-button v-if="record.status === 'open'" type="link" size="small" @click="setGap(record as KnowledgeGap, { status: 'ignored' })">{{ $t('insight.gap.ignore') }}</a-button>
            <a-button v-if="record.status === 'ignored' || record.status === 'filled'" type="link" size="small" @click="setGap(record as KnowledgeGap, { status: 'open' })">{{ $t('insight.gap.reopen') }}</a-button>
          </template>
        </template>
      </a-table>
    </section>
    <a-modal :open="!!assigning" :title="$t('insight.gap.assign')" @cancel="assigning = null" @ok="assigning && setGap(assigning, { ownerDeptId: assignDept ?? '' })">
      <p class="text-3">{{ assigning?.title }}</p>
      <DeptTreeSelect v-model="assignDept" :multiple="false" style="width: 100%" />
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
.grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: var(--space-4);
  margin-bottom: var(--space-4);
}
@media (max-width: 1200px) {
  .grid {
    grid-template-columns: 1fr;
  }
}
.card + .card {
  margin-top: var(--space-4);
}
.gap-head {
  display: flex;
  align-items: center;
  gap: var(--space-2);
  flex-wrap: wrap;
}
.spacer {
  flex: 1;
}
</style>
