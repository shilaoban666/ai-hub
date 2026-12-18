<script setup lang="ts">
import { useRouter } from 'vue-router'
import { firstAccessiblePath } from '@/router/guards'
defineOptions({ name: 'ErrorForbidden' })
const router = useRouter()
</script>

<template>
  <a-result status="403" :title="$t('error.403.title')" :sub-title="$t('error.403.desc')" data-test="page-403">
    <template #extra>
      <a-button type="primary" @click="router.replace(firstAccessiblePath())">{{ $t('error.home') }}</a-button>
    </template>
  </a-result>
</template>
