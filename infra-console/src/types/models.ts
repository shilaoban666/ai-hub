// ============ 通用 ============
export interface ApiResponse<T = unknown> {
  code: number
  message: string
  data: T
}
export interface PageResult<T> {
  list: T[]
  total: number
  page: number
  pageSize: number
}
export interface PageQuery {
  page?: number
  pageSize?: number
  sortField?: string
  sortOrder?: 'ascend' | 'descend' | null
}
export type DateRange = [string, string]

// ============ 认证与用户 ============
export type RoleCode = 'super_admin' | 'kb_admin' | 'auditor' | 'dept_leader'
export interface UserInfo {
  id: string
  name: string
  account: string
  avatar?: string
  deptName: string
  role: RoleCode
  permissions: string[]
  /** 应急账号（钉钉不可用时登录）；钉钉账号为 false */
  emergency?: boolean
  /** 部门负责人可见的部门；null / 缺省 = 不限 */
  scopeDeptIds?: string[] | null
}
export interface LoginResult {
  accessToken: string
  expiresIn: number // 秒
  user: UserInfo
}
export interface PasswordLoginParams {
  account: string
  password: string // RSA 加密后
  captcha?: string
  captchaId?: string
  remember?: boolean
}
export interface LoginErrorData {
  failCount?: number
  needCaptcha?: boolean
  lockedUntil?: number
}

// ============ 组织 ============
export interface DeptNode {
  id: string
  name: string
  parentId: string | null
  memberCount: number
  children?: DeptNode[]
}
export interface Employee {
  id: string
  name: string
  pinyin: string
  jobNo: string
  deptId: string
  deptName: string
  avatarColor: string
  title: string
}

// ============ 机器人 ============
export interface RobotOverview {
  name: string
  avatar: string
  online: boolean
  currentModel: string
  currentProvider: string
  todaySessions: number
  todayTokens: number
  /** 今日知识库命中率（命中 / 调用知识库的回答），0~1 */
  todayHitRate?: number
  todayKbQuestions?: number
  hitRate7d?: number
  kbQuestions7d?: number
}
export type ParamKey = 'temperature' | 'topP' | 'maxTokens' | 'presencePenalty' | 'frequencyPenalty'
export interface Provider {
  id: string
  name: string
  type: 'dashscope' | 'deepseek' | 'zhipu' | 'moonshot' | 'doubao' | 'openai_compatible'
  baseUrl: string
  apiKeyId: string | null
  enabled: boolean
  supportedParams: ParamKey[]
  modelCount: number
  latencyMs?: number
}
export interface ModelInfo {
  id: string
  name: string
  providerId: string
  contextLength: number
  inputPrice: number // 元 / 千 token
  outputPrice: number
  tags: Array<'recommended' | 'fast' | 'cheap'>
  kind: 'chat' | 'embedding'
  dimension?: number
}
export interface ModelConfig {
  modelId: string
  params: Record<ParamKey, number>
  /** 检索：topK = 进提示词的片段数；统一管线（docs/20 §6.2）：每路召回 recallK → 重排前 candidates 个 → 每文档最多 maxPerDoc */
  retrieval: {
    topK: number
    threshold: number
    rerank: boolean
    unified?: boolean
    recallK?: number
    candidates?: number
    maxPerDoc?: number
    rerankMode?: 'on' | 'auto' | 'off'
    /** 提问人部门负责的知识库 × 1.1 加权（默认开） */
    deptBoost?: boolean
  }
  fallback: { enabled: boolean; modelId: string | null }
  embeddingModelId: string
}
export interface DebugReply {
  content: string
  latencyMs: number
  tokens: number
  references: Reference[]
}

export interface TokenSummary {
  today: number
  month: number
  monthBudget: number
  remaining: number
  todayMoM: number
  monthMoM: number
}
export interface TokenTrendPoint {
  date: string
  input: number
  output: number
}
export interface ApiKey {
  id: string
  name: string
  providerId: string
  providerName: string
  masked: string
  enabled: boolean
  createdAt: string
  lastUsedAt: string | null
}
export interface QuotaConfig {
  monthlyBudget: number
  perUserDaily: number
  perDialog: number
  alertAt80: boolean
  alertAt100: boolean
  notifyUserIds: string[]
}
export interface RankItem {
  id: string
  name: string
  value: number
  extra?: string
}

export interface PreferenceConfig {
  persona: { name: string; avatar: string; systemPrompt: string }
  style: {
    tone: 'formal' | 'friendly' | 'concise'; length: 'short' | 'medium' | 'long'; cite: boolean; markdown: boolean; stream?: boolean
    /** docs/20 §19：按回答形态 × 单聊 / 群聊自适应长度（默认开） */
    lengthAdaptive?: boolean
    /** docs/20 §7.3 表达层：人设锚点 + 禁用词（默认开）；voice 空 = 内置人设 */
    expression?: boolean; voice?: string; bannedPhrases?: string[]
  }
  welcome: { text: string; questions: string[] }
  fallback: { text: string; transfer: boolean; contactUserIds: string[] }
  safety: { sensitiveWords: string[]; refuseTopics: string[]; contextRounds: number }
  scope: { deptIds: string[]; groupIds: string[]; activeHours: [string, string] | null }
  /** 钉钉卡片：模板 ID 为空用内置模板；评价按钮 / 推荐问题；ratingPush = 对话结束后单独推送评价 */
  card?: { templateId: string; contentKey?: string; feedback: boolean; suggestions: boolean; ratingPush: boolean }
}

