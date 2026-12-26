<template>
  <span class="shortcut-keys" aria-hidden="true"><kbd v-for="key in keys" :key="key">{{ key }}</kbd></span>
</template>

<script setup>
import { computed } from 'vue'
import { SHORTCUTS, shortcutKeys } from '@/utils/shortcuts'

const props = defineProps({ name: { type: String, required: true } })
const keys = computed(() => shortcutKeys(SHORTCUTS[props.name]))
</script>

<style scoped>
.shortcut-keys { display: inline-flex; flex-shrink: 0; gap: 3px; }
.shortcut-keys kbd { min-width: 18px; padding: 0 5px; border: 1px solid #e0e2e6; border-radius: 5px; color: #7b8088; background: #fff; font: inherit; font-size: 11px; line-height: 18px; text-align: center; box-sizing: border-box; }
</style>
