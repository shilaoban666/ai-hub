import { http } from '@/utils/request'
import type { AgentSummary } from '@/types/agents'
import type { AgenticConfig, AgenticQuickEval, AgenticStats, AgenticTermSuggest, AgenticTryResult, ShadowPick, ShadowReport } from '@/types/models'

export const agentsApi = {
  list: () => http.get<AgentSummary[]>('/agents'),
  agentic: (id: string) => http.get<AgenticConfig>(`/agents/${id}/agentic`),
  saveAgentic: (id: string, cfg: AgenticConfig) => http.put<AgenticConfig>(`/agents/${id}/agentic`, cfg),
  /** 保存前快速评测：测评集前 100 条，当前配置 vs 待保存配置（检索模式） */
  quickEval: (id: string, config: AgenticConfig, dataset?: string) =>
    http.post<AgenticQuickEval>(`/agents/${id}/agentic/quick-eval`, { config, dataset }, { timeout: 180000 }),
  /** 从知识库挖掘术语表建议（只读；采纳后随「保存」写回） */
  terms: (id: string) => http.get<AgenticTermSuggest>(`/agents/${id}/agentic/terms`, undefined, { timeout: 60000 }),
  /** 采纳术语：同义词行（「口语=标准词」）并进术语表、专有名词并进强信号词，立即生效 */
  adoptTerms: (id: string, p: { synonyms?: string[]; terms?: string[] }) => http.post<AgenticConfig>(`/agents/${id}/agentic/terms`, p),
  tryAgentic: (id: string, question: string, asUserId?: string) =>
    http.post<AgenticTryResult>(`/agents/${id}/agentic/try`, { question, asUserId }, { timeout: 60000 }),
  /** 近 N 天的 Agentic 运行概况（属于数据分析模块） */
  agenticStats: (days = 7) => http.get<AgenticStats>('/analysis/agentic', { days }),
  /** 影子对比报告：配对指标、上线检查、待盲判的配对 */
  shadowReport: (days = 3) => http.get<ShadowReport>('/analysis/agentic/shadow', { days }),
  shadowJudge: (traceId: string, pick: ShadowPick) => http.post<{ traceId: string; pick: ShadowPick }>(`/analysis/agentic/shadow/${traceId}/judge`, { pick }),
}
