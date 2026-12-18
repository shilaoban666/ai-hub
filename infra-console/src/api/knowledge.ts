import { http } from '@/utils/request'
import type {
  KbAction,
  KbActionInput,
  KbFaq,
  KbFaqCheck,
  KbFaqInput,
  KbFaqStatus,
  Chunk,
  DoctorRun,
  DoctorStatus,
  DriveFolder,
  HitResult,
  IndexRelease,
  KbDocument,
  KbVersion,
  KnowledgeBase,
  PageResult,
  PendingQuestion,
  KbTree,
  ReconcileResult,
  SyncBudget,
  SyncEvent,
  SyncItem,
  SyncJob,
  SyncOverview,
  SyncRun,
  SyncRunDetail,
  SyncSchedule,
  SyncSettings,
  UploadSession,
} from '@/types/models'
import type { Contribution, ContributionStatus } from '@/types/insight'

/** 切块 ID 形如「文档#版本.序号」，「#」必须编码，否则会被当成 URL 片段丢掉 */
const enc = encodeURIComponent

export const knowledgeApi = {
  /** 快捷操作目录（docs/20 §14.7） */
  actions: () => http.get<KbAction[]>('/kb-actions'),
  createAction: (data: KbActionInput) => http.post<KbAction>('/kb-actions', data),
  updateAction: (id: string, data: KbActionInput) => http.put<KbAction>(`/kb-actions/${id}`, data),
  removeAction: (id: string) => http.del(`/kb-actions/${id}`),
  /** FAQ 直答（docs/20 §6.7、§14.1） */
  faqs: (status?: KbFaqStatus) => http.get<{ list: KbFaq[]; counts: Partial<Record<KbFaqStatus, number>> }>('/kb-faq', { status }),
  createFaq: (data: KbFaqInput) => http.post<KbFaq>('/kb-faq', data),
  updateFaq: (id: string, data: KbFaqInput) => http.put<KbFaq>(`/kb-faq/${id}`, data),
  checkFaq: (id: string) => http.post<KbFaqCheck>(`/kb-faq/${id}/check`),
  renewFaq: (id: string) => http.post<KbFaq>(`/kb-faq/${id}/renew`),
  setFaqStatus: (id: string, status: 'active' | 'disabled') => http.patch(`/kb-faq/${id}/status`, { status }),
  removeFaq: (id: string) => http.del(`/kb-faq/${id}`),
  bases: (q?: { keyword?: string; category?: string }) => http.get<KnowledgeBase[]>('/knowledge/bases', q),
  base: (id: string) => http.get<KnowledgeBase>(`/knowledge/bases/${id}`),
  create: (kb: Partial<KnowledgeBase>) => http.post<KnowledgeBase>('/knowledge/bases', kb),
  update: (id: string, kb: Partial<KnowledgeBase>) => http.put<KnowledgeBase>(`/knowledge/bases/${id}`, kb),
  setEnabled: (id: string, enabled: boolean) => http.patch<KnowledgeBase>(`/knowledge/bases/${id}/enabled`, { enabled }),
  remove: (id: string) => http.del(`/knowledge/bases/${id}`),
  sync: (id: string) => http.post<KnowledgeBase>(`/knowledge/bases/${id}/sync`),
  syncAll: () => http.post<{ count: number }>('/knowledge/sync-all'),
  /** 钉盘目录（懒加载）：不传 parent → 企业空间；parent = 空间ID 或 空间ID:目录ID → 下一层子目录 */
  driveFolders: (parent?: string) => http.get<DriveFolder[]>('/knowledge/drive-folders', parent ? { parent } : undefined),

  documents: (kbId: string, q: { page?: number; pageSize?: number; keyword?: string; status?: string[] }) =>
    http.get<PageResult<KbDocument>>(`/knowledge/bases/${kbId}/documents`, q),
  uploadChunk: (form: { uploadId: string; index: number; total: number; blob: Blob }, signal?: AbortSignal) => {
    const fd = new FormData()
    fd.append('uploadId', form.uploadId)
    fd.append('index', String(form.index))
    fd.append('total', String(form.total))
    fd.append('file', form.blob)
    return http.post('/knowledge/upload/chunk', fd, { signal, keepOnRouteChange: true })
  },
  mergeUpload: (p: { uploadId: string; kbId: string; name: string; size: number; folder?: string; versionDate?: string | null }) =>
    http.post<KbDocument>('/knowledge/upload/merge', p, { keepOnRouteChange: true }),
  reparse: (id: string) => http.post(`/knowledge/documents/${id}/reparse`),
  retry: (ids: string[]) => http.post<{ count: number }>('/knowledge/documents/retry', { ids }),
  setDocEnabled: (id: string, enabled: boolean) => http.patch<KbDocument>(`/knowledge/documents/${id}`, { enabled }),
  removeDoc: (id: string) => http.del(`/knowledge/documents/${id}`),
  chunks: (docId: string) =>
    http.get<{ document: KbDocument; original: string; chunks: Chunk[]; cleanReport?: Record<string, number>; ocr?: boolean; suspicious?: boolean; parents?: Array<{ id: string; content: string }> }>(
      `/knowledge/documents/${docId}/chunks`,
    ),
  updateChunk: (id: string, c: { content: string; enabled: boolean }) => http.put(`/knowledge/chunks/${enc(id)}`, c),
  hitTest: (kbId: string, question: string, topK: number) =>
    http.post<HitResult[]>(`/knowledge/bases/${kbId}/hit-test`, { question, topK }),

  pending: (kbId?: string) => http.get<PendingQuestion[]>('/knowledge/pending', { kbId }),
  addPending: (question: string, from: 'chat' | 'analysis') => http.post<PendingQuestion>('/knowledge/pending', { question, from }),
  resolvePending: (id: string, answer: string, kbId: string) => http.post(`/knowledge/pending/${id}/resolve`, { answer, kbId }),
  ignorePending: (id: string) => http.post(`/knowledge/pending/${id}/resolve`, { ignore: true }),

  // ---- 版本 ----
  versions: (docId: string) => http.get<KbVersion[]>(`/knowledge/documents/${docId}/versions`),
  pinVersion: (docId: string, versionId: string | null) =>
    http.post<{ changed: boolean; document: KbDocument }>(`/knowledge/documents/${docId}/versions/${versionId ?? 'none'}/pin`),
  relabelVersion: (versionId: string, p: { versionDate: string | null; versionNo: string }) => http.put<KbVersion>(`/knowledge/versions/${versionId}/label`, p),
  moveVersion: (versionId: string, targetDocumentId: string | null) =>
    http.post<{ documentId: string }>(`/knowledge/versions/${versionId}/move`, { targetDocumentId }),
  downloadVersion: (versionId: string) =>
    http.get<{ url: string | null; name: string; expiresIn: number; file: string | null }>(`/knowledge/versions/${versionId}/download`),
  announce: (kbId: string, p: { title: string; content: string; effectiveDate?: string | null; documentId?: string | null }) =>
    http.post<KbDocument>(`/knowledge/bases/${kbId}/announcements`, p),
  reprocess: (kbId: string) => http.post<{ count: number }>(`/knowledge/bases/${kbId}/reprocess`),
  probe: (kbId: string) => http.post<{ ok: boolean; checks: Array<{ name: string; ok: boolean; detail: string }> }>(`/knowledge/bases/${kbId}/probe`),

  // ---- 同步任务 ----
  runs: (q: { kbId?: string; status?: string; page?: number; pageSize?: number }) => http.get<PageResult<SyncRun>>('/knowledge/sync/runs', q),
  run: (id: string) => http.get<SyncRunDetail>(`/knowledge/sync/runs/${id}`),
  cancelRun: (id: string) => http.post<{ cancelled: number }>(`/knowledge/sync/runs/${id}/cancel`),
  syncSettings: () => http.get<SyncSettings>('/knowledge/sync/settings'),
  saveSyncSettings: (s: SyncSettings) => http.put<SyncSettings>('/knowledge/sync/settings', s),
  budget: () => http.get<SyncBudget>('/knowledge/sync/budget'),
  releases: (q: { page?: number; pageSize?: number } = {}) => http.get<PageResult<IndexRelease>>('/knowledge/index/releases', q),
  jobs: () => http.get<SyncJob[]>('/knowledge/sync/jobs'),
  saveSchedule: (kbId: string, s: SyncSchedule) =>
    http.put<{ schedule: SyncSchedule; scheduleText: string; nextSyncAt: string | null }>(`/knowledge/bases/${kbId}/schedule`, s),
  runItems: (runId: string, q: { status?: string; action?: string; page?: number; pageSize?: number } = {}) =>
    http.get<PageResult<SyncItem> & { summary: Record<string, number> }>(`/knowledge/sync/runs/${runId}/items`, q),
  retryItem: (id: number) => http.post<{ ok: boolean }>(`/knowledge/sync/items/${id}/retry`),
  overview: () => http.get<SyncOverview>('/knowledge/sync/overview'),
  reconcile: () => http.post<ReconcileResult>('/knowledge/sync/reconcile'),
  doctor: () => http.get<DoctorStatus>('/knowledge/doctor'),
  runDoctor: (repair = true) => http.post<{ running: boolean; latest: DoctorRun | null }>('/knowledge/doctor/run', { repair }),
  events: (q: { status?: string; page?: number; pageSize?: number } = {}) => http.get<PageResult<SyncEvent>>('/knowledge/sync/events', q),
  claimEvent: (id: number, p: { kbId: string; folder?: string }) =>
    http.post<{ status: string; versionId: string; documentId: string }>(`/knowledge/sync/events/${id}/claim`, p),

  // ---- OSS 目录与直传（docs/15） ----
  tree: (kbId: string, path = '') => http.get<KbTree>(`/knowledge/bases/${kbId}/tree`, { path }),
  createUpload: (kbId: string, p: { name: string; size: number; mime: string; folder?: string; versionDate?: string | null }) =>
    http.post<UploadSession>(`/knowledge/bases/${kbId}/uploads`, p, { keepOnRouteChange: true }),
  uploadStatus: (id: string) =>
    http.get<{ status: string; expiresAt?: string; kbId?: string; folder?: string; versionDate?: string | null; name?: string; size?: number; mode?: 'single' | 'multipart'; documentId?: string; partSize?: number; uploadedParts?: Array<{ partNumber: number; etag: string; size: number }> }>(`/knowledge/uploads/${id}`, undefined, { keepOnRouteChange: true }),
  uploadParts: (id: string, partNumbers: number[]) =>
    http.post<{ urls: Array<{ partNumber: number; url: string }> }>(`/knowledge/uploads/${id}/parts`, { partNumbers }, { keepOnRouteChange: true }),
  completeUpload: (id: string, parts?: Array<{ partNumber: number; etag: string }>) =>
    http.post<KbDocument & { versionId: string; key: string }>(`/knowledge/uploads/${id}/complete`, { parts }, { keepOnRouteChange: true }),
  abortUpload: (id: string) => http.del(`/knowledge/uploads/${id}`),

  // ---- 员工投稿审核（docs/17 §4.5） ----
  contributions: (q: { status?: ContributionStatus | 'all'; page?: number; pageSize?: number } = {}) =>
    http.get<{ list: Contribution[]; total: number; page: number; pageSize: number; pending: number }>('/knowledge/contributions', q),
  contributionPreview: (id: string) => http.get<{ text: string }>(`/knowledge/contributions/${id}/preview`),
  approveContribution: (id: string, p: { kbId?: string; folder?: string }) =>
    http.post<{ status: string; kbId: string; documentId: string; versionId: string; duplicate: boolean }>(`/knowledge/contributions/${id}/approve`, p),
  rejectContribution: (id: string, reason: string) => http.post<{ status: string }>(`/knowledge/contributions/${id}/reject`, { reason }),
}
