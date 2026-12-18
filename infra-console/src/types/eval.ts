/** 检索质量测评（与后端 admin/routes_eval.py 同结构，docs/20 §2） */
export type EvalExpect = 'answer' | 'refuse' | 'clarify'
export type EvalCaseStatus = 'draft' | 'approved' | 'stale' | 'retired'
export type EvalMode = 'retrieval' | 'full'
export type EvalVariant = 'default' | 'agentic'

export interface EvalGold {
  doc: string
  spans: string[]
}
export interface EvalCasePayload {
  id: string
  question: string
  expect: EvalExpect
  gold: EvalGold[]
  category?: string
  tags?: string[]
  difficulty?: 'easy' | 'medium' | 'hard'
  reference_answer?: string
  must_include?: string[]
  must_not_include?: string[]
  source?: string
  status?: EvalCaseStatus
  owner?: string
}
export interface EvalCaseRow {
  id: string
  dataset: string
  caseId: string
  question: string
  expect: EvalExpect
  category: string
  tags: string[]
  status: EvalCaseStatus
  source: string
  owner: string
  payload: EvalCasePayload
  updatedBy: string
  updatedAt: string | null
}
export interface EvalDataset {
  name: string
  fileCases: number
  dbCases: number
}
export interface EvalGateViolation {
  metric: string
  value: number
  baseline: number
  rule: string
}
export interface EvalOverrides {
  modelId?: string
  race?: boolean
}
export interface EvalRun {
  id: string
  dataset: string
  variant: EvalVariant
  mode: EvalMode
  status: 'running' | 'done' | 'failed'
  trigger: string
  operator: string
  caseCount: number
  /** 参数覆盖：modelId 指定生成模型（竞速池准入）、race 开启竞速 */
  overrides: EvalOverrides
  passed: number
  metrics: Record<string, number>
  gate: '' | 'pass' | 'fail'
  gateDetail: EvalGateViolation[]
  isBaseline: boolean
  error: string
  durationMs: number
  startedAt: string | null
  finishedAt: string | null
}
export interface EvalRetrieved {
  docId: string
  title: string
  score: number
  text: string
}
export interface EvalResultRow {
  caseId: string
  question: string
  passed: boolean
  metrics: Record<string, number | string>
  retrieved: EvalRetrieved[]
  answer: string
  judge: { issues?: string[]; error?: string }
  latencyMs: number
}
export interface EvalRunDetail extends EvalRun {
  summary: { n?: number; metrics?: Record<string, number>; groups?: Record<string, Record<string, number>> }
  results: EvalResultRow[]
}
export interface EvalCompare {
  a: EvalRun
  b: EvalRun
  diff: Array<{ caseId: string; question: string; before: boolean; after: boolean; beforeTop: string[]; afterTop: string[] }>
  better: number
  worse: number
}
/** 人工盲测（E3-5）：两次完整模式评测的同题回答，A / B 随机 */
export type BlindPick = 'old' | 'new' | 'tie'
export interface BlindResult {
  old: number
  new: number
  tie: number
  total: number
  raters: number
  newWinRate: number | null
  passed: boolean
}
export interface BlindPairs {
  old: string
  new: string
  target: number
  result: BlindResult
  pairs: Array<{ caseId: string; question: string; a: string; b: string; aIs: 'old' | 'new'; mine: BlindPick | '' }>
}
export interface EvalOverview {
  dataset: string
  latest: Record<string, EvalRun>
  trend: EvalRun[]
}
/** 线上检索质量（docs/20 §14.9）：本周 vs 上周、最差问题、零命中排行 */
export interface OnlineRates {
  answers: number
  hitRate: number | null
  /** 单条回答：卡片里点 👍 / 👎 的占比 */
  upRate: number | null
  downRate: number | null
  ups: number
  downs: number
  /** 整段对话评价（「刚才的解答对你有帮助吗」）：推送段数、评价段数、满意度 = 👍 /（👍 + 👎）、评价率 */
  sessionsPrompted: number
  sessionsRated: number
  satisfaction: number | null
  ratedShare: number | null
}
export interface WorstQuestion {
  question: string
  messageId: number
  lastAt: string | null
  titles: string[]
  count: number
  misses: number
  downs: number
  users: number
  inEval: boolean
}
export interface ZeroHitGap {
  id: string
  title: string
  unresolved: number
  users: number
  lastAt: string | null
}
/** 线上抽检日汇总（docs/20 §2.6）；没装 ragas 的天忠实度 / 引用为 null */
export interface SamplingDay {
  day: string
  samples: number
  aiTone: number
  faithfulness: number | null
  citation: number | null
  drafts: number
  judge: string
}
export interface SamplingSettings {
  enabled: boolean
  samples: number
  at: string
  judgeModelId: string
}
/** 检索质量看板（docs/25 §6）：每个指标带样本数与环比；样本不足标 low */
export interface BoardMetric {
  value: number | null
  prev: number | null
  delta: number | null
  n: number
  low: boolean
  /** 幻觉率：线上抽检没开忠实度评分（未装 ragas）时为 true，显示「未开启」 */
  off?: boolean
}
export interface QualityBoard {
  period: { days: number; start: string; end: string }
  lowSample: number
  headline: string
  cards: Record<'questions' | 'found' | 'satisfaction' | 'ratedShare' | 'unresolved' | 'latency' | 'citeCoverage' | 'hallucination', BoardMetric>
  counts: { up: number; down: number }
  trend: { day: string; questions: number; kb: number; found: number | null }[]
  depts: { dept: string; questions: number; kb: number; found: number | null; satisfaction: number | null; up: number; down: number; low: boolean }[]
  worst: { question: string; count: number; miss: number; down: number; docs: string[]; suggestKb: string; lastAt: string; messageId: number }[]
  coverage: { kbId: string; name: string; docs: number; cites: number; uncited: number }[]
}
export interface OnlineQuality {
  days: number
  current: OnlineRates
  previous: OnlineRates
  worst: WorstQuestion[]
  zeroHit: ZeroHitGap[]
  sampling: SamplingDay[]
}
/** 语义缓存（docs/20 §14.3） */
export interface SemanticCacheOverview {
  enabled: boolean
  threshold: number
  ttlHours: number
  available: boolean
  lookups: number
  hits: number
  stored: number
  expired: number
  forgotten: number
  hitRate: number
  entries: number
  recent: { question: string; cachedQuestion: string; similarity: number; at: number }[]
}
