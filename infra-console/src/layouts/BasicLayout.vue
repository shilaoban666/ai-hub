<script setup lang="ts">
import { provide, ref } from 'vue'
import type { RouteLocationNormalizedLoaded } from 'vue-router'
import SideBar from './SideBar.vue'
import HeaderBar from './HeaderBar.vue'
import TabsBar from './TabsBar.vue'
import ErrorBoundary from '@/components/ErrorBoundary.vue'
import { useAppStore } from '@/stores/app'
import { useOrgStore } from '@/stores/org'

const app = useAppStore()
// 预取组织架构（多个页面的筛选器都要用）
useOrgStore().ensure().catch(() => undefined)

/** 需要缓存的一级页面组件名 */
const cached = ['AnalysisIndex', 'KnowledgeIndex']
const reloadKey = ref(0)
provide('reloadPage', () => reloadKey.value++)

function viewKey(route: RouteLocationNormalizedLoaded) {
  const top = route.matched[1]
  return `${String(top?.name ?? route.name)}:${route.params.id ?? route.params.agentId ?? ''}:${reloadKey.value}`
}
</script>

<template>
  <div class="layout" :class="{ collapsed: app.sidebarCollapsed }">
    <SideBar />
    <div class="main">
      <HeaderBar />
      <TabsBar />
      <main class="content" data-test="content">
        <router-view v-slot="{ Component, route }">
          <ErrorBoundary>
            <Transition name="page" mode="out-in">
              <KeepAlive :include="cached" :max="6">
                <component :is="Component" :key="viewKey(route)" />
              </KeepAlive>
            </Transition>
          </ErrorBoundary>
        </router-view>
      </main>
    </div>
  </div>
</template>

<style scoped lang="less">
.layout {
  display: flex;
  height: 100vh;
  overflow: hidden;
  background: var(--color-bg-page);
}
.main {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
}
.content {
  flex: 1;
  overflow-y: auto;
  overflow-x: hidden;
  position: relative;
  scroll-behavior: smooth;
}
</style>
