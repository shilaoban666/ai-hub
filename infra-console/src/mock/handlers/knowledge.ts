import type { KbDocument, KnowledgeBase } from '@/types/models'
import {
  chunksOf,
  collections,
  documents,
  driveFolders,
  editChunk,
  knowledgeBases,
  newDocId,
  originalTextOf,
  pendingQuestions,
  refreshCollectionCounts,
  refreshKbCounts,
  startProcessing,
  tickDocument,
} from '../data/knowledge'
import { groups, ROOT_DEPT } from '../data/org'
import { hashString, uid } from '../random'
import { MockError, on, paginate, sleep, toArray } from '../router'

function kbOr404(id: string) {
  const kb = knowledgeBases.find((k) => k.id === id)
  if (!kb) throw new MockError(404, '知识库不存在')
  return kb
}
function tickAll() {
  documents.forEach(tickDocument)
  refreshKbCounts()
  refreshCollectionCounts()
  knowledgeBases.forEach((kb) => {
    if (kb.syncing && documents.filter((d) => d.kbId === kb.id).every((d) => !['queued', 'parsing', 'chunking', 'embedding'].includes(d.status))) {
      kb.syncing = false
      kb.lastSyncAt = new Date().toISOString()
    }
  })
}
function sourceName(body: any) {
  if (body.sourceType === 'upload') return '手动上传'
  if (body.sourceType === 'group') return groups.find((g) => g.id === body.sourceId)?.name ?? '-'
  const walk = (list: typeof driveFolders, path: string[]): string | null => {
    for (const f of list) {
      if (f.id === body.sourceId) return [...path, f.title].join(' / ')
      if (f.children) {
        const r = walk(f.children, [...path, f.title])
        if (r) return r
      }
    }
    return null
  }
  return walk(driveFolders, []) ?? '-'
}

on('GET', '/knowledge/bases', ({ query }) => {
  tickAll()
  const kw = String(query.keyword || '').trim()
  const cat = query.category
  return knowledgeBases.filter((k) => (!kw || k.name.includes(kw) || k.description.includes(kw)) && (!cat || k.category === cat))
})
on('GET', '/knowledge/bases/:id', ({ params }) => {
  tickAll()
  return kbOr404(params.id)
})
on('POST', '/knowledge/bases', ({ body }) => {
  if (!body?.name) throw new MockError(400, '名称必填')
  if (knowledgeBases.some((k) => k.name === body.name)) throw new MockError(3001, '知识库名称已存在')
  const kb: KnowledgeBase = {
    id: uid('kb'),
    name: body.name,
    description: body.description || '',
    category: body.category || 'manual',
    sourceType: body.sourceType || 'upload',
    sourceId: body.sourceId ?? null,
    sourceName: sourceName(body),
    syncStrategy: body.syncStrategy || 'manual',
    chunkRule: body.chunkRule || { mode: 'paragraph', size: 500, overlap: 50 },
    visibleDeptIds: body.visibleDeptIds || [ROOT_DEPT],
    docCount: 0,
    chunkCount: 0,
    lastSyncAt: null,
    syncing: false,
    enabled: true,
    createdAt: new Date().toISOString(),
  }
  knowledgeBases.unshift(kb)
  collections.unshift({ name: `kb_${kb.id}_v3`, kbId: kb.id, kbName: kb.name, entities: 0, dimension: 1024, indexType: 'HNSW', metricType: 'COSINE', loaded: true, status: 'healthy', createdAt: kb.createdAt })
  return kb
})
on('PUT', '/knowledge/bases/:id', ({ params, body }) => {
  const kb = kbOr404(params.id)
  if (body.name && knowledgeBases.some((k) => k.name === body.name && k.id !== kb.id)) throw new MockError(3001, '知识库名称已存在')
  Object.assign(kb, body, { id: kb.id, sourceName: body.sourceType ? sourceName(body) : kb.sourceName })
  return kb
})
on('PATCH', '/knowledge/bases/:id/enabled', ({ params, body }) => {
  const kb = kbOr404(params.id)
  kb.enabled = !!body?.enabled
  const c = collections.find((x) => x.kbId === kb.id)
  if (c) c.loaded = kb.enabled
  return kb
})
on('DELETE', '/knowledge/bases/:id', ({ params }) => {
  const i = knowledgeBases.findIndex((k) => k.id === params.id)
  if (i < 0) throw new MockError(404, '知识库不存在')
  knowledgeBases.splice(i, 1)
  for (let j = documents.length - 1; j >= 0; j--) if (documents[j].kbId === params.id) documents.splice(j, 1)
  const ci = collections.findIndex((c) => c.kbId === params.id)
  if (ci >= 0) collections.splice(ci, 1)
  return { ok: true }
})
function syncKb(kb: KnowledgeBase) {
  if (kb.sourceType === 'upload') return
  kb.syncing = true
  const docs = documents.filter((d) => d.kbId === kb.id && d.status !== 'disabled')
  // 模拟网盘有 1 个文件更新
  if (docs.length) startProcessing(docs[hashString(kb.id + Date.now()) % docs.length])
  else kb.syncing = false
}
on('POST', '/knowledge/bases/:id/sync', ({ params }) => {
  const kb = kbOr404(params.id)
  if (kb.sourceType === 'upload') throw new MockError(3002, '手动上传的知识库无需同步')
  syncKb(kb)
  return kb
})
on('POST', '/knowledge/sync-all', () => {
  knowledgeBases.filter((k) => k.enabled).forEach(syncKb)
  return { count: knowledgeBases.filter((k) => k.syncing).length }
})
on('GET', '/knowledge/drive-folders', ({ query }) => {
  // 懒加载：不带 parent 返回顶层；带 parent 返回该目录的下一层（不带 children，展开时再取）
  const parent = String(query.parent || '')
  const find = (list: typeof driveFolders): (typeof driveFolders)[number] | undefined =>
    list.reduce<(typeof driveFolders)[number] | undefined>((hit, f) => hit ?? (f.id === parent ? f : find(f.children ?? [])), undefined)
  const level = parent ? (find(driveFolders)?.children ?? []) : driveFolders
  return level.map((f) => ({ id: f.id, title: f.title, isLeaf: !f.children?.length }))
})

