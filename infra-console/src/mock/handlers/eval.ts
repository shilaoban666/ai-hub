/** 检索质量测评 Mock（与后端 admin/routes_eval.py 同结构；演示模式与离线开发用） */
import type { QualityBoard, EvalCaseRow, EvalCaseStatus, EvalResultRow, EvalRun, EvalRunDetail, SemanticCacheOverview } from '@/types/eval'
import { createRng, daysAgo } from '../random'
import { MockError, on, paginate } from '../router'

const rng = createRng(20261020)
const DATASET = 'rag_golden.v1'
const SAMPLES: Array<[string, string, string, string[]]> = [
  ['一线城市出差住宿标准是多少？', '差旅报销制度', 'policy', ['事实']],
  ['去成都出差酒店一晚能报多少钱', '差旅报销制度', 'policy', ['事实', '口语']],
  ['年假有几天？', '请假与休假管理办法', 'policy', ['事实', '同义词']],
  ['请假怎么办', '请假与休假管理办法', 'sop', ['流程']],
  ['侵权违规ASIN怎么处理？', '侵权违规ASIN处理流程', 'sop', ['流程', '跨部门']],
  ['图片被投诉侵权了咋整', '侵权违规ASIN处理流程', 'sop', ['流程', '口语']],
  ['在家怎么连公司内网', 'IT账号与VPN申请', 'manual', ['流程', '同义词']],
  ['采购8000元的东西要谁审批', '采购管理制度', 'policy', ['事实', '数字']],
  ['公司年会在哪里举办？', '', 'negative', ['拒答']],
  ['食堂今天中午吃什么', '', 'negative', ['拒答']],
]

const cases: EvalCaseRow[] = SAMPLES.map(([question, doc, category, tags], i) => {
  const id = `fx-${String(i + 1).padStart(3, '0')}`
  const expect = doc ? 'answer' : 'refuse'
  return {
    id: `ec_${i + 1}`, dataset: DATASET, caseId: id, question, expect, category, tags, status: i === 9 ? 'draft' : 'approved',
    source: i % 3 ? 'manual' : `chat_record:${8800 + i}`, owner: '运营部', updatedBy: 'admin', updatedAt: daysAgo(i).toISOString(),
    payload: { id, question, expect, gold: doc ? [{ doc, spans: [] }] : [], category, tags, difficulty: 'medium', status: i === 9 ? 'draft' : 'approved' },
  }
})

function metrics(base: number): Record<string, number> {
  const j = () => (rng.next() - 0.5) * 0.04
  return {
    'recall@20': +(base + j()).toFixed(4), 'hit@1': +(base - 0.18 + j()).toFixed(4), mrr: +(base - 0.12 + j()).toFixed(4),
    refusal_correct: +(0.9 + j()).toFixed(4),
  }
}
const runs: EvalRun[] = Array.from({ length: 8 }, (_, i) => {
  const variant = i % 2 ? 'agentic' : 'default'
  const started = daysAgo(8 - i)
  return {
    id: `er_${i + 1}`, dataset: DATASET, variant, mode: i >= 6 ? 'full' : 'retrieval', status: 'done', trigger: i === 7 ? 'manual' : 'nightly', operator: 'admin',
    caseCount: cases.length, overrides: {}, passed: 8, metrics: metrics((variant === 'agentic' ? 0.9 : 0.84) + i * 0.005), gate: 'pass', gateDetail: [],
    isBaseline: i === 0, error: '', durationMs: 42_000, startedAt: started.toISOString(), finishedAt: new Date(started.getTime() + 42_000).toISOString(),
  } as EvalRun
}).reverse()

function results(run: EvalRun): EvalResultRow[] {
  return cases.filter((c) => c.status === 'approved').map((c, i) => {
    const passed = (i + run.id.length) % 7 !== 0
    const metrics: Record<string, number> = c.expect === 'refuse'
      ? { refusal_correct: passed ? 1 : 0 }
      : { 'recall@20': passed ? 1 : 0, mrr: passed ? 1 / (1 + (i % 3)) : 0 }
    return {
      caseId: c.caseId, question: c.question, passed, latencyMs: 300 + i * 20, answer: '', judge: {},
      metrics,
      retrieved: c.payload.gold.map((g, k) => ({ docId: `d${k}`, title: g.doc, score: 0.032 - k * 0.004, text: `${g.doc}的相关条款……` })),
    }
  })
}

