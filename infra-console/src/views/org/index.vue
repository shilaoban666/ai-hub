<script setup lang="ts">
import MenuPage from '@/components/MenuPage.vue'

defineOptions({ name: 'OrgIndex' })
</script>

<template>
  <MenuPage menu="org" :keep-alive="['OrgEmployees']" />
</template>
