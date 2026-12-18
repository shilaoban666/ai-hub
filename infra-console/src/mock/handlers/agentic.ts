import type { AgenticConfig } from '@/types/models'
import { agenticConfig, agenticPresets, demoTrace, presetOf, traceKindOf } from '../data/agentic'
import { MockError, on, sleep } from '../router'

const LIMITS = {
  triggers: { llm_calls: 3, token_budget: 0, deadline: 1, first_token: 2, gen_timeout: 0, max_chars: 5, repeat: 0, reroute: 4, breaker: 0, race: 41, race_won_backup: 6, concurrency: 0 },
  breakers: {} as Record<string, number>,
  active: 3,
  backup: { modelId: 'qwen-turbo', admitted: true },
}
const view = () => ({ ...agenticConfig, preset: presetOf(agenticConfig), presets: agenticPresets, limits: LIMITS })

on('GET', '/agents/:id/agentic', ({ params }) => {
  if (params.id !== 'kb-assistant') throw new MockError(404, 'Agent 不存在')
  return view()
})
on('GET', '/agents/:id/agentic/terms', async () => {
  await sleep(300)
  const known = new Set((agenticConfig.synonyms ?? []).flatMap((l) => l.split(/[=,，、]/)).map((t) => t.trim().toLowerCase()))
  const synonyms = [
    { term: 'FBA', alts: ['亚马逊物流'], line: 'FBA=亚马逊物流', count: 12, example: '跨境物流操作手册' },
    { term: 'OA', alts: ['办公自动化系统'], line: 'OA=办公自动化系统', count: 7, example: '审批流程说明' },
    { term: '人资', alts: ['人力资源部'], line: '人资=人力资源部', count: 5, example: '员工手册' },
  ].filter((s) => !(known.has(s.term.toLowerCase()) && known.has(s.alts[0].toLowerCase())))
  const terms = [{ term: '备用金', count: 6, example: '财务报销制度' }, { term: '调休单', count: 4, example: '考勤管理办法' }]
    .filter((t) => !(agenticConfig.companyTerms ?? []).includes(t.term))
  return { synonyms, terms }
})
on('POST', '/agents/:id/agentic/terms', ({ body }) => {
  const lines = ((body?.synonyms ?? []) as string[]).map((l) => String(l).trim()).filter((l) => l.includes('='))
  const terms = ((body?.terms ?? []) as string[]).map((t) => String(t).trim()).filter(Boolean)
  agenticConfig.synonyms = [...new Set([...(agenticConfig.synonyms ?? []), ...lines])]
  agenticConfig.companyTerms = [...new Set([...(agenticConfig.companyTerms ?? []), ...terms])]
  return view()
})
on('POST', '/agents/:id/agentic/quick-eval', async ({ body }) => {
  const cfg = (body?.config ?? {}) as AgenticConfig
  await sleep(800)
  const base = { 'recall@20': 0.912, 'recall@8': 0.874, 'hit@1': 0.701, mrr: 0.776, 'ndcg@10': 0.79, refusal_correct: 0.9 }
  const shrink = Math.min(1, (cfg.topK ?? 8) / 8) * Math.min(1, (cfg.perQueryK ?? 100) / 100)
  const candidate = Object.fromEntries(Object.entries(base).map(([k, v]) => [k, k === 'refusal_correct' ? v : +(v * (0.85 + 0.15 * shrink)).toFixed(4)]))
  const diff = Object.fromEntries(Object.keys(base).map((k) => [k, +(candidate[k] - base[k as keyof typeof base]).toFixed(4)]))
  return { dataset: body?.dataset || 'rag_golden.v1', n: 100, current: base, candidate, diff, worse: Object.keys(diff).filter((k) => diff[k] < -0.01) }
})
on('PUT', '/agents/:id/agentic', ({ body }) => {
  const cfg = body as AgenticConfig
  if (!['off', 'shadow', 'on'].includes(cfg.mode)) throw new MockError(400, 'mode 不正确')
  if (!['all', 'whitelist'].includes(cfg.scope)) throw new MockError(400, 'scope 不正确')
  if (cfg.maxRounds < 1 || cfg.maxRounds > 3) throw new MockError(400, 'maxRounds 取值范围 1 ~ 3')
  Object.assign(agenticConfig, Object.fromEntries(Object.entries(cfg).filter(([k]) => k in agenticConfig)))   // 只读字段不写回
  return view()
})
on('POST', '/agents/:id/agentic/try', async ({ body }) => {
  const q = String(body?.question || '').trim()
  if (!q) throw new MockError(400, '请输入问题')
  await sleep(500)
  const kind = traceKindOf(q)
  const trace = demoTrace(kind, q)
  return {
    answer: kind === 'direct' ? '你好，我是企业AI知识库助手，有什么可以帮你？' : '员工累计工作满 1 年不满 10 年的，年休假 5 天 [1]；试用期员工按入职满一年后计算 [2]。',
    route: trace.route,
    verdict: trace.verdict,
    citations: kind === 'direct' ? [] : [{ index: 1, title: '员工手册 2026版', snippet: '员工累计工作满 1 年不满 10 年的，年休假 5 天', score: 0.71 }],
    perception: trace.rag.perception,
    rag: trace.rag,
    trace,
    snapshots: trace.nodes.map((x) => ({ node: x.node, keys: [], summary: x.summary })),
  }
})
on('GET', '/analysis/agentic', () => ({
  total: 1284,
  routes: [{ route: 'rag', count: 912 }, { route: 'direct', count: 301 }, { route: 'directory', count: 52 }, { route: 'cache', count: 19 }],
  fallbackRate: 0.021,
  insufficientRate: 0.064,
  revisedRate: 0.037,
  avgLlmCalls: 1.42,
  ttftP95: Array.from({ length: 7 }, (_, i) => ({ date: new Date(Date.now() - (6 - i) * 86400_000).toISOString().slice(0, 10), p95: 820 + ((i * 37) % 160) })),
}))
// 影子对比报告（docs/20 §3.3）
const shadowJudged: Record<string, string> = {}
const shadowPairs = [
  { q: '出差住宿能报多少', a: '一线城市每晚不超过 600 元，其他城市 400 元 [1]', d: '住宿标准：一线城市 600 元/晚 [1]', t: ['差旅报销制度'] },
  { q: '试用期能请年假吗', a: '试用期员工暂不享受年假，可申请事假 [1]', d: '根据制度，年假需入职满一年 [1]', t: ['请假与休假管理办法'] },
  { q: 'VPN 怎么申请', a: '在钉钉提交「IT 账号申请」，选择 VPN 权限 [1]', d: '抱歉，没有找到相关规定', t: ['IT账号与VPN申请'] },
]
on('GET', '/analysis/agentic/shadow', () => {
  const judged = { agentic: 0, default: 0, tie: 0, total: 0 }
  for (const v of Object.values(shadowJudged)) { judged[v as 'agentic']++; judged.total++ }
  return {
    summary: {
      traces: 412, matched: 398, days: 2, routes: [{ route: 'rag', count: 301 }, { route: 'direct', count: 97 }, { route: 'directory', count: 14 }],
      fallbackRate: 0.017, insufficientRate: 0.052, hit: { agentic: 0.912, default: 0.874 }, sameDocRate: 0.83,
      latency: { agentic: { p50: 3100, p95: 6900 }, default: { p50: 2900, p95: 6200 } },
      judged, notWorse: judged.total ? (judged.agentic + judged.tie) / judged.total : null,
    },
    checks: [
      { key: 'days', ok: false, value: 2, target: 3 }, { key: 'fallback', ok: true, value: 0.017, target: 0.05 },
      { key: 'latency', ok: true, value: 700, target: 2000 }, { key: 'hit', ok: true, value: 0.038, target: -0.02 },
      { key: 'judged', ok: false, value: judged.total ? (judged.agentic + judged.tie) / judged.total : null, target: 0.8, count: judged.total },
    ],
    pairs: shadowPairs.map((p, i) => {
      const flip = i % 2 === 1
      const ag = { answer: p.a, titles: p.t }
      const df = { answer: p.d, titles: i === 2 ? [] : p.t }
      return { traceId: `sh_${i}`, question: p.q, at: new Date(Date.now() - i * 3600_000).toISOString(), a: flip ? df : ag, b: flip ? ag : df, aIs: flip ? 'default' : 'agentic', judge: shadowJudged[`sh_${i}`] ?? '' }
    }),
  }
})
on('POST', '/analysis/agentic/shadow/:id/judge', ({ params, body }) => {
  if (!['agentic', 'default', 'tie'].includes(body?.pick)) throw new MockError(400, 'pick 只能是 agentic / default / tie')
  shadowJudged[params.id] = body.pick
  return { traceId: params.id, pick: body.pick }
})
on('GET', '/chat/messages/:id/trace', ({ params }) => {
  const i = Number(params.id.split('_m').pop() ?? 0)
  return demoTrace(i % 4 === 1 ? 'rag' : 'revised', '年假有几天？试用期有吗？', `tr_${params.id}`)
})
