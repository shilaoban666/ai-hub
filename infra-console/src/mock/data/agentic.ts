/** Agentic 演示数据：策略配置与三种典型轨迹（规则直答、两轮 RAG、核对后修订）。 */
import type { AgentTrace, AgenticConfig, AgenticPreset, TraceNode } from '@/types/models'

export const agenticConfig: AgenticConfig = {
  mode: 'on', scope: 'whitelist', whitelistDepts: [], whitelistUsers: ['u001'], policy: 'auto', groupChatStrict: true,
  perceiveModelId: '', perceiveTimeoutMs: 1500, planMinConf: 0.7, clarifyEnabled: true, clarifyMinConf: 0.35, clarifyMode: 'buttons',
  companyTerms: ['公司', '我们', '制度', '规定', '流程', '报销', '请假', '年假', '考勤', '审批'], smalltalkTerms: [],
  synonyms: ['年假=年休假,带薪年假', '报销=费用报销'],
  maxQueries: 4, maxRounds: 2, perQueryK: 100, topK: 8, maxPerDoc: 3, contextBudgetTokens: 3000,
  rerankL2: 'auto', rerankModelId: '', rerankTimeoutMs: 800, speculativeRetrieval: true, llmJudge: true, hyde: true,
  answerVerify: 'post', answerJudge: 'auto', maxLlmCalls: 6, maxTokens: 24000, deadlineMs: 20000,
  answerCache: true, answerCacheTtlMin: 360, traceSample: 0.3, traceKeepDays: 30,
  genFirstTokenMs: 3000, genTotalMs: 15000, reviseTimeoutMs: 6000, completenessCheck: true, maxConcurrent: 24, race: true, raceAfterMs: 1200,
  enabled: true, langgraph: true, ready: true,
}

/** 与后端 agentic/config.PRESETS 一致 */
export const agenticPresets: Record<AgenticPreset, Partial<AgenticConfig>> = {
  accuracy: { maxQueries: 4, maxRounds: 2, perQueryK: 100, topK: 8, rerankL2: 'auto', hyde: true, llmJudge: true, answerVerify: 'post', answerJudge: 'auto', maxLlmCalls: 6 },
  balanced: { maxQueries: 3, maxRounds: 2, perQueryK: 50, topK: 8, rerankL2: 'auto', hyde: false, llmJudge: true, answerVerify: 'post', answerJudge: 'auto', maxLlmCalls: 5 },
  fast: { maxQueries: 2, maxRounds: 1, perQueryK: 20, topK: 6, rerankL2: 'off', hyde: false, llmJudge: false, answerVerify: 'post', answerJudge: 'off', maxLlmCalls: 3 },
}

export function presetOf(cfg: AgenticConfig): AgenticPreset | 'custom' {
  const hit = (Object.keys(agenticPresets) as AgenticPreset[]).find((name) =>
    Object.entries(agenticPresets[name]).every(([k, v]) => cfg[k as keyof AgenticConfig] === v))
  return hit ?? 'custom'
}

const n = (node: string, ms: number, summary: string, status = 'ok', extra: Record<string, unknown> = {}): TraceNode => ({ node, ms, status, summary, ...extra })

export type TraceKind = 'direct' | 'rag' | 'revised'

export function demoTrace(kind: TraceKind, question: string, id = 'tr_demo'): AgentTrace {
  const perception = {
    intent: kind === 'direct' ? 'smalltalk' : 'company', needsKb: kind !== 'direct', confidence: 0.9, source: 'rules',
    rule: kind === 'direct' ? 'R1' : 'R3', lexicon: kind === 'direct' ? [] : ['年休假'],
  }
  if (kind === 'direct') {
    return {
      id, route: 'direct', mode: 'live', question, verdict: 'pass', llmCalls: 1, tokens: 420, latencyMs: 980, ttftMs: 410, kbRelease: 128, cached: false,
      rag: { perception },
      nodes: [n('cache', 0, '未命中'), n('perceive', 0, 'rules:R1 smalltalk'), n('plan', 0, 'direct · rounds≤2 · queries≤4'), n('guard', 0, 'pass'),
        n('direct', 960, '56 字（smalltalk）'), n('verify_direct', 1, '通过'), n('finalize', 0, 'pass · 56 字')],
    }
  }
  const rounds: Array<Record<string, unknown>> = [
    { round: 1, queries: [{ kind: 'original', text: question }, { kind: 'keyword', text: '年休假' }], recalled: 31, rerank: 'L1' },
  ]
  const nodes: TraceNode[] = [n('cache', 1, '未命中'), n('perceive', 0, 'rules:R3 company 词典「年休假」', 'ok', { source: 'rules' }),
    n('plan', 0, 'rag · rounds≤2 · queries≤4'), n('guard', 0, 'pass'), n('rag.perceive', 0, '检索准备'),
    n('rag.plan', 0, '第 1 轮：原问 + 改写 + 子问题 + 关键词'), n('rag.execute#1', 96, '2 路 · 召回 31 · L1 · top1 0.58')]
  if (kind === 'rag') {
    rounds.push({ round: 2, queries: [{ kind: 'sub', text: '试用期员工的年假' }], recalled: 12, rerank: 'L2' })
    nodes.push(n('rag.verify#1', 1, '不足：top1 0.58 / 阈值 0.48 · 覆盖 1/2 → 重试（uncovered）', 'degraded'),
      n('rag.plan', 0, '第 2 轮：uncovered（上轮：uncovered）'), n('rag.execute#2', 340, '1 路 · 召回 12 · L2 · top1 0.71'),
      n('rag.verify#2', 2, '充分：top1 0.71 / 阈值 0.48 · 覆盖 2/2'), n('rag', 440, '2 轮 · 证据 6 · 充分'),
      n('synthesize', 1840, '186 字 · 证据 6', 'ok', { ttft: 780 }), n('verify_answer', 2, 'V1-V7 通过'), n('finalize', 0, 'pass · 186 字'))
  } else {
    nodes.push(n('rag.verify#1', 1, '充分：top1 0.71 / 阈值 0.48 · 覆盖 1/1'), n('rag', 98, '1 轮 · 证据 4 · 充分'),
      n('synthesize', 1620, '142 字 · 证据 4', 'ok', { ttft: 690 }), n('verify_answer', 3, '以下数字在引用的资料中找不到：6', 'degraded'),
      n('revise', 1210, '修订 138 字'), n('verify_answer', 2, 'V1-V7 通过'), n('finalize', 0, 'revised · 160 字'))
  }
  return {
    id, route: 'rag', mode: 'live', question, verdict: kind === 'revised' ? 'revised' : 'pass', llmCalls: kind === 'revised' ? 2 : 1,
    tokens: kind === 'revised' ? 4210 : 2630, latencyMs: nodes.reduce((s, x) => s + (x.node.startsWith('rag.') ? 0 : x.ms), 0),
    ttftMs: kind === 'revised' ? 690 : 780, kbRelease: 128, cached: false, rag: { perception, rounds }, nodes,
  }
}

export function traceKindOf(question: string): TraceKind {
  if (/^(你好|您好|谢谢|hi|hello)/i.test(question.trim())) return 'direct'
  return /试用期|分别|和|区别/.test(question) ? 'rag' : 'revised'
}
