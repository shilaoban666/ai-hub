<script setup lang="ts">
/**
 * 长期记忆页的冷层（OSS / 本机目录）部分：存储状态与连接测试、近 30 天归档趋势、存储构成、归档文件管理。
 * 文件管理只列对象键、大小、时间，不读内容；查看 / 恢复某位员工的历史版本仍在员工详情里（需二次验证）。
 */
import { computed, onMounted, ref } from 'vue'
import { message } from 'ant-design-vue'
import { CloudServerOutlined, ReloadOutlined } from '@ant-design/icons-vue'
import { useI18n } from 'vue-i18n'
import type { EChartsOption } from 'echarts'
import { memoryApi } from '@/api/robot'
import type { ArchiveFile, ArchiveFiles, ArchiveStats, MemoryTiers } from '@/types/memorySystem'
import BaseChart from '@/components/BaseChart.vue'
import { usePermission } from '@/composables/usePermission'
import { fmtBytes, fmtDateTime, fmtNumber } from '@/utils/format'

const { t } = useI18n()
const { has } = usePermission()

const KINDS = ['memory', 'chat'] as const
const cold = ref<MemoryTiers['cold'] | null>(null)
const stats = ref<ArchiveStats | null>(null)
async function loadOverview() {
  const [tiers, st] = await Promise.allSettled([memoryApi.tiers(), memoryApi.archiveStats(30)])
  if (tiers.status === 'fulfilled') cold.value = tiers.value.cold
  if (st.status === 'fulfilled') stats.value = st.value
}

// ---- 连接测试 ----
const testing = ref(false)
async function testCold() {
  testing.value = true
  try {
    const r = await memoryApi.coldTest()
    if (r.ok) message.success(t('robot.memory.gov.coldTestOk', { ms: r.latencyMs ?? 0 }))
    else message.error(r.error || t('robot.memory.gov.coldTestFail'))
  } finally {
    testing.value = false
  }
}

// ---- 图表 ----
const trendOption = computed<EChartsOption | null>(() => {
  const d = stats.value?.byDay
  if (!d?.length) return null
  const name = (k: string) => t(`robot.memory.archive.series.${k}`)
  return {
    tooltip: { trigger: 'axis' },
    legend: { data: ['archived', 'chats', 'restored', 'purged'].map(name) },
    xAxis: { type: 'category', data: d.map((p) => p.date.slice(5)) },
    yAxis: { type: 'value', minInterval: 1 },
    series: [
      { name: name('archived'), type: 'bar', stack: 'in', barMaxWidth: 14, data: d.map((p) => p.archived) },
      { name: name('chats'), type: 'bar', stack: 'in', barMaxWidth: 14, data: d.map((p) => p.chats) },
      { name: name('restored'), type: 'line', smooth: true, showSymbol: false, data: d.map((p) => p.restored) },
      { name: name('purged'), type: 'line', smooth: true, showSymbol: false, lineStyle: { type: 'dashed' }, data: d.map((p) => p.purged) },
    ],
  }
})
const sizeOption = computed<EChartsOption | null>(() => {
  const k = stats.value?.byKind
  if (!k || !(k.memory.bytes + k.chat.bytes)) return null
  return {
    tooltip: { trigger: 'item', formatter: (p: any) => `${p.name}：${fmtBytes(p.value)}（${p.percent}%）` },
    legend: { orient: 'vertical', right: 0, top: 'middle' },
    series: [{
      type: 'pie', radius: ['50%', '74%'], center: ['38%', '52%'], label: { show: false },
      data: (['memory', 'chat'] as const).map((kind) => ({ name: t(`robot.memory.archive.kinds.${kind}`), value: k[kind].bytes })),
    }],
  }
})

// ---- 文件管理 ----
const prefix = ref<'' | 'memory/' | 'chat/'>('')
const keyword = ref('')
const files = ref<ArchiveFiles | null>(null)
const filesLoading = ref(false)
const page = ref(1)
const onPage = (p: number) => (page.value = p)
async function loadFiles() {
  filesLoading.value = true
  try {
    files.value = await memoryApi.archiveFiles(prefix.value, 1000)
    page.value = 1
  } catch {
    files.value = { list: [], total: 0, truncated: false }
  } finally {
    filesLoading.value = false
  }
}
/** 按员工 ID / 文件名筛选（在已列出的文件里） */
const shown = computed<ArchiveFile[]>(() => {
  const kw = keyword.value.trim().toLowerCase()
  const list = files.value?.list ?? []
  return kw ? list.filter((f) => f.key.toLowerCase().includes(kw) || f.userId.toLowerCase().includes(kw)) : list
})
const columns = computed(() => [
  { title: t('robot.memory.archive.key'), key: 'key' },
  { title: t('robot.memory.archive.kind'), key: 'kind', width: 90 },
  { title: t('robot.memory.archive.user'), dataIndex: 'userId', key: 'userId', width: 160, ellipsis: true },
  { title: t('robot.memory.archive.size'), key: 'size', width: 100, align: 'right' as const },
  { title: t('robot.memory.archive.modified'), key: 'modified', width: 160 },
])

function refresh() {
  loadOverview()
  loadFiles()
}
onMounted(refresh)
</script>

