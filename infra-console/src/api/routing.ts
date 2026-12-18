import { http } from '@/utils/request'
import type { CloudModel, LocalModel, RouteTrace, RoutingOverview, TraceFilter, TracePage, TraceQuery, TraceStats } from '@/types/routing'

/** 路由管理：本期始终走演示数据（见 utils/runtime.ts 的 MOCK_ONLY_MODULES） */
export const routingApi = {
  overview: () => http.get<RoutingOverview>('/routing/overview'),
  localModels: () => http.get<LocalModel[]>('/routing/local-models'),
  updateLocal: (id: string, patch: Partial<Pick<LocalModel, 'replicas' | 'status' | 'weight'>>) => http.put<LocalModel>(`/routing/local-models/${id}`, patch),
  cloudModels: () => http.get<CloudModel[]>('/routing/cloud-models'),
  updateCloud: (id: string, patch: Partial<Pick<CloudModel, 'enabled' | 'weight'>>) => http.put<CloudModel>(`/routing/cloud-models/${id}`, patch),
  traces: (q: TraceQuery) => http.get<TracePage>('/routing/traces', q),
  traceStats: (f: TraceFilter) => http.get<TraceStats>('/routing/traces/stats', f),
  trace: (id: string) => http.get<RouteTrace>(`/routing/traces/${id}`),
  /** 恢复演示数据（清掉本浏览器里保存的修改） */
  reset: () => http.post<{ ok: boolean }>('/routing/reset'),
}
