<script setup lang="ts">
/**
 * K8s 资源树（Argo CD 风格）：集群 → Deployment（每个模型版本一个）→ Pod（每个副本，标出调度到的 GPU 节点）。
 * Service 默认收起在「显示隐藏资源」里。节点的 GPU / 显存 / CPU / 内存在下方「节点详情」。
 */
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { ApartmentOutlined, ClusterOutlined, CodeSandboxOutlined, SyncOutlined } from '@ant-design/icons-vue'
import ResourceTree from '@/components/ResourceTree.vue'
import type { GpuNode, K8sPod, K8sService } from '@/types/routing'
import type { TreeHealth, TreeNode } from '@/types/tree'

const props = defineProps<{
  cluster: { name: string; version: string }
  nodes: GpuNode[]
  services: K8sService[]
  pods: K8sPod[]
}>()
const { t } = useI18n()

const tree = computed<TreeNode[]>(() => {
  const nodeByName = new Map(props.nodes.map((n) => [n.name, n]))
  const out: TreeNode[] = []
  let clusterHealth: TreeHealth = 'healthy'

  for (const s of props.services) {
    const pods = props.pods.filter((p) => p.service === s.name)
    const ready = pods.filter((p) => p.phase === 'Running').length
    const health: TreeHealth = ready === pods.length ? 'healthy' : 'progressing'
    if (health !== 'healthy') clusterHealth = 'progressing'
    const namespace = nodeByName.get(pods[0]?.node ?? '')?.namespace ?? '-'
    out.push({
      id: `deploy:${s.name}`, parent: 'cluster', title: s.name, icon: SyncOutlined, kind: 'deployment', testId: 'k8s-deployment',
      tags: [`${ready}/${s.replicas}`, `${s.qps} QPS`], health, sync: ready === s.replicas ? 'synced' : 'outOfSync',
      details: [
        { label: 'Namespace', value: namespace },
        { label: t('routing.local.kind'), value: t(`routing.kind.${s.kind}`) },
        { label: t('routing.local.replicas'), value: `${ready}/${s.replicas}` },
        { label: 'QPS', value: String(s.qps) },
      ],
    })
    out.push({
      id: `svc:${s.name}`, parent: 'cluster', title: s.name, icon: ApartmentOutlined, kind: 'service', hidden: true,
      tags: [`${s.qps} QPS`], health: ready ? 'healthy' : 'progressing',
      details: [{ label: 'Namespace', value: namespace }, { label: 'Endpoints', value: String(ready) }],
    })
    for (const p of pods) {
      const running = p.phase === 'Running'
      const node = nodeByName.get(p.node)
      out.push({
        id: `pod:${p.name}`, parent: `deploy:${s.name}`, title: p.name, icon: CodeSandboxOutlined, kind: 'pod', testId: 'k8s-pod',
        tags: [
          running ? 'running' : { text: 'pending', tone: 'warning' },
          running ? '1/1' : '0/1',
          ...(p.restarts ? [{ text: t('routing.topo.restarts', { n: p.restarts }), tone: 'warning' as const }] : []),
        ],
        health: running ? 'healthy' : 'progressing',
        details: [
          { label: t('routing.topo.node'), value: node ? `${p.node} · ${t(`routing.nodeStatus.${node.status}`)}` : p.node },
          { label: 'GPU', value: `${p.gpus} × ${node?.gpu ?? '-'}` },
          { label: 'QPS', value: String(p.qps) },
          { label: t('routing.topo.restartsLabel'), value: String(p.restarts) },
        ],
      })
    }
  }

  const gpus = props.nodes.reduce((s, n) => s + n.gpuCount, 0)
  out.unshift({
    id: 'cluster', title: props.cluster.name, icon: ClusterOutlined, kind: 'cluster', testId: 'k8s-cluster',
    tags: [props.cluster.version, t('routing.topo.nodes', { n: props.nodes.length })], health: clusterHealth, sync: clusterHealth === 'healthy' ? 'synced' : 'outOfSync',
    details: [
      { label: t('routing.topo.nodesLabel'), value: props.nodes.map((n) => n.name).join(', ') },
      { label: 'GPU', value: String(gpus) },
      { label: 'Deployments', value: String(props.services.length) },
      { label: 'Pods', value: String(props.pods.length) },
    ],
  })
  return out
})
</script>

<template>
  <ResourceTree :nodes="tree" :label="$t('routing.dashboard.topology')" :max-height="640" data-test="cluster-topology" />
</template>
