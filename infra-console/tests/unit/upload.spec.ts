import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cancelDirectUpload, directUpload, UploadHttpError } from '@/utils/upload'
import { knowledgeApi } from '@/api/knowledge'
import type { KbDocument } from '@/types/models'

vi.mock('@/api/knowledge', () => ({
  knowledgeApi: {
    createUpload: vi.fn(), uploadStatus: vi.fn(), uploadParts: vi.fn(),
    completeUpload: vi.fn(), abortUpload: vi.fn(), uploadChunk: vi.fn(), mergeUpload: vi.fn(),
  },
}))

type Outcome = { status?: number; network?: boolean; pending?: boolean }
class UploadXhr {
  static requests: UploadXhr[] = []
  static outcomes: Outcome[] = []
  url = ''
  method = ''
  status = 200
  blob?: Blob
  headers: Record<string, string> = {}
  upload = { onprogress: null as ((e: { loaded: number }) => void) | null }
  onload?: () => void
  onerror?: () => void
  onabort?: () => void
  aborted = false
  open(method: string, url: string) { this.method = method; this.url = url }
  setRequestHeader(key: string, value: string) { this.headers[key] = value }
  getResponseHeader() { return '"ETAG"' }
  abort() { this.aborted = true; this.onabort?.() }
  send(blob: Blob) {
    this.blob = blob
    UploadXhr.requests.push(this)
    const outcome = UploadXhr.outcomes.shift() ?? {}
    if (outcome.pending) return
    queueMicrotask(() => {
      if (this.aborted) return
      if (outcome.network) this.onerror?.()
      else {
        this.status = outcome.status ?? 200
        this.upload.onprogress?.({ loaded: blob.size })
        this.onload?.()
      }
    })
  }
}

const document = { id: 'doc1', kbId: 'kb1', name: 'file.pdf' } as KbDocument
let serial = 0
const file = (size = 10) => new File([new Uint8Array(size)], `file-${++serial}.pdf`, { type: 'application/pdf', lastModified: 1 })
const multipart = (partSize = 4) => {
  vi.mocked(knowledgeApi.createUpload).mockResolvedValue({ uploadId: `up-${serial}`, key: 'key', mode: 'multipart', expiresAt: '', partSize })
  vi.mocked(knowledgeApi.uploadParts).mockImplementation(async (_id, numbers) => ({ urls: numbers.map((partNumber) => ({ partNumber, url: `https://oss.test/part/${partNumber}` })) }))
}

beforeEach(() => {
  vi.resetAllMocks()
  localStorage.clear()
  sessionStorage.clear()
  sessionStorage.setItem('fancyqube-token', JSON.stringify({ user: { id: 'admin-a' }, realm: 'demo', expiresAt: Date.now() + 3600_000 }))
  UploadXhr.requests = []
  UploadXhr.outcomes = []
  vi.stubGlobal('XMLHttpRequest', UploadXhr)
  vi.mocked(knowledgeApi.createUpload).mockResolvedValue({ uploadId: 'single', key: 'key', mode: 'single', expiresAt: '', url: 'https://oss.test/file', headers: { 'Content-Type': 'application/pdf' } })
  vi.mocked(knowledgeApi.completeUpload).mockResolvedValue({ ...document, versionId: 'v1', key: 'key' })
  vi.mocked(knowledgeApi.abortUpload).mockResolvedValue({})
  vi.mocked(knowledgeApi.uploadStatus).mockResolvedValue({ status: 'created', partSize: 4, uploadedParts: [] })
  vi.mocked(knowledgeApi.uploadChunk).mockResolvedValue({})
  vi.mocked(knowledgeApi.mergeUpload).mockResolvedValue(document)
})

