<script setup lang="ts">
import { computed, h, onMounted, reactive, ref } from 'vue'
import { message, Modal, Input } from 'ant-design-vue'
import { useI18n } from 'vue-i18n'
import { ApiOutlined, DatabaseOutlined, SearchOutlined } from '@ant-design/icons-vue'
import type { EChartsOption } from 'echarts'
import { vectorApi } from '@/api/vector'
import type { Collection, CollectionDetail, IndexType, MilvusConnection, MilvusOverview, VectorSearchHit, VectorSearchMode, VectorSearchStages, VectorTrend } from '@/types/models'
import StatCard from '@/components/StatCard.vue'
import StatusTag from '@/components/StatusTag.vue'
import UserSelect from '@/components/UserSelect.vue'
import BaseChart from '@/components/BaseChart.vue'
import { usePermission } from '@/composables/usePermission'
import { fmtBytes, fmtCompact, fmtDateTime, fmtNumber } from '@/utils/format'

defineOptions({ name: 'KnowledgeVector' })
const { t } = useI18n()
const { has } = usePermission()
const canEdit = computed(() => has('vector:edit'))

const conn = ref<MilvusConnection | null>(null)
const overview = ref<MilvusOverview | null>(null)
const collections = ref<Collection[]>([])
const trend = ref<VectorTrend | null>(null)
const loading = ref(true)

async function loadCollections() {
  collections.value = await vectorApi.collections()
}
onMounted(async () => {
  try {
    const [c, o, cols, tr] = await Promise.all([vectorApi.connection(), vectorApi.overview(), vectorApi.collections(), vectorApi.trend()])
    conn.value = c
    overview.value = o
    collections.value = cols
    trend.value = tr
  } finally {
    loading.value = false
  }
})

const testing = ref(false)
async function testConn() {
  testing.value = true
  try {
    const r = await vectorApi.testConnection()
    if (conn.value) conn.value.latencyMs = r.latencyMs
    message.success(t('knowledge.vector.connOk', { ms: r.latencyMs }))
  } finally {
    testing.value = false
  }
}
/** 容量未知（0）时只显示已用量，不算百分比 */
const hasCapacity = computed(() => (overview.value?.storageCapacity ?? 0) > 0)
const usage = computed(() => (overview.value && hasCapacity.value ? overview.value.storageUsed / overview.value.storageCapacity : 0))
const used = computed(() => {
  const n = overview.value?.storageUsed ?? 0
  return n >= 1024 ** 3 ? { value: n / 1024 ** 3, unit: 'GB' } : { value: n / 1024 ** 2, unit: 'MB' }
})

const columns = computed(() => [
  { title: 'Collection', key: 'name' },
  { title: t('knowledge.vector.kb'), key: 'kb' },
  { title: t('knowledge.vector.entities'), key: 'entities', align: 'right' as const, sorter: (a: Collection, b: Collection) => a.entities - b.entities },
  { title: t('knowledge.vector.dim'), dataIndex: 'dimension', key: 'dimension', align: 'right' as const, width: 80 },
  { title: t('knowledge.vector.index'), dataIndex: 'indexType', key: 'indexType', width: 100 },
  { title: t('knowledge.vector.metric'), dataIndex: 'metricType', key: 'metricType', width: 90 },
  { title: t('knowledge.vector.load'), key: 'loaded', width: 100 },
  { title: t('common.status'), key: 'status', width: 100 },
  { title: t('common.actions'), key: 'actions', width: 260 },
])

// ---------- 详情 ----------
const detail = ref<CollectionDetail | null>(null)
const detailOpen = ref(false)
async function openDetail(c: Collection) {
  detailOpen.value = true
  detail.value = null
  detail.value = await vectorApi.collection(c.name)
}