// ============ 聊天记录 ============
export type Rating = 'up' | 'down' | 'none'
export type ChatSource = 'single' | 'group'
export interface ChatSession {
  id: string
  userId: string
  userName: string
  avatarColor: string
  deptId: string
  deptName: string
  firstQuestion: string
  messageCount: number
  hitCount: number
  rating: Rating
  source: ChatSource
  startedAt: string
  durationSec: number
  totalTokens: number
  category: string
  /** 调用了知识库的回答数（hitCount 为其中命中的数量） */
  kbCount?: number
  hitRate?: number | null
}
/** 聊天记录页顶部统计（随筛选条件变化） */
export interface ChatStats {
  sessions: number
  questions: number
  kbQuestions: number
  hits: number
  hitRate: number
  up: number
  down: number
  satisfaction: number
  tokens: number
  users: number
}
export interface ChatQuery extends PageQuery {
  start?: string
  end?: string
  deptIds?: string[]
  userIds?: string[]
  keyword?: string
  hit?: 'hit' | 'miss'
  ratings?: Rating[]
  sources?: ChatSource[]
}
export interface Reference {
  docId: string
  docName: string
  kbId: string
  chunk: string
  score: number
  /** 钉盘直达链接（文件 / 所在目录）；没有时只显示标题 */
  url?: string
  folderUrl?: string
  folderName?: string
}
export interface ChatMessage {
  id: string
  role: 'user' | 'bot'
  content: string
  createdAt: string
  latencyMs?: number
  tokens?: number
  rating?: Rating
  references?: Reference[]
  hit?: boolean
  /** 有推理轨迹（Agentic）时的轨迹 ID */
  traceId?: string
}
export interface ChatSessionDetail extends ChatSession {
  messages: ChatMessage[]
}

// ============ 分析 ============
export interface StatValue {
  value: number
  mom: number // 环比，0.12 = +12%
}
export interface DeptOverview {
  activeDepts: StatValue
  sessions: StatValue
  questionsPerUser: StatValue
  hitRate: StatValue
  satisfaction: StatValue
}
export interface UserOverview {
  activeUsers: StatValue
  penetration: StatValue
  sessionsPerUser: StatValue
  newUsers: StatValue
  satisfaction: StatValue
  hitRate: StatValue
  /** 提问总数 / 人均提问 / 走知识库的提问占比 */
  questions: StatValue
  questionsPerUser: StatValue
  kbRatio: StatValue
}
/** 话题分布（7 类，口径见后端 service/topics.py） */
export interface TopicShare {
  name: string
  value: number
  ratio: number
}
export interface TopUser {
  userId: string
  userName: string
  deptName: string
  questions: number
  sessions: number
}
export type UserStatus = 'active' | 'inactive' | 'all'
export interface UserTableQuery extends AnalysisQuery {
  page?: number
  pageSize?: number
  keyword?: string
  title?: string
  status?: UserStatus
  sortField?: string
  sortOrder?: string | null
}
export interface SeriesTrend {
  dates: string[]
  series: Array<{ id: string; name: string; data: number[] }>
}
export interface HeatmapData {
  x: string[]
  y: string[]
  data: Array<[number, number, number]>
}
export interface TopQuestion {
  question: string
  count: number
  hit: boolean
}
export interface HotWord {
  word: string
  weight: number
}
export interface DeptStatRow {
  deptId: string
  deptName: string
  members: number
  activeMembers: number
  sessions: number
  hitRate: number
  satisfaction: number
  tokens: number
}
export interface UserStatRow {
  userId: string
  userName: string
  avatarColor: string
  /** 部门完整路径，如「研发中心 / 平台组」 */
  deptName: string
  deptId?: string
  jobNo?: string
  title?: string
  email?: string
  sessions: number
  questions: number
  lastActiveAt: string | null
  firstSeenAt?: string | null
  satisfaction: number
  tokens: number
  hitRate?: number
}
/** 雷达图一个维度：user 为该员工的值，baseline 为对照（话题：部门同事占比；行为：全员中位 50） */
export interface RadarAxis {
  name: string
  user: number
  baseline: number
  count?: number
  raw?: number
}
export interface UserRadar {
  topics: RadarAxis[]
  behavior: RadarAxis[] | null
  /** 提问数不足 minQuestions 时不画行为雷达 */
  insufficient: boolean
  minQuestions: number
  insight: string
}
export interface UserProfile {
  user: Employee & { deptPath?: string }
  sessions: number
  questions?: number
  radar?: UserRadar
  /** 24 小时提问分布 */
  hours?: number[]
  firstSeenAt?: string | null
  lastActiveAt?: string | null
  tokens: number
  satisfaction: number
  frequentQuestions: TopQuestion[]
  domains: Array<{ name: string; weight: number }>
  recent: ChatSession[]
  hitRate?: number
  /** 模型生成的用户画像 */
  summary?: string
  tags?: string[]
  profileUpdatedAt?: string | null
  email?: string
}
export interface AnalysisQuery {
  start: string
  end: string
  deptIds?: string[]
}

