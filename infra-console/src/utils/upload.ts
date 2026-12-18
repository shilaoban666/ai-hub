import { knowledgeApi } from '@/api/knowledge'
import type { KbDocument } from '@/types/models'
import { readUploadSession, removeUploadSession, saveUploadSession, uploadSessionKey } from './upload-session'

/** Fallback for the UI while the server's configurable maxFileMb is loading. */
export const MAX_FILE_SIZE = 500 * 1024 * 1024
export const CHUNK_SIZE = 2 * 1024 * 1024

/** 已上传分片记录：同一文件重试时断点续传 */
const progressMap = new Map<string, { uploadId: string; done: Set<number> }>()

export async function chunkedUpload(
  kbId: string,
  file: File,
  onProgress: (percent: number) => void,
  signal?: AbortSignal,
  metadata: Pick<DirectUploadOptions, 'folder' | 'versionDate'> = {},
): Promise<KbDocument> {
  const sig = `${kbId}:${metadata.folder ?? ''}:${metadata.versionDate ?? ''}:${file.name}:${file.size}:${file.lastModified}`
  let rec = progressMap.get(sig)
  if (!rec) {
    rec = { uploadId: `up_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`, done: new Set() }
    progressMap.set(sig, rec)
  }
  const total = Math.max(1, Math.ceil(file.size / CHUNK_SIZE))
  onProgress(Math.round((rec.done.size / total) * 100))
  // 并发 3 个分片
  const queue = Array.from({ length: total }, (_, i) => i).filter((i) => !rec!.done.has(i))
  const worker = async () => {
    while (queue.length) {
      if (signal?.aborted) throw new DOMException('aborted', 'AbortError')
      const index = queue.shift()!
      const blob = file.slice(index * CHUNK_SIZE, Math.min(file.size, (index + 1) * CHUNK_SIZE))
      await knowledgeApi.uploadChunk({ uploadId: rec!.uploadId, index, total, blob }, signal)
      rec!.done.add(index)
      onProgress(Math.min(99, Math.round((rec!.done.size / total) * 100)))
    }
  }
  await Promise.all([worker(), worker(), worker()])
  if (signal?.aborted) throw new DOMException('aborted', 'AbortError')
  const doc = await knowledgeApi.mergeUpload({ uploadId: rec.uploadId, kbId, name: file.name, size: file.size, ...metadata })
  progressMap.delete(sig)
  onProgress(100)
  return doc
}

// ====================================================================== 直传 OSS（docs/15 §8）
/** 正在进行的分片直传：同一文件重试时只传缺的分片 */
const PART_CONCURRENCY = 3
const activeSessions = new Map<string, string>()

export interface DirectUploadOptions {
  folder?: string
  versionDate?: string | null
  signal?: AbortSignal
}

/** Explicit user cancellation. Refresh, signal interruption and network errors keep resumable state. */
export async function cancelDirectUpload(kbId: string, file: File, opt: Omit<DirectUploadOptions, 'signal'> = {}) {
  const key = await uploadSessionKey(kbId, file, opt.folder, opt.versionDate)
  const uploadId = activeSessions.get(key.key) ?? readUploadSession(key)?.uploadId
  try { if (uploadId) await knowledgeApi.abortUpload(uploadId) }
  finally { activeSessions.delete(key.key); removeUploadSession(key) }
}

/** 浏览器 PUT（XHR 才有上传进度）；返回响应头里的 ETag（OSS 跨域未暴露时为空，后端以服务端分片清单为准） */
function putBlob(url: string, blob: Blob, headers: Record<string, string>, onBytes: (n: number) => void, signal?: AbortSignal): Promise<string> {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) return reject(new DOMException('aborted', 'AbortError'))
    const xhr = new XMLHttpRequest()
    const abort = () => xhr.abort()
    const cleanup = () => signal?.removeEventListener('abort', abort)
    xhr.open('PUT', url)
    Object.entries(headers).forEach(([k, v]) => xhr.setRequestHeader(k, v))
    xhr.upload.onprogress = (e) => onBytes(e.loaded)
    xhr.onload = () => {
      cleanup()
      if (xhr.status >= 200 && xhr.status < 300) resolve((xhr.getResponseHeader('ETag') || '').replace(/"/g, ''))
      else reject(new UploadHttpError(xhr.status))
    }
    xhr.onerror = () => { cleanup(); reject(new UploadHttpError(0)) }
    xhr.onabort = () => { cleanup(); reject(new DOMException('aborted', 'AbortError')) }
    signal?.addEventListener('abort', abort, { once: true })
    xhr.send(blob)
  })
}

export class UploadHttpError extends Error {
  constructor(public status: number) {
    super(status ? `HTTP ${status}` : 'network')
  }
}

/**
 * 直传：后端签名 → 浏览器直接 PUT 到 OSS（本机存储时是后端代理地址）→ 完成确认后入库。
 * 签名地址网络不通（如 Bucket 未配置跨域）时自动退回原来的「分片上传到后端」，功能不受影响。
 */
