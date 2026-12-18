<script setup lang="ts">
import { computed, nextTick, onMounted, ref, watch, type Component } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import {
  AppstoreOutlined, BarChartOutlined, BookOutlined, DashboardOutlined, DatabaseOutlined, DeploymentUnitOutlined,
  MenuFoldOutlined, MenuUnfoldOutlined, MessageOutlined, MonitorOutlined, SettingOutlined, TeamOutlined, ToolOutlined,
} from '@ant-design/icons-vue'
import { visibleMenus } from '@/router/guards'
import { useUserStore } from '@/stores/user'
import { useAppStore } from '@/stores/app'

const logo = `${import.meta.env.BASE_URL}favicon.svg`
const ICONS: Record<string, Component> = {
  AppstoreOutlined, BarChartOutlined, BookOutlined, DashboardOutlined, DatabaseOutlined, DeploymentUnitOutlined, MessageOutlined, MonitorOutlined,
  SettingOutlined, TeamOutlined, ToolOutlined,
}
const route = useRoute()
const router = useRouter()
const user = useUserStore()
const app = useAppStore()

const items = computed(() => (user.user ? visibleMenus() : []))
const active = computed(() => route.meta.menu)

// 选中指示条滑动
const listRef = ref<HTMLElement>()
const indicator = ref({ top: 0, height: 0, visible: false })
function placeIndicator() {
  const el = listRef.value?.querySelector<HTMLElement>('.item.active')
  if (!el) {
    indicator.value.visible = false
    return
  }
  indicator.value = { top: el.offsetTop + 8, height: el.offsetHeight - 16, visible: true }
}
watch([active, () => app.sidebarCollapsed, items], () => nextTick(placeIndicator))
onMounted(placeIndicator)

function go(key: string) {
  if (active.value !== key) router.push({ name: key })
}
</script>

<template>
  <aside class="sidebar" :class="{ collapsed: app.sidebarCollapsed }" data-test="sidebar">
    <div class="logo">
      <img :src="logo" alt="" width="28" height="28" />
      <Transition name="fade"><span v-if="!app.sidebarCollapsed" class="logo-text">{{ $t('app.shortTitle') }}</span></Transition>
    </div>
    <nav ref="listRef" class="menu" role="menu">
      <span class="indicator" :class="{ show: indicator.visible }" :style="{ transform: `translateY(${indicator.top}px)`, height: `${indicator.height}px` }" />
      <a-tooltip v-for="m in items" :key="m.key" :title="app.sidebarCollapsed ? $t(m.titleKey) : ''" placement="right">
        <a
          class="item"
          :class="{ active: active === m.key }"
          role="menuitem"
          :href="router.resolve({ name: m.key }).href"
          :data-test="`menu-${m.key}`"
          @click.prevent="go(m.key)"
        >
          <component :is="ICONS[m.icon]" class="icon" />
          <span class="label">{{ $t(m.titleKey) }}</span>
        </a>
      </a-tooltip>
    </nav>
    <div class="collapse" data-test="sidebar-toggle" @click="app.toggleSidebar()">
      <MenuUnfoldOutlined v-if="app.sidebarCollapsed" /><MenuFoldOutlined v-else />
      <span class="label">{{ $t('layout.collapse') }}</span>
    </div>
  </aside>
</template>

<style scoped lang="less">
.sidebar {
  width: var(--sidebar-width);
  flex-shrink: 0;
  background: var(--color-bg-card);
  border-right: 1px solid var(--color-border);
  display: flex;
  flex-direction: column;
  transition: width var(--dur-base) var(--ease);
  overflow: hidden;
  z-index: 10;
}
.sidebar.collapsed {
  width: var(--sidebar-collapsed);
}
.logo {
  height: var(--header-height);
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 0 18px;
  border-bottom: 1px solid var(--color-border-light);
  white-space: nowrap;
}
.logo-text {
  font-weight: 600;
  font-size: 15px;
  color: var(--color-text-1);
}
.menu {
  position: relative;
  flex: 1;
  padding: var(--space-2);
  display: flex;
  flex-direction: column;
  gap: 4px;
}
.indicator {
  position: absolute;
  left: 8px;
  top: 0;
  width: 3px;
  border-radius: 2px;
  background: var(--color-primary);
  opacity: 0;
  transition:
    transform var(--dur-base) var(--ease),
    height var(--dur-base) var(--ease),
    opacity var(--dur-fast);
  z-index: 1;
}
.indicator.show {
  opacity: 1;
}
.item {
  display: flex;
  align-items: center;
  gap: 12px;
  height: 40px;
  padding: 0 14px;
  border-radius: var(--radius-sm);
  color: var(--color-text-2);
  white-space: nowrap;
  transition:
    background-color var(--dur-fast) ease-out,
    color var(--dur-fast) ease-out;
  &:hover {
    background: var(--color-bg-hover);
    color: var(--color-text-1);
  }
  &.active {
    background: var(--color-primary-bg);
    color: var(--color-primary);
    font-weight: 500;
  }
  .icon {
    font-size: 16px;
    flex-shrink: 0;
  }
}
.label {
  overflow: hidden;
  text-overflow: ellipsis;
  transition: opacity var(--dur-fast);
}
.collapsed .label {
  opacity: 0;
}
.collapse {
  height: 48px;
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 0 24px;
  border-top: 1px solid var(--color-border-light);
  color: var(--color-text-2);
  cursor: pointer;
  white-space: nowrap;
  &:hover {
    color: var(--color-primary);
  }
}
</style>
