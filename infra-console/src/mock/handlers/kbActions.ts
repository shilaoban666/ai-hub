/** 快捷操作目录与「检索过程」演示数据（与后端 admin/routes_actions.py、routes_records.py 同结构） */
import type { KbAction, KbActionInput, KbFaq, KbFaqCheck, KbFaqInput, RetrievalProcess } from '@/types/models'
import { MockError, on } from '../router'

const now = () => new Date().toISOString()
const actions: KbAction[] = [
  {
    id: 'ka_leave', name: '发起请假', kind: 'approval', url: 'https://aflow.dingtalk.com/dingtalk/mobile/homepage.htm#/custom?processCode=PROC-LEAVE',
    docIds: ['doc_leave'], docs: [{ id: 'doc_leave', title: '请假与休假管理办法' }], keywords: ['请假', '年假', '病假'],
    visibility: { mode: 'all', deptIds: [] }, enabled: true, sort: 0, shown: 412, clicks: 167, clickRate: 0.4053, updatedBy: 'admin', updatedAt: now(),
  },
  {
    id: 'ka_travel', name: '提交差旅报销', kind: 'approval', url: 'https://aflow.dingtalk.com/dingtalk/mobile/homepage.htm#/custom?processCode=PROC-TRAVEL',
    docIds: [], docs: [], keywords: ['报销', '差旅'], visibility: { mode: 'all', deptIds: [] }, enabled: true, sort: 1,
    shown: 233, clicks: 58, clickRate: 0.2489, updatedBy: 'admin', updatedAt: now(),
  },
]

