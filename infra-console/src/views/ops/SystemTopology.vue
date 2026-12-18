<script setup lang="ts">
/**
 * 系统资源树（Argo CD 风格）：机器人服务 → 接入（钉钉长连接、管理后台）与依赖（数据库、Redis、冷存储、主模型、向量化、向量库、知识库同步）。
 * 心形 = 组件健康状态，红色标签 = 该组件触发中的告警数；⋮ 看检查明细。
 */
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import {
  ApiOutlined,
  CloudServerOutlined,
  ClusterOutlined,
  DatabaseOutlined,
  DesktopOutlined,
  DingtalkOutlined,
  NodeIndexOutlined,
  RobotOutlined,
  SyncOutlined,
  ThunderboltOutlined,
} from '@ant-design/icons-vue'
import type { Component } from 'vue'
import ResourceTree from '@/components/ResourceTree.vue'
import type { HealthComponent, HealthStatus, OpsAlert } from '@/types/ops'
import type { TreeHealth, TreeNode, TreeTag } from '@/types/tree'

const props = defineProps<{ health: HealthComponent[]; firing: OpsAlert[] }>()
const { t } = useI18n()

const HEALTH: Record<HealthStatus, TreeHealth> = { ok: 'healthy', warn: 'missing', down: 'degraded', off: 'suspended' }
/** 告警类型 → 出问题的组件；没列出的算在机器人服务上 */
const ALERT_COMPONENT: Record<string, string> = {
  db_down: 'database', dingtalk_down: 'dingtalk', llm_down: 'llm', redis_down: 'redis', cold_down: 'cold',
  extract_failing: 'llm', llm_budget: 'llm', recall_slow: 'redis', recall_errors: 'redis',
  vector_down: 'vector', kbsync_banned: 'kbsync', kbsync_budget: 'kbsync', kbsync_backlog: 'kbsync',
}
/** 组件：图标、资源类型标签；顺序即显示顺序 */
const COMPONENTS: Array<{ key: string; icon: Component; kind: string }> = [
  { key: 'dingtalk', icon: DingtalkOutlined, kind: 'stream' },
  { key: 'database', icon: DatabaseOutlined, kind: 'postgresql' },
  { key: 'redis', icon: ThunderboltOutlined, kind: 'redis' },
  { key: 'cold', icon: CloudServerOutlined, kind: 'oss' },
  { key: 'llm', icon: RobotOutlined, kind: 'llm' },
  { key: 'embedding', icon: NodeIndexOutlined, kind: 'embedding' },
  { key: 'vector', icon: ClusterOutlined, kind: 'milvus' },
  { key: 'kbsync', icon: SyncOutlined, kind: 'queue' },
]
const RANK: TreeHealth[] = ['degraded', 'missing', 'progressing', 'unknown', 'suspended', 'healthy']

const tree = computed<TreeNode[]>(() => {
  const byKey = new Map(props.health.map((c) => [c.key, c]))
  const alerts = new Map<string, number>()
  for (const a of props.firing) {
    const key = ALERT_COMPONENT[a.kind] ?? 'service'
    alerts.set(key, (alerts.get(key) ?? 0) + 1)
  }
  const alertTag = (key: string): TreeTag[] => (alerts.get(key) ? [{ text: t('ops.topo.alerts', { n: alerts.get(key) }), tone: 'danger' }] : [])

  const children: TreeNode[] = COMPONENTS.map(({ key, icon, kind }) => {
    const c = byKey.get(key)
    const extra: string[] = []
    if (c?.latencyMs != null) extra.push(`${c.latencyMs} ms`)
    if (c?.connections != null) extra.push(t('ops.topo.connections', { n: c.connections }))
    return {
      id: key, parent: 'service', title: t(`ops.health.${key}`), icon, kind, testId: 'topo-component',
      health: c ? HEALTH[c.status] : 'unknown',
      tags: [...alertTag(key), ...extra],
      details: [
        { label: t('common.status'), value: c ? t(`ops.health.status.${c.status}`) : '-' },
        { label: t('common.detail'), value: c?.detail || '-' },
      ],
    }
  })
  children.push({
    id: 'admin', parent: 'service', title: t('ops.topo.admin'), icon: DesktopOutlined, kind: 'web', health: 'healthy',
    details: [{ label: t('common.detail'), value: t('ops.topo.adminDesc') }],
  })
  // 服务自身：子组件里最差的状态（未启用的不算），加上记在服务上的告警
  const worst = children.map((c) => c.health ?? 'unknown').filter((h) => h !== 'suspended')
    .sort((a, b) => RANK.indexOf(a) - RANK.indexOf(b))[0] ?? 'healthy'
  const service: TreeNode = {
    id: 'service', title: t('ops.topo.service'), icon: ApiOutlined, kind: 'service', testId: 'topo-service',
    health: alerts.get('service') ? 'degraded' : worst, sync: props.firing.length ? 'outOfSync' : 'synced',
    tags: [...alertTag('service'), ...(props.firing.length ? [] : [t('ops.topo.noAlerts')])],
    details: [{ label: t('common.detail'), value: t('ops.topo.serviceDesc') }],
  }
  return [service, ...children]
})
</script>

<template>
  <ResourceTree :nodes="tree" :label="$t('ops.topo.title')" data-test="ops-topology" />
</template>
