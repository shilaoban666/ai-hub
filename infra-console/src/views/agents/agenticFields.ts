/**
 * Agentic 策略表单的分组与控件（docs/20 §5.1）：总控 → ① 感知 → ② 计划 → ③ 执行 → ④ 验证 → 资源与观测。
 * 后端 tests/test_agentic_options_wired.py 校验 agentic/config.DEFAULTS 的每个键都在这里有控件。
 */
import type { AgenticConfig } from '@/types/models'

export type AgenticGroup = 'control' | 'perceive' | 'plan' | 'execute' | 'verify' | 'resource'
export type FieldKind = 'number' | 'bool' | 'select' | 'model' | 'lines' | 'users' | 'depts' | 'text'
export type ConfigKey = Exclude<keyof AgenticConfig, 'enabled' | 'langgraph' | 'ready' | 'preset' | 'presets' | 'limits'>

export interface FieldDef {
  key: ConfigKey
  kind: FieldKind
  /** select 的可选值与文案前缀（agentic.<prefix>.<value>） */
  options?: readonly string[]
  prefix?: string
  min?: number
  max?: number
  step?: number
  /** 只在满足条件时显示 */
  show?: (cfg: AgenticConfig) => boolean
}

const whitelist = (c: AgenticConfig) => c.mode !== 'off' && c.scope === 'whitelist'
const n = (key: ConfigKey, min: number, max: number, step = 1): FieldDef => ({ key, kind: 'number', min, max, step })
const b = (key: ConfigKey): FieldDef => ({ key, kind: 'bool' })
const s = (key: ConfigKey, options: readonly string[], prefix: string): FieldDef => ({ key, kind: 'select', options, prefix })

export const GROUPS: { key: AgenticGroup; fields: FieldDef[] }[] = [
  {
    key: 'control',
    fields: [
      s('mode', ['off', 'shadow', 'on'], 'mode'),
      { ...s('scope', ['all', 'whitelist'], 'scope'), show: (c) => c.mode !== 'off' },
      { key: 'whitelistUsers', kind: 'users', show: whitelist },
      { key: 'whitelistDepts', kind: 'depts', show: whitelist },
      b('groupChatStrict'),
    ],
  },
  {
    key: 'perceive',
    fields: [
      { key: 'perceiveModelId', kind: 'model' },
      n('perceiveTimeoutMs', 200, 10000, 100),
      { key: 'companyTerms', kind: 'lines' },
      { key: 'smalltalkTerms', kind: 'lines' },
      { key: 'synonyms', kind: 'lines' },
    ],
  },
  {
    key: 'plan',
    fields: [
      s('policy', ['auto', 'always_rag', 'never_rag'], 'policy'),
      n('planMinConf', 0, 1, 0.05),
      b('clarifyEnabled'),
      { ...n('clarifyMinConf', 0, 1, 0.05), show: (c) => c.clarifyEnabled },
      { ...s('clarifyMode', ['buttons', 'text'], 'clarifyMode'), show: (c) => c.clarifyEnabled },
    ],
  },
  {
    key: 'execute',
    fields: [
      n('maxQueries', 1, 6), n('maxRounds', 1, 3), n('perQueryK', 5, 100), n('topK', 1, 20), n('maxPerDoc', 1, 10),
      n('contextBudgetTokens', 500, 16000, 500),
      b('speculativeRetrieval'),
      s('rerankL2', ['auto', 'on', 'off'], 'rerank'),
      { key: 'rerankModelId', kind: 'text', show: (c) => c.rerankL2 !== 'off' },
      { ...n('rerankTimeoutMs', 100, 5000, 100), show: (c) => c.rerankL2 !== 'off' },
      b('llmJudge'), b('hyde'),
      n('genFirstTokenMs', 1000, 30000, 500), n('genTotalMs', 3000, 120000, 1000),
      b('race'),
      { ...n('raceAfterMs', 300, 10000, 100), show: (c) => c.race },
    ],
  },
  {
    key: 'verify',
    fields: [
      s('answerVerify', ['post', 'pre', 'off'], 'verifyMode'),
      { ...s('answerJudge', ['off', 'auto', 'strict'], 'judge'), show: (c) => c.answerVerify !== 'off' },
      n('reviseTimeoutMs', 1000, 30000, 500),
      { ...b('completenessCheck'), show: (c) => c.answerVerify !== 'off' },
    ],
  },
  {
    key: 'resource',
    fields: [
      n('maxLlmCalls', 1, 10), n('maxTokens', 1000, 64000, 1000), n('deadlineMs', 3000, 120000, 1000), n('maxConcurrent', 1, 256),
      b('answerCache'),
      { ...n('answerCacheTtlMin', 1, 10080, 30), show: (c) => c.answerCache },
      n('traceSample', 0, 1, 0.05), n('traceKeepDays', 1, 365),
    ],
  },
]

/** 所有有控件的配置键（单测与后端契约测试用） */
export const FIELD_KEYS: ConfigKey[] = GROUPS.flatMap((g) => g.fields.map((f) => f.key))

/** 「资源与观测」里展示的上限触发统计（与后端 agentic/limits.Triggers.KINDS 一致） */
export const TRIGGER_KINDS = ['llm_calls', 'token_budget', 'deadline', 'first_token', 'gen_timeout', 'max_chars', 'repeat', 'reroute',
  'breaker', 'race', 'race_won_backup', 'concurrency'] as const