// ============ 知识库 ============
/** group_file / group_notice：群里第一次 @机器人 时自动登记的群文件、群公告库（docs/27 B4） */
export type KbCategory = 'policy' | 'manual' | 'sop' | 'faq' | 'group_file' | 'group_notice'
export type KbSourceType = 'drive' | 'group' | 'groups' | 'upload' | 'announcement'
/** realtime 为兼容值：钉钉没有文件变更通知，后端映射为 adaptive（自适应轮询，最短 30 分钟） */
export type SyncStrategy = 'manual' | 'daily' | 'realtime' | 'adaptive'
export type ChunkMode = 'paragraph' | 'fixed' | 'parent_child' | 'faq'
export interface KbVisibility {
  mode: 'all' | 'depts' | 'group_members'
  deptIds: string[]
}
export interface KnowledgeBase {
  id: string
  name: string
  description: string
  category: KbCategory
  sourceType: KbSourceType
  sourceName: string
  sourceId: string | null
  syncStrategy: SyncStrategy
  chunkRule: { mode: ChunkMode; size: number; overlap: number }
  visibleDeptIds: string[]
  docCount: number
  chunkCount: number
  lastSyncAt: string | null
  syncing: boolean
  enabled: boolean
  createdAt: string
  visibility?: KbVisibility
  includeGlob?: string
  excludeGlob?: string
  weight?: number
  minIntervalMin?: number
  operatorUnionId?: string
  options?: Record<string, any>
  syncState?: { lastStatus: string; nextSyncAt: string | null; monthCalls: number }
  /** 同步调度（未设置过的旧知识库由 syncStrategy 推算）与界面文案 */
  schedule?: SyncSchedule
  scheduleText?: string
  /** OSS 目录 KB/{分类}/{知识库名}/ */
  ossPrefix?: string
  reviewPending?: number
  /** 知识库所属部门（领导驾驶舱跨部门口径） */
  ownerDeptId?: string | null
  /** 从 OSS 目录恢复、尚未绑定钉钉来源（kb-bootstrap-from-oss） */
  restored?: boolean
}
export type DocStatus = 'queued' | 'parsing' | 'chunking' | 'embedding' | 'ready' | 'failed' | 'disabled'
export type DocType = 'pdf' | 'docx' | 'xlsx' | 'pptx' | 'md' | 'image' | 'txt'
export interface KbDocument {
  id: string
  kbId: string
  name: string
  type: DocType
  size: number
  source: KbSourceType
  status: DocStatus
  progress: number
  chunkCount: number
  updatedAt: string
  failReason?: string
  failCode?: string | null
  title?: string
  versionLabel?: string
  versionDate?: string | null
  versionCount?: number
  folderPath?: string
  review?: 'ok' | 'pending'
  enabled?: boolean
  currentVersionId?: string | null
  pinnedVersionId?: string | null
}
export interface Chunk {
  id: string
  docId: string
  index: number
  content: string
  tokens: number
  enabled: boolean
  parentId?: string | null
  breadcrumb?: string
  overridden?: boolean
}
export interface HitResult {
  chunk: Chunk
  docName: string
  score: number
  vectorScore?: number | null
  bm25Score?: number | null
  version?: string
}
export interface KbVersion {
  id: string
  documentId: string
  name: string
  path: string
  ext: string
  size: number
  modifiedAt: string | null
  versionDate: string | null
  versionNo: string
  label: string
  /** 识别依据：folder 文件夹 / filename 文件名 / version_no 版本号 / modified 修改时间 / manual 人工 */
  source: 'folder' | 'filename' | 'version_no' | 'modified' | 'manual'
  confidence: number
  status: string
  failCode: string
  failReason: string
  chunkCount: number
  charCount: number
  current: boolean
  pinned: boolean
  createdAt: string
  /** OSS 对象键 KB/{分类}/{知识库}/…/{文件名}/{时间戳}/{文件名} */
  ossKey?: string
  /** 传输状态：local 本地暂存 / uploading / failed 上传失败重试中 / uploaded 已在 OSS / archived 已归档 */
  ossState?: string
  /** 来源：dingtalk / upload / announcement / oss */
  origin?: string
  uploader?: string
  uploadedAt?: string | null
  eventAt?: string | null
  uploadAttempts?: number
  sha256?: string
}
/** 同步调度（docs/15 §5.7） */
export interface SyncWorkHours {
  from: string
  to: string
  intervalMin: number
}
export interface SyncSchedule {
  mode: 'interval' | 'daily' | 'manual'
  intervalMin: number
  adaptive: boolean
  maxIntervalMin: number
  dailyAt: string[]
  /** 工作时间加密（null = 关闭） */
  workHours: SyncWorkHours | null
  paused: boolean
}
/** OSS 事件收件箱（GET /knowledge/sync/events） */
export interface SyncEvent {
  id: number
  event: string
  key: string
  etag: string
  size: number
  status: 'routed' | 'duplicate' | 'ignored' | 'unknown' | 'pending' | 'bad' | string
  versionId: string
  detail: string
  receivedAt: string | null
}
/** 立即对账（POST /knowledge/sync/reconcile） */
/** 知识库健康体检（docs/17 §3.3.1）：cache 本地切块缓存缺失 / milvus 向量库切块不足 / objects OSS 原文件丢失 / overdue 到期未同步 */
export type DoctorCheck = 'cache' | 'milvus' | 'objects' | 'overdue'
export interface DoctorRun {
  id: string
  trigger: 'startup' | 'daily' | 'manual' | 'cli'
  startedAt: string
  finishedAt: string | null
  counts: Record<DoctorCheck, number>
  repaired: Record<DoctorCheck, number>
  healthy: boolean
  error: string
}
export interface DoctorStatus {
  latest: DoctorRun | null
  history: DoctorRun[]
  running: boolean
}
export interface ReconcileResult {
  checked: number
  routed: number
  missing: number
  scanned: number
  adopted: number
  unknown: number
}
export interface SyncJob {
  id: string
  name: string
  category: string
  sourceType: string
  sourceName: string
  enabled: boolean
  schedule: SyncSchedule
  scheduleText: string
  nextSyncAt: string | null
  lastSyncAt: string | null
  lastStatus: string
  running: boolean
  idleRuns: number
  lastRun: SyncRun | null
  ossPrefix: string
}
export interface SyncItem {
  id: number
  versionId: string
  path: string
  name: string
  action: 'new' | 'changed' | 'deleted'
  stage: 'fetch' | 'upload' | 'ingest' | 'done'
  status: 'pending' | 'done' | 'failed' | 'skipped'
  bytes: number
  error: string
  createdAt: string | null
  finishedAt: string | null
  ossKey: string
  ossState: string
  versionStatus: string
  uploadAttempts: number
}
export interface SyncOverview {
  store: { backend: string; available: boolean; location?: string; lastError?: string; breakerOpen?: boolean }
  outbox: {
    files: number; bytes: number; maxGb: number; minFreeGb: number; freeGb: number; paused: string
    local: number; failed: number; uploading: number; oldestAt: string | null; maxAttempts: number
  }
  events: {
    mode: 'mns' | 'direct'; queue: string; running: boolean; lastReceiveAt: string | null; lastError: string
    backlog: Record<string, number>; last24h: Record<string, number>; avgLatencyS: number | null
  }
  uploads: { open: number }
}
export interface KbTreeVersion {
  id: string
  stamp: string
  key: string
  size: number
  ossState: string
  status: string
  current: boolean
  pinned: boolean
  origin: string
  label: string
  createdAt: string | null
  uploadedAt: string | null
  failReason: string
  /** 钉盘来源（docs/25 §3）：钉盘修改时间、上传 / 修改人、钉盘原位置链接 */
  modifiedAt?: string | null
  uploader?: string
  driveUrl?: string
}
export interface KbTree {
  kbId: string
  prefix: string
  path: string
  /** 钉盘 / 群文件来源：同步源名称、当前目录对应的钉盘路径与链接；上传类知识库为空 */
  drive?: { source: string; path: string; url: string } | null
  folders: Array<{ name: string; path: string; files: number; driveUrl?: string }>
  files: Array<{ name: string; documentId: string; title: string; versions: KbTreeVersion[] }>
}
export interface UploadSession {
  uploadId: string
  key: string
  mode: 'single' | 'multipart'
  expiresAt: string
  url?: string
  method?: string
  headers?: Record<string, string>
  partSize?: number
  partCount?: number
}
export interface SyncRun {
  id: string
  kbId: string | null
  kbName: string
  trigger: 'manual' | 'schedule' | 'cli' | string
  status: 'running' | 'success' | 'partial' | 'failed' | 'cancelled'
  startedAt: string
  finishedAt: string | null
  durationMs: number | null
  counts: Partial<Record<'listed' | 'unchanged' | 'new' | 'changed' | 'deleted' | 'ignored' | 'failed', number>>
  apiCalls: number
  apiFailed: number
  bytes: number
  error: string
  operator: string
}
export interface SyncTask {
  id: number
  stage: 'download' | 'process' | 'index'
  status: 'pending' | 'running' | 'done' | 'dead'
  attempts: number
  error: string
  versionId: string
  name: string
  updatedAt: string
}
export interface SyncRunDetail extends SyncRun {
  pipeline: { listed: number; unchanged: number; new: number; changed: number; deleted: number; stages: Record<string, Record<string, number>> }
  tasks: SyncTask[]
  plan: Array<{ remoteId: string; name: string; path?: string; action: string }>
}
export interface SyncBudget {
  used: number
  budget: number
  quota: number
  ratio: number
  projected: number
  banned: boolean
  failed: number
  byApi: Array<{ api: string; count: number }>
  ocr: { used: number; limit: number; enabled: boolean }
  bases: Array<{ id: string; name: string; nextSyncAt: string | null; lastStatus: string; strategy: string }>
}
export interface SyncSettings {
  monthlyBudget: number
  downloadReserve: number
  quietHours: string
  downloadWorkers: number
  processWorkers: number
  qpsPerApi: number
  maxFileMb: number
  keepVersions: number
  ocrEnabled: boolean
  ocrModel: string
  ocrMonthlyPages: number
  ocrMaxPages: number
  ocrQps: number
  convertTimeoutS: number
  operatorUnionId: string
  /** 上下文化检索（docs/20 §6.1）：入库时给每段生成「在整篇文档里讲什么」，只用于检索 */
  contextualChunks?: boolean
  /** 文件摘要（docs/25 §4.1）：入库后生成 1~2 句「讲什么、给谁用」 */
  fileSummary?: boolean
  contextModelId?: string
  /** Word / PPT 内嵌图片识别成文字入库（docs/20 §14.3，需开启 OCR） */
  imageText?: boolean
  /** 截图理解模型（docs/20 §14.6）；为空 = 只用 OCR */
  visionModel?: string
  uploadWorkers?: number
  outboxMaxGb?: number
  outboxMinFreeGb?: number
  reconcileIntervalMin?: number
  signedUrlTtlMin?: number
  /** 本地中间产物缓存多少天没用过就清理 */
  cacheKeepDays?: number
}
export interface IndexRelease {
  id: number
  kind: string
  docs: number
  chunks: number
  buildMs: number
  collection: string
  embeddingModel: string
  status: string
  createdAt: string
}

