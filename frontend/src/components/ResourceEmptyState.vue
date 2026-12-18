<template>
  <div class="resource-empty" role="status">
    <span class="resource-empty__icon" aria-hidden="true"><el-icon><component :is="icon" /></el-icon></span>
    <p class="resource-empty__title">{{ title }}</p>
    <p v-if="description" class="resource-empty__desc">{{ description }}</p>
    <div v-if="$slots.default" class="resource-empty__actions"><slot /></div>
  </div>
</template>

<script setup>
// Empty state for resource lists: says what the resource is and what to do next,
// instead of a bare "no data" line.
defineProps({
  icon: { type: [Object, Function], required: true },
  title: { type: String, required: true },
  description: { type: String, default: '' },
})
</script>

<style scoped>
.resource-empty { display: flex; flex-direction: column; align-items: center; gap: 6px; padding: 56px 24px 64px; text-align: center; }
.resource-empty__icon { display: grid; place-items: center; width: 44px; height: 44px; margin-bottom: 6px; border-radius: 12px; color: #6b7079; background: #f1f2f4; font-size: 22px; }
.resource-empty__title { margin: 0; color: #23262b; font-size: 15px; font-weight: 600; line-height: 22px; }
.resource-empty__desc { max-width: 440px; margin: 0; color: #6b7079; font-size: 13px; line-height: 21px; }
.resource-empty__actions { display: flex; gap: 8px; margin-top: 10px; }
</style>
