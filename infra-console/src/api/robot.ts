import { http } from '@/utils/request'
import type {
  ApiKey,
  DebugReply,
  MemoryAuditRow,
  MemoryConfig,
  MemoryGovernance,
  MemoryReviewResult,
  MemoryReviewRow,
  MemoryStats,
  MemoryUserDetail,
  MemoryUserRow,
  ModelConfig,
  ModelInfo,
  PreferenceConfig,
  Provider,
  QuotaConfig,
  RankItem,
  RobotOverview,
  TokenSummary,
  TokenTrendPoint,
} from '@/types/models'
import type { ArchiveFiles, ArchiveStats, MemoryTiers } from '@/types/memorySystem'

export const robotApi = {
  overview: () => http.get<RobotOverview>('/robot/overview'),
  setOnline: (online: boolean) => http.put<{ online: boolean }>('/robot/status', { online }),

  providers: () => http.get<Provider[]>('/robot/providers'),
  createProvider: (p: Partial<Provider> & { models?: string[] }) => http.post<Provider>('/robot/providers', p),
  updateProvider: (id: string, p: Partial<Provider>) => http.put<Provider>(`/robot/providers/${id}`, p),
  deleteProvider: (id: string) => http.del(`/robot/providers/${id}`),
  testProvider: (id: string) => http.post<{ ok: boolean; latencyMs: number }>(`/robot/providers/${id}/test`),

  models: () => http.get<ModelInfo[]>('/robot/models'),
  modelConfig: () => http.get<ModelConfig>('/robot/model-config'),
  saveModelConfig: (c: ModelConfig) => http.put<ModelConfig>('/robot/model-config', c),
  debug: (question: string, config: ModelConfig, modelId?: string) =>
    http.post<DebugReply>('/robot/debug', { question, config, modelId }, { timeout: 60000 }),

  tokenSummary: () => http.get<TokenSummary>('/robot/tokens/summary'),
  tokenTrend: (providerId?: string) => http.get<TokenTrendPoint[]>('/robot/tokens/trend', { days: 30, providerId }),
  keys: () => http.get<ApiKey[]>('/robot/tokens/keys'),
  createKey: (k: { name: string; providerId: string; secret: string }) => http.post<ApiKey>('/robot/tokens/keys', k),
  updateKey: (id: string, k: Partial<{ name: string; enabled: boolean; secret: string }>) =>
    http.put<ApiKey>(`/robot/tokens/keys/${id}`, k),
  deleteKey: (id: string) => http.del(`/robot/tokens/keys/${id}`),
  revealKey: (id: string, proof: { password?: string; authCode?: string }) =>
    http.post<{ secret: string }>(`/robot/tokens/keys/${id}/reveal`, proof, { silent: true }),
  testKey: (id: string) => http.post<{ ok: boolean; latencyMs: number }>(`/robot/tokens/keys/${id}/test`),
  quota: () => http.get<QuotaConfig>('/robot/tokens/quota'),
  saveQuota: (q: QuotaConfig) => http.put<QuotaConfig>('/robot/tokens/quota', q),
  ranking: () => http.get<{ depts: RankItem[]; users: RankItem[] }>('/robot/tokens/ranking'),

  preference: () => http.get<PreferenceConfig>('/robot/preference'),
  savePreference: (p: PreferenceConfig) => http.put<PreferenceConfig>('/robot/preference', p),
}

export const memoryApi = {
  config: () => http.get<MemoryConfig>('/robot/memory/config'),
  saveConfig: (c: MemoryConfig) => http.put<MemoryConfig>('/robot/memory/config', c),
  stats: () => http.get<MemoryStats>('/robot/memory/stats'),
  users: (params: { keyword?: string; page?: number; pageSize?: number }) =>
    http.get<{ list: MemoryUserRow[]; total: number; page: number; pageSize: number }>('/robot/memory/users', params),
  /** 查看内容需要二次确认身份 */
  userItems: (userId: string, proof: { password?: string; authCode?: string }) =>
    http.post<MemoryUserDetail>(`/robot/memory/users/${encodeURIComponent(userId)}/items`, proof, { silent: true }),
  deleteItem: (userId: string, itemId: string) =>
    http.del<{ deleted: number }>(`/robot/memory/users/${encodeURIComponent(userId)}/items/${itemId}`),
  clearUser: (userId: string) => http.del<{ deleted: number }>(`/robot/memory/users/${encodeURIComponent(userId)}`),
  /** 把冷层里的一条历史版本恢复为生效记忆 */
  restore: (userId: string, key: string, id: string) =>
    http.post<{ status: 'added' | 'updated' | 'duplicate' | 'kept'; id: string | null }>(`/robot/memory/users/${encodeURIComponent(userId)}/restore`, { key, id }),
  /** 待审核列表（内容属于员工隐私：需要二次确认身份） */
  reviewList: (q: { password?: string; authCode?: string; keyword?: string; page?: number; pageSize?: number }) =>
    http.post<{ list: MemoryReviewRow[]; total: number; page: number; pageSize: number }>('/robot/memory/review/list', q, { silent: true }),
  review: (ids: string[], action: 'approve' | 'reject') => http.post<MemoryReviewResult>('/robot/memory/review', { ids, action }),
  governance: () => http.get<MemoryGovernance>('/robot/memory/governance'),
  audit: (params: { userId?: string; action?: string; page?: number; pageSize?: number }) =>
    http.get<{ list: MemoryAuditRow[]; total: number; page: number; pageSize: number }>('/robot/memory/audit', params),
  coldTest: () => http.post<{ ok: boolean; backend: string; latencyMs?: number; error?: string }>('/robot/memory/cold/test'),
  /** 热 / 温 / 冷三层规模与近 days 天的层间流动 */
  tiers: (days = 7) => http.get<MemoryTiers>('/robot/memory/tiers', { days }),
  /** 冷层文件（只有对象键、大小、时间，不读内容）；prefix 为 memory/、chat/ 或其下的员工目录 */
  archiveFiles: (prefix = '', limit = 200) => http.get<ArchiveFiles>('/robot/memory/archive/files', { prefix: prefix || undefined, limit }),
  archiveStats: (days = 30) => http.get<ArchiveStats>('/robot/memory/archive/stats', { days }),
}