<template>
  <div class="archive" data-test="memory-archive">
    <section class="card overview">
      <div class="head">
        <h3 class="card-title"><CloudServerOutlined /> {{ $t('robot.memory.archive.title') }}</h3>
        <span class="flex">
          <a-button v-if="has('memory:edit')" size="small" :loading="testing" data-test="memory-cold-test" @click="testCold">{{ $t('robot.memory.gov.coldTest') }}</a-button>
          <a-button size="small" @click="refresh"><ReloadOutlined /></a-button>
        </span>
      </div>
      <a-skeleton v-if="!cold" active :paragraph="{ rows: 2 }" />
      <template v-else>
        <div class="kpis">
          <div class="kpi">
            <span class="text-3 small">{{ $t('common.status') }}</span>
            <a-badge
              :status="cold.backend === 'none' ? 'default' : cold.available ? 'success' : 'error'"
              :text="cold.backend === 'none' ? $t('robot.memory.gov.coldNone') : `${cold.available ? $t('robot.memory.hotOk') : $t('robot.memory.gov.coldDown')} · ${cold.backend}`"
              data-test="memory-cold"
            />
          </div>
          <div class="kpi">
            <span class="text-3 small">{{ $t('robot.memory.archive.objects') }}</span>
            <strong>{{ fmtNumber(cold.objects) }}{{ cold.truncated ? '+' : '' }}</strong>
          </div>
          <div class="kpi">
            <span class="text-3 small">{{ $t('robot.memory.archive.bytes') }}</span>
            <strong>{{ fmtBytes(cold.bytes) }}</strong>
          </div>
          <div v-for="k in KINDS" :key="k" class="kpi">
            <span class="text-3 small">{{ $t(`robot.memory.archive.kinds.${k}`) }}</span>
            <strong>{{ fmtNumber(cold.byKind[k].objects) }}</strong>
            <span class="text-3 small">{{ fmtBytes(cold.byKind[k].bytes) }}</span>
          </div>
        </div>
        <p v-if="cold.location" class="text-3 small mono loc">{{ $t('robot.memory.gov.location') }}：{{ cold.location }}</p>
        <a-typography-text v-if="cold.lastError" type="danger" class="small">{{ cold.lastError }}</a-typography-text>
      </template>
    </section>

    <div class="charts">
      <section class="card">
        <h3 class="card-title">{{ $t('robot.memory.archive.trend') }}</h3>
        <BaseChart :option="trendOption" :loading="!stats" :height="240" export-name="memory-archive-trend" />
      </section>
      <section class="card">
        <h3 class="card-title">{{ $t('robot.memory.archive.composition') }}</h3>
        <BaseChart :option="sizeOption" :loading="!stats" :empty="!!stats && !sizeOption" :height="240" export-name="memory-archive-size" />
      </section>
    </div>

    <section class="card" data-test="memory-archive-files">
      <div class="head">
        <h3 class="card-title">{{ $t('robot.memory.archive.files') }}</h3>
        <span class="flex">
          <a-radio-group v-model:value="prefix" size="small" button-style="solid" @change="loadFiles">
            <a-radio-button value="">{{ $t('common.all') }}</a-radio-button>
            <a-radio-button value="memory/">{{ $t('robot.memory.archive.kinds.memory') }}</a-radio-button>
            <a-radio-button value="chat/">{{ $t('robot.memory.archive.kinds.chat') }}</a-radio-button>
          </a-radio-group>
          <a-input-search v-model:value="keyword" size="small" allow-clear :placeholder="$t('robot.memory.archive.search')" style="width: 220px" />
        </span>
      </div>
      <p class="text-3 small">
        {{ $t('robot.memory.archive.filesHint') }}
        <template v-if="files?.truncated"> {{ $t('robot.memory.archive.truncated') }}</template>
      </p>
      <a-table
        row-key="key"
        size="small"
        :columns="columns"
        :data-source="shown"
        :loading="filesLoading"
        :pagination="{ current: page, pageSize: 20, total: shown.length, showSizeChanger: false, onChange: onPage }"
      >
        <template #bodyCell="{ column, record }">
          <template v-if="column.key === 'key'"><span class="mono small">{{ record.key }}</span></template>
          <template v-else-if="column.key === 'kind'">
            <a-tag :color="record.kind === 'memory' ? 'purple' : 'blue'">{{ $t(`robot.memory.archive.kinds.${record.kind === 'chat' ? 'chat' : 'memory'}`) }}</a-tag>
          </template>
          <template v-else-if="column.key === 'size'">{{ fmtBytes(record.size) }}</template>
          <template v-else-if="column.key === 'modified'">{{ fmtDateTime(record.modified) }}</template>
        </template>
      </a-table>
    </section>
  </div>
</template>

<style scoped lang="less">
.archive {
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
  justify-content: space-between;
  flex-wrap: wrap;
  gap: var(--space-2);
  margin-bottom: var(--space-3);
  .card-title {
    margin: 0;
  }
}
.kpis {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(150px, 1fr));
  gap: var(--space-3);
}
.kpi {
  display: flex;
  flex-direction: column;
  gap: 2px;
  strong {
    font-size: var(--fs-lg, 18px);
    font-variant-numeric: tabular-nums;
  }
}
.loc {
  margin: var(--space-3) 0 0;
}
.charts {
  display: grid;
  grid-template-columns: minmax(0, 3fr) minmax(0, 2fr);
  gap: var(--space-4);
}
@media (max-width: 1100px) {
  .charts {
    grid-template-columns: minmax(0, 1fr);
  }
}
</style>
