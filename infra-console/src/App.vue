<script setup lang="ts">
import { useThemeSetup } from '@/composables/useTheme'
import { useLocaleSetup } from '@/composables/useLocale'
import { routeLoading } from '@/composables/useRouteLoading'
import { useAppStore } from '@/stores/app'
import { useEventListener, useDebounceFn } from '@vueuse/core'

const { themeConfig } = useThemeSetup()
const { antdLocale } = useLocaleSetup()
const app = useAppStore()
useEventListener(
  window,
  'resize',
  useDebounceFn(() => (app.viewportWidth = window.innerWidth), 150),
)
</script>

<template>
  <a-config-provider :theme="themeConfig" :locale="antdLocale">
    <div class="route-bar" :class="{ show: routeLoading.visible.value }" :style="{ transform: `scaleX(${routeLoading.progress.value / 100})` }" />
    <a-app>
      <router-view />
    </a-app>
  </a-config-provider>
</template>

<style scoped>
.route-bar {
  position: fixed;
  top: 0;
  left: 0;
  right: 0;
  height: 2px;
  background: var(--color-primary);
  transform-origin: left;
  transition: transform 200ms var(--ease), opacity 200ms;
  opacity: 0;
  z-index: 2000;
}
.route-bar.show {
  opacity: 1;
}
</style>
