<script setup lang="ts">
import { ref } from 'vue'
import { DownOutlined, UpOutlined } from '@ant-design/icons-vue'

defineProps<{ loading?: boolean; advanced?: boolean }>()
const emit = defineEmits<{ search: []; reset: [] }>()
const expanded = ref(false)
</script>

<template>
  <div class="search-form card">
    <a-form layout="vertical" class="sf-grid" @submit.prevent="emit('search')">
      <slot />
      <template v-if="expanded"><slot name="advanced" /></template>
      <div class="sf-actions">
        <a-button type="primary" html-type="submit" :loading="loading" data-test="search-btn">{{ $t('common.search') }}</a-button>
        <a-button data-test="reset-btn" @click="emit('reset')">{{ $t('common.reset') }}</a-button>
        <a-button v-if="advanced" type="link" class="sf-toggle" data-test="toggle-advanced" @click="expanded = !expanded">
          {{ expanded ? $t('common.collapse') : $t('common.more') }}
          <UpOutlined v-if="expanded" /><DownOutlined v-else />
        </a-button>
      </div>
    </a-form>
  </div>
</template>

<style scoped lang="less">
.search-form {
  padding: var(--space-4) var(--space-6);
  margin-bottom: var(--space-4);
}
.sf-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(240px, 1fr));
  gap: 0 var(--space-4);
  align-items: end;
  :deep(.ant-form-item) {
    margin-bottom: var(--space-3);
  }
}
.sf-actions {
  display: flex;
  gap: var(--space-2);
  align-items: center;
  margin-bottom: var(--space-3);
}
.sf-toggle {
  padding: 0 4px;
}
</style>
