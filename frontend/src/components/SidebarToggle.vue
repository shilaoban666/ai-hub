<template>
  <el-tooltip :enterable="false" :trigger-keys="[]" :placement="collapsed ? 'right' : 'bottom'">
    <template #content><span class="sidebar-toggle-tip">{{ label }}<ShortcutKeys name="toggleSidebar" /></span></template>
    <button class="sidebar-toggle" type="button" :aria-label="label" :aria-expanded="!collapsed" :aria-controls="controls" @click="$emit('toggle')">
      <el-icon><Expand v-if="collapsed" /><Fold v-else /></el-icon>
    </button>
  </el-tooltip>
</template>

<script setup>
import { computed } from 'vue'
import { Expand, Fold } from '@element-plus/icons-vue'
import ShortcutKeys from './ShortcutKeys.vue'

const props = defineProps({ collapsed: Boolean, controls: { type: String, default: undefined } })
defineEmits(['toggle'])
const label = computed(() => props.collapsed ? '展开侧栏' : '收起侧栏')
</script>

<style scoped>
.sidebar-toggle { display: grid; place-items: center; flex-shrink: 0; width: 32px; height: 32px; padding: 0; border: 0; border-radius: 8px; color: #6b7079; background: transparent; cursor: pointer; font-size: 17px; }
.sidebar-toggle:hover { color: #202329; background: #e8e8e8; }
.sidebar-toggle:focus-visible { outline: 2px solid #858585; outline-offset: -2px; }
.sidebar-toggle-tip { display: inline-flex; align-items: center; gap: 8px; }
</style>
