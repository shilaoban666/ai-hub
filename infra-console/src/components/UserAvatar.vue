<script setup lang="ts">
withDefaults(defineProps<{ name?: string; color?: string; size?: number }>(), { name: '', color: '#0089ff', size: 28 })
</script>

<template>
  <span class="ua" :style="{ width: `${size}px`, height: `${size}px`, background: color, fontSize: `${Math.round(size * 0.42)}px` }">
    {{ name ? name.slice(-2) : '?' }}
  </span>
</template>

<style scoped>
.ua {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  border-radius: 50%;
  color: #fff;
  flex-shrink: 0;
  font-weight: 500;
  letter-spacing: -0.5px;
  user-select: none;
}
</style>
