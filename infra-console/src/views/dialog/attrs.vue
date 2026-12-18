<script setup lang="ts">
/** 聊天设置 → 聊天属性设置：人设、欢迎语与推荐问题、未命中处理、钉钉卡片、生效范围。 */
import PreferenceForm from './PreferenceForm.vue'

defineOptions({ name: 'DialogAttrs' })
</script>

<template>
  <PreferenceForm part="attrs" />
</template>