on('GET', '/eval/datasets', () => [
  { name: DATASET, fileCases: 0, dbCases: cases.length },
  { name: 'rag_fixture.v1', fileCases: 27, dbCases: 0 },
])
on('GET', '/eval/cases', ({ query }) => {
  const list = cases.filter((c) => (!query.dataset || c.dataset === query.dataset) && (!query.status || c.status === query.status)
    && (!query.keyword || c.question.includes(String(query.keyword))) && (!query.tag || c.tags.includes(String(query.tag))))
  return paginate(list, query.page, query.pageSize)
})
on('POST', '/eval/cases', ({ body }) => {
  const payload = body?.payload ?? {}
  if (!payload.id || !payload.question) throw new MockError(400, 'id 与 question 必填')
  if (cases.some((c) => c.caseId === payload.id)) throw new MockError(400, `用例 ID 已存在：${payload.id}`)
  const row: EvalCaseRow = {
    id: `ec_${Date.now()}`, dataset: body?.dataset || DATASET, caseId: payload.id, question: payload.question, expect: payload.expect || 'answer',
    category: payload.category || '', tags: payload.tags || [], status: (body?.status || 'draft') as EvalCaseStatus, source: 'manual', owner: '',
    payload: { gold: [], ...payload }, updatedBy: 'admin', updatedAt: new Date().toISOString(),
  }
  cases.unshift(row)
  return row
})
on('PUT', '/eval/cases/:id', ({ params, body }) => {
  const row = cases.find((c) => c.id === params.id)
  if (!row) throw new MockError(404, '用例不存在')
  if (body?.payload?.expect && !['answer', 'refuse', 'clarify'].includes(body.payload.expect)) throw new MockError(400, 'expect 只能是 answer / refuse / clarify')
  if (body?.payload) Object.assign(row, { payload: body.payload, question: body.payload.question, expect: body.payload.expect, tags: body.payload.tags ?? row.tags })
  if (body?.status) row.status = body.status
  row.updatedAt = new Date().toISOString()
  return row
})
on('POST', '/eval/cases/import', () => ({ imported: 24 }))
on('POST', '/eval/cases/from-message/:id', ({ params }) => {
  const caseId = `msg-${params.id}`
  if (cases.some((c) => c.caseId === caseId)) throw new MockError(400, '这条回答已经加入过测评集')
  const row: EvalCaseRow = {
    id: `ec_m${params.id}`, dataset: DATASET, caseId, question: '（来自聊天记录的提问）', expect: 'answer', category: '', tags: ['待标注'],
    status: 'draft', source: `chat_record:${params.id}`, owner: 'admin', updatedBy: 'admin', updatedAt: new Date().toISOString(),
    payload: { id: caseId, question: '（来自聊天记录的提问）', expect: 'answer', gold: [], tags: ['待标注'], status: 'draft' },
  }
  cases.unshift(row)
  return row
})
on('POST', '/eval/runs', ({ body }) => {
  const run: EvalRun = {
    ...runs[0], id: `er_${Date.now()}`, variant: body?.variant || 'default', mode: body?.mode || 'retrieval', trigger: 'manual',
    overrides: body?.overrides ?? {},
    startedAt: new Date().toISOString(), finishedAt: new Date().toISOString(), metrics: metrics(0.9), isBaseline: false,
  }
  runs.unshift(run)
  return { id: run.id, caseCount: run.caseCount }
})
on('GET', '/eval/runs', ({ query }) => paginate(runs.filter((r) => !query.dataset || r.dataset === query.dataset), query.page, query.pageSize))
on('GET', '/eval/runs/:id', ({ params, query }): EvalRunDetail => {
  const run = runs.find((r) => r.id === params.id)
  if (!run) throw new MockError(404, '评测记录不存在')
  const rows = results(run)
  return {
    ...run, summary: { n: rows.length, metrics: run.metrics, groups: { 'tag:口语': { n: 2, 'recall@20': 0.5 }, 'tag:流程': { n: 3, 'recall@20': 1 } } },
    results: query.failed ? rows.filter((r) => !r.passed) : rows,
  }
})
// 人工盲测（E3-5）
const blindVotes: Record<string, string> = {}
const blindTally = () => {
  const v = Object.values(blindVotes)
  const count = (p: string) => v.filter((x) => x === p).length
  const total = v.length
  const rate = total ? (count('new') + 0.5 * count('tie')) / total : null
  return { old: count('old'), new: count('new'), tie: count('tie'), total, raters: total ? 1 : 0, newWinRate: rate, passed: rate != null && rate >= 0.6 }
}
on('GET', '/eval/blind', ({ query }) => {
  const a = runs.find((r) => r.id === query.old)
  const b = runs.find((r) => r.id === query.new)
  if (!a || !b) throw new MockError(404, '评测记录不存在')
  if (a.mode !== 'full' || b.mode !== 'full') throw new MockError(400, '盲测要用两次「完整回答」模式的评测')
  const qs = ['年假有几天？', '出差住宿标准是多少', '报销多久内提交', '试用期能请年假吗']
  return {
    old: a.id, new: b.id, target: 0.6, result: blindTally(),
    pairs: qs.map((q, i) => ({
      caseId: `fx-00${i + 1}`, question: q, aIs: i % 2 ? 'new' : 'old', mine: blindVotes[`fx-00${i + 1}`] ?? '',
      a: i % 2 ? '入职满一年享有 5 天年假 [1]' : '根据《请假与休假管理办法》第三条规定，员工入职满一年后可享受带薪年休假五天。希望对您有帮助！[1]',
      b: i % 2 ? '根据相关规定，员工入职满一年后可享受带薪年休假五天。如有疑问请联系人事部。[1]' : '入职满一年有 5 天年假 [1]',
    })),
  }
})
on('POST', '/eval/blind', ({ body }) => {
  if (!['old', 'new', 'tie'].includes(body?.pick)) throw new MockError(400, 'pick 只能是 old / new / tie')
  blindVotes[body.caseId] = body.pick
  return blindTally()
})
on('GET', '/eval/compare', ({ query }) => {
  const a = runs.find((r) => r.id === query.a)
  const b = runs.find((r) => r.id === query.b)
  if (!a || !b) throw new MockError(404, '评测记录不存在')
  const diff = [{ caseId: 'fx-006', question: '图片被投诉侵权了咋整', before: false, after: true, beforeTop: ['会议室预定指南'], afterTop: ['侵权违规ASIN处理流程'] }]
  return { a, b, diff, better: 1, worse: 0 }
})
on('GET', '/eval/overview', ({ query }) => {
  const done = runs.filter((r) => r.dataset === (query.dataset || DATASET) && r.status === 'done')
  const latest: Record<string, EvalRun> = {}
  for (const r of done) latest[`${r.variant}:${r.mode}`] ??= r
  return { dataset: query.dataset || DATASET, latest, trend: done.slice(0, 12).reverse() }
})

