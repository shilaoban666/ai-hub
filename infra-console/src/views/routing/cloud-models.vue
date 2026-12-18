<script setup lang="ts">
/** 路由管理 → 云模型管理：今日 Token 与费用、按路由角色的实时流量两张图；云端模型在路由里的角色（直连 / 溢出 / 兜底）、启停、权重与今日用量。 */
import { computed, onMounted, ref } from 'vue'
import { message } from 'ant-design-vue'
import { useI18n } from 'vue-i18n'
import type { EChartsOption } from 'echarts'
import { routingApi } from '@/api/routing'
import type { CloudModel, CloudRole } from '@/types/routing'
import BaseChart from '@/components/BaseChart.vue'
import { usePermission } from '@/composables/usePermission'
import { ROLE_HEX } from './palette'
import { fmtCompact, fmtMoney, fmtPercent } from '@/utils/format'

defineOptions({ name: 'RoutingCloudModels' })
const { t } = useI18n()
const { has } = usePermission()

const ROLE_COLOR: Record<CloudRole, string> = { direct: 'blue', overflow: 'orange', fallback: 'purple' }

const rows = ref<CloudModel[]>([])
const loading = ref(false)
async function load() {
  loading.value = true
  try {
    rows.value = await routingApi.cloudModels()
  } finally {
    loading.value = false
  }
}
onMounted(load)

/** 今日用量：Token（柱，左轴）与费用（折线，右轴），只列有用量的模型 */
const usageOption = computed<EChartsOption | null>(() => {
  const list = rows.value.filter((m) => m.tokensToday > 0).sort((a, b) => b.tokensToday - a.tokensToday)
  if (!list.length) return null
  const tokens = t('routing.cloud.tokensToday')
  const cost = t('routing.cloud.costToday')
  return {
    tooltip: { trigger: 'axis' },
    legend: { data: [tokens, cost] },
    xAxis: { type: 'category', data: list.map((m) => m.code), axisLabel: { fontSize: 11, interval: 0 } },
    yAxis: [
      { type: 'value', axisLabel: { formatter: (v: number) => fmtCompact(v) } },
      { type: 'value', axisLabel: { formatter: (v: number) => fmtMoney(v) }, splitLine: { show: false } },
    ],
    series: [
      { name: tokens, type: 'bar', barMaxWidth: 28, data: list.map((m) => ({ value: m.tokensToday, itemStyle: { color: ROLE_HEX[m.role] } })) },
      { name: cost, type: 'line', yAxisIndex: 1, symbolSize: 7, itemStyle: { color: '#f5222d' }, data: list.map((m) => m.costToday) },
    ],
  }
})

/** 实时 QPS 按路由角色汇总（只算启用的模型） */
const roleOption = computed<EChartsOption | null>(() => {
  const sum = new Map<CloudRole, number>()
  rows.value.filter((m) => m.enabled).forEach((m) => sum.set(m.role, (sum.get(m.role) ?? 0) + m.qps))
  const data = [...sum].filter(([, v]) => v > 0)
  if (!data.length) return null
  return {
    tooltip: { trigger: 'item', formatter: '{b}：{c} QPS（{d}%）' },
    legend: { orient: 'vertical', right: 0, top: 'middle' },
    series: [{
      type: 'pie', radius: ['48%', '72%'], center: ['38%', '52%'], label: { show: false },
      data: data.map(([role, v]) => ({ name: t(`routing.role.${role}`), value: Math.round(v * 10) / 10, itemStyle: { color: ROLE_HEX[role] } })),
    }],
  }
})

const pending = ref<string>()
async function update(m: CloudModel, patch: Parameters<typeof routingApi.updateCloud>[1]) {
  pending.value = m.id
  try {
    Object.assign(m, await routingApi.updateCloud(m.id, patch))
    message.success(t('common.saved'))
  } finally {
    pending.value = undefined
  }
}

const columns = computed(() => [
  { title: t('routing.cloud.model'), key: 'model' },
  { title: t('routing.cloud.role'), key: 'role', width: 110 },
  { title: t('routing.local.weight'), key: 'weight', width: 200 },
  { title: 'QPS', dataIndex: 'qps', key: 'qps', width: 80, align: 'right' as const },
  { title: 'P95', key: 'p95', width: 90, align: 'right' as const },
  { title: t('routing.cloud.tokensToday'), key: 'tokens', width: 110, align: 'right' as const },
  { title: t('routing.cloud.costToday'), key: 'cost', width: 110, align: 'right' as const },
  { title: t('routing.cloud.errorRate'), key: 'errorRate', width: 90, align: 'right' as const },
  { title: t('common.status'), key: 'enabled', width: 90 },
])
</script>

<template>
  <div class="cloud-page">
    <div class="charts">
      <section class="card">
        <h3 class="card-title">{{ $t('routing.cloud.usageChart') }}</h3>
        <BaseChart :option="usageOption" :loading="loading && !rows.length" :empty="!loading && !usageOption" :height="260" export-name="cloud-usage" />
      </section>
      <section class="card">
        <h3 class="card-title">{{ $t('routing.cloud.roleChart') }}</h3>
        <BaseChart :option="roleOption" :loading="loading && !rows.length" :empty="!loading && !roleOption" :height="260" export-name="cloud-roles" />
      </section>
    </div>
    <section class="card" data-test="routing-cloud">
      <p class="text-3 small tip">{{ $t('routing.cloud.tip') }}</p>
      <a-table row-key="id" size="middle" :columns="columns" :data-source="rows" :loading="loading" :pagination="false" :scroll="{ x: 1100 }">
        <template #bodyCell="{ column, record }">
          <template v-if="column.key === 'model'">
            <strong>{{ record.provider }}</strong> · <span class="mono">{{ record.code }}</span>
          </template>
          <template v-else-if="column.key === 'role'">
            <a-tooltip :title="$t(`routing.role.${record.role}Tip`)"><a-tag :color="ROLE_COLOR[record.role as CloudRole]">{{ $t(`routing.role.${record.role}`) }}</a-tag></a-tooltip>
          </template>
          <template v-else-if="column.key === 'weight'">
            <a-slider
              :value="record.weight"
              :disabled="!has('routing:edit') || !record.enabled || pending === record.id"
              :min="0"
              :max="100"
              @change="(v: any) => (record.weight = Number(v))"
              @after-change="(v: any) => update(record as CloudModel, { weight: Number(v) })"
            />
          </template>
          <template v-else-if="column.key === 'p95'">{{ record.p95Ms ? `${record.p95Ms} ms` : '-' }}</template>
          <template v-else-if="column.key === 'tokens'">{{ fmtCompact(record.tokensToday) }}</template>
          <template v-else-if="column.key === 'cost'">{{ fmtMoney(record.costToday) }}</template>
          <template v-else-if="column.key === 'errorRate'">{{ fmtPercent(record.errorRate, 2) }}</template>
          <template v-else-if="column.key === 'enabled'">
            <a-switch
              size="small"
              :checked="record.enabled"
              :loading="pending === record.id"
              :disabled="!has('routing:edit')"
              data-test="cloud-enabled"
              @change="(v: any) => update(record as CloudModel, { enabled: !!v })"
            />
          </template>
        </template>
      </a-table>
    </section>
  </div>
</template>

<style scoped>
.cloud-page {
  display: flex;
  flex-direction: column;
  gap: var(--space-4);
}
.cloud-page .card {
  margin: 0;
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
.tip {
  margin: 0 0 var(--space-3);
}
</style>
