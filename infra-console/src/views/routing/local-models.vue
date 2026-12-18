<script setup lang="ts">
/** 路由管理 → 本地模型管理：K8s GPU 节点上部署的微调 / 开源 / 向量模型；QPS 与耗时、各节点显存分配两张图；启停、扩缩副本、灰度权重。 */
import { computed, onMounted, reactive, ref } from 'vue'
import { message } from 'ant-design-vue'
import { useI18n } from 'vue-i18n'
import type { EChartsOption } from 'echarts'
import { routingApi } from '@/api/routing'
import type { DeployStatus, LocalModel, LocalModelKind } from '@/types/routing'
import BaseChart from '@/components/BaseChart.vue'
import { usePermission } from '@/composables/usePermission'
import { KIND_HEX } from './palette'
import { fmtDateTime } from '@/utils/format'

defineOptions({ name: 'RoutingLocalModels' })
const { t } = useI18n()
const { has } = usePermission()
const canEdit = computed(() => has('routing:edit'))

const KIND_COLOR: Record<LocalModelKind, string> = { finetuned: 'purple', base: 'blue', embedding: 'cyan', rerank: 'geekblue' }
const STATUS_BADGE: Record<DeployStatus, 'success' | 'default' | 'processing'> = { running: 'success', stopped: 'default', deploying: 'processing' }

const rows = ref<LocalModel[]>([])
const loading = ref(false)
const kind = ref<LocalModelKind | ''>('')
async function load() {
  loading.value = true
  try {
    rows.value = await routingApi.localModels()
  } finally {
    loading.value = false
  }
}
onMounted(load)
const shown = computed(() => (kind.value ? rows.value.filter((m) => m.kind === kind.value) : rows.value))
const label = (m: LocalModel) => `${m.name}:${m.version}`

/** 运行中模型的 QPS（柱，按类型配色）与 P95 耗时（点，上方坐标轴），按 QPS 从小到大，最大的在最上面 */
const qpsOption = computed<EChartsOption | null>(() => {
  const list = rows.value.filter((m) => m.status === 'running').sort((a, b) => a.qps - b.qps)
  if (!list.length) return null
  return {
    tooltip: { trigger: 'axis', axisPointer: { type: 'shadow' } },
    legend: { data: ['QPS', 'P95'] },
    grid: { left: 8, right: 24, top: 40, bottom: 8, containLabel: true },
    xAxis: [
      { type: 'value', name: 'QPS', nameGap: 4, splitLine: { show: true } },
      { type: 'value', name: 'ms', nameGap: 4, position: 'top', splitLine: { show: false } },
    ],
    yAxis: { type: 'category', data: list.map(label), axisLabel: { fontSize: 11 } },
    series: [
      { name: 'QPS', type: 'bar', barMaxWidth: 12, data: list.map((m) => ({ value: m.qps, itemStyle: { color: KIND_HEX[m.kind] } })) },
      { name: 'P95', type: 'scatter', xAxisIndex: 1, symbolSize: 8, itemStyle: { color: '#fa8c16' }, data: list.map((m) => m.p95Ms) },
    ],
  }
})

/** 各节点显存分配：每个模型的显存按部署节点平均分摊，停止的模型不占用 */
const memOption = computed<EChartsOption | null>(() => {
  const live = rows.value.filter((m) => m.status !== 'stopped' && m.gpuMemGb > 0)
  const nodes = [...new Set(live.flatMap((m) => m.nodes))].sort()
  if (!nodes.length) return null
  return {
    tooltip: { trigger: 'axis', axisPointer: { type: 'shadow' }, valueFormatter: (v: any) => (v ? `${v} GB` : '-') },
    grid: { left: 8, right: 24, top: 16, bottom: 8, containLabel: true },
    xAxis: { type: 'value', axisLabel: { formatter: '{value} GB' } },
    yAxis: { type: 'category', data: nodes, axisLabel: { fontFamily: 'monospace', fontSize: 11 } },
    series: live.map((m) => ({
      name: label(m), type: 'bar' as const, stack: 'mem', barMaxWidth: 18, itemStyle: { color: KIND_HEX[m.kind], borderColor: 'rgba(255, 255, 255, 0.55)', borderWidth: 1 },
      data: nodes.map((n) => (m.nodes.includes(n) ? Math.round((m.gpuMemGb / m.nodes.length) * 10) / 10 : 0)),
    })),
  }
})

async function update(m: LocalModel, patch: Parameters<typeof routingApi.updateLocal>[1]) {
  const saved = await routingApi.updateLocal(m.id, patch)
  Object.assign(m, saved)
  message.success(t('common.saved'))
}

// 调整副本数与灰度权重
const editing = ref<LocalModel | null>(null)
const form = reactive({ replicas: 1, weight: 100 })
const saving = ref(false)
function edit(m: LocalModel) {
  editing.value = m
  Object.assign(form, { replicas: m.replicas, weight: m.weight })
}
async function save() {
  if (!editing.value) return
  saving.value = true
  try {
    await update(editing.value, { ...form })
    editing.value = null
  } finally {
    saving.value = false
  }
}

