<script setup lang="ts">
import { useAppStore } from '@/stores/app'
defineProps<{ visible: boolean; saving?: boolean }>()
const emit = defineEmits<{ save: []; reset: [] }>()
const app = useAppStore()
</script>

<template>
  <Teleport to="body">
    <Transition name="slide-up">
      <div
        v-if="visible"
        class="footer-toolbar"
        :style="{ left: app.sidebarCollapsed ? 'var(--sidebar-collapsed)' : 'var(--sidebar-width)' }"
        data-test="footer-toolbar"
      >
        <span class="ft-tip"><slot>{{ $t('common.unsavedTip') }}</slot></span>
        <a-button data-test="footer-reset" @click="emit('reset')">{{ $t('common.reset') }}</a-button>
        <a-button type="primary" :loading="saving" data-test="footer-save" @click="emit('save')">{{ $t('common.save') }}</a-button>
      </div>
    </Transition>
  </Teleport>
</template>

<style scoped>
.footer-toolbar {
  position: fixed;
  right: 0;
  bottom: 0;
  height: 56px;
  display: flex;
  align-items: center;
  justify-content: flex-end;
  gap: var(--space-2);
  padding: 0 var(--space-6);
  background: var(--color-bg-card);
  border-top: 1px solid var(--color-border);
  box-shadow: 0 -4px 12px rgba(0, 0, 0, 0.04);
  z-index: 100;
  transition: left var(--dur-base) var(--ease);
}
.ft-tip {
  margin-right: auto;
  color: var(--color-warning);
}
</style>