export async function directUpload(kbId: string, file: File, onProgress: (percent: number) => void, opt: DirectUploadOptions = {}): Promise<KbDocument> {
  if (opt.signal?.aborted) throw new DOMException('aborted', 'AbortError')
  const key = await uploadSessionKey(kbId, file, opt.folder, opt.versionDate)
  if (opt.signal?.aborted) throw new DOMException('aborted', 'AbortError')
  let uploadId = readUploadSession(key)?.uploadId
  let done = new Map<number, string>()
  let partSize: number | undefined
  let session: Awaited<ReturnType<typeof knowledgeApi.createUpload>> | null = null
  if (uploadId) {
    const st = await knowledgeApi.uploadStatus(uploadId).catch((error) => {
      if ([404, 410].includes(error?.status) || [404, 410].includes(error?.code)) return null
      throw error // Uncertain network/server failures must not create a duplicate session.
    })
    if (st?.status === 'created') {
      done = new Map((st.uploadedParts ?? []).map((p) => [p.partNumber, p.etag]))
      partSize = st.partSize
    }
    else if (st?.status === 'completed') {
      const doc = await knowledgeApi.completeUpload(uploadId)
      removeUploadSession(key)
      activeSessions.delete(key.key)
      onProgress(100)
      return doc
    }
    else { removeUploadSession(key); uploadId = undefined }
  }
  if (!uploadId) {
    session = await knowledgeApi.createUpload(kbId, { name: file.name, size: file.size, mime: file.type || 'application/octet-stream', folder: opt.folder, versionDate: opt.versionDate })
    uploadId = session.uploadId
    if (session.mode === 'multipart') saveUploadSession(key, uploadId, session.expiresAt)
  }
  activeSessions.set(key.key, uploadId)
  try {
    if (session?.mode === 'single' && session.url) {
      if (!session.url.startsWith('mock://')) await putBlob(session.url, file, session.headers ?? {}, (n) => onProgress(Math.min(99, Math.round((n / file.size) * 100))), opt.signal)
    } else {
      await uploadParts(uploadId, file, done, onProgress, opt.signal, session?.partSize ?? partSize)
    }
  } catch (e) {
    if (e instanceof UploadHttpError && e.status === 0 && !done.size) {
      if (navigator.onLine === false) throw e
      // A lost response may already have stored a part. Confirm no accepted part before fallback.
      if (!session || session.mode === 'multipart') {
        const status = await knowledgeApi.uploadStatus(uploadId).catch(() => null)
        if (!status || status.uploadedParts?.length) throw e
      }
      // 签名地址不可达：放弃直传，走原来的分片上传
      removeUploadSession(key)
      activeSessions.delete(key.key)
      await knowledgeApi.abortUpload(uploadId).catch(() => undefined)
      return chunkedUpload(kbId, file, onProgress, opt.signal, { folder: opt.folder, versionDate: opt.versionDate })
    }
    throw e
  }
  if (opt.signal?.aborted) throw new DOMException('aborted', 'AbortError')
  const doc = await knowledgeApi.completeUpload(uploadId, [...done].map(([partNumber, etag]) => ({ partNumber, etag })))
  removeUploadSession(key)
  activeSessions.delete(key.key)
  onProgress(100)
  return doc
}

async function uploadParts(uploadId: string, file: File, done: Map<number, string>, onProgress: (p: number) => void, signal?: AbortSignal, partSize = 8 * 1024 * 1024) {
  const count = Math.ceil(file.size / partSize)
  const todo = Array.from({ length: count }, (_, i) => i + 1).filter((n) => !done.has(n))
  const inflight = new Map<number, number>()
  const report = () => {
    const bytes = [...done.keys()].reduce((s, n) => s + Math.min(partSize, file.size - (n - 1) * partSize), 0) + [...inflight.values()].reduce((a, b) => a + b, 0)
    onProgress(Math.min(99, Math.round((bytes / file.size) * 100)))
  }
  report()
  while (todo.length) {
    if (signal?.aborted) throw new DOMException('aborted', 'AbortError')
    const batch = todo.splice(0, 12)
    const { urls } = await knowledgeApi.uploadParts(uploadId, batch)
    const queue = [...urls]
    const controller = new AbortController()
    const abort = () => controller.abort()
    signal?.addEventListener('abort', abort, { once: true })
    if (signal?.aborted) controller.abort()
    let failed = false
    let failure: unknown
    const worker = async () => {
      try {
        while (queue.length && !failed) {
          if (controller.signal.aborted) throw new DOMException('aborted', 'AbortError')
          const { partNumber, url } = queue.shift()!
          const blob = file.slice((partNumber - 1) * partSize, Math.min(file.size, partNumber * partSize))
          const etag = await putBlob(url, blob, {}, (n) => (inflight.set(partNumber, n), report()), controller.signal)
          inflight.delete(partNumber)
          done.set(partNumber, etag)
          report()
        }
      } catch (e) {
        if (!failed) { failed = true; failure = e }
        controller.abort()
      }
    }
    try {
      await Promise.all(Array.from({ length: PART_CONCURRENCY }, worker))
      if (failed) throw failure
    } finally {
      signal?.removeEventListener('abort', abort)
    }
  }
}
