<script setup lang="ts">
/** 驾驶舱 → 知识库健康：覆盖率、冷文档、更新延迟、同步失败原因、文档引用 Top 20。 */
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import type { EChartsOption } from 'echarts'
import BaseChart from '@/components/BaseChart.vue'
import StatCard from '@/components/StatCard.vue'
import { evalApi } from '@/api/eval'
import { insightApi } from '@/api/insight'
import { usePermission } from '@/composables/usePermission'
import type { OnlineQuality } from '@/types/eval'
import type { KbHealth } from '@/types/insight'
import RangeSwitch from './RangeSwitch.vue'
import { useInsightRange } from './useInsightRange'

defineOptions({ name: 'InsightKbHealth' })
const { t } = useI18n()
const { range } = useInsightRange()
const data = ref<KbHealth | null>(null)
const loading = ref(false)
watch(range, async () => {
  loading.value = true
  try {
    data.value = await insightApi.kbHealth(range.value)
  } finally {
    loading.value = false
  }
}, { immediate: true })

// 检索质量小卡（docs/20 §14.9）：近 7 天找到答案的比例，点进「知识库 → 检索质量」
const { has } = usePermission()
const quality = ref<OnlineQuality | null>(null)
if (has('kb:view')) evalApi.online(7, 1).then((q) => (quality.value = q)).catch(() => undefined)
const qualityMom = computed(() => {
  const cur = quality.value?.current.hitRate
  const prev = quality.value?.previous.hitRate
  return cur == null || prev == null || !prev ? null : (cur - prev) / prev
})

const basesOption = computed<EChartsOption | null>(() => {
  const bases = data.value?.bases
  if (!bases) return null
  return {
    tooltip: { trigger: 'axis' },
    legend: {},
    xAxis: { type: 'category', data: bases.map((b) => b.name) },
    yAxis: [{ type: 'value' }, { type: 'value', axisLabel: { formatter: '{value}%' }, max: 100, splitLine: { show: false } }],
    series: [
      { name: t('insight.kb.cites'), type: 'bar', barMaxWidth: 28, data: bases.map((b) => b.cites) },
      { name: t('insight.kb.coldRate'), type: 'line', yAxisIndex: 1, data: bases.map((b) => Math.round((b.coldRate ?? 0) * 1000) / 10) },
    ],
  }
})
const failOption = computed<EChartsOption | null>(() => {
  const list = data.value?.syncFailures
  if (!list) return null
  return {
    tooltip: { trigger: 'item' },
    legend: { bottom: 0, top: 'auto' },
    series: [{ type: 'pie', radius: ['45%', '70%'], data: list.map((f) => ({ name: t(`insight.kb.fail.${f.code}`, f.code), value: f.count })) }],
  }
})
</script>

<template>
  <div class="insight-kb" data-test="insight-kb">
    <div class="toolbar"><RangeSwitch /></div>
    <div class="cards">
      <StatCard :title="$t('insight.kpi.kbCoverage')" :hint="$t('insight.kpiHint.kbCoverage')" :value="data?.kbCoverage ?? null" format="percent" :loading="loading" />
      <StatCard :title="$t('insight.kb.coldRate')" :hint="$t('insight.kb.coldHint')" :value="data?.coldRate ?? null" format="percent" :loading="loading" inverse />
      <StatCard :title="$t('insight.kb.docs')" :value="data?.docs ?? null" :loading="loading" />
      <StatCard :title="$t('insight.kb.latency')" :hint="$t('insight.kb.latencyHint')" :value="data?.updateLatencyHours.p50 ?? null" format="decimal" :suffix="$t('insight.kb.hours')" :loading="loading">
        <span class="text-3 small">P95 {{ data?.updateLatencyHours.p95 ?? '-' }} {{ $t('insight.kb.hours') }}</span>
      </StatCard>
      <router-link v-if="quality" :to="{ name: 'knowledge-eval' }" class="quality-link" data-test="insight-kb-quality">
        <StatCard :title="$t('insight.kb.quality')" :hint="$t('insight.kb.qualityHint')" :value="quality.current.hitRate" format="percent"
                  :mom="qualityMom" :mom-label="$t('insight.kb.qualityMom')" />
      </router-link>
    </div>
    <div class="grid">
      <section class="card">
        <h3 class="card-title">{{ $t('insight.kb.bases') }}</h3>
        <BaseChart :option="basesOption" :height="300" :loading="loading" :empty="!!data && !data.bases.length" />
      </section>
      <section class="card">
        <h3 class="card-title">{{ $t('insight.kb.failures') }}</h3>
        <BaseChart :option="failOption" :height="300" :loading="loading" :empty="!!data && !data.syncFailures.length" />
      </section>
    </div>
    <section class="card">
      <h3 class="card-title">{{ $t('insight.kb.topDocs') }}</h3>
      <a-table :data-source="data?.topDocs ?? []" row-key="docId" size="small" :pagination="false" :loading="loading"
               :columns="[{ title: $t('insight.kb.doc'), dataIndex: 'title', key: 'title' }, { title: $t('insight.kb.kb'), dataIndex: 'kbName', key: 'kb', width: 160 }, { title: $t('insight.kb.cites'), dataIndex: 'cites', key: 'cites', width: 100 }, { title: $t('insight.kb.askedBy'), key: 'depts' }]">
        <template #bodyCell="{ column, record }">
          <template v-if="column.key === 'depts'">
            <a-tag v-for="d in record.depts" :key="d.id">{{ d.name }} {{ d.count }}</a-tag>
          </template>
        </template>
      </a-table>
    </section>
  </div>
</template>

<style scoped lang="less">
.quality-link {
  color: inherit;
}
.toolbar {
  margin-bottom: var(--space-4);
}
.cards {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: var(--space-4);
  margin-bottom: var(--space-4);
}
.grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: var(--space-4);
  margin-bottom: var(--space-4);
}
@media (max-width: 1000px) {
  .cards,
  .grid {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
  .grid {
    grid-template-columns: 1fr;
  }
}
</style>
