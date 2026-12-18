<script setup lang="ts">
import MenuPage from '@/components/MenuPage.vue'
import DemoTag from '@/components/DemoTag.vue'

defineOptions({ name: 'OpsIndex' })
</script>

<template>
  <MenuPage menu="ops">
    <template #extra><DemoTag /></template>
  </MenuPage>
</template>
