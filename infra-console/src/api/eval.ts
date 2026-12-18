import { http } from '@/utils/request'
import type { PageResult } from '@/types/models'
import type {
  EvalCasePayload,
  EvalCaseRow,
  EvalCaseStatus,
  EvalCompare,
  EvalDataset,
  EvalMode,
  EvalOverrides,
  EvalOverview,
  EvalRun,
  EvalRunDetail,
  EvalVariant,
  OnlineQuality,
  QualityBoard,
  BlindPairs,
  BlindPick,
  BlindResult,
  SamplingSettings,
  SemanticCacheOverview,
} from '@/types/eval'

/** 检索质量测评（后端 admin/routes_eval.py） */
export const evalApi = {
  datasets: () => http.get<EvalDataset[]>('/eval/datasets'),
  cases: (q: { dataset?: string; status?: string; keyword?: string; tag?: string; page?: number; pageSize?: number }) =>
    http.get<PageResult<EvalCaseRow>>('/eval/cases', q),
  createCase: (dataset: string, payload: EvalCasePayload, status: EvalCaseStatus = 'draft') =>
    http.post<EvalCaseRow>('/eval/cases', { dataset, payload, status }),
  updateCase: (id: string, p: { payload?: EvalCasePayload; status?: EvalCaseStatus }) => http.put<EvalCaseRow>(`/eval/cases/${id}`, p),
  importCases: (dataset: string) => http.post<{ imported: number }>('/eval/cases/import', { dataset }),
  fromMessage: (messageId: number | string, dataset = 'rag_golden.v1') =>
    http.post<EvalCaseRow>(`/eval/cases/from-message/${messageId}`, { dataset }),
  startRun: (p: { dataset: string; mode: EvalMode; variant: EvalVariant; limit?: number; overrides?: EvalOverrides }) =>
    http.post<{ id: string; caseCount: number }>('/eval/runs', p),
  runs: (q: { dataset?: string; page?: number; pageSize?: number } = {}) => http.get<PageResult<EvalRun>>('/eval/runs', q),
  run: (id: string, failedOnly = false) => http.get<EvalRunDetail>(`/eval/runs/${id}`, failedOnly ? { failed: 1 } : undefined),
  compare: (a: string, b: string) => http.get<EvalCompare>('/eval/compare', { a, b }),
  blind: (old: string, newer: string) => http.get<BlindPairs>('/eval/blind', { old, new: newer }),
  blindVote: (old: string, newer: string, caseId: string, pick: BlindPick) => http.post<BlindResult>('/eval/blind', { old, new: newer, caseId, pick }),
  overview: (dataset: string) => http.get<EvalOverview>('/eval/overview', { dataset }),
  /** 线上：本周 vs 上周找到率 / 差评率、本周最差问题、零命中排行 */
  /** 检索质量看板（docs/25 §6） */
  dashboard: (days = 7) => http.get<QualityBoard>('/eval/dashboard', { days }),
  online: (days = 7, limit = 10) => http.get<OnlineQuality>('/eval/online', { days, limit }),
  sampling: () => http.get<SamplingSettings>('/eval/online/sampling'),
  saveSampling: (p: Partial<SamplingSettings>) => http.put<SamplingSettings>('/eval/online/sampling', p),
  semanticCache: () => http.get<SemanticCacheOverview>('/eval/semantic-cache'),
  saveSemanticCache: (p: { enabled: boolean; threshold: number; ttlHours: number }) => http.put<SemanticCacheOverview>('/eval/semantic-cache', p),
  clearSemanticCache: () => http.post<SemanticCacheOverview>('/eval/semantic-cache/clear'),
}