// 线上检索质量（docs/20 §14.9）
const ago = (h: number) => new Date(Date.now() - h * 3600_000).toISOString()
on('GET', '/eval/dashboard', ({ query }): QualityBoard => {
  const days = Math.min(90, Number(query.days) || 7)
  const end = new Date()
  const iso = (d: Date) => d.toISOString().slice(0, 10)
  const trend = Array.from({ length: 30 }, (_, i) => {
    const d = new Date(end.getTime() - (29 - i) * 86400000)
    const q = 40 + Math.round(25 * Math.sin(i / 3) ** 2) + (d.getDay() % 6 === 0 ? -25 : 0)
    const kb = Math.round(q * 0.72)
    return { day: iso(d), questions: q, kb, found: +(0.78 + 0.08 * Math.sin(i / 5)).toFixed(4) }
  })
  const recent = trend.slice(-days)
  const questions = recent.reduce((s, d) => s + d.questions, 0)
  const m = (value: number | null, prev: number | null, n: number) => ({ value, prev, delta: value != null && prev != null ? +(value - prev).toFixed(4) : null, n, low: n < 20 })
  return {
    period: { days, start: recent[0].day, end: recent[recent.length - 1].day }, lowSample: 20,
    headline: `近 ${days} 天员工提问 ${questions} 次，查知识库的问题 81% 找到了答案，对话满意度 88%（96 段评价），找到答案率比上一周期 ↑3.2 个百分点。`,
    cards: {
      questions: m(questions, Math.round(questions * 0.92), questions), found: m(0.81, 0.778, Math.round(questions * 0.72)),
      satisfaction: m(0.88, 0.85, 96), ratedShare: m(0.62, 0.58, 155), unresolved: m(Math.round(questions * 0.15), Math.round(questions * 0.18), questions),
      latency: m(6400, 6900, questions), citeCoverage: m(0.962, 0.91, 2140), hallucination: { ...m(0.012, 0.015, 350), off: false },
    },
    counts: { up: 41, down: 6 },
    trend,
    depts: [
      { dept: '人力资源部', questions: 132, kb: 120, found: 0.86, satisfaction: 0.92, up: 24, down: 2, low: false },
      { dept: '安全与合规部', questions: 88, kb: 80, found: 0.74, satisfaction: 0.8, up: 12, down: 3, low: false },
      { dept: '仓储物流部', questions: 41, kb: 36, found: 0.61, satisfaction: 0.67, up: 4, down: 2, low: false },
      { dept: '财务部', questions: 9, kb: 8, found: 0.75, satisfaction: null, up: 0, down: 0, low: true },
    ],
    worst: [
      { question: '海外仓退货怎么处理', count: 7, miss: 6, down: 1, docs: ['仓储物流规章与流程', '退换货管理办法'], suggestKb: '仓储物流规章与流程', lastAt: new Date().toISOString(), messageId: 90001 },
      { question: '儿童产品 CPC 认证要准备什么', count: 4, miss: 3, down: 1, docs: ['产品安全合规培训 儿童产品'], suggestKb: '安全合规', lastAt: new Date().toISOString(), messageId: 90002 },
    ],
    coverage: [
      { kbId: 'kb1', name: '员工手册与制度', docs: 120, cites: 340, uncited: 41 },
      { kbId: 'kb2', name: '安全合规', docs: 14, cites: 61, uncited: 5 },
      { kbId: 'kb3', name: '仓储物流规章与流程', docs: 132, cites: 22, uncited: 118 },
    ],
  }
})
on('GET', '/eval/online', ({ query }) => ({
  days: Number(query.days) || 7,
  current: { answers: 1264, hitRate: 0.8813, upRate: 0.0807, downRate: 0.0198, ups: 102, downs: 25,
    sessionsPrompted: 412, sessionsRated: 133, satisfaction: 0.8571, ratedShare: 0.3228 },
  previous: { answers: 1190, hitRate: 0.9021, upRate: 0.0773, downRate: 0.0151, ups: 92, downs: 18,
    sessionsPrompted: 398, sessionsRated: 120, satisfaction: 0.8833, ratedShare: 0.3015 },
  worst: [
    { question: 'VPN 在家怎么连？', messageId: 90121, lastAt: ago(3), titles: ['IT账号与VPN申请'], count: 9, misses: 7, downs: 2, users: 6, inEval: false },
    { question: '餐补一天多少钱', messageId: 90087, lastAt: ago(20), titles: ['差旅报销制度'], count: 5, misses: 0, downs: 4, users: 4, inEval: true },
    { question: '打印机坏了找谁修', messageId: 89990, lastAt: ago(30), titles: [], count: 6, misses: 6, downs: 0, users: 5, inEval: false },
    { question: '试用期能请年假吗', messageId: 89901, lastAt: ago(52), titles: ['请假与休假管理办法'], count: 4, misses: 3, downs: 0, users: 3, inEval: false },
  ].slice(0, Number(query.limit) || 10),
  zeroHit: [
    { id: 'qc_print', title: '打印机报修找谁', unresolved: 11, users: 8, lastAt: ago(30) },
    { id: 'qc_park', title: '公司停车位怎么申请', unresolved: 6, users: 5, lastAt: ago(72) },
  ],
  sampling: Array.from({ length: 7 }, (_, i) => ({
    day: new Date(Date.now() - (i + 1) * 86400_000).toISOString().slice(0, 10), samples: 50, aiTone: i === 2 ? 0.02 : 0,
    faithfulness: +(0.93 + (i % 3) * 0.01).toFixed(2), citation: +(0.91 + (i % 2) * 0.02).toFixed(2), drafts: i % 3, judge: 'ragas',
  })),
}))
const sampling = { enabled: true, samples: 50, at: '02:30', judgeModelId: '' }
on('GET', '/eval/online/sampling', () => sampling)
on('PUT', '/eval/online/sampling', ({ body }) => {
  if (body.samples != null && (body.samples < 10 || body.samples > 300)) throw new MockError(400, '每天抽检条数取值 10 ~ 300')
  return Object.assign(sampling, body)
})

