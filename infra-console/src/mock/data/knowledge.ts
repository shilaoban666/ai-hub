import type {
  Chunk,
  Collection,
  DocStatus,
  DocType,
  DriveFolder,
  KbDocument,
  KnowledgeBase,
  PendingQuestion,
} from '@/types/models'
import { createRng, daysAgo, hashString } from '../random'
import { QA_POOL } from './chat'
import { ROOT_DEPT } from './org'

const rng = createRng(7)

export const knowledgeBases: KnowledgeBase[] = [
  { id: 'kb1', name: '人事制度', description: '员工手册、考勤、薪酬福利等人事相关制度', category: 'policy', sourceType: 'drive', sourceName: '公共资料 / 人力资源', sourceId: 'f_hr', syncStrategy: 'daily' },
  { id: 'kb2', name: '财务报销', description: '差旅、报销、开票等财务规范', category: 'policy', sourceType: 'drive', sourceName: '公共资料 / 财务', sourceId: 'f_fin', syncStrategy: 'daily' },
  { id: 'kb3', name: 'IT 服务手册', description: 'VPN、账号、设备等 IT 常见问题', category: 'manual', sourceType: 'group', sourceName: '研发中心大群', sourceId: 'g2', syncStrategy: 'realtime' },
  { id: 'kb4', name: '行政服务指南', description: '会议室、门禁、快递、办公用品', category: 'manual', sourceType: 'group', sourceName: '行政通知群', sourceId: 'g5', syncStrategy: 'realtime' },
  { id: 'kb5', name: '业务流程规范', description: '合同、用印、采购、销售激励', category: 'sop', sourceType: 'drive', sourceName: '公共资料 / 流程规范', sourceId: 'f_sop', syncStrategy: 'daily' },
  { id: 'kb6', name: '信息安全', description: '信息安全制度、保密协议、安全培训', category: 'policy', sourceType: 'upload', sourceName: '手动上传', sourceId: null, syncStrategy: 'manual' },
  { id: 'kb7', name: '新员工入职 FAQ', description: '入职第一周常见问题汇总', category: 'faq', sourceType: 'group', sourceName: '新员工入职群', sourceId: 'g4', syncStrategy: 'daily' },
  { id: 'kb8', name: '产品知识库', description: '产品介绍、功能说明、版本记录', category: 'manual', sourceType: 'drive', sourceName: '产品部 / 对外资料', sourceId: 'f_prod', syncStrategy: 'manual' },
].map((k, i) => ({
  ...k,
  chunkRule: { mode: i % 3 === 0 ? 'fixed' : 'paragraph', size: 500, overlap: 50 },
  visibleDeptIds: [ROOT_DEPT],
  docCount: 0,
  chunkCount: 0,
  lastSyncAt: daysAgo(i % 3).toISOString(),
  syncing: false,
  enabled: i !== 7,
  createdAt: daysAgo(150 - i * 9).toISOString(),
})) as KnowledgeBase[]

const DOC_NAMES: Record<string, string[]> = {
  kb1: ['员工手册 2026版.pdf', '考勤管理制度.docx', '薪酬福利说明.pdf', '绩效考核办法.pdf', '培训管理制度.docx', '休假制度一览.xlsx', '晋升通道说明.pptx', '内部推荐奖励.md'],
  kb2: ['差旅费管理办法.pdf', '费用报销流程.docx', '开票信息.xlsx', '发票合规指引.pdf', '预算管理办法.docx', '付款审批权限表.xlsx'],
  kb3: ['VPN 使用指南.md', 'IT 常见问题.md', 'IT 资产管理规范.pdf', '邮箱配置说明.md', '软件安装白名单.xlsx', '网络拓扑示意.image', '账号权限申请.docx'],
  kb4: ['行政服务指南.docx', '办公用品领用.xlsx', '访客接待规范.md', '工位与门禁.pdf', '消防安全须知.pdf'],
  kb5: ['合同管理办法.pdf', '印章管理规定.docx', '采购管理制度.pdf', '销售激励方案 2026.pdf', '客户分级标准.xlsx', '项目立项流程.pptx', '供应商准入.docx'],
  kb6: ['信息安全管理制度.pdf', '保密协议范本.docx', '信息安全培训.pptx', '数据分级分类标准.xlsx'],
  kb7: ['入职第一周.md', '常用系统清单.xlsx', '入职 FAQ.docx', '办公环境介绍.pptx'],
  kb8: ['产品白皮书 v3.pdf', '功能清单.xlsx', '版本发布记录.md', '竞品对比.pptx', 'API 文档.md'],
}

