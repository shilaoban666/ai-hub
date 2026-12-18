<script setup lang="ts">
import { computed } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { useUserStore } from '@/stores/user'
import type { PageTab } from '@/types/ui'

const props = defineProps<{
  title?: string
  description?: string
  tabs?: PageTab[]
}>()

const route = useRoute()
const router = useRouter()
const user = useUserStore()
const visibleTabs = computed(() => (props.tabs ?? []).filter((t) => user.has(t.permission)))
const activeTab = computed(() => {
  const names = route.matched.map((r) => r.name)
  return visibleTabs.value.find((t) => names.includes(t.name))?.name
})
function onTab(name: string | number) {
  // Tab 切换使用 replace，不污染历史记录；保留跨 Tab 共享的查询参数
  router.replace({ name: String(name), query: route.query })
}
</script>

<template>
  <div class="page">
    <div v-if="title || $slots.extra" class="page-head">
      <div class="page-head-main">
        <div class="page-title-row">
          <h1 class="page-title">{{ title }}</h1>
          <slot name="title-extra" />
        </div>
        <p v-if="description" class="page-desc">{{ description }}</p>
      </div>
      <div class="page-extra"><slot name="extra" /></div>
    </div>
    <slot name="header" />
    <a-tabs v-if="visibleTabs.length" :active-key="activeTab" class="page-tabs" @change="onTab">
      <a-tab-pane v-for="t in visibleTabs" :key="t.name">
        <!-- ptab-：页内 tab；多标签栏的已打开页面是 tab-（TabsBar.vue） -->
        <template #tab><span :data-test="`ptab-${t.name}`">{{ $t(t.labelKey) }}</span></template>
      </a-tab-pane>
    </a-tabs>
    <slot />
  </div>
</template>

<style scoped lang="less">
.page {
  padding: var(--space-6);
  min-height: 100%;
}
.page-head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: var(--space-4);
  margin-bottom: var(--space-4);
}
.page-title-row {
  display: flex;
  align-items: center;
  gap: var(--space-3);
}
.page-title {
  font-size: var(--fs-lg);
  font-weight: 600;
  margin: 0;
  color: var(--color-text-1);
}
.page-desc {
  margin: 4px 0 0;
  color: var(--color-text-2);
}
.page-extra {
  display: flex;
  gap: var(--space-2);
  flex-shrink: 0;
}
.page-tabs {
  margin-bottom: var(--space-4);
  :deep(.ant-tabs-nav) {
    margin-bottom: 0;
  }
}
</style>