// 语义缓存（docs/20 §14.3）
const cache: SemanticCacheOverview = {
  enabled: false, threshold: 0.95, ttlHours: 24, available: true, lookups: 1840, hits: 212, stored: 905, expired: 31, forgotten: 4, hitRate: 0.1152, entries: 466,
  recent: [
    { question: '年假一共有几天', cachedQuestion: '年假有几天？', similarity: 0.9712, at: Date.now() / 1000 - 600 },
    { question: '去北京出差住宿能报多少', cachedQuestion: '一线城市出差住宿标准是多少？', similarity: 0.9531, at: Date.now() / 1000 - 3600 },
  ],
}
on('GET', '/eval/semantic-cache', () => cache)
on('PUT', '/eval/semantic-cache', ({ body }) => {
  if (body.threshold < 0.85 || body.threshold > 0.99 || body.ttlHours < 1 || body.ttlHours > 168) throw new MockError(400, '阈值取值 0.85 ~ 0.99，有效期 1 ~ 168 小时')
  Object.assign(cache, { enabled: !!body.enabled, threshold: body.threshold, ttlHours: body.ttlHours }, body.enabled ? {} : { entries: 0 })
  return cache
})
on('POST', '/eval/semantic-cache/clear', () => Object.assign(cache, { entries: 0 }))
