<script setup lang="ts">
/** 「演示数据」标签：页面数据来自 mock，不是线上真实状态。tipKey 可换成该模块自己的说明。 */
import { ExperimentOutlined } from '@ant-design/icons-vue'

withDefaults(defineProps<{ tipKey?: string }>(), { tipKey: 'common.demoDataTip' })
</script>

<template>
  <a-tooltip :title="$t(tipKey)">
    <a-tag color="orange" data-test="demo-tag"><ExperimentOutlined /> {{ $t('common.demoData') }}</a-tag>
  </a-tooltip>
</template>
