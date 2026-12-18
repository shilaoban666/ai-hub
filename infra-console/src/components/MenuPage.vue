<script setup lang="ts">
/** 一级菜单外壳：标题、说明、tab 都取自 router/routes.ts 的 MENU，子页面在 router-view 里渲染。 */
import { computed } from 'vue'
import PageContainer from '@/components/PageContainer.vue'
import { menuOf } from '@/router/routes'

const props = defineProps<{ menu: string; keepAlive?: string[] }>()
const item = computed(() => menuOf(props.menu))
</script>

<template>
  <PageContainer :title="$t(item.titleKey)" :description="item.descKey ? $t(item.descKey) : ''" :tabs="item.tabs">
    <template v-if="$slots.extra" #extra><slot name="extra" /></template>
    <router-view v-slot="{ Component }">
      <Transition name="fade" mode="out-in">
        <KeepAlive :include="keepAlive ?? []">
          <component :is="Component" />
        </KeepAlive>
      </Transition>
    </router-view>
  </PageContainer>
</template>
