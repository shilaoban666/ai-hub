import { http } from '@/utils/request'
import type { Collection, CollectionDetail, IndexType, MilvusConnection, MilvusOverview, VectorSearchHit, VectorSearchMode, VectorSearchStages, VectorTrend } from '@/types/models'

export const vectorApi = {
  connection: () => http.get<MilvusConnection>('/vector/connection'),
  testConnection: () => http.post<{ ok: boolean; latencyMs: number }>('/vector/connection/test'),
  overview: () => http.get<MilvusOverview>('/vector/overview'),
  collections: () => http.get<Collection[]>('/vector/collections'),
  collection: (name: string) => http.get<CollectionDetail>(`/vector/collections/${encodeURIComponent(name)}`),
  load: (name: string) => http.post<Collection>(`/vector/collections/${encodeURIComponent(name)}/load`),
  release: (name: string) => http.post<Collection>(`/vector/collections/${encodeURIComponent(name)}/release`),
  rebuild: (name: string, confirmName: string, indexType?: IndexType) =>
    http.post<Collection>(`/vector/collections/${encodeURIComponent(name)}/rebuild`, { confirmName, indexType }),
  clear: (name: string, confirmName: string) =>
    http.post<Collection>(`/vector/collections/${encodeURIComponent(name)}/clear`, { confirmName }),
  trend: () => http.get<VectorTrend>('/vector/trend', { days: 30 }),
  search: (p: { mode?: VectorSearchMode; userId?: string; collection?: string; text: string; topK: number; params?: Record<string, number> }) =>
    http.post<{ hits: VectorSearchHit[]; tookMs: number; mode?: VectorSearchMode; stages?: VectorSearchStages }>('/vector/search', p),
}
