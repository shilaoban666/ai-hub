<script setup lang="ts">
import PageContainer from '@/components/PageContainer.vue'
import type { PageTab } from '@/types/ui'

defineOptions({ name: 'SystemIndex' })
const tabs: PageTab[] = [
  { name: 'system-settings', labelKey: 'system.tabs.settings', permission: 'system:edit' },
  { name: 'system-access', labelKey: 'system.tabs.access', permission: 'access:edit' },
]
</script>

<template>
  <PageContainer :title="$t('system.title')" :description="$t('system.desc')" :tabs="tabs">
    <router-view v-slot="{ Component }">
      <Transition name="fade" mode="out-in">
        <component :is="Component" />
      </Transition>
    </router-view>
  </PageContainer>
</template>
