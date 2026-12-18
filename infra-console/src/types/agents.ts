import type { AgentStats } from '@/types/insight'
import type { RobotOverview } from './models'

/** Agent 卡片：概览 + 接入渠道 + 记忆开关（多 Agent 前只有 kb-assistant） */
export interface AgentSummary extends RobotOverview {
  id: string
  channels: string[]
  streamConnections: number
  memoryEnabled: boolean
  /** 卡片指标：服务人数（近 30 天）、近 7 天业务提问（及前 7 天）、近 7 天有效解决率；驾驶舱未就绪时为 null */
  stats: AgentStats | null
}
