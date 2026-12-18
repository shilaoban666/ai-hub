<script setup lang="ts">
/** 驾驶舱时间范围：近 7 / 30 / 90 天（截至昨天），写在 URL 里 */
import { RANGE_OPTIONS, useInsightRange } from './useInsightRange'

const { days } = useInsightRange()
</script>

<template>
  <a-segmented
    v-model:value="days"
    size="small"
    :options="RANGE_OPTIONS.map((n) => ({ value: n, label: $t('insight.lastDays', { n }) }))"
    data-test="insight-range"
  />
</template>
