import { http } from '@/utils/request'
import type { AgentTrace, ChatQuery, ChatSession, ChatSessionDetail, ChatStats, PageResult, RetrievalProcess } from '@/types/models'

export const chatApi = {
  sessions: (q: ChatQuery) => http.get<PageResult<ChatSession>>('/chat/sessions', q),
  stats: (q: ChatQuery) => http.get<ChatStats>('/chat/stats', q),
  detail: (id: string) => http.get<ChatSessionDetail>(`/chat/sessions/${id}`),
  /** 回答消息的推理轨迹（Agentic） */
  trace: (messageId: string) => http.get<AgentTrace>(`/chat/messages/${messageId}/trace`),
  /** 回答的检索过程：感知与改写、候选与分数、闸门、最终引用、没被引用的原因 */
  retrieval: (messageId: string) => http.get<RetrievalProcess>(`/chat/messages/${messageId}/retrieval`),
  exportRows: (q: ChatQuery) =>
    http.post<{ rows: ChatSession[]; total: number }>('/chat/export', q, { keepOnRouteChange: true, timeout: 120000 }),
  audit: (action: string, target: string) =>
    http.post('/audit/log', { action, target }, { silent: true, keepOnRouteChange: true }),
}
