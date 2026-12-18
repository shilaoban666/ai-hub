<script setup lang="ts">
import { computed } from 'vue'
import { LoadingOutlined } from '@ant-design/icons-vue'

/** 统一状态色与文案 */
const props = defineProps<{ status: string; progress?: number; reason?: string }>()

const MAP: Record<string, { color: string; key: string; spin?: boolean }> = {
  running: { color: 'success', key: 'status.running' },
  online: { color: 'success', key: 'status.online' },
  offline: { color: 'default', key: 'status.offline' },
  enabled: { color: 'success', key: 'status.enabled' },
  disabled: { color: 'default', key: 'status.disabled' },
  ready: { color: 'success', key: 'status.ready' },
  healthy: { color: 'success', key: 'status.healthy' },
  loaded: { color: 'success', key: 'status.loaded' },
  unloaded: { color: 'default', key: 'status.unloaded' },
  queued: { color: 'default', key: 'status.queued', spin: true },
  parsing: { color: 'processing', key: 'status.parsing', spin: true },
  chunking: { color: 'processing', key: 'status.chunking', spin: true },
  embedding: { color: 'processing', key: 'status.embedding', spin: true },
  indexing: { color: 'processing', key: 'status.indexing', spin: true },
  syncing: { color: 'processing', key: 'status.syncing', spin: true },
  failed: { color: 'error', key: 'status.failed' },
  error: { color: 'error', key: 'status.error' },
}
const cfg = computed(() => MAP[props.status] ?? { color: 'default', key: props.status })
</script>

<template>
  <a-tooltip :title="reason">
    <a-tag :color="cfg.color" class="status-tag" :data-status="status">
      <LoadingOutlined v-if="cfg.spin" class="spin" />
      {{ $te(cfg.key) ? $t(cfg.key) : status }}
      <span v-if="cfg.spin && progress != null" class="pct">{{ progress }}%</span>
    </a-tag>
  </a-tooltip>
</template>

<style scoped>
.status-tag {
  margin: 0;
}
.spin {
  margin-right: 2px;
}
.pct {
  margin-left: 4px;
  font-variant-numeric: tabular-nums;
}
</style>
