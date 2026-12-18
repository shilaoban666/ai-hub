<template>
  <router-link :to="homePath" class="shell-brand" :title="homeLabel" :aria-label="homeLabel">
    <strong>{{ displayName }}</strong>
  </router-link>
</template>

<script setup>
import { computed } from 'vue'
import { useRoute } from 'vue-router'

const route = useRoute()
const inWorkspace = computed(() => route.path.startsWith('/workspace'))
const displayName = computed(() => inWorkspace.value ? 'AI Hub 工作台' : 'AI Hub 管理后台')
// The brand returns to the start of the current area, in the same tab.
const homePath = computed(() => inWorkspace.value ? '/workspace/chat' : '/admin')
const homeLabel = computed(() => inWorkspace.value ? '回到工作台首页' : '回到管理后台首页')
</script>

<style scoped>
.shell-brand { display: flex; align-items: center; min-width: 0; color: #202329; text-decoration: none; border-radius: 4px; }
.shell-brand:focus-visible { outline: 2px solid var(--shell-accent, #292d33); outline-offset: 2px; }
.shell-brand strong { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-size: 14px; font-weight: 600; line-height: 20px; }
</style>