// ============ Agentic ============
export interface AgenticConfig {
  /** off 关闭 / shadow 影子 / on 开启 */
  mode: 'off' | 'shadow' | 'on'
  /** 影子 / 开启的作用范围 */
  scope: 'all' | 'whitelist'
  whitelistDepts: string[]
  whitelistUsers: string[]
  policy: 'auto' | 'always_rag' | 'never_rag'
  groupChatStrict: boolean
  perceiveModelId: string
  perceiveTimeoutMs: number
  planMinConf: number
  clarifyEnabled: boolean
  clarifyMinConf: number
  clarifyMode: 'buttons' | 'text'
  companyTerms: string[]
  smalltalkTerms: string[]
  synonyms: string[]
  maxQueries: number
  maxRounds: number
  perQueryK: number
  topK: number
  maxPerDoc: number
  contextBudgetTokens: number
  rerankL2: 'auto' | 'on' | 'off'
  rerankModelId: string
  rerankTimeoutMs: number
  speculativeRetrieval: boolean
  llmJudge: boolean
  hyde: boolean
  answerVerify: 'post' | 'pre' | 'off'
  answerJudge: 'off' | 'auto' | 'strict'
  maxLlmCalls: number
  maxTokens: number
  deadlineMs: number
  answerCache: boolean
  answerCacheTtlMin: number
  traceSample: number
  traceKeepDays: number
  /** 防失控上限（docs/20 §17）：生成首字 / 全程、修订超时、Agentic 并发上限 */
  genFirstTokenMs: number
  genTotalMs: number
  reviseTimeoutMs: number
  completenessCheck: boolean
  maxConcurrent: number
  /** 竞速：主模型 raceAfterMs 未出首字时向备用模型同发（备用模型须通过质量门） */
  race: boolean
  raceAfterMs: number
  /** 只读：总开关 AGENTIC_ENABLED、是否装了 LangGraph、运行时是否就绪、当前预设、预设表、上限触发情况 */
  enabled?: boolean
  langgraph?: boolean
  ready?: boolean
  preset?: AgenticPreset | 'custom'
  presets?: Record<AgenticPreset, Partial<AgenticConfig>>
  limits?: AgenticLimits
}
export type AgenticPreset = 'accuracy' | 'balanced' | 'fast'
export interface AgenticLimits {
  /** 各上限近 24 小时触发次数 */
  triggers: Record<string, number>
  /** 熔断中的调用类型 → 剩余秒数 */
  breakers: Record<string, number>
  active: number
  backup: { modelId: string; admitted: boolean }
}
/** 术语表建议（docs/20 §6.5）：从知识库挖掘的同义词 / 专有名词 */
export interface AgenticTermSuggest {
  synonyms: { term: string; alts: string[]; line: string; count: number; example: string }[]
  terms: { term: string; count: number; example: string }[]
}
export interface AgenticQuickEval {
  dataset: string
  n: number
  current: Record<string, number>
  candidate: Record<string, number>
  diff: Record<string, number>
  worse: string[]
}
export interface TraceNode {
  node: string
  ms: number
  status: 'ok' | 'degraded' | 'adjusted' | 'missing' | string
  summary: string
  [k: string]: any
}
export interface AgentTrace {
  id: string
  route: string
  mode: string
  policy?: string
  question: string
  nodes: TraceNode[]
  rag: Record<string, any>
  verdict: string
  llmCalls: number
  tokens: number
  latencyMs: number
  ttftMs: number
  kbRelease: number
  cached: boolean
  createdAt?: string
}
export interface AgenticTryResult {
  answer: string
  route: string
  verdict: string
  citations: Array<{ index: number; title: string; snippet: string; score: number }>
  perception: { intent?: string; needsKb?: boolean; confidence?: number; source?: string; rule?: string }
  rag: Record<string, any>
  trace: AgentTrace
  snapshots: Array<{ node: string; keys: string[]; summary: string }>
}
export interface AgenticStats {
  total: number
  routes: Array<{ route: string; count: number }>
  fallbackRate: number
  insufficientRate: number
  revisedRate: number
  avgLlmCalls: number
  ttftP95: Array<{ date: string; p95: number }>
}
/** 影子对比报告（docs/20 §3.3）：影子轨迹与线上回答配对 */
export type ShadowPick = 'agentic' | 'default' | 'tie'
export interface ShadowSide {
  answer: string
  titles: string[]
}
export interface ShadowPair {
  traceId: string
  question: string
  at: string
  a: ShadowSide
  b: ShadowSide
  /** A 是哪条链路（盲判：界面不显示，只用于换算选择） */
  aIs: 'agentic' | 'default'
  judge: ShadowPick | ''
}
export interface ShadowCheck {
  key: 'days' | 'fallback' | 'latency' | 'hit' | 'judged'
  ok: boolean
  value: number | null
  target: number
  count?: number
}
export interface ShadowReport {
  summary: {
    traces: number
    matched: number
    days: number
    routes: Array<{ route: string; count: number }>
    fallbackRate: number | null
    insufficientRate: number | null
    hit: { agentic: number | null; default: number | null }
    sameDocRate: number | null
    latency: Record<'agentic' | 'default', { p50: number | null; p95: number | null }>
    judged: { agentic: number; default: number; tie: number; total: number }
    notWorse: number | null
  }
  checks: ShadowCheck[]
  pairs: ShadowPair[]
}
export interface PendingQuestion {
  id: string
  question: string
  askedCount: number
  lastAskedAt: string
  from: 'chat' | 'analysis'
  status: 'pending' | 'resolved' | 'ignored'
  kbId?: string | null
  answer?: string | null
}
export interface DriveFolder {
  /** 即知识库的 sourceId：空间ID 或 空间ID:目录ID */
  id: string
  title: string
  isLeaf?: boolean
  children?: DriveFolder[]
}