describe('刷新续传与清理', () => {
  const persisted = () => Object.keys(localStorage).filter((key) => key.startsWith('fancyqube-upload:v1:'))
  async function interrupt(f: File) {
    multipart()
    UploadXhr.outcomes = [{}, { status: 503 }, { pending: true }]
    await expect(directUpload('kb1', f, vi.fn(), { folder: '制度' })).rejects.toMatchObject({ status: 503 })
  }

  it('浏览器禁止持久化存储时仍能完成上传', async () => {
    const save = vi.spyOn(localStorage, 'setItem').mockImplementation(() => { throw new DOMException('denied', 'SecurityError') })
    try {
      multipart()
      await expect(directUpload('kb1', file(), vi.fn())).resolves.toMatchObject({ id: 'doc1' })
    } finally { save.mockRestore() }
  })

  it('普通 HTTP 环境没有 Web Crypto 时仍可刷新续传', async () => {
    vi.stubGlobal('crypto', {})
    const f = file()
    await interrupt(f)
    expect(persisted()).toHaveLength(1)
    vi.resetModules()
    const refreshed = await import('@/utils/upload')
    vi.mocked(knowledgeApi.uploadStatus).mockResolvedValue({ status: 'created', partSize: 4, uploadedParts: [{ partNumber: 1, etag: 'ETAG', size: 4 }] })
    UploadXhr.requests = []
    await refreshed.directUpload('kb1', f, vi.fn(), { folder: '制度' })
    expect(knowledgeApi.createUpload).toHaveBeenCalledTimes(1)
    expect(UploadXhr.requests.map((r) => r.blob?.size)).toEqual([4, 2])
    expect(persisted()).toHaveLength(0)
  })

  it('模块重载后重新选同一文件，从服务端恢复会话且只传缺片', async () => {
    const f = file()
    await interrupt(f)
    expect(persisted()).toHaveLength(1)
    expect(localStorage.getItem(persisted()[0]!)).not.toMatch(/https?:|accessToken|ETAG/)
    vi.resetModules()
    const refreshed = await import('@/utils/upload')
    vi.mocked(knowledgeApi.uploadStatus).mockResolvedValue({ status: 'created', partSize: 4, uploadedParts: [{ partNumber: 1, etag: 'ETAG', size: 4 }] })
    UploadXhr.requests = []
    await refreshed.directUpload('kb1', new File([new Uint8Array(10)], f.name, { type: f.type, lastModified: f.lastModified }), vi.fn(), { folder: '制度' })
    expect(knowledgeApi.createUpload).toHaveBeenCalledTimes(1)
    expect(knowledgeApi.uploadParts).toHaveBeenLastCalledWith(`up-${serial}`, [2, 3])
    expect(UploadXhr.requests.map((r) => r.blob?.size)).toEqual([4, 2])
    expect(persisted()).toHaveLength(0)
  })

  it('状态接口暂时失败时保留记录，不创建重复会话', async () => {
    const f = file()
    await interrupt(f)
    vi.mocked(knowledgeApi.uploadStatus).mockRejectedValue({ status: 503 })
    await expect(directUpload('kb1', f, vi.fn(), { folder: '制度' })).rejects.toMatchObject({ status: 503 })
    expect(knowledgeApi.createUpload).toHaveBeenCalledTimes(1)
    expect(knowledgeApi.abortUpload).not.toHaveBeenCalled()
    expect(persisted()).toHaveLength(1)
  })

  it.each(['account', 'kb', 'folder'])('不同 %s 不恢复另一个上传', async (scope) => {
    const f = file()
    await interrupt(f)
    if (scope === 'account') sessionStorage.setItem('fancyqube-token', JSON.stringify({ user: { id: 'admin-b' }, realm: 'demo', expiresAt: Date.now() + 3600_000 }))
    await directUpload(scope === 'kb' ? 'kb2' : 'kb1', f, vi.fn(), { folder: scope === 'folder' ? '其他目录' : '制度' })
    expect(knowledgeApi.createUpload).toHaveBeenCalledTimes(2)
    expect(knowledgeApi.uploadStatus).not.toHaveBeenCalled()
    expect(persisted()).toHaveLength(1)
  })

  it('过期记录清理后创建新会话', async () => {
    const f = file()
    await interrupt(f)
    const key = persisted()[0]!
    localStorage.setItem(key, JSON.stringify({ uploadId: 'expired', expiresAt: Date.now() - 1 }))
    vi.resetModules()
    const refreshed = await import('@/utils/upload')
    await refreshed.directUpload('kb1', f, vi.fn(), { folder: '制度' })
    expect(knowledgeApi.createUpload).toHaveBeenCalledTimes(2)
    expect(knowledgeApi.uploadStatus).not.toHaveBeenCalled()
    expect(persisted()).toHaveLength(0)
  })

  it('完成确认响应丢失时，通过已完成会话获取同一文档且不再传片', async () => {
    const f = file()
    multipart()
    vi.mocked(knowledgeApi.completeUpload).mockRejectedValueOnce(new Error('network'))
    await expect(directUpload('kb1', f, vi.fn())).rejects.toThrow('network')
    expect(persisted()).toHaveLength(1)
    vi.mocked(knowledgeApi.uploadStatus).mockResolvedValue({ status: 'completed' })
    UploadXhr.requests = []
    await directUpload('kb1', f, vi.fn())
    expect(UploadXhr.requests).toHaveLength(0)
    expect(knowledgeApi.createUpload).toHaveBeenCalledTimes(1)
    expect(persisted()).toHaveLength(0)
  })

  it('明确取消才终止服务端会话并清理记录', async () => {
    const f = file()
    await interrupt(f)
    expect(knowledgeApi.abortUpload).not.toHaveBeenCalled()
    await cancelDirectUpload('kb1', f, { folder: '制度' })
    expect(knowledgeApi.abortUpload).toHaveBeenCalledWith(`up-${serial}`)
    expect(persisted()).toHaveLength(0)
  })

  it('网络错误发生在响应丢失后，不取消服务端已收到的分片', async () => {
    const f = file()
    multipart()
    UploadXhr.outcomes = [{ network: true }, { pending: true }, { pending: true }]
    vi.mocked(knowledgeApi.uploadStatus).mockResolvedValue({ status: 'created', partSize: 4, uploadedParts: [{ partNumber: 1, etag: 'server', size: 4 }] })
    await expect(directUpload('kb1', f, vi.fn())).rejects.toMatchObject({ status: 0 })
    expect(knowledgeApi.abortUpload).not.toHaveBeenCalled()
    expect(knowledgeApi.uploadChunk).not.toHaveBeenCalled()
    expect(persisted()).toHaveLength(1)
  })

  it('同名同大小同时间但内容不同的文件不误恢复', async () => {
    const f = file()
    await interrupt(f)
    const other = new File([new Uint8Array(10).fill(7)], f.name, { type: f.type, lastModified: f.lastModified })
    await directUpload('kb1', other, vi.fn(), { folder: '制度' })
    expect(knowledgeApi.createUpload).toHaveBeenCalledTimes(2)
    expect(knowledgeApi.uploadStatus).not.toHaveBeenCalled()
  })
})
afterEach(() => vi.unstubAllGlobals())