// ---------- 操作 ----------
const busy = ref<string>()
async function loadOrRelease(c: Collection) {
  busy.value = c.name
  try {
    const r = c.loaded ? await vectorApi.release(c.name) : await vectorApi.load(c.name)
    Object.assign(c, r)
    message.success(r.loaded ? t('knowledge.vector.loaded') : t('knowledge.vector.released'))
  } finally {
    busy.value = undefined
  }
}
/** 高危操作：输入 Collection 名二次确认 */
function dangerConfirm(c: Collection, action: 'rebuild' | 'clear' | 'release') {
  const input = ref('')
  const indexType = ref<IndexType>(c.indexType)
  Modal.confirm({
    title: t(`knowledge.vector.${action}Title`, { name: c.name }),
    okType: 'danger',
    okText: t('common.confirm'),
    cancelText: t('common.cancel'),
    content: () =>
      h('div', [
        h('p', { style: 'color: var(--color-text-2)' }, t(`knowledge.vector.${action}Desc`)),
        action === 'rebuild'
          ? h(
              'div',
              { style: 'margin-bottom: 8px' },
              (['HNSW', 'IVF_FLAT', 'IVF_SQ8', 'DISKANN'] as IndexType[]).map((it) =>
                h(
                  'label',
                  { style: 'margin-right: 12px; cursor: pointer' },
                  [h('input', { type: 'radio', name: 'idx', checked: indexType.value === it, onChange: () => (indexType.value = it) }), ` ${it}`],
                ),
              ),
            )
          : null,
        h('p', { style: 'margin: 8px 0 4px' }, t('knowledge.vector.typeName')),
        h(Input, { value: input.value, 'onUpdate:value': (v: string) => (input.value = v), placeholder: c.name, 'data-test': 'confirm-name' }),
      ]),
    async onOk() {
      if (input.value !== c.name) {
        message.error(t('knowledge.vector.nameMismatch'))
        return Promise.reject()
      }
      if (action === 'release') {
        await loadOrRelease(c)
        return
      }
      const r = action === 'rebuild' ? await vectorApi.rebuild(c.name, input.value, indexType.value) : await vectorApi.clear(c.name, input.value)
      Object.assign(c, r)
      message.success(t(`knowledge.vector.${action}Ok`))
      setTimeout(loadCollections, 8500)
    },
  })
}

// ---------- 趋势 ----------
const trendOption = computed<EChartsOption | null>(() =>
  trend.value
    ? {
        tooltip: { trigger: 'axis' },
        legend: { data: [t('knowledge.vector.entities'), 'QPS', 'P95 (ms)'] },
        xAxis: { type: 'category', data: trend.value.dates.map((d) => d.slice(5)), boundaryGap: false },
        yAxis: [
          { type: 'value', name: t('knowledge.vector.entities'), axisLabel: { formatter: (v: number) => fmtCompact(v) } },
          { type: 'value', name: 'QPS / ms', splitLine: { show: false } },
        ],
        series: [
          { name: t('knowledge.vector.entities'), type: 'line', smooth: true, showSymbol: false, areaStyle: { opacity: 0.1 }, data: trend.value.entities },
          { name: 'QPS', type: 'bar', yAxisIndex: 1, data: trend.value.qps, barWidth: 6, itemStyle: { borderRadius: [3, 3, 0, 0] } },
          { name: 'P95 (ms)', type: 'line', yAxisIndex: 1, smooth: true, showSymbol: false, data: trend.value.p95, lineStyle: { type: 'dashed' } },
        ],
      }
    : null,
)

// ---------- 检索调试 ----------
const MODES: VectorSearchMode[] = ['pipeline', 'dense', 'bm25', 'hybrid']
const search = reactive({
  mode: 'pipeline' as VectorSearchMode, userId: undefined as string | undefined, collection: undefined as string | undefined,
  text: '', topK: 5, ef: 64, nprobe: 16, loading: false, hits: [] as VectorSearchHit[], took: 0, done: false,
  stages: null as VectorSearchStages | null,
})
const selectedCol = computed(() => collections.value.find((c) => c.name === search.collection))
const isPipeline = computed(() => search.mode === 'pipeline')
async function runSearch() {
  if ((!isPipeline.value && !search.collection) || !search.text.trim()) {
    message.warning(t('knowledge.vector.searchRequired'))
    return
  }
  search.loading = true
  try {
    const params: Record<string, number> = selectedCol.value?.indexType === 'HNSW' ? { ef: search.ef } : { nprobe: search.nprobe }
    const r = await vectorApi.search({
      mode: search.mode, userId: isPipeline.value ? search.userId : undefined,
      collection: search.collection, text: search.text.trim(), topK: search.topK, params,
    })
    search.hits = r.hits
    search.took = r.tookMs
    search.stages = r.stages?.queries ? r.stages : null  // 单路模式返回空对象
    search.done = true
  } finally {
    search.loading = false
  }
}
</script>