// ============ 向量库（Milvus） ============
export interface MilvusConnection {
  version: string
  mode: 'standalone' | 'cluster'
  address: string
  connected: boolean
  latencyMs: number
}
export interface MilvusOverview {
  collections: number
  entities: number
  storageUsed: number // bytes
  storageCapacity: number
  embeddingModel: string
  dimension: number
}
export type IndexType = 'HNSW' | 'IVF_FLAT' | 'IVF_SQ8' | 'DISKANN'
export type MetricType = 'COSINE' | 'IP' | 'L2'
export interface Collection {
  name: string
  kbId: string | null
  kbName: string | null
  entities: number
  dimension: number
  indexType: IndexType
  metricType: MetricType
  loaded: boolean
  status: 'healthy' | 'indexing' | 'error'
  createdAt: string
}
export interface CollectionDetail extends Collection {
  fields: Array<{ name: string; type: string; primary?: boolean; dim?: number; description: string }>
  partitions: Array<{ name: string; entities: number }>
  indexParams: Record<string, number | string>
  segments: number
}
export interface VectorTrend {
  dates: string[]
  entities: number[]
  qps: number[]
  p95: number[]
}
export interface VectorSearchHit {
  id: string
  score: number
  docName: string
  chunk: string
  kbId?: string
  version?: string
  /** 来自分块面包屑「第 N 页」，没有页码时为空 */
  page?: string
}
/** pipeline = 与钉钉问答同一条检索管线；其余为单路调试 */
export type VectorSearchMode = 'pipeline' | 'dense' | 'bm25' | 'hybrid'
export interface VectorSearchStages {
  queries: string[]
  rerank: string
  timings: Record<string, number>
  candidates: number
  asUser: string
}

