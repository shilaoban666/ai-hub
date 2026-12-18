<script setup lang="ts">
import { computed, inject, ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { CloseOutlined } from '@ant-design/icons-vue'
import { useAppStore } from '@/stores/app'
import { firstAccessiblePath } from '@/router/guards'

const app = useAppStore()
const route = useRoute()
const router = useRouter()
const reloadPage = inject<() => void>('reloadPage', () => undefined)
const current = computed(() => String(route.name))

function open(path: string) {
  if (path !== route.fullPath) router.push(path)
}
function close(name: string) {
  const idx = app.tabs.findIndex((t) => t.name === name)
  app.closeTab(name)
  if (name === current.value) {
    const next = app.tabs[idx] ?? app.tabs[idx - 1]
    router.push(next ? next.path : firstAccessiblePath())
  }
}
function onMenu(key: string, name: string) {
  const tab = app.tabs.find((t) => t.name === name)
  switch (key) {
    case 'refresh':
      if (name !== current.value && tab) router.push(tab.path).then(reloadPage)
      else reloadPage()
      break
    case 'close':
      close(name)
      break
    case 'others':
      app.closeOthers(name)
      if (tab && name !== current.value) router.push(tab.path)
      break
    case 'left':
    case 'right':
      app.closeSide(name, key)
      if (!app.tabs.some((t) => t.name === current.value) && tab) router.push(tab.path)
      break
    case 'all':
      app.closeAll()
      router.push(firstAccessiblePath())
      break
  }
}

// 拖拽排序
const dragFrom = ref<number | null>(null)
const dragOver = ref<number | null>(null)
function onDrop(i: number) {
  if (dragFrom.value != null) app.moveTab(dragFrom.value, i)
  dragFrom.value = null
  dragOver.value = null
}
</script>

<template>
  <div class="tabs-bar" data-test="tabs-bar">
    <TransitionGroup name="list" tag="div" class="tabs-scroll">
      <a-dropdown v-for="(tab, i) in app.tabs" :key="tab.name" :trigger="['contextmenu']">
        <div
          class="tab"
          :class="{ active: tab.name === current, over: dragOver === i }"
          draggable="true"
          :data-test="`tab-${tab.name}`"
          @click="open(tab.path)"
          @dragstart="dragFrom = i"
          @dragover.prevent="dragOver = i"
          @dragleave="dragOver = null"
          @drop.prevent="onDrop(i)"
          @dragend="dragFrom = dragOver = null"
        >
          <span class="dot" />
          <span class="title">{{ $t(tab.titleKey) }}</span>
          <CloseOutlined v-if="app.tabs.length > 1" class="close" :data-test="`tab-close-${tab.name}`" @click.stop="close(tab.name)" />
        </div>
        <template #overlay>
          <a-menu @click="({ key }: any) => onMenu(String(key), tab.name)">
            <a-menu-item key="refresh">{{ $t('layout.tabs.refresh') }}</a-menu-item>
            <a-menu-item key="close" :disabled="app.tabs.length <= 1">{{ $t('layout.tabs.close') }}</a-menu-item>
            <a-menu-item key="others" data-test="tab-close-others">{{ $t('layout.tabs.closeOthers') }}</a-menu-item>
            <a-menu-item key="left" :disabled="i === 0">{{ $t('layout.tabs.closeLeft') }}</a-menu-item>
            <a-menu-item key="right" :disabled="i === app.tabs.length - 1">{{ $t('layout.tabs.closeRight') }}</a-menu-item>
            <a-menu-item key="all">{{ $t('layout.tabs.closeAll') }}</a-menu-item>
          </a-menu>
        </template>
      </a-dropdown>
    </TransitionGroup>
  </div>
</template>

<style scoped lang="less">
.tabs-bar {
  height: var(--tabs-height);
  flex-shrink: 0;
  background: var(--color-bg-card);
  border-bottom: 1px solid var(--color-border-light);
  padding: 0 var(--space-4);
  display: flex;
  align-items: center;
}
.tabs-scroll {
  display: flex;
  gap: 6px;
  overflow-x: auto;
  scrollbar-width: none;
  &::-webkit-scrollbar {
    display: none;
  }
}
.tab {
  height: 28px;
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 0 10px;
  border: 1px solid var(--color-border);
  border-radius: var(--radius-sm);
  font-size: 13px;
  color: var(--color-text-2);
  cursor: pointer;
  white-space: nowrap;
  user-select: none;
  background: var(--color-bg-card);
  transition:
    background-color var(--dur-fast) ease-out,
    border-color var(--dur-fast) ease-out,
    color var(--dur-fast) ease-out;
  &:hover {
    color: var(--color-text-1);
  }
  &.active {
    color: var(--color-primary);
    border-color: var(--color-primary);
    background: var(--color-primary-bg);
    .dot {
      background: var(--color-primary);
    }
  }
  &.over {
    border-style: dashed;
    border-color: var(--color-primary);
  }
}
.dot {
  width: 6px;
  height: 6px;
  border-radius: 50%;
  background: var(--color-border);
}
.title {
  max-width: 140px;
  overflow: hidden;
  text-overflow: ellipsis;
}
.close {
  font-size: 10px;
  padding: 2px;
  border-radius: 50%;
  &:hover {
    background: var(--color-bg-hover);
  }
}
</style>