// ---- 文档 ----
on('GET', '/knowledge/bases/:id/documents', ({ params, query }) => {
  tickAll()
  kbOr404(params.id)
  const kw = String(query.keyword || '').trim().toLowerCase()
  const statuses = toArray(query.status)
  const list = documents
    .filter((d) => d.kbId === params.id)
    .filter((d) => !kw || d.name.toLowerCase().includes(kw))
    .filter((d) => !statuses.length || statuses.includes(d.status))
    .sort((a, b) => (a.updatedAt < b.updatedAt ? 1 : -1))
  const clean = list.map((d) => {
    const { startedAt, willFail, ...rest } = d
    void startedAt
    void willFail
    return rest
  })
  return paginate(clean, query.page, query.pageSize)
})
on('POST', '/knowledge/upload/chunk', async ({ body }) => {
  await sleep(80 + Math.random() * 120)
  return { uploadId: body?.uploadId, index: body?.index, ok: true }
})
on('POST', '/knowledge/upload/merge', ({ body }) => {
  const kb = kbOr404(body?.kbId)
  if (body.size > 100 * 1024 * 1024) throw new MockError(3003, '文件超过 100MB')
  const ext = String(body.name).split('.').pop()!.toLowerCase()
  const type = (({ pdf: 'pdf', doc: 'docx', docx: 'docx', xls: 'xlsx', xlsx: 'xlsx', ppt: 'pptx', pptx: 'pptx', md: 'md', png: 'image', jpg: 'image', jpeg: 'image', txt: 'txt' }) as Record<string, KbDocument['type']>)[ext] ?? 'txt'
  const doc = {
    id: newDocId(),
    kbId: kb.id,
    name: body.name,
    type,
    size: body.size,
    source: 'upload' as const,
    status: 'queued' as const,
    progress: 0,
    chunkCount: 0,
    updatedAt: new Date().toISOString(),
  }
  documents.unshift(doc)
  // 文件名含 “fail” 的演示解析失败
  startProcessing(doc, /fail/i.test(body.name))
  refreshKbCounts()
  return doc
})
on('POST', '/knowledge/documents/retry', ({ body }) => {
  const ids = toArray(body?.ids)
  ids.forEach((id) => {
    const d = documents.find((x) => x.id === id)
    if (d) startProcessing(d)
  })
  return { count: ids.length }
})
on('POST', '/knowledge/documents/:id/reparse', ({ params }) => {
  const d = documents.find((x) => x.id === params.id)
  if (!d) throw new MockError(404, '文档不存在')
  startProcessing(d)
  return { ok: true }
})
on('PATCH', '/knowledge/documents/:id', ({ params, body }) => {
  const d = documents.find((x) => x.id === params.id)
  if (!d) throw new MockError(404, '文档不存在')
  if (body.enabled === false) d.status = 'disabled'
  if (body.enabled === true && d.status === 'disabled') d.status = 'ready'
  refreshKbCounts()
  return d
})
on('DELETE', '/knowledge/documents/:id', ({ params }) => {
  const i = documents.findIndex((x) => x.id === params.id)
  if (i < 0) throw new MockError(404, '文档不存在')
  documents.splice(i, 1)
  refreshKbCounts()
  return { ok: true }
})
on('GET', '/knowledge/documents/:id/chunks', ({ params }) => {
  const d = documents.find((x) => x.id === params.id)
  if (!d) throw new MockError(404, '文档不存在')
  return { document: d, original: originalTextOf(d.id), chunks: chunksOf(d.id) }
})
on('PUT', '/knowledge/chunks/:id', ({ params, body }) => {
  editChunk(params.id, { content: body.content, enabled: body.enabled })
  return { ok: true }
})
on('POST', '/knowledge/bases/:id/hit-test', async ({ params, body }) => {
  kbOr404(params.id)
  await sleep(300)
  const q = String(body?.question || '')
  const topK = Number(body?.topK) || 5
  const docs = documents.filter((d) => d.kbId === params.id && d.status === 'ready')
  const all = docs.flatMap((d) => chunksOf(d.id).filter((c) => c.enabled).map((c) => ({ chunk: c, docName: d.name })))
  const chars = [...new Set(q.replace(/\s/g, ''))]
  return all
    .map((x) => ({ ...x, score: chars.length ? chars.filter((c) => x.chunk.content.includes(c)).length / chars.length : 0 }))
    .map((x) => ({ ...x, score: +Math.min(0.98, 0.3 + x.score * 0.65).toFixed(3) }))
    .sort((a, b) => b.score - a.score)
    .slice(0, topK)
})