// ============ 系统设置 / 安全过滤 / 能力 / 权限 ============
export type DataMode = 'demo' | 'live'
/** 系统设置：数据模式（演示 / 真实；旧的「混合」已取消，后端按真实处理） */
export interface SystemSettings {
  dataMode: DataMode
  modes?: DataMode[]
}
export type SafetyAction = 'restore' | 'mask' | 'refuse'
export type SafetyScope = 'both' | 'input' | 'output'
export interface SafetyRule {
  id: string
  name: string
  type: 'keyword' | 'regex'
  pattern: string
  action: SafetyAction
  scope: SafetyScope
  enabled: boolean
}
export interface SafetyBuiltin {
  enabled: boolean
  action: SafetyAction
  scope: SafetyScope
}
export interface SafetyConfig {
  enabled: boolean
  builtins: Record<string, SafetyBuiltin>
  rules: SafetyRule[]
  refuseText: string
  storeMasked: boolean
  builtinNames?: Record<string, string>
  sensitiveWords?: string[]
}
export interface SafetyPreview {
  refused: string | null
  toModel: string
  toUser: string
  stored: string
  hits: Record<string, number>
}
export interface SafetyStats {
  byRule: Array<{ rule: string; count: number }>
  byDay: Array<{ date: string } & Record<string, number | string>>
}
export interface Capability {
  name: string
  title: string
  kind: 'tool' | 'skill' | 'mcp'
  description: string
  enabled: boolean
  calls: number
}
export type OfficeKind = 'phone' | 'attendance' | 'calendar' | 'rooms'
/** 办公工具谁能查谁：all 全员可查任何人 / self 只能查自己 / off 关闭（docs/25 §8.1 D1、D2） */
export type OfficeScope = 'all' | 'self' | 'off'
export interface Capabilities {
  tools: Capability[]
  skills: Capability[]
  mcp: Capability[]
  office: Record<OfficeKind, OfficeScope>
  /** 联网（docs/28 T4）：每月上限、答不上时自动联网、禁止访问的网站 */
  web?: WebSettings
}
export interface WebSettings {
  monthlyLimit: number
  searchOnMiss: boolean
  blockDomains: string[]
  used: number
  keyConfigured: boolean
}
export interface AccessUser {
  userId: string
  name: string
  deptName: string
  title: string
  role: RoleCode | null
  roleLabel: string
  manual: string | null
  source: 'manual' | 'auto' | ''
  isDingtalkAdmin: boolean
  dingtalkRoles: string[]
}
export interface AccessOverview {
  list: AccessUser[]
  roles: Array<{ value: RoleCode; label: string }>
  unbound: Array<{ account: string; name: string; role: string }>
}
export interface RoleGroup {
  groupId: number | string | null
  name: string
  roles: Array<{ id: number | string; name: string; grant?: RoleCode | null }>
}
export interface AuditEntry {
  id: number
  account: string
  action: string
  target: string
  ip: string
  detail: Record<string, unknown>
  createdAt: string
}

