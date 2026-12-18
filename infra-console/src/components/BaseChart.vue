<script setup lang="ts">
import { computed, ref, shallowRef } from 'vue'
import { use } from 'echarts/core'
import { CanvasRenderer } from 'echarts/renderers'
import { LineChart, BarChart, HeatmapChart, PieChart, RadarChart, SankeyChart, ScatterChart } from 'echarts/charts'
import {
  GridComponent,
  TooltipComponent,
  LegendComponent,
  VisualMapComponent,
  DataZoomComponent,
  MarkLineComponent,
  MarkAreaComponent,
  TitleComponent,
  RadarComponent,
} from 'echarts/components'
import VChart from 'vue-echarts'
import type { EChartsOption } from 'echarts'
import { useIntersectionObserver } from '@vueuse/core'
import { DownloadOutlined } from '@ant-design/icons-vue'
import { useAppStore } from '@/stores/app'
import { chartPalette } from '@/composables/useTheme'

use([
  CanvasRenderer,
  LineChart,
  BarChart,
  HeatmapChart,
  PieChart,
  RadarChart,
  SankeyChart,
  ScatterChart,
  RadarComponent,
  GridComponent,
  TooltipComponent,
  LegendComponent,
  VisualMapComponent,
  DataZoomComponent,
  MarkLineComponent,
  MarkAreaComponent,
  TitleComponent,
])

const props = withDefaults(
  defineProps<{
    option: EChartsOption | null
    height?: number | string
    loading?: boolean
    empty?: boolean
    exportName?: string
  }>(),
  { height: 300 },
)
const emit = defineEmits<{ click: [params: any] }>()

const app = useAppStore()
const root = ref<HTMLElement>()
const visible = ref(false)
// 进入可视区域才初始化实例，离开页面随组件卸载销毁
const { stop } = useIntersectionObserver(
  root,
  ([entry]) => {
    if (entry?.isIntersecting) {
      visible.value = true
      stop()
    }
  },
  { rootMargin: '120px' },
)

const chart = shallowRef<InstanceType<typeof VChart>>()

const merged = computed<EChartsOption | null>(() => {
  if (!props.option) return null
  const dark = app.isDark
  const text2 = dark ? '#a9adb3' : '#5f6368'
  const line = dark ? '#303133' : '#e5e6eb'
  return {
    color: chartPalette(dark),
    backgroundColor: 'transparent',
    textStyle: { fontFamily: 'inherit', color: text2 },
    animationDuration: 600,
    animationEasing: 'cubicOut',
    grid: { left: 8, right: 16, top: 36, bottom: 8, containLabel: true },
    tooltip: {
      backgroundColor: dark ? '#262626' : '#fff',
      borderColor: line,
      textStyle: { color: dark ? '#e8e9eb' : '#171a1d' },
      confine: true,
    },
    legend: { textStyle: { color: text2 }, icon: 'roundRect', itemWidth: 10, itemHeight: 10, top: 0 },
    ...props.option,
    xAxis: styleAxis(props.option.xAxis, text2, line),
    yAxis: styleAxis(props.option.yAxis, text2, line),
  } as EChartsOption
})

function styleAxis(axis: any, text2: string, line: string) {
  if (!axis) return axis
  const one = (a: any) => ({
    axisLine: { lineStyle: { color: line } },
    axisLabel: { color: text2 },
    splitLine: { lineStyle: { color: line, type: 'dashed' } },
    axisTick: { show: false },
    ...a,
  })
  return Array.isArray(axis) ? axis.map(one) : one(axis)
}

function exportPng() {
  const url = chart.value?.getDataURL({ type: 'png', pixelRatio: 2, backgroundColor: app.isDark ? '#1f1f1f' : '#fff' })
  if (!url) return
  const a = document.createElement('a')
  a.href = url
  a.download = `${props.exportName || 'chart'}.png`
  a.click()
}
defineExpose({ exportPng })

const h = computed(() => (typeof props.height === 'number' ? `${props.height}px` : props.height))
</script>

<template>
  <div ref="root" class="base-chart" :style="{ height: h }" data-test="chart">
    <a-button v-if="exportName && visible && !empty" size="small" type="text" class="bc-export" :title="$t('common.exportPng')" @click="exportPng">
      <DownloadOutlined />
    </a-button>
    <a-empty v-if="empty && !loading" class="bc-empty" :image-style="{ height: '48px' }" />
    <template v-else-if="visible && merged">
      <VChart ref="chart" class="bc-inst fade-in" :option="merged" :loading="loading" autoresize :update-options="{ notMerge: true }" @click="emit('click', $event)" />
    </template>
    <a-skeleton v-else active :paragraph="{ rows: 4 }" :title="false" />
  </div>
</template>

<style scoped>
.base-chart {
  position: relative;
  width: 100%;
}
.bc-inst {
  width: 100%;
  height: 100%;
}
.bc-export {
  position: absolute;
  right: 0;
  top: -4px;
  z-index: 2;
  color: var(--color-text-3);
}
.bc-empty {
  height: 100%;
  display: flex;
  flex-direction: column;
  justify-content: center;
}
</style>
