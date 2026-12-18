import type { CollectionDetail, VectorSearchHit } from '@/types/models'
import { chunksOf, collections, documents, refreshCollectionCounts } from '../data/knowledge'
import { modelConfig, models } from '../data/robot'
import { createRng, daysAgo, hashString, ymd } from '../random'
import { MockError, on, sleep } from '../router'

const conn = { version: 'v2.5.4', mode: 'cluster' as const, address: 'milvus-proxy.internal:19530', connected: true }

function colOr404(name: string) {
  const c = collections.find((x) => x.name === name)
  if (!c) throw new MockError(404, 'Collection 不存在')
  return c
}
function embeddingDim() {
  return models.find((m) => m.id === modelConfig.embeddingModelId)?.dimension ?? 1024
}

on('GET', '/vector/connection', () => ({ ...conn, address: conn.address.replace(/^([^.]{4})[^.]*/, '$1****'), latencyMs: 3 + (Date.now() % 5) }))
on('POST', '/vector/connection/test', async () => {
  await sleep(400)
  return { ok: conn.connected, latencyMs: 2 + (Date.now() % 6) }
})
on('GET', '/vector/overview', () => {
  refreshCollectionCounts()
  const entities = collections.reduce((s, c) => s + c.entities, 0)
  return {
    collections: collections.length,
    entities,
    storageUsed: entities * embeddingDim() * 4 * 1.6 + 1.2e9,
    storageCapacity: 50 * 1024 ** 3,
    embeddingModel: modelConfig.embeddingModelId,
    dimension: embeddingDim(),
  }
})
on('GET', '/vector/collections', () => {
  refreshCollectionCounts()
  return collections
})
on('GET', '/vector/collections/:name', ({ params }): CollectionDetail => {
  const c = colOr404(params.name)
  const r = createRng(hashString(c.name))
  const parts = c.kbId ? documents.filter((d) => d.kbId === c.kbId).slice(0, 4) : []
  return {
    ...c,
    fields: [
      { name: 'id', type: 'Int64', primary: true, description: '主键，自增' },
      { name: 'embedding', type: 'FloatVector', dim: c.dimension, description: '文本向量' },
      { name: 'doc_id', type: 'VarChar(64)', description: '来源文档 ID' },
      { name: 'chunk_index', type: 'Int32', description: '切片序号' },
      { name: 'content', type: 'VarChar(4096)', description: '切片原文' },
      { name: 'updated_at', type: 'Int64', description: '更新时间戳' },
    ],
    partitions: [
      { name: '_default', entities: Math.round(c.entities * 0.1) },
      ...parts.map((d, i) => ({ name: `p_${d.type}_${i}`, entities: Math.round((c.entities * 0.9) / Math.max(1, parts.length)) })),
    ],
    indexParams:
      c.indexType === 'HNSW'
        ? { M: 16, efConstruction: 200 }
        : c.indexType === 'DISKANN'
          ? { search_list: 100 }
          : { nlist: 1024 },
    segments: r.int(2, 12),
  }
})
on('POST', '/vector/collections/:name/load', async ({ params }) => {
  const c = colOr404(params.name)
  await sleep(500)
  c.loaded = true
  return c
})
on('POST', '/vector/collections/:name/release', ({ params }) => {
  const c = colOr404(params.name)
  c.loaded = false
  return c
})
on('POST', '/vector/collections/:name/rebuild', ({ params, body }) => {
  const c = colOr404(params.name)
  if (body?.confirmName !== c.name) throw new MockError(4001, '确认名称不匹配')
  c.status = 'indexing'
  if (body.indexType) c.indexType = body.indexType
  setTimeout(() => (c.status = 'healthy'), 8000)
  return c
})
on('POST', '/vector/collections/:name/clear', ({ params, body }) => {
  const c = colOr404(params.name)
  if (body?.confirmName !== c.name) throw new MockError(4001, '确认名称不匹配')
  c.entities = 0
  if (c.kbId) documents.filter((d) => d.kbId === c.kbId).forEach((d) => (d.status = 'queued'))
  return c
})
on('GET', '/vector/trend', ({ query }) => {
  const days = Number(query.days) || 30
  const r = createRng(99)
  refreshCollectionCounts()
  const now = collections.reduce((s, c) => s + c.entities, 0)
  const dates: string[] = []
  const entities: number[] = []
  const qps: number[] = []
  const p95: number[] = []
  for (let i = days - 1; i >= 0; i--) {
    const d = daysAgo(i)
    dates.push(ymd(d))
    entities.push(Math.round(now * (0.62 + (0.38 * (days - i)) / days)))
    const wk = d.getDay() === 0 || d.getDay() === 6
    qps.push(+(wk ? r.float(0.3, 0.8) : r.float(2.2, 4.6)).toFixed(2))
    p95.push(Math.round(wk ? r.float(18, 26) : r.float(24, 48)))
  }
  return { dates, entities, qps, p95 }
})
on('POST', '/vector/search', async ({ body }) => {
  const mode = String(body?.mode || 'pipeline')
  const c = body?.collection || mode !== 'pipeline' ? colOr404(body?.collection) : null
  if (c && !c.loaded) throw new MockError(4002, 'Collection 未加载，请先加载')
  await sleep(120)
  const text = String(body?.text || '')
  const chars = [...new Set(text.replace(/\s/g, ''))]
  const docs = documents.filter((d) => (!c || d.kbId === c.kbId) && d.status === 'ready')
  const hits: VectorSearchHit[] = docs
    .flatMap((d) => chunksOf(d.id).map((ch, i) => ({ id: ch.id, docName: d.name, chunk: ch.content, score: 0, kbId: d.kbId, page: String(i + 1) })))
    .map((h) => ({ ...h, score: +(0.35 + (chars.length ? chars.filter((x) => h.chunk.includes(x)).length / chars.length : 0) * 0.6).toFixed(4) }))
    .sort((a, b) => b.score - a.score)
    .slice(0, Number(body?.topK) || 5)
  const tookMs = 4 + (hashString(text) % 20)
  const stages = mode === 'pipeline'
    ? { queries: [text], rerank: 'cross', timings: { recall: tookMs * 0.6, rerank: tookMs * 0.4 }, candidates: hits.length * 4, asUser: body?.userId ? '模拟员工' : '' }
    : {}
  return { hits, tookMs, mode, stages }
})
