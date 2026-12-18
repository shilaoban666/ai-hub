<script setup lang="ts">
import PageContainer from '@/components/PageContainer.vue'
import { menuOf } from '@/router/routes'

defineOptions({ name: 'KnowledgeIndex' })
// tab 只在 router/routes.ts 的 MENU 里定义一处
const tabs = menuOf('knowledge').tabs
</script>

<template>
  <PageContainer :title="$t('menu.knowledge')" :description="$t('knowledge.desc')" :tabs="tabs">
    <router-view v-slot="{ Component }">
      <Transition name="fade" mode="out-in">
        <KeepAlive include="KnowledgeBaseList">
          <component :is="Component" />
        </KeepAlive>
      </Transition>
    </router-view>
  </PageContainer>
</template>
