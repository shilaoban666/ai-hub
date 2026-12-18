<script setup lang="ts">
import { onErrorCaptured, ref } from 'vue'
import { useRoute } from 'vue-router'
import { watch } from 'vue'
import { isCanceled, BizError } from '@/utils/request'

/** 路由级错误边界：单页出错不影响整体 */
const error = ref<Error | null>(null)
const key = ref(0)
const route = useRoute()
onErrorCaptured((err) => {
  // 被取消的请求、已由全局提示处理过的接口错误，都不算页面崩溃
  if (isCanceled(err) || err instanceof BizError) return false
  console.error('[boundary]', err)
  error.value = err as Error
  return false
})
watch(
  () => route.fullPath,
  () => (error.value = null),
)
function retry() {
  error.value = null
  key.value++
}
</script>

<template>
  <a-result v-if="error" status="error" :title="$t('errors.pageCrash')" :sub-title="error.message" data-test="error-boundary">
    <template #extra>
      <a-button type="primary" @click="retry">{{ $t('common.retry') }}</a-button>
    </template>
  </a-result>
  <slot v-else :key="key" />
</template>