// ---------- 长期记忆 ----------
export interface MemoryConfig {
  enabled: boolean
  autoExtract: boolean
  /** 自动整理置信度 ≥ 它直接生效（0 ~ 1） */
  autoConfirm: number
  /** 介于 reviewThreshold 与 autoConfirm 之间的进「待审核」，更低的丢弃 */
  reviewThreshold: number
  /** 自动记住时在下次回答末尾提示员工一次 */
  notifyAuto: boolean
  groupChats: boolean
  maxItems: number
  budgetTokens: number
  /** 事实按语义相似度召回（docs/20 §7.4）与最低相似度 */
  semanticRecall?: boolean
  semanticMinSim?: number
  /** 长对话：更早的轮次压成摘要放进上下文 */
  rollingSummary?: boolean
  ttlDays: number
  blockedWords: string[]
  optOutUsers: string[]
  pilotUsers: string[]
  extractModelId: string
  /** 运行模式：正常 / 只读（只召回不新增）/ 关闭 */
  mode: MemoryMode
  reflect: boolean
  reflectLLM: boolean
  reflectMinFacts: number
  reflectModelId: string
  decayDays: number
  /** 历史版本多少天后归档到冷层 */
  archiveAfterDays: number
  /** 对话正文多少天后归档到冷层，0 = 不归档，否则至少 90 */
  chatArchiveDays: number
  writesPerHour: number
  llmDailyTokens: number
  alertUserIds: string[]
  alertRecallP95Ms: number
}
export type MemoryMode = 'normal' | 'readonly' | 'off'
export type MemoryKind = 'preference' | 'work' | 'fact' | 'avoid'
export type MemorySource = 'explicit' | 'extracted' | 'backfill' | 'admin'
export interface MemoryStats {
  total: number
  users: number
  optOut: number
  used: number
  byKind: Partial<Record<MemoryKind, number>>
  bySource: Partial<Record<MemorySource, number>>
  /** 自动记忆质量（近 30 天）：准确率 = 审核通过 ÷ 审核总数；删除率 = 7 天内被员工删掉的占比 */
  quality: MemoryQuality
  runtime: Record<string, number>
  extract: Record<string, number> | null
  lastCleanup: string | null
  hotStore: { backend: string; available?: boolean; configured?: boolean; usedMemory?: string; maxMemory?: string }
}
export interface MemoryQuality {
  pending: number
  reviewed: number
  autoAdded: number
  accuracy: number | null
  deleteRate: number | null
}
/** 待审核的自动记忆：比 MemoryEntry 多员工信息、证据所在对话段与原话片段 */
export interface MemoryReviewRow extends MemoryEntry {
  userId: string
  name: string
  deptName: string
  segmentId: string
  evidence: string[]
}
export interface MemoryReviewResult {
  approved: number
  rejected: number
  /** 通过时发现员工明说过同槽位 / 已有相同内容，未生效 */
  kept: number
}
export interface MemoryUserRow {
  userId: string
  name: string
  deptName: string
  count: number
  updatedAt: string | null
}
export interface MemoryEntry {
  id: string
  kind: MemoryKind
  slot: string | null
  value: string | null
  content: string
  source: MemorySource
  confidence: number
  useCount: number
  lastUsedAt: string | null
  expiresAt: string | null
  createdAt: string | null
  updatedAt: string | null
}
export interface MemoryUserDetail {
  userId: string
  name: string
  deptName: string
  optOut: boolean
  items: MemoryEntry[]
  /** 冷层里的历史版本（每个归档包一组） */
  archived?: Array<{ key: string; items: Array<MemoryEntry & { status: string }> }>
  /** 最近哪些回答用到了记忆 */
  recalls?: Array<{ messageId: number; at: string; memoryIds: string[] }>
}
export interface MemoryEval {
  days: number
  total: number
  usedRatio: number
  extracted: number
  extractedDeletedRatio: number
  contradictionRatio: number
  llmTokens: number
  recallP50Ms?: number
  recallP95Ms: number
  recallCount: number
  cacheHitRatio: number
}
export interface MemoryAuditRow {
  id: number
  account: string
  action: string
  actionName: string
  target: string
  detail: Record<string, unknown>
  createdAt: string
}
export interface MemoryGovernance {
  eval: MemoryEval
  history: Array<MemoryEval & { date: string }>
  limits: { mode: MemoryMode; llmBudget: number; llmUsedToday: number; recallPaused: boolean; limited: number; breaker_opened: number; budget_exhausted: number }
  /** location：OSS 为「bucket · endpoint/前缀」，本机为目录 */
  cold: { backend: string; configured: boolean; available: boolean; location: string; lastError: string }
  coldPurgePending: number
  lastDaily: { date?: string; at?: string; result?: Record<string, unknown> }
  alerts: MemoryAuditRow[]
}