function typeOf(name: string): DocType {
  const ext = name.split('.').pop()!
  return (({ pdf: 'pdf', docx: 'docx', xlsx: 'xlsx', pptx: 'pptx', md: 'md', image: 'image', txt: 'txt' }) as Record<string, DocType>)[ext] ?? 'txt'
}

/** 处理中文档的状态随时间推进：queued → parsing → chunking → embedding → ready */
interface DocRecord extends KbDocument {
  startedAt?: number
  willFail?: boolean
}
export const documents: DocRecord[] = []
let docSeq = 1
for (const kb of knowledgeBases) {
  for (const name of DOC_NAMES[kb.id] ?? []) {
    const r = createRng(hashString(name))
    documents.push({
      id: `doc_${hashString(name) % 100000}`,
      kbId: kb.id,
      name: name.replace('.image', '.png'),
      type: typeOf(name),
      size: r.int(40, 9000) * 1024,
      source: kb.sourceType,
      status: 'ready',
      progress: 100,
      chunkCount: r.int(6, 60),
      updatedAt: daysAgo(r.int(0, 40)).toISOString(),
    })
    docSeq++
  }
}
// 制造几个处理中与失败的文档
documents.filter((d) => d.kbId === 'kb3').slice(-2).forEach((d, i) => {
  d.status = 'parsing'
  d.startedAt = Date.now() - i * 6000
})
const failed = documents.find((d) => d.name === '网络拓扑示意.png')
if (failed) {
  failed.startedAt = undefined
  failed.status = 'failed'
  failed.failReason = 'OCR 识别失败：图片分辨率过低（< 300dpi）'
}
const failed2 = documents.find((d) => d.name === '竞品对比.pptx')
if (failed2) {
  failed2.startedAt = undefined
  failed2.status = 'failed'
  failed2.failReason = '文档已加密，无法解析'
}
const disabled = documents.find((d) => d.name === '晋升通道说明.pptx')
if (disabled) disabled.status = 'disabled'

const STAGES: Array<{ status: DocStatus; until: number }> = [
  { status: 'queued', until: 3 },
  { status: 'parsing', until: 9 },
  { status: 'chunking', until: 14 },
  { status: 'embedding', until: 22 },
]
export function tickDocument(d: DocRecord) {
  if (!d.startedAt) return d
  const sec = (Date.now() - d.startedAt) / 1000
  const total = STAGES[STAGES.length - 1].until
  if (d.willFail && sec > 8) {
    d.status = 'failed'
    d.failReason = '解析超时，请稍后重试'
    d.startedAt = undefined
    d.progress = 0
    return d
  }
  if (sec >= total) {
    d.status = 'ready'
    d.progress = 100
    d.chunkCount ||= 12 + (hashString(d.id) % 30)
    d.updatedAt = new Date().toISOString()
    d.startedAt = undefined
    return d
  }
  d.status = STAGES.find((s) => sec < s.until)!.status
  d.progress = Math.min(99, Math.round((sec / total) * 100))
  return d
}
export function startProcessing(d: DocRecord, willFail = false) {
  d.status = 'queued'
  d.progress = 0
  d.failReason = undefined
  d.startedAt = Date.now()
  d.willFail = willFail
}

export function refreshKbCounts() {
  for (const kb of knowledgeBases) {
    const docs = documents.filter((d) => d.kbId === kb.id)
    kb.docCount = docs.length
    kb.chunkCount = docs.reduce((s, d) => s + (d.status === 'ready' ? d.chunkCount : 0), 0)
  }
}
refreshKbCounts()

export const newDocId = () => `doc_n${docSeq++}`

