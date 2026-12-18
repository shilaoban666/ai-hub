<script setup lang="ts">
import { useRouter } from 'vue-router'
import { firstAccessiblePath } from '@/router/guards'
defineOptions({ name: 'ErrorNotFound' })
const router = useRouter()
</script>

<template>
  <a-result status="404" :title="$t('error.404.title')" :sub-title="$t('error.404.desc')" data-test="page-404">
    <template #extra>
      <a-button type="primary" @click="router.replace(firstAccessiblePath())">{{ $t('error.home') }}</a-button>
    </template>
  </a-result>
</template>