<template>
  <div data-test="vector-page">
    <section class="card conn" data-test="milvus-conn">
      <a-skeleton v-if="!conn" active :paragraph="{ rows: 1 }" />
      <template v-else>
        <span class="logo"><DatabaseOutlined /></span>
        <div class="conn-main">
          <div class="flex">
            <strong>Milvus {{ conn.version }}</strong>
            <a-tag>{{ $t(`knowledge.vector.mode.${conn.mode}`) }}</a-tag>
            <a-badge :status="conn.connected ? 'success' : 'error'" :text="conn.connected ? $t('knowledge.vector.connected') : $t('knowledge.vector.disconnected')" />
          </div>
          <div class="text-3 mono small">{{ conn.address }} · {{ $t('knowledge.vector.latency') }} {{ conn.latencyMs }} ms</div>
        </div>
        <a-button :loading="testing" data-test="test-conn" @click="testConn"><ApiOutlined /> {{ $t('knowledge.vector.testConn') }}</a-button>
      </template>
    </section>

    <div class="grid grid-4 mt-16">
      <StatCard :title="$t('knowledge.vector.collections')" :value="overview?.collections" :loading="loading" />
      <StatCard :title="$t('knowledge.vector.totalEntities')" :value="overview?.entities" format="compact" :loading="loading" />
      <StatCard v-if="!overview || hasCapacity" :title="$t('knowledge.vector.storage')" :value="overview ? usage : null" format="percent" :loading="loading">
        <div class="text-3 small">{{ overview ? `${fmtBytes(overview.storageUsed)} / ${fmtBytes(overview.storageCapacity)}` : '' }}</div>
        <a-progress :percent="Math.round(usage * 100)" :show-info="false" size="small" :stroke-color="usage > 0.8 ? 'var(--color-warning)' : undefined" />
      </StatCard>
      <StatCard v-else :title="$t('knowledge.vector.storage')" :value="used.value" format="decimal" :suffix="used.unit" data-test="storage-used">
        <div class="text-3 small">{{ $t('knowledge.vector.capacityUnknown') }}</div>
      </StatCard>
      <StatCard :title="$t('knowledge.vector.embedding')" :value="overview?.dimension" :suffix="$t('knowledge.vector.dimUnit')" :loading="loading">
        <div class="text-3 small mono">{{ overview?.embeddingModel }}</div>
      </StatCard>
    </div>

    <section class="card mt-16">
      <h3 class="card-title">{{ $t('knowledge.vector.collectionList') }}</h3>
      <a-table :data-source="collections" :columns="columns" row-key="name" :loading="loading" :pagination="false" size="middle" :scroll="{ x: 1100 }" data-test="collection-table">
        <template #bodyCell="{ column, record }">
          <template v-if="column.key === 'name'"><a class="mono" @click="openDetail(record as Collection)">{{ record.name }}</a></template>
          <template v-else-if="column.key === 'kb'">{{ record.kbName ?? $t('knowledge.vector.system') }}</template>
          <template v-else-if="column.key === 'entities'">{{ fmtNumber(record.entities) }}</template>
          <template v-else-if="column.key === 'loaded'"><StatusTag :status="record.loaded ? 'loaded' : 'unloaded'" /></template>
          <template v-else-if="column.key === 'status'"><StatusTag :status="record.status" /></template>
          <template v-else-if="column.key === 'actions'">
            <a-space :size="2">
              <a-button size="small" type="link" @click="openDetail(record as Collection)">{{ $t('common.detail') }}</a-button>
              <template v-if="canEdit">
                <a-button v-if="!record.loaded" size="small" type="link" :loading="busy === record.name" data-test="col-load" @click="loadOrRelease(record as Collection)">{{ $t('knowledge.vector.doLoad') }}</a-button>
                <a-button v-else size="small" type="link" data-test="col-release" @click="dangerConfirm(record as Collection, 'release')">{{ $t('knowledge.vector.doRelease') }}</a-button>
                <a-button size="small" type="link" :disabled="record.status === 'indexing'" data-test="col-rebuild" @click="dangerConfirm(record as Collection, 'rebuild')">{{ $t('knowledge.vector.doRebuild') }}</a-button>
                <a-button size="small" type="link" danger data-test="col-clear" @click="dangerConfirm(record as Collection, 'clear')">{{ $t('knowledge.vector.doClear') }}</a-button>
              </template>
            </a-space>
          </template>
        </template>
      </a-table>
    </section>

    <div class="grid grid-2 mt-16">
      <section class="card">
        <h3 class="card-title">{{ $t('knowledge.vector.trend') }}</h3>
        <BaseChart :option="trendOption" :loading="loading" :height="320" export-name="milvus-trend" />
      </section>
      <section class="card">
        <h3 class="card-title">{{ $t('knowledge.vector.debug') }}</h3>
        <div class="search-form">
          <div class="flex">
            <a-select v-model:value="search.mode" style="width: 200px" data-test="search-mode">
              <a-select-option v-for="m in MODES" :key="m" :value="m">{{ $t(`knowledge.vector.searchMode.${m}`) }}</a-select-option>
            </a-select>
            <UserSelect v-if="isPipeline" v-model="search.userId" :multiple="false" :placeholder="$t('knowledge.vector.asUserPh')" style="flex: 1; min-width: 160px" allow-clear data-test="search-user" />
          </div>
          <p v-if="isPipeline" class="text-3 small hint">{{ $t('knowledge.vector.pipelineHint') }}</p>
          <a-select v-model:value="search.collection" :placeholder="$t(isPipeline ? 'knowledge.vector.pickCollectionOptional' : 'knowledge.vector.pickCollection')" style="width: 100%" allow-clear data-test="search-collection">
            <a-select-option v-for="c in collections" :key="c.name" :value="c.name" :disabled="!c.loaded">
              <span class="mono">{{ c.name }}</span>
              <span v-if="!c.loaded" class="text-3"> ({{ $t('status.unloaded') }})</span>
            </a-select-option>
          </a-select>
          <a-textarea v-model:value="search.text" :rows="2" :placeholder="$t('knowledge.vector.textPh')" data-test="search-text" />
          <div class="flex">
            <a-input-number v-model:value="search.topK" :min="1" :max="50" addon-before="TopK" style="width: 140px" />
            <template v-if="!isPipeline">
              <a-input-number v-if="selectedCol?.indexType === 'HNSW'" v-model:value="search.ef" :min="8" :max="512" addon-before="ef" style="width: 140px" />
              <a-input-number v-else v-model:value="search.nprobe" :min="1" :max="1024" addon-before="nprobe" style="width: 160px" />
            </template>
            <a-button type="primary" :loading="search.loading" data-test="search-run" @click="runSearch"><SearchOutlined /> {{ $t('knowledge.vector.search') }}</a-button>
          </div>
        </div>
        <p v-if="search.done" class="text-3 small">{{ $t('knowledge.vector.took', { n: search.hits.length, ms: search.took }) }}</p>
        <div v-if="search.stages" class="stages small" data-test="search-stages">
          <div v-if="search.stages.asUser">{{ $t('knowledge.vector.asUser', { name: search.stages.asUser }) }}</div>
          <div>{{ $t('knowledge.vector.queries') }}：<a-tag v-for="q in search.stages.queries" :key="q">{{ q }}</a-tag></div>
          <div>
            {{ $t('knowledge.vector.candidates', { n: search.stages.candidates }) }} · {{ $t('knowledge.vector.rerank') }} <span class="mono">{{ search.stages.rerank || '-' }}</span>
            <span v-for="(ms, k) in search.stages.timings" :key="k" class="mono param">{{ k }} {{ Math.round(ms) }}ms</span>
          </div>
        </div>
        <div class="hits">
          <div v-for="h in search.hits" :key="h.id" class="hit" data-test="vector-hit">
            <div class="flex-between">
              <span class="ellipsis">{{ h.docName }}</span>
              <span>
                <a-tag v-if="h.page" data-test="hit-page">{{ $t('knowledge.vector.page', { n: h.page }) }}</a-tag>
                <a-tag color="blue" class="mono">{{ h.score.toFixed(4) }}</a-tag>
              </span>
            </div>
            <div class="hit-text">{{ h.chunk }}</div>
          </div>
        </div>
      </section>
    </div>

    <a-drawer v-model:open="detailOpen" :width="640" :title="detail?.name ?? 'Collection'">
    <div data-test="collection-drawer" class="drawer-body">
      <a-skeleton v-if="!detail" active :paragraph="{ rows: 10 }" />
      <template v-else>
        <a-descriptions :column="2" size="small" bordered>
          <a-descriptions-item :label="$t('knowledge.vector.kb')">{{ detail.kbName ?? $t('knowledge.vector.system') }}</a-descriptions-item>
          <a-descriptions-item :label="$t('knowledge.vector.entities')">{{ fmtNumber(detail.entities) }}</a-descriptions-item>
          <a-descriptions-item :label="$t('knowledge.vector.index')">{{ detail.indexType }}</a-descriptions-item>
          <a-descriptions-item :label="$t('knowledge.vector.metric')">{{ detail.metricType }}</a-descriptions-item>
          <a-descriptions-item label="Segments">{{ detail.segments }}</a-descriptions-item>
          <a-descriptions-item :label="$t('common.createdAt')">{{ fmtDateTime(detail.createdAt) }}</a-descriptions-item>
          <a-descriptions-item :label="$t('knowledge.vector.indexParams')" :span="2">
            <span v-for="(v, k) in detail.indexParams" :key="k" class="mono param">{{ k }}={{ v }}</span>
          </a-descriptions-item>
        </a-descriptions>
        <h4 class="sub">Schema</h4>
        <a-table :data-source="detail.fields" row-key="name" :pagination="false" size="small">
          <a-table-column key="name" :title="$t('knowledge.vector.field')">
            <template #default="{ record }"><span class="mono">{{ record.name }}</span> <a-tag v-if="record.primary" color="gold">PK</a-tag></template>
          </a-table-column>
          <a-table-column key="type" :title="$t('knowledge.vector.type')">
            <template #default="{ record }"><span class="mono">{{ record.type }}{{ record.dim ? `(${record.dim})` : '' }}</span></template>
          </a-table-column>
          <a-table-column key="desc" :title="$t('common.description')" data-index="description" />
        </a-table>
        <h4 class="sub">Partitions</h4>
        <a-table :data-source="detail.partitions" row-key="name" :pagination="false" size="small">
          <a-table-column key="name" title="Partition">
            <template #default="{ record }"><span class="mono">{{ record.name }}</span></template>
          </a-table-column>
          <a-table-column key="entities" :title="$t('knowledge.vector.entities')" align="right">
            <template #default="{ record }">{{ fmtNumber(record.entities) }}</template>
          </a-table-column>
        </a-table>
      </template>
    </div>
  </a-drawer>
  </div>
