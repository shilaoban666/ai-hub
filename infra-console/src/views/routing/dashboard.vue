<script setup lang="ts">
/** 路由管理 → 流量监控大屏：K8s 集群拓扑（资源与流量）、Token 来源流向及 GPU 节点详情、24 小时流量。页面可见时每 10 秒刷新。 */
import { computed, onMounted, ref } from 'vue'
import { useFullscreen } from '@vueuse/core'
import { FullscreenExitOutlined, FullscreenOutlined } from '@ant-design/icons-vue'
import { useI18n } from 'vue-i18n'
import type { EChartsOption } from 'echarts'
import { routingApi } from '@/api/routing'
import type { GpuNode, NodeStatus, RoutingOverview } from '@/types/routing'
import BaseChart from '@/components/BaseChart.vue'
import StatCard from '@/components/StatCard.vue'
import ClusterTopology from './ClusterTopology.vue'
import { usePolling } from '@/composables/usePolling'
import { fmtCompact } from '@/utils/format'
import { KIND_HEX } from './palette'

defineOptions({ name: 'RoutingDashboard' })
const { t } = useI18n()

const data = ref<RoutingOverview | null>(null)
async function load() {
  data.value = await routingApi.overview().catch(() => data.value)
}
onMounted(load)
usePolling(load, 10_000)

const screen = ref<HTMLElement>()
const { isFullscreen, toggle } = useFullscreen(screen)

const sankeyOption = computed<EChartsOption | null>(() => {
  const flows = data.value?.flows
  if (!flows?.length) return null
  const names = [...new Set(flows.flatMap((f) => [f.source, f.target]))]
  return {
    tooltip: { trigger: 'item', valueFormatter: (v: any) => `${v} QPS` },
    series: [{
      type: 'sankey', left: 8, right: 120, top: 8, bottom: 8, nodeGap: 14, emphasis: { focus: 'adjacency' },
      lineStyle: { color: 'gradient', opacity: 0.35 }, label: { fontSize: 12 },
      data: names.map((name) => ({ name })),
      links: flows.map((f) => ({ source: f.source, target: f.target, value: f.value })),
    }],
  }
})

const trendOption = computed<EChartsOption | null>(() => {
  const trend = data.value?.trend
  if (!trend?.length) return null
  const series = (key: 'local' | 'cloud') => ({ name: t(`routing.target.${key}`), type: 'line' as const, stack: 'tokens', areaStyle: { opacity: 0.25 }, smooth: true, showSymbol: false, data: trend.map((p) => p[key]) })
  return {
    tooltip: { trigger: 'axis', valueFormatter: (v: any) => fmtCompact(v) },
    legend: { data: [t('routing.target.local'), t('routing.target.cloud')] },
    xAxis: { type: 'category', boundaryGap: false, data: trend.map((p) => p.t.slice(11, 16)) },
    yAxis: { type: 'value', axisLabel: { formatter: (v: number) => fmtCompact(v) } },
    series: [series('local'), series('cloud')],
  }
})

const kpi = computed(() => data.value?.kpi)

// ---- 节点详情卡 ----
const NODE_BADGE: Record<NodeStatus, 'success' | 'processing' | 'warning' | 'default'> = { healthy: 'success', busy: 'processing', degraded: 'warning', offline: 'default' }
const percent = (a: number, b: number) => (b > 0 ? Math.round((a / b) * 100) : 0)
function nodeStats(n: GpuNode, pods: RoutingOverview['pods']) {
  pods = pods.filter((p) => p.node === n.name)
  return {
    pods: pods.length,
    pending: pods.filter((p) => p.phase !== 'Running').length,
    restarts: pods.reduce((s, p) => s + p.restarts, 0),
    meters: [
      { key: 'gpu', label: 'GPU', value: Math.round(n.gpuUtil * 100), text: `${Math.round(n.gpuUtil * 100)}%` },
      { key: 'mem', label: t('routing.node.mem'), value: percent(n.memUsedGb, n.memTotalGb), text: `${n.memUsedGb}/${n.memTotalGb} GB` },
      { key: 'cpu', label: 'CPU', value: percent(n.cpuUsed, n.cpuTotal), text: `${n.cpuUsed}/${n.cpuTotal}` },
      { key: 'ram', label: t('routing.topo.ram'), value: percent(n.ramUsedGb, n.ramTotalGb), text: `${n.ramUsedGb}/${n.ramTotalGb} GB` },
    ],
  }
}
const nodeCards = computed(() => (data.value?.nodes ?? []).map((n) => ({ n, ...nodeStats(n, data.value!.pods) })))
</script>

