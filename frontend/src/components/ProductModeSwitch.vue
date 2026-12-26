<template>
  <nav class="product-mode-switch" :class="{ 'product-mode-switch--compact': compact }" aria-label="切换工作台和管理后台">
    <el-tooltip v-for="mode in modes" :key="mode.to" :disabled="!compact" :content="mode.label" placement="right" :enterable="false" :trigger-keys="[]">
      <router-link
        :to="mode.to"
        class="product-mode-switch__item"
        :class="{ 'is-active': mode.active }"
        :aria-current="mode.active ? 'page' : undefined"
        :aria-label="mode.label"
        @click="$emit('navigate')"
      >
        <el-icon aria-hidden="true"><component :is="mode.icon" /></el-icon>
        <span v-if="!compact">{{ mode.label }}</span>
      </router-link>
    </el-tooltip>
  </nav>
</template>

<script setup>
import { computed } from 'vue'
import { useRoute } from 'vue-router'
import { ChatDotRound, Setting } from '@element-plus/icons-vue'

defineProps({ compact: Boolean })
defineEmits(['navigate'])
const route = useRoute()
const modes = computed(() => [
  { to: '/workspace/chat', label: '工作台', icon: ChatDotRound, active: route.path.startsWith('/workspace') },
  { to: '/admin', label: '管理后台', icon: Setting, active: route.path.startsWith('/admin') },
])
</script>

<style scoped>
.product-mode-switch { display: grid; grid-template-columns: 1fr 1fr; flex-shrink: 0; gap: 2px; margin: 0 16px 10px; padding: 3px; border-radius: 9px; background: #ebebeb; }
.product-mode-switch__item { display: flex; align-items: center; justify-content: center; gap: 6px; min-height: 28px; border-radius: 7px; color: #6b7079; font-size: 13px; text-decoration: none; transition: background .15s, color .15s; }
.product-mode-switch__item .el-icon { font-size: 15px; }
.product-mode-switch__item:hover { color: #202329; }
.product-mode-switch__item:focus-visible { outline: 2px solid #409eff; outline-offset: 1px; }
.product-mode-switch__item.is-active { color: #202329; background: #fff; font-weight: 500; box-shadow: 0 1px 2px rgba(31, 35, 41, .12); }
.product-mode-switch__item.is-active .el-icon { color: #409eff; }
.product-mode-switch--compact { grid-template-columns: 1fr; margin: 0 auto 8px; }
.product-mode-switch--compact .product-mode-switch__item { width: 36px; min-height: 34px; }
@media (prefers-reduced-motion: reduce) { .product-mode-switch__item { transition: none; } }
</style>
