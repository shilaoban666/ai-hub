<script setup lang="ts">
/**
 * 记忆三层存储（Argo CD 风格资源树）：记忆系统 → 温层（PostgreSQL，生效的记忆）→ 热层（Redis 缓存）/ 冷层（OSS 归档）。
 * 箭头方向即数据流向：温层回填热层、温层归档到冷层；标签上是容量和近 N 天的流动次数，⋮ 看明细。
 */
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { CloudServerOutlined, DatabaseOutlined, ReadOutlined, ThunderboltOutlined } from '@ant-design/icons-vue'
import ResourceTree from '@/components/ResourceTree.vue'
import type { MemoryTiers } from '@/types/memorySystem'
import type { TreeHealth, TreeNode } from '@/types/tree'
import { fmtBytes, fmtNumber } from '@/utils/format'

const props = defineProps<{ tiers: MemoryTiers }>()
const { t } = useI18n()

const tree = computed<TreeNode[]>(() => {
  const { hot, warm, cold, flows, days } = props.tiers
  const n = (v: number) => fmtNumber(v)
  const hotOn = hot.backend !== 'none' && hot.configured !== false
  const coldOn = cold.backend !== 'none'
  const state = (on: boolean, ok?: boolean): TreeHealth => (!on ? 'suspended' : ok === false ? 'degraded' : 'healthy')
  const hotHealth = state(hotOn, hot.available)
  const coldHealth = state(coldOn, cold.available)

  return [
    {
      id: 'memory', title: t('robot.memory.topo.root'), icon: ReadOutlined, kind: 'memory', testId: 'memory-tier-root',
      health: hotHealth === 'degraded' || coldHealth === 'degraded' ? 'missing' : 'healthy', sync: 'synced',
      tags: [t('robot.memory.topo.written', { n: n(flows.written), d: days }), t('robot.memory.topo.recalled', { n: n(flows.recalled), d: days })],
      details: [
        { label: t('robot.memory.topo.recallP95'), value: `${flows.recallP95Ms} ms` },
        { label: t('robot.memory.topo.chatsLabel'), value: n(warm.chats) },
      ],
    },
    {
      id: 'hot', parent: 'warm', title: t('robot.memory.topo.hot'), icon: ThunderboltOutlined, kind: 'redis', testId: 'memory-tier',
      health: hotHealth,
      tags: hotOn ? [t('robot.memory.topo.hit', { p: Math.round(hot.hitRatio * 100) }), ...(hot.usedMemory ? [hot.usedMemory] : [])] : [t('robot.memory.topo.off')],
      details: [
        { label: t('robot.memory.topo.address'), value: hotOn ? (hot.address ?? '-') : t('robot.memory.topo.hotOff') },
        { label: t('robot.memory.topo.usedMemory'), value: hot.usedMemory ? `${hot.usedMemory}${hot.maxMemory ? ` / ${hot.maxMemory}` : ''}` : '-' },
        ...(hot.lastError ? [{ label: t('common.status'), value: hot.lastError }] : []),
      ],
    },
    {
      id: 'warm', parent: 'memory', title: t('robot.memory.topo.warm'), icon: DatabaseOutlined, kind: 'postgresql', testId: 'memory-tier',
      health: 'healthy',
      tags: [t('robot.memory.topo.items', { n: n(warm.total) }), t('robot.memory.topo.users', { n: n(warm.users) })],
      details: [
        { label: t('robot.memory.topo.activeLabel'), value: n(warm.total) },
        { label: t('robot.memory.topo.supersededLabel'), value: n(warm.superseded) },
        { label: t('robot.memory.topo.chatsInDbLabel'), value: n(Math.max(0, warm.chats - warm.chatsArchived)) },
      ],
    },
    {
      id: 'cold', parent: 'warm', title: t('robot.memory.topo.cold'), icon: CloudServerOutlined, kind: coldOn ? cold.backend : 'cold', testId: 'memory-tier',
      health: coldHealth,
      tags: coldOn
        ? [fmtBytes(cold.bytes), t('robot.memory.topo.archived', { n: n(flows.archived + flows.chatsArchived) }), ...(flows.restored ? [t('robot.memory.topo.restored', { n: n(flows.restored) })] : [])]
        : [t('robot.memory.topo.off')],
      details: [
        { label: t('robot.memory.topo.objectsLabel'), value: `${n(cold.objects)}${cold.truncated ? '+' : ''}` },
        { label: t('robot.memory.topo.splitLabel'), value: t('robot.memory.topo.coldSplit', { m: n(cold.byKind.memory.objects), c: n(cold.byKind.chat.objects) }) },
        { label: t('robot.memory.topo.location'), value: cold.location || '-' },
        ...(cold.lastError ? [{ label: t('common.status'), value: cold.lastError }] : []),
        ...(flows.purged ? [{ label: t('robot.memory.topo.purgedLabel'), value: n(flows.purged) }] : []),
      ],
    },
  ]
})
</script>

<template>
  <div data-test="memory-topology">
    <ResourceTree :nodes="tree" :label="$t('robot.memory.topo.title')" />
    <p class="text-3 small hint">{{ $t('robot.memory.topo.hint', { d: tiers.days }) }}</p>
  </div>
</template>

<style scoped>
.hint {
  margin: var(--space-2) 0 0;
}
</style>