<template>
  <div ref="screen" class="dashboard" :class="{ screen: isFullscreen }" data-test="routing-dashboard">
    <div class="bar">
      <span class="text-3 small">{{ $t('routing.dashboard.autoRefresh') }}</span>
      <a-button size="small" data-test="routing-fullscreen" @click="toggle">
        <FullscreenExitOutlined v-if="isFullscreen" /><FullscreenOutlined v-else />
        {{ isFullscreen ? $t('routing.dashboard.exitScreen') : $t('routing.dashboard.screen') }}
      </a-button>
    </div>

    <div class="kpis">
      <StatCard :title="$t('routing.kpi.qps')" :value="kpi?.qps ?? null" format="decimal" :loading="!kpi" />
      <StatCard :title="$t('routing.kpi.tokensToday')" :value="kpi?.tokensToday ?? null" format="compact" :loading="!kpi" />
      <StatCard :title="$t('routing.kpi.localShare')" :value="kpi?.localShare ?? null" format="percent" :loading="!kpi" />
      <StatCard :title="$t('routing.kpi.p95')" :value="kpi?.p95Ms ?? null" suffix="ms" :loading="!kpi" />
      <StatCard :title="$t('routing.kpi.errorRate')" :value="kpi?.errorRate ?? null" format="percent" :loading="!kpi" />
      <StatCard :title="$t('routing.kpi.gpuUtil')" :value="kpi?.gpuUtil ?? null" format="percent" :loading="!kpi" />
    </div>

    <section class="card">
      <div class="card-head">
        <h3 class="card-title">{{ $t('routing.dashboard.topology') }}</h3>
        <span class="text-3 small">{{ $t('routing.dashboard.topologyTip') }}</span>
      </div>
      <ClusterTopology
        v-if="data"
        :cluster="data.cluster"
        :nodes="data.nodes"
        :services="data.services"
        :pods="data.pods"
      />
      <a-skeleton v-else active :paragraph="{ rows: 8 }" />
    </section>

    <section class="card">
      <h3 class="card-title">{{ $t('routing.dashboard.flow') }}</h3>
      <BaseChart :option="sankeyOption" :height="300" export-name="routing-flow" />
      <h4 class="sub">{{ $t('routing.dashboard.nodes') }}</h4>
      <div class="nodes" data-test="node-cards">
        <article v-for="c in nodeCards" :key="c.n.id" class="node" :class="c.n.status" data-test="node-card">
          <header>
            <strong class="mono">{{ c.n.name }}</strong>
            <a-badge :status="NODE_BADGE[c.n.status]" :text="$t(`routing.nodeStatus.${c.n.status}`)" />
          </header>
          <p class="text-3 small">{{ c.n.gpu }} × {{ c.n.gpuCount }} · {{ c.n.namespace }} · {{ c.n.qps }} QPS · <span :class="{ hot: c.n.tempC >= 75 }">{{ c.n.tempC }}°C</span></p>
          <div v-for="m in c.meters" :key="m.key" class="meter">
            <span class="small">{{ m.label }}</span>
            <a-progress :percent="m.value" size="small" :show-info="false" :status="m.value > 85 ? 'exception' : 'normal'" />
            <span class="small text-3 mono">{{ m.text }}</span>
          </div>
          <p class="small text-3">
            {{ $t('routing.topo.pods', { n: c.pods }) }}
            <template v-if="c.pending"> · {{ $t('routing.topo.pending', { n: c.pending }) }}</template>
            <template v-if="c.restarts"> · {{ $t('routing.topo.restarts', { n: c.restarts }) }}</template>
          </p>
          <div class="deployed">
            <a-tooltip v-for="d in c.n.pods" :key="d.modelId" :title="`${d.qps} QPS`">
              <a-tag :color="KIND_HEX[d.kind]">{{ d.name }}:{{ d.version }} ×{{ d.replicas }}</a-tag>
            </a-tooltip>
            <span v-if="!c.n.pods.length" class="text-3 small">{{ $t('routing.node.empty') }}</span>
          </div>
        </article>
      </div>
    </section>

    <section class="card">
      <h3 class="card-title">{{ $t('routing.dashboard.trend') }}</h3>
      <BaseChart :option="trendOption" :height="300" export-name="routing-trend" />
    </section>
  </div>
</template>

<style scoped lang="less">
.dashboard {
  display: flex;
  flex-direction: column;
  gap: var(--space-4);
  .card {
    margin: 0;
  }
  &.screen {
    padding: var(--space-6);
    overflow: auto;
    background: var(--color-bg-page);
  }
}
.bar {
  display: flex;
  justify-content: flex-end;
  align-items: center;
  gap: var(--space-3);
}
.kpis {
  display: grid;
  grid-template-columns: repeat(6, minmax(0, 1fr));
  gap: var(--space-3);
}
.sub {
  margin: var(--space-4) 0 var(--space-3);
}
.nodes {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(300px, 1fr));
  gap: var(--space-3);
}
.node {
  display: flex;
  flex-direction: column;
  gap: 6px;
  padding: var(--space-3);
  border: 1px solid var(--color-border-light);
  border-left: 3px solid var(--color-success);
  border-radius: var(--radius-md);
  background: var(--color-bg-card);
  &.busy {
    border-left-color: var(--color-primary);
  }
  &.degraded {
    border-left-color: var(--color-warning);
  }
  &.offline {
    border-left-color: var(--color-border);
    opacity: 0.6;
  }
  header {
    display: flex;
    justify-content: space-between;
    align-items: center;
  }
  p {
    margin: 0;
  }
  .hot {
    color: var(--color-error);
  }
  .meter {
    display: grid;
    grid-template-columns: 40px 1fr 104px;
    align-items: center;
    gap: var(--space-2);
    :deep(.ant-progress) {
      margin: 0;
    }
  }
  .deployed {
    display: flex;
    flex-wrap: wrap;
    gap: 4px;
  }
}
.card-head {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: var(--space-3);
  margin-bottom: var(--space-3);
  .card-title {
    margin: 0;
  }
}
@media (max-width: 1200px) {
  .kpis {
    grid-template-columns: repeat(3, minmax(0, 1fr));
  }
}
</style>