/** 快捷操作（docs/20 §14.7）：回答下面的「一键直达」按钮只能来自这里 */
export type KbActionKind = 'approval' | 'app' | 'yida' | 'file' | 'url' | 'chat'
export interface KbAction {
  id: string
  name: string
  kind: KbActionKind
  url: string
  docIds: string[]
  docs: { id: string; title: string }[]
  keywords: string[]
  visibility: { mode: 'all' | 'depts'; deptIds: string[] }
  enabled: boolean
  sort: number
  shown: number
  clicks: number
  clickRate: number
  updatedBy: string
  updatedAt: string | null
}
export type KbActionInput = Pick<KbAction, 'name' | 'kind' | 'url' | 'docIds' | 'keywords' | 'visibility' | 'enabled' | 'sort'>
/** 回答的「检索过程」（docs/20 §14.9） */
export interface RetrievalCandidate {
  query: string
  title: string
  score: number | null
  vector: number | null
  bm25: number | null
  grounded: boolean
  cited?: boolean
  reason?: string
}
export interface RetrievalProcess {
  available: boolean
  kbCalled: boolean
  hit?: boolean
  question: string
  citations: { index: number; title: string; score: number | null }[]
  mode?: string
  route?: string
  queries?: string[]
  candidates?: RetrievalCandidate[]
  perception?: Record<string, any>
  rounds?: { round: number; queries: { kind: string; text: string }[]; recalled: number; rerank: string; top: [number, string, number][] }[]
  sufficient?: boolean | null
  verdict?: string
  retrieveMs?: number
}
/** FAQ 直答（docs/20 §6.7）：来源文档换版即 stale（停止直答、待复核） */
export type KbFaqStatus = 'active' | 'stale' | 'disabled'
export interface KbFaq {
  id: string
  question: string
  aliases: string[]
  answer: string
  docs: { id: string; title: string }[]
  status: KbFaqStatus
  staleReason: string
  hits: number
  verifiedBy: string
  verifiedAt: string | null
  expiresAt: string | null
  updatedAt: string | null
}
export interface KbFaqInput {
  question: string
  aliases: string[]
  answer: string
  docIds: string[]
}
export interface KbFaqCheck {
  numbers: string[]
  missingNumbers: string[]
  sentences: number
  keptSentences: number
  supported: boolean
}