describe('知识库直传 OSS', () => {
  it('单次 PUT 使用签名头和选定的目录、版本日期，确认后才显示 100%', async () => {
    const f = file()
    const progress = vi.fn()
    const result = await directUpload('kb1', f, progress, { folder: '制度/假勤', versionDate: '2026-10-14' })
    expect(knowledgeApi.createUpload).toHaveBeenCalledWith('kb1', expect.objectContaining({ name: f.name, folder: '制度/假勤', versionDate: '2026-10-14' }))
    expect(UploadXhr.requests[0]).toMatchObject({ method: 'PUT', headers: { 'Content-Type': 'application/pdf' }, blob: f })
    expect(knowledgeApi.completeUpload).toHaveBeenCalledWith('single', [])
    expect(progress.mock.calls.map(([p]) => p)).toEqual([99, 100])
    expect(result.id).toBe('doc1')
  })

  it('按服务端分片大小上传，每片都有 ETag 并且尾片大小正确', async () => {
    const f = file(10)
    multipart()
    const progress = vi.fn()
    await directUpload('kb1', f, progress)
    expect(knowledgeApi.uploadParts).toHaveBeenCalledWith(`up-${serial}`, [1, 2, 3])
    expect(UploadXhr.requests.map((r) => r.blob?.size)).toEqual([4, 4, 2])
    expect(knowledgeApi.completeUpload).toHaveBeenCalledWith(`up-${serial}`, [1, 2, 3].map((partNumber) => ({ partNumber, etag: 'ETAG' })))
    expect(progress.mock.calls.every(([p]) => Number.isFinite(p) && p >= 0 && p <= 100)).toBe(true)
  })

  it('分片失败后重试仅发送缺失分片，并保留服务端声明的分片大小', async () => {
    const f = file(10)
    multipart()
    UploadXhr.outcomes = [{}, { status: 503 }, { pending: true }]
    await expect(directUpload('kb1', f, vi.fn())).rejects.toBeInstanceOf(UploadHttpError)
    vi.mocked(knowledgeApi.uploadStatus).mockResolvedValue({ status: 'created', partSize: 4, uploadedParts: [{ partNumber: 1, etag: 'ETAG', size: 4 }] })
    UploadXhr.requests = []
    await directUpload('kb1', f, vi.fn())
    expect(knowledgeApi.createUpload).toHaveBeenCalledTimes(1)
    expect(knowledgeApi.uploadParts).toHaveBeenLastCalledWith(`up-${serial}`, [2, 3])
    expect(UploadXhr.requests.map((r) => r.blob?.size)).toEqual([4, 2])
  })

  it('签名 URL 网络不通时取消原会话，走后端上传并保留目录与版本日期', async () => {
    const f = file()
    UploadXhr.outcomes = [{ network: true }]
    await directUpload('kb1', f, vi.fn(), { folder: '制度/假勤', versionDate: '2026-10-14' })
    expect(knowledgeApi.abortUpload).toHaveBeenCalledWith('single')
    expect(knowledgeApi.uploadChunk).toHaveBeenCalledOnce()
    expect(knowledgeApi.mergeUpload).toHaveBeenCalledWith(expect.objectContaining({ folder: '制度/假勤', versionDate: '2026-10-14' }))
    expect(knowledgeApi.completeUpload).not.toHaveBeenCalled()
  })

  it('服务端拒绝 PUT 时保留错误，不把权限或签名错误当成网络回退', async () => {
    UploadXhr.outcomes = [{ status: 403 }]
    await expect(directUpload('kb1', file(), vi.fn())).rejects.toMatchObject({ status: 403 })
    expect(knowledgeApi.uploadChunk).not.toHaveBeenCalled()
    expect(knowledgeApi.completeUpload).not.toHaveBeenCalled()
  })

  it('后端完成确认失败时不显示完成，也不启动另一次上传', async () => {
    const progress = vi.fn()
    vi.mocked(knowledgeApi.completeUpload).mockRejectedValue(new Error('文件大小不一致'))
    await expect(directUpload('kb1', file(), progress)).rejects.toThrow('文件大小不一致')
    expect(progress).not.toHaveBeenCalledWith(100)
    expect(knowledgeApi.uploadChunk).not.toHaveBeenCalled()
  })

  it('同一个文件更换版本日期后创建新会话，不沿用失败的旧标签', async () => {
    const f = file(10)
    multipart()
    UploadXhr.outcomes = [{ status: 503 }, { pending: true }, { pending: true }]
    await expect(directUpload('kb1', f, vi.fn(), { versionDate: '2026-10-13' })).rejects.toMatchObject({ status: 503 })
    await directUpload('kb1', f, vi.fn(), { versionDate: '2026-10-14' })
    expect(knowledgeApi.createUpload).toHaveBeenCalledTimes(2)
    expect(knowledgeApi.uploadStatus).not.toHaveBeenCalled()
    expect(knowledgeApi.createUpload).toHaveBeenLastCalledWith('kb1', expect.objectContaining({ versionDate: '2026-10-14' }))
  })

  it('预先取消的上传不创建会话、不传文件', async () => {
    const controller = new AbortController()
    controller.abort()
    await expect(directUpload('kb1', file(), vi.fn(), { signal: controller.signal })).rejects.toMatchObject({ name: 'AbortError' })
    expect(knowledgeApi.createUpload).not.toHaveBeenCalled()
    expect(UploadXhr.requests).toHaveLength(0)
  })

  it('上传中取消会终止所有正在传输的分片，并可继续重试', async () => {
    const f = file(10)
    multipart()
    UploadXhr.outcomes = [{ pending: true }, { pending: true }, { pending: true }]
    const controller = new AbortController()
    const pending = directUpload('kb1', f, vi.fn(), { signal: controller.signal })
    await vi.waitFor(() => expect(UploadXhr.requests).toHaveLength(3))
    controller.abort()
    await expect(pending).rejects.toMatchObject({ name: 'AbortError' })
    expect(UploadXhr.requests.every((r) => r.aborted)).toBe(true)
    expect(knowledgeApi.completeUpload).not.toHaveBeenCalled()
    expect(knowledgeApi.uploadChunk).not.toHaveBeenCalled()
  })

  it('分片网络失败时先结束其他直传请求，再启动后端回退', async () => {
    const f = file(10)
    multipart()
    UploadXhr.outcomes = [{ network: true }, { pending: true }, { pending: true }]
    vi.mocked(knowledgeApi.uploadChunk).mockImplementation(async () => {
      expect(UploadXhr.requests.slice(1).every((r) => r.aborted)).toBe(true)
      return {}
    })
    await directUpload('kb1', f, vi.fn())
    expect(knowledgeApi.mergeUpload).toHaveBeenCalledOnce()
  })

  it('已经上传了分片的网络失败不触发整体回退，保留续传会话', async () => {
    const f = file(10)
    multipart()
    UploadXhr.outcomes = [{}, { network: true }, { pending: true }]
    await expect(directUpload('kb1', f, vi.fn())).rejects.toMatchObject({ status: 0 })
    expect(knowledgeApi.abortUpload).not.toHaveBeenCalled()
    expect(knowledgeApi.uploadChunk).not.toHaveBeenCalled()
  })
})
