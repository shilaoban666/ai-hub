import type { AgentSummary } from '@/types/agents'
import type { AgentStats, InsightAgent } from '@/types/insight'
import type { MemoryConfig, RobotOverview } from '@/types/models'
import { robotState } from '../data/robot'
import { match, on } from '../router'
import './robot'
import './memory'

/** Agent 服务概况（GET /agents 的卡片与驾驶舱总览共用同一组数字） */
const STATS: AgentStats = { servedUsers: 132, questions7d: 612, questions7dPrev: 571, effectiveRate: 0.72 }

/** 与后端 GET /agents 同结构：由默认 Agent 的概览拼出 */
on('GET', '/agents', async (ctx) => {
  const run = async <T>(method: string, path: string) => {
    const m = match(method, path)!
    return (await m.route.handler({ ...ctx, params: m.params, query: {} })) as T
  }
  const overview = await run<RobotOverview>('GET', '/robot/overview')
  const memory = await run<MemoryConfig>('GET', '/robot/memory/config')
  const agent: AgentSummary = { id: 'kb-assistant', ...overview, channels: ['dingtalk'], streamConnections: 2, memoryEnabled: !!memory.enabled,
    stats: { ...STATS } }
  return [agent]
})

/** 与后端 GET /insight/agent 同结构：驾驶舱总览顶部的 Agent 实时服务概况 */
on('GET', '/insight/agent', (): InsightAgent => ({ name: robotState.name, ...STATS }))