function validate(b: KbActionInput) {
  if (!b?.name?.trim()) throw new MockError(400, '按钮名称必填，最多 64 字')
  if (!/^(https?|dingtalk):\/\//.test(b.url || '')) throw new MockError(400, '链接必须以 https:// 或 dingtalk:// 开头')
  if (!b.keywords?.length && !b.docIds?.length) throw new MockError(400, '至少设置一个触发条件（关联文档或关键词）')
}
const toRow = (b: KbActionInput, base?: KbAction): KbAction => ({
  ...(base ?? { id: `ka_${Date.now()}`, shown: 0, clicks: 0, clickRate: 0 }),
  ...b, docs: b.docIds.map((id) => ({ id, title: base?.docs.find((d) => d.id === id)?.title ?? id })), updatedBy: 'admin', updatedAt: now(),
} as KbAction)

on('GET', '/kb-actions', () => actions)
on('POST', '/kb-actions', ({ body }) => {
  validate(body)
  const row = toRow(body)
  actions.push(row)
  return row
})
on('PUT', '/kb-actions/:id', ({ params, body }) => {
  validate(body)
  const i = actions.findIndex((a) => a.id === params.id)
  if (i < 0) throw new MockError(404, '快捷操作不存在')
  actions[i] = toRow(body, actions[i])
  return actions[i]
})
on('DELETE', '/kb-actions/:id', ({ params }) => {
  const i = actions.findIndex((a) => a.id === params.id)
  if (i < 0) throw new MockError(404, '快捷操作不存在')
  actions.splice(i, 1)
  return { id: params.id }
})

on('GET', '/chat/messages/:id/retrieval', (): RetrievalProcess => ({
  available: true, kbCalled: true, hit: true, question: '年假有几天？试用期有吗？', mode: 'agentic', route: 'rag',
  queries: ['年假有几天？试用期有吗？'],
  perception: { intent: 'company', needsKb: true, confidence: 0.9, source: 'rules', rule: 'R3' },
  rounds: [{ round: 1, queries: [{ kind: 'original', text: '年假有几天？试用期有吗？' }, { kind: 'keyword', text: '年休假' }], recalled: 40, rerank: 'L2', top: [[1, '请假与休假管理办法', 0.0328], [2, '员工手册 2026版', 0.0301]] }],
  candidates: [
    { query: '年假有几天？试用期有吗？', title: '请假与休假管理办法', score: 0.0328, vector: 0.71, bm25: 8.2, grounded: true, cited: true, reason: '' },
    { query: '年假有几天？试用期有吗？', title: '员工手册 2026版', score: 0.0301, vector: 0.66, bm25: 6.1, grounded: true, cited: true, reason: '' },
    { query: '年假有几天？试用期有吗？', title: '考勤管理制度', score: 0.0212, vector: 0.48, bm25: 2.3, grounded: true, cited: false, reason: '模型未采用（相关度较低或与已引用内容重复）' },
  ],
  citations: [{ index: 1, title: '请假与休假管理办法', score: 0.0328 }, { index: 2, title: '员工手册 2026版', score: 0.0301 }],
  sufficient: true, verdict: 'pass', retrieveMs: 168,
}))

// ---------------------------------------------------------------- FAQ 直答
const faqs: KbFaq[] = [
  {
    id: 'fq_leave', question: '年假有几天？', aliases: ['年休假多少天', '带薪年假几天'], answer: '员工累计工作满 1 年不满 10 年的，年休假 5 天；满 10 年不满 20 年的 10 天。',
    docs: [{ id: 'doc_leave', title: '请假与休假管理办法' }], status: 'active', staleReason: '', hits: 128, verifiedBy: 'admin',
    verifiedAt: now(), expiresAt: new Date(Date.now() + 150 * 86400_000).toISOString(), updatedAt: now(),
  },
  {
    id: 'fq_hotel', question: '一线城市出差住宿标准是多少？', aliases: [], answer: '一线城市住宿每晚不超过 600 元，其他城市不超过 400 元。',
    docs: [{ id: 'doc_travel', title: '差旅报销制度' }], status: 'stale', staleReason: '来源文档《差旅报销制度》当前版本已更换，请复核答案', hits: 57, verifiedBy: 'admin',
    verifiedAt: now(), expiresAt: new Date(Date.now() + 90 * 86400_000).toISOString(), updatedAt: now(),
  },
]
const faqRow = (b: KbFaqInput, base?: KbFaq): KbFaq => ({
  ...(base ?? { id: `fq_${Date.now()}`, hits: 0, staleReason: '' }),
  question: b.question, aliases: b.aliases, answer: b.answer, docs: b.docIds.map((id) => ({ id, title: base?.docs.find((d) => d.id === id)?.title ?? id })),
  status: 'active', staleReason: '', verifiedBy: 'admin', verifiedAt: now(), expiresAt: new Date(Date.now() + 180 * 86400_000).toISOString(), updatedAt: now(),
} as KbFaq)
function faqInput(b: KbFaqInput) {
  if (!b?.question?.trim() || !b?.answer?.trim()) throw new MockError(400, '问题与答案必填')
  if (!b.docIds?.length) throw new MockError(400, '请选择答案依据的来源文档（文档换版时 FAQ 会自动停用待复核）')
}
const findFaq = (id: string) => {
  const f = faqs.find((x) => x.id === id)
  if (!f) throw new MockError(404, 'FAQ 不存在')
  return f
}
on('GET', '/kb-faq', ({ query }) => {
  const list = faqs.filter((f) => !query.status || f.status === query.status)
  return { list, counts: query.status ? {} : { active: faqs.filter((f) => f.status === 'active').length, stale: faqs.filter((f) => f.status === 'stale').length, disabled: faqs.filter((f) => f.status === 'disabled').length } }
})
on('POST', '/kb-faq', ({ body }) => {
  faqInput(body)
  const row = faqRow(body)
  faqs.unshift(row)
  return row
})
on('PUT', '/kb-faq/:id', ({ params, body }) => {
  faqInput(body)
  const i = faqs.indexOf(findFaq(params.id))
  faqs[i] = faqRow(body, faqs[i])
  return faqs[i]
})
on('POST', '/kb-faq/:id/check', ({ params }): KbFaqCheck => {
  const f = findFaq(params.id)
  return f.status === 'stale'
    ? { numbers: ['600', '400'], missingNumbers: ['600'], sentences: 2, keptSentences: 1, supported: false }
    : { numbers: ['1', '10', '5', '20'], missingNumbers: [], sentences: 2, keptSentences: 2, supported: true }
})
on('POST', '/kb-faq/:id/renew', ({ params }) => {
  const f = findFaq(params.id)
  Object.assign(f, { status: 'active', staleReason: '', verifiedAt: now(), expiresAt: new Date(Date.now() + 180 * 86400_000).toISOString() })
  return f
})
on('PATCH', '/kb-faq/:id/status', ({ params, body }) => {
  const f = findFaq(params.id)
  if (body?.status === 'active' && f.status === 'stale') throw new MockError(400, '来源文档已换版，请先复核再续期')
  f.status = body?.status
  return { id: f.id, status: f.status }
})
on('DELETE', '/kb-faq/:id', ({ params }) => {
  faqs.splice(faqs.indexOf(findFaq(params.id)), 1)
  return { id: params.id }
})
