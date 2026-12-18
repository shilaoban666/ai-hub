<script setup lang="ts">
import { computed, ref, watch, onBeforeUnmount } from 'vue'
import { ArrowUpOutlined, ArrowDownOutlined, QuestionCircleOutlined } from '@ant-design/icons-vue'
import { fmtCompact, fmtMoney, fmtNumber, fmtPercent } from '@/utils/format'

const props = withDefaults(
  defineProps<{
    title: string
    value?: number | null
    format?: 'number' | 'percent' | 'compact' | 'money' | 'decimal'
    mom?: number | null
    momLabel?: string
    hint?: string
    trend?: number[]
    loading?: boolean
    /** 环比下降是好事（如耗时、成本） */
    inverse?: boolean
    suffix?: string
  }>(),
  { format: 'number', value: null, mom: null },
)

// 数字滚动（800ms ease-out，reduced-motion 时直接显示）
const display = ref(0)
let raf = 0
watch(
  () => props.value,
  (to) => {
    cancelAnimationFrame(raf)
    if (to == null) return
    const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
    const from = display.value
    if (reduce || from === to) {
      display.value = to
      return
    }
    const start = performance.now()
    const step = (now: number) => {
      const p = Math.min(1, (now - start) / 800)
      const eased = 1 - Math.pow(1 - p, 3)
      display.value = from + (to - from) * eased
      if (p < 1) raf = requestAnimationFrame(step)
    }
    raf = requestAnimationFrame(step)
  },
  { immediate: true },
)
onBeforeUnmount(() => cancelAnimationFrame(raf))

const text = computed(() => {
  if (props.value == null) return '-'
  const v = display.value
  switch (props.format) {
    case 'percent':
      return fmtPercent(v)
    case 'compact':
      return fmtCompact(Math.round(v))
    case 'money':
      return fmtMoney(v)
    case 'decimal':
      return fmtNumber(v, 1)
    default:
      return fmtNumber(Math.round(v))
  }
})
const momUp = computed(() => (props.mom ?? 0) >= 0)
const momGood = computed(() => (props.inverse ? !momUp.value : momUp.value))

const spark = computed(() => {
  const d = props.trend
  if (!d || d.length < 2) return ''
  const max = Math.max(...d)
  const min = Math.min(...d)
  const w = 96
  const h = 28
  return d
    .map((v, i) => `${i === 0 ? 'M' : 'L'}${((i / (d.length - 1)) * w).toFixed(1)} ${(h - ((v - min) / (max - min || 1)) * h).toFixed(1)}`)
    .join(' ')
})
</script>

<template>
  <div class="stat-card card" data-test="stat-card">
    <div class="sc-title">
      <span>{{ title }}</span>
      <a-tooltip v-if="hint" :title="hint"><QuestionCircleOutlined class="sc-hint" /></a-tooltip>
    </div>
    <a-skeleton v-if="loading && value == null" active :paragraph="{ rows: 1 }" :title="false" />
    <template v-else>
      <div class="sc-body">
        <div class="sc-value">
          {{ text }}<span v-if="suffix" class="sc-suffix">{{ suffix }}</span>
        </div>
        <svg v-if="spark" class="sc-spark" viewBox="0 0 96 28" preserveAspectRatio="none" aria-hidden="true">
          <path :d="spark" fill="none" stroke="var(--color-primary)" stroke-width="1.5" />
        </svg>
      </div>
      <div v-if="mom != null" class="sc-mom" :class="momGood ? 'good' : 'bad'">
        <span class="text-3">{{ momLabel ?? $t('common.mom') }}</span>
        <ArrowUpOutlined v-if="momUp" /><ArrowDownOutlined v-else />
        {{ fmtPercent(Math.abs(mom)) }}
      </div>
      <slot />
    </template>
  </div>
</template>

<style scoped lang="less">
.stat-card {
  padding: 20px var(--space-6);
  min-width: 0;
}
.sc-title {
  color: var(--color-text-2);
  display: flex;
  align-items: center;
  gap: 6px;
}
.sc-hint {
  color: var(--color-text-3);
  cursor: help;
}
.sc-body {
  display: flex;
  align-items: flex-end;
  justify-content: space-between;
  gap: var(--space-2);
  margin-top: var(--space-2);
}
.sc-value {
  font-size: var(--fs-xl);
  font-weight: 600;
  line-height: 1.2;
  color: var(--color-text-1);
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
}
.sc-suffix {
  font-size: var(--fs-sm);
  color: var(--color-text-3);
  margin-left: 4px;
  font-weight: 400;
}
.sc-spark {
  width: 96px;
  height: 28px;
  flex-shrink: 0;
}
.sc-mom {
  margin-top: var(--space-2);
  font-size: var(--fs-xs);
  display: flex;
  gap: 4px;
  align-items: center;
  &.good {
    color: var(--color-success);
  }
  &.bad {
    color: var(--color-error);
  }
}
</style>
