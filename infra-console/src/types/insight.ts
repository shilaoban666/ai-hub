/** 领导驾驶舱（后端 insight/service.py、admin/routes_insight.py）与组织与员工（admin/routes_org.py）的数据结构 */

export interface DateRange {
  start: string
  end: string
}
/** 指标卡：本期值与上期值（没有上期口径的为 null） */
export interface Kpi {
  value: number | null
  prev: number | null
}
export type KpiKey =
  | 'effectiveRate' | 'kbCoverage' | 'satisfaction' | 'crossDeptRate' | 'coverage' | 'weeklyActive'
  | 'perCapitaWeekly' | 'savedHours' | 'bizQuestions'
export interface InsightOverview {
  range: DateRange
  headcount: number
  kpi: Record<KpiKey, Kpi>
  savedMinutes: number
  trend: Array<{ week: string; effectiveRate: number | null; crossDeptRate: number | null; weeklyActive: number; biz: number }>
  highlights: string[]
}
export interface DeptRef {
  id: string
  name: string
}
export interface FlowMatrix {
  range: DateRange
  minGroup: number
  rows: DeptRef[]
  cols: DeptRef[]
  /** 人数不足 minGroup 的格子为 null（不显示） */
  matrix: Array<Array<number | null>>
  output: Array<{ deptId: string; name: string; cites: number; docs: number; index: number | null }>
}
export interface FlowSankey {
  range: DateRange
  nodes: Array<{ name: string }>
  links: Array<{ source: string; target: string; value: number }>
}
export type GapStatus = 'open' | 'filled' | 'verified' | 'ignored'
export interface KnowledgeGap {
  id: string
  title: string
  size: number
  users: number
  unresolved: number
  depts: Array<{ id: string; name: string; count: number }>
  status: GapStatus
  ownerDeptId: string
  ownerDeptName: string
  firstAt: string | null
  lastAt: string | null
  gapAt: string | null
  resolvedAt: string | null
  closeHours: number | null
}
export interface GapPage {
  list: KnowledgeGap[]
  total: number
  page: number
  pageSize: number
  counts: Partial<Record<GapStatus, number>>
  closeHoursP50: number | null
}
export interface KbHealth {
  range: DateRange
  kbCoverage: number | null
  docs: number
  coldDocs: number
  coldRate: number | null
  bases: Array<{ kbId: string; name: string; docs: number; cold: number; cites: number; coldRate: number | null }>
  topDocs: Array<{ docId: string; title: string; kbName: string; cites: number; depts: Array<{ id: string; name: string; count: number }> }>
  syncFailures: Array<{ code: string; count: number }>
  updateLatencyHours: { p50: number | null; p95: number | null; samples: number }
}
export interface ScatterPoint {
  userId: string
  name: string
  deptId: string
  deptName: string
  jobFamily: string
  bizQuestions: number
  /** 活跃度分位（组内 0 ~ 1） */
  activity: number
  /** 提问质量分位（具体度 + 业务占比 + 广度） */
  quality: number
  index: number
  /** 对比组：family:… / dept:… / company */
  group: string
}
export type SignalCode = 'silent' | 'chitchat' | 'repeat' | 'slow_onboarding' | 'poor_experience' | 'high_potential'
export type SignalStatus = 'open' | 'following' | 'resolved'
export interface InsightSignal {
  id: string
  userId: string
  name: string
  deptId: string
  deptName: string
  jobFamily: string
  tenureDays: number | null
  code: SignalCode
  evidence: string
  advice: string
  /** 主要是知识缺口（问了但没得到有效回答），不应算作低投入 */
  knowledgeGap: boolean
  note: string
  status: SignalStatus
  firstAt: string | null
}
export interface SignalPage {
  list: InsightSignal[]
  total: number
  counts: Partial<Record<SignalCode, number>>
}
export interface Onboarding {
  points: number[]
  core: string[]
  band: { p25: Array<number | null>; p75: Array<number | null> }
  newbies: number
  users: Array<{ userId: string; name: string; curve: Array<number | null> }>
}
export interface DeptCompareRow {
  deptId: string
  name: string
  members: number
  /** 人数不足 minGroup：指标不显示 */
  hidden: boolean
  activeRate: number | null
  effectiveRate: number | null
  kbCoverage: number | null
  satisfaction: number | null
  crossOut: number | null
  bizQuestions: number | null
  radar: Record<'activeRate' | 'effectiveRate' | 'crossOut' | 'kbCoverage' | 'satisfaction', number> | null
}
export interface DeptCompare {
  range: DateRange
  minGroup: number
  list: DeptCompareRow[]
}
export const WEIGHT_KEYS = ['activeDays', 'bizQuestions', 'bizShare', 'specificity', 'breadth', 'newTopics', 'roleCoverage'] as const
export type WeightKey = (typeof WEIGHT_KEYS)[number]
export interface InsightSettings {
  weights: Record<WeightKey, number>
  savedMinutes: number
  minGroup: number
  report: { enabled: boolean; userIds: string[]; weekday: number; time: string }
}
export interface AgentStats {
  servedUsers: number
  questions7d: number
  questions7dPrev: number
  effectiveRate: number | null
}

/** GET /insight/agent：驾驶舱总览顶部的 Agent 实时服务概况 */
export interface InsightAgent extends AgentStats {
  name: string
}

// ============ 组织与员工 ============
export interface EmployeeProfile {
  id: string
  name: string
  pinyin: string
  jobNo: string
  deptId: string
  deptName: string
  avatarColor: string
  title: string
  email: string
  deptPath: string
  topDeptId: string
  topDeptName: string
  jobFamilyId: string
  jobFamily: string
  /** 岗位族是手工指定的（否则按职位关键词自动归入） */
  jobFamilyManual: boolean
  hiredAt: string | null
  lastActiveAt: string | null
  firstSeenAt: string | null
  questionCount: number
  analyticsExcluded: boolean
  active: boolean
  isBoss: boolean
  syncedAt: string | null
}
export interface EngagementRecord {
  userId: string
  index?: number
  group?: string
  questions: number
  bizQuestions: number
  effective: number
  tenureDays: number | null
  raw: Record<WeightKey, number>
  pct?: Record<WeightKey, number>
}
export interface EmployeeDetail extends EmployeeProfile {
  memoryCount: number
  /** 近 30 天使用概况（汇总表口径；豁免名单为 null） */
  usage: EngagementRecord | null
}
export interface JobFamily {
  id: string
  name: string
  keywords: string[]
  coreTopics: string[]
  members: number
}
export type DeptStats = Record<string, { members: number; active30d: number }>

// ============ 投稿审核 ============
export type ContributionStatus = 'pending' | 'approved' | 'rejected' | 'expired'
export interface Contribution {
  id: string
  name: string
  size: number
  note: string
  folder: string
  userId: string
  userName: string
  deptName: string
  kbId: string
  kbName: string
  status: ContributionStatus
  reviewer: string
  reason: string
  versionId: string
  sensitive: string[]
  /** 附件还在本地（未过期清理），可以通过 */
  available: boolean
  createdAt: string | null
  reviewedAt: string | null
}