const columns = computed(() => [
  { title: t('routing.local.name'), key: 'name' },
  { title: t('routing.local.kind'), key: 'kind', width: 100 },
  { title: t('routing.local.nodes'), key: 'nodes', width: 200 },
  { title: t('routing.local.replicas'), dataIndex: 'replicas', key: 'replicas', width: 80, align: 'right' as const },
  { title: t('routing.local.weight'), key: 'weight', width: 90, align: 'right' as const },
  { title: 'QPS', dataIndex: 'qps', key: 'qps', width: 80, align: 'right' as const },
  { title: 'P95', key: 'p95', width: 90, align: 'right' as const },
  { title: t('routing.local.gpuMem'), key: 'gpuMem', width: 100, align: 'right' as const },
  { title: t('common.status'), key: 'status', width: 100 },
  { title: t('routing.local.updatedAt'), key: 'updatedAt', width: 150 },
  { title: t('common.actions'), key: 'actions', width: 130 },
])
</script>

<template>
  <div class="local-page">
    <div class="charts">
      <section class="card">
        <h3 class="card-title">{{ $t('routing.local.qpsChart') }}</h3>
        <BaseChart :option="qpsOption" :loading="loading && !rows.length" :empty="!loading && !qpsOption" :height="280" export-name="local-models-qps" />
      </section>
      <section class="card">
        <h3 class="card-title">{{ $t('routing.local.memChart') }}</h3>
        <BaseChart :option="memOption" :loading="loading && !rows.length" :empty="!loading && !memOption" :height="280" export-name="local-models-mem" />
      </section>
    </div>
    <section class="card" data-test="routing-local">
      <div class="toolbar">
        <a-radio-group v-model:value="kind" size="small" button-style="solid">
          <a-radio-button value="">{{ $t('common.all') }}</a-radio-button>
          <a-radio-button v-for="k in ['finetuned', 'base', 'embedding', 'rerank']" :key="k" :value="k">{{ $t(`routing.kind.${k}`) }}</a-radio-button>
        </a-radio-group>
        <span class="text-3 small">{{ $t('routing.local.tip') }}</span>
      </div>
      <a-table row-key="id" size="middle" :columns="columns" :data-source="shown" :loading="loading" :pagination="false" :scroll="{ x: 1300 }">
        <template #bodyCell="{ column, record }">
          <template v-if="column.key === 'name'">
            <div class="name-cell">
              <strong class="mono">{{ record.name }}<span class="text-3">:{{ record.version }}</span></strong>
              <span class="text-3 small">{{ record.base }} · {{ record.note }}</span>
            </div>
          </template>
          <template v-else-if="column.key === 'kind'"><a-tag :color="KIND_COLOR[record.kind as LocalModelKind]">{{ $t(`routing.kind.${record.kind}`) }}</a-tag></template>
          <template v-else-if="column.key === 'nodes'"><span class="mono small">{{ record.nodes.join('、') }}</span></template>
          <template v-else-if="column.key === 'weight'">{{ record.weight }}%</template>
          <template v-else-if="column.key === 'p95'">{{ record.p95Ms ? `${record.p95Ms} ms` : '-' }}</template>
          <template v-else-if="column.key === 'gpuMem'">{{ record.gpuMemGb }} GB</template>
          <template v-else-if="column.key === 'status'"><a-badge :status="STATUS_BADGE[record.status as DeployStatus]" :text="$t(`routing.deploy.${record.status}`)" /></template>
          <template v-else-if="column.key === 'updatedAt'">{{ fmtDateTime(record.updatedAt) }}</template>
          <template v-else-if="column.key === 'actions'">
            <template v-if="canEdit && record.status !== 'deploying'">
              <a-button type="link" size="small" data-test="local-edit" @click="edit(record as LocalModel)">{{ $t('routing.local.adjust') }}</a-button>
              <a-popconfirm
                :title="record.status === 'running' ? $t('routing.local.stopConfirm') : $t('routing.local.startConfirm')"
                @confirm="update(record as LocalModel, { status: record.status === 'running' ? 'stopped' : 'running' })"
              >
                <a-button type="link" size="small" :danger="record.status === 'running'">{{ record.status === 'running' ? $t('routing.local.stop') : $t('routing.local.start') }}</a-button>
              </a-popconfirm>
            </template>
          </template>
        </template>
      </a-table>

      <a-modal :open="!!editing" :title="editing ? `${editing.name}:${editing.version}` : ''" :confirm-loading="saving" @ok="save" @cancel="editing = null">
        <a-form layout="vertical">
          <a-form-item :label="$t('routing.local.replicas')" :extra="$t('routing.local.replicasTip')">
            <a-input-number v-model:value="form.replicas" :min="0" :max="16" />
          </a-form-item>
          <a-form-item :label="$t('routing.local.weight')" :extra="$t('routing.local.weightTip')">
            <a-slider v-model:value="form.weight" :min="0" :max="100" :marks="{ 0: '0', 20: '20', 50: '50', 100: '100' }" />
          </a-form-item>
        </a-form>
      </a-modal>
    </section>
  </div>
</template>

<style scoped lang="less">
.local-page {
  display: flex;
  flex-direction: column;
  gap: var(--space-4);
  .card {
    margin: 0;
  }
}
.charts {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: var(--space-4);
}
@media (max-width: 1100px) {
  .charts {
    grid-template-columns: minmax(0, 1fr);
  }
}
.toolbar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: var(--space-2);
  margin-bottom: var(--space-3);
}
.name-cell {
  display: flex;
  flex-direction: column;
}
</style>
