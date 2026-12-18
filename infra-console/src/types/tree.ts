/** 资源树（components/ResourceTree.vue）的数据结构：参考 Argo CD 的资源树，从左到右按父子关系排列 */
import type { Component } from 'vue'

/** 健康状态：正常 / 进行中 / 异常 / 暂停或未启用 / 缺失或降级 / 未知 */
export type TreeHealth = 'healthy' | 'progressing' | 'degraded' | 'suspended' | 'missing' | 'unknown'
/** 期望状态是否达成：已同步 / 未同步（如副本未全部就绪） */
export type TreeSync = 'synced' | 'outOfSync'

/** 卡片右下角的小标签；tone 用于需要提醒的标签（如告警数） */
export type TreeTag = string | { text: string; tone?: 'success' | 'warning' | 'danger' | 'primary' }

export interface TreeNode {
  id: string
  /** 父节点 id；没有父节点的是根（画成圆形图标） */
  parent?: string
  title: string
  icon: Component
  /** 资源类型，显示在最右边的标签，如 deployment / pod */
  kind: string
  tags?: TreeTag[]
  health?: TreeHealth
  sync?: TreeSync
  /** 默认收起：在父节点下显示「显示 N 个隐藏资源」，点开后显示 */
  hidden?: boolean
  /** 右上角 ⋮ 弹出的详情 */
  details?: Array<{ label: string; value: string }>
  testId?: string
}
