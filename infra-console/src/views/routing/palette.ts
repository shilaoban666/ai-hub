import type { CloudRole, LocalModelKind } from '@/types/routing'

/** 路由管理各页面共用的配色：拓扑图、图表、图例保持一致 */
export const KIND_HEX: Record<LocalModelKind, string> = { finetuned: '#722ed1', base: '#1677ff', embedding: '#13c2c2', rerank: '#2f54eb' }
export const ROLE_HEX: Record<CloudRole, string> = { direct: '#1677ff', overflow: '#fa8c16', fallback: '#722ed1' }
export const CLOUD_HEX = '#722ed1'
