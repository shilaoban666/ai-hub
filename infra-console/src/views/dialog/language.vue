<script setup lang="ts">
/** 聊天设置 → 聊天言语偏好：语气、回答长度、引用 / Markdown / 流式输出、敏感词与拒答话题。 */
import PreferenceForm from './PreferenceForm.vue'

defineOptions({ name: 'DialogLanguage' })
</script>

<template>
  <PreferenceForm part="language" />
</template>