</template>

<style scoped lang="less">
.conn {
  display: flex;
  align-items: center;
  gap: var(--space-4);
  padding: var(--space-4) var(--space-6);
}
.logo {
  width: 44px;
  height: 44px;
  border-radius: 12px;
  background: linear-gradient(135deg, #00a1ea, #4fd1c5);
  color: #fff;
  font-size: 22px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
}
.conn-main {
  flex: 1;
}
.small {
  font-size: 12px;
}
.search-form {
  display: flex;
  flex-direction: column;
  gap: var(--space-2);
  margin-bottom: var(--space-2);
}
.hint {
  margin: 0;
}
.stages {
  display: flex;
  flex-direction: column;
  gap: 4px;
  margin-bottom: var(--space-2);
  color: var(--color-text-2);
}
.hits {
  display: flex;
  flex-direction: column;
  gap: var(--space-2);
  max-height: 260px;
  overflow: auto;
}
.hit {
  border: 1px solid var(--color-border);
  border-radius: var(--radius-md);
  padding: 8px 12px;
}
.hit-text {
  white-space: pre-wrap;
  font-size: 12px;
  color: var(--color-text-2);
  max-height: 60px;
  overflow: hidden;
}
.sub {
  margin: var(--space-4) 0 var(--space-2);
  font-weight: 600;
}
.param {
  margin-right: 12px;
}
</style>