// ---- 切片 ----
const chunkEdits = new Map<string, Partial<Chunk>>()
const SENTENCES = [
  '本制度适用于公司全体正式员工及试用期员工。',
  '员工应在规定时间内通过钉钉提交相关申请，逾期未提交的视为自动放弃。',
  '审批流程由直属主管发起，涉及金额或天数超过标准的，需逐级上报至部门负责人。',
  '相关材料须真实、完整，如发现弄虚作假，公司将按《员工奖惩办法》处理。',
  '本条款由人力资源部负责解释，自发布之日起施行。',
  '如遇特殊情况，可联系对应职能部门进行个案处理。',
  '所有记录将在系统中留存不少于三年，以备审计。',
  '对于跨部门协作事项，应以书面形式明确责任人和完成时限。',
]
export function chunksOf(docId: string): Chunk[] {
  const doc = documents.find((d) => d.id === docId)
  if (!doc) return []
  const r = createRng(hashString(docId))
  const related = QA_POOL.filter((q) => q.docs.some((x) => x.docName === doc.name))
  return Array.from({ length: doc.chunkCount }, (_, i) => {
    const id = `${docId}_c${i}`
    const lead = related.length && i < related.length * 2 ? related[i % related.length].a.replace(/[#>*|]/g, '') + '\n' : ''
    const content =
      `【${doc.name.replace(/\.\w+$/, '')} · 第 ${i + 1} 节】\n` +
      lead +
      Array.from({ length: r.int(2, 5) }, () => r.pick(SENTENCES)).join('')
    const base: Chunk = { id, docId, index: i, content, tokens: Math.round(content.length * 1.4), enabled: true }
    return { ...base, ...chunkEdits.get(id) }
  })
}
export function editChunk(id: string, patch: Partial<Chunk>) {
  chunkEdits.set(id, { ...chunkEdits.get(id), ...patch })
}
export function originalTextOf(docId: string) {
  return chunksOf(docId)
    .map((c) => c.content)
    .join('\n\n')
}

// ---- 待补充问题 ----
export const pendingQuestions: Array<PendingQuestion & { kbId: string | null }> = QA_POOL.filter((q) => !q.hit).map((q, i) => ({
  id: `pq${i + 1}`,
  question: q.q,
  askedCount: rng.int(3, 40),
  lastAskedAt: daysAgo(rng.int(0, 10)).toISOString(),
  from: i % 2 ? 'analysis' : 'chat',
  status: 'pending',
  kbId: null,
}))

// ---- 钉钉网盘目录 ----
export const driveFolders: DriveFolder[] = [
  {
    id: 'f_pub',
    title: '公共资料',
    children: [
      { id: 'f_hr', title: '人力资源' },
      { id: 'f_fin', title: '财务' },
      { id: 'f_sop', title: '流程规范' },
      { id: 'f_tpl', title: '模板' },
    ],
  },
  { id: 'f_prod_root', title: '产品部', children: [{ id: 'f_prod', title: '对外资料' }, { id: 'f_prd', title: '需求文档' }] },
  { id: 'f_rd', title: '研发中心', children: [{ id: 'f_arch', title: '架构设计' }, { id: 'f_ops', title: '运维手册' }] },
]

// ---- Milvus ----
export const collections: Collection[] = [
  ...knowledgeBases.map((kb, i) => ({
    name: `kb_${kb.id}_v3`,
    kbId: kb.id,
    kbName: kb.name,
    entities: 0,
    dimension: 1024,
    indexType: (['HNSW', 'HNSW', 'IVF_FLAT', 'HNSW', 'IVF_SQ8', 'HNSW', 'HNSW', 'DISKANN'] as const)[i],
    metricType: 'COSINE' as const,
    loaded: kb.enabled,
    status: kb.id === 'kb3' ? ('indexing' as const) : ('healthy' as const),
    createdAt: kb.createdAt,
  })),
  { name: 'faq_semantic_cache', kbId: null, kbName: null, entities: 4382, dimension: 1024, indexType: 'HNSW', metricType: 'IP', loaded: true, status: 'healthy', createdAt: daysAgo(40).toISOString() },
]
export function refreshCollectionCounts() {
  for (const c of collections) {
    const kb = knowledgeBases.find((k) => k.id === c.kbId)
    if (kb) c.entities = kb.chunkCount
  }
}
refreshCollectionCounts()
