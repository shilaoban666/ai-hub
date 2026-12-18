import { http } from '@/utils/request'
import type {
  DeptCompare,
  FlowMatrix,
  FlowSankey,
  GapPage,
  GapStatus,
  InsightAgent,
  InsightOverview,
  InsightSettings,
  KbHealth,
  KnowledgeGap,
  Onboarding,
  ScatterPoint,
  SignalPage,
  SignalStatus,
} from '@/types/insight'

type Range = { start?: string; end?: string }

/** 领导驾驶舱（docs/17 §7.6）：只读汇总表，数据截至昨天 */
export const insightApi = {
  overview: (q: Range = {}) => http.get<InsightOverview>('/insight/overview', q),
  /** Agent 实时服务概况（服务人数 / 近 7 天提问 / 有效解决率），不随时间范围变化 */
  agent: () => http.get<InsightAgent>('/insight/agent'),
  matrix: (q: Range = {}) => http.get<FlowMatrix>('/insight/flow/matrix', q),
  sankey: (q: Range = {}) => http.get<FlowSankey>('/insight/flow/sankey', q),
  gaps: (q: { status?: string; dept?: string; page?: number; pageSize?: number } = {}) => http.get<GapPage>('/insight/gaps', q),
  updateGap: (id: string, body: { status?: Exclude<GapStatus, 'verified'>; ownerDeptId?: string }) => http.put<KnowledgeGap>(`/insight/gaps/${id}`, body),
  kbHealth: (q: Range = {}) => http.get<KbHealth>('/insight/kb-health', q),
  scatter: (q: { dept?: string; jobFamily?: string } = {}) => http.get<{ points: ScatterPoint[] }>('/insight/engagement/scatter', q),
  signals: (q: { dept?: string; signal?: string; status?: string; page?: number; pageSize?: number } = {}) =>
    http.get<SignalPage>('/insight/engagement/signals', q),
  updateSignal: (id: string, body: { status: SignalStatus; note?: string }) =>
    http.put<{ id: string; status: SignalStatus; note: string; firstAt: string | null }>(`/insight/engagement/signals/${encodeURIComponent(id)}`, body),
  onboarding: (q: { jobFamily?: string; userIds?: string[] } = {}) => http.get<Onboarding>('/insight/onboarding', q),
  compare: (q: Range = {}) => http.get<DeptCompare>('/insight/depts/compare', q),
  settings: () => http.get<InsightSettings>('/insight/settings'),
  saveSettings: (s: Partial<InsightSettings>) => http.put<InsightSettings>('/insight/settings', s),
  exportCsv: (kind: 'signals' | 'engagement' | 'gaps' | 'depts') => http.post<{ filename: string; content: string }>('/insight/export', { kind }),
  /** 立即重算最近 N 天（夜间任务会自动做） */
  rebuild: (days = 1) => http.post<{ days: number; questions?: number }>('/insight/rebuild', { days }),
}