// ---- 待补充问题 ----
on('GET', '/knowledge/pending', ({ query }) =>
  pendingQuestions.filter((p) => p.status === 'pending' && (!query.kbId || !p.kbId || p.kbId === query.kbId)),
)
on('POST', '/knowledge/pending', ({ body }) => {
  const q = String(body?.question || '').trim()
  if (!q) throw new MockError(400, '问题不能为空')
  const exist = pendingQuestions.find((p) => p.question === q && p.status === 'pending')
  if (exist) {
    exist.askedCount++
    return exist
  }
  const item = { id: uid('pq'), question: q, askedCount: 1, lastAskedAt: new Date().toISOString(), from: body.from || 'chat', status: 'pending' as const, kbId: body.kbId ?? null }
  pendingQuestions.unshift(item)
  return item
})
on('POST', '/knowledge/pending/:id/resolve', ({ params, body }) => {
  const p = pendingQuestions.find((x) => x.id === params.id)
  if (!p) throw new MockError(404, '问题不存在')
  if (!body?.answer) throw new MockError(400, '答案不能为空')
  p.status = 'resolved'
  const kb = kbOr404(body.kbId)
  const doc = documents.find((d) => d.kbId === kb.id && d.name === 'FAQ（后台补充）.md')
  if (doc) {
    doc.chunkCount++
    doc.updatedAt = new Date().toISOString()
  } else {
    documents.unshift({ id: newDocId(), kbId: kb.id, name: 'FAQ（后台补充）.md', type: 'md', size: 2048, source: 'upload', status: 'ready', progress: 100, chunkCount: 1, updatedAt: new Date().toISOString() })
  }
  refreshKbCounts()
  return { ok: true }
})
