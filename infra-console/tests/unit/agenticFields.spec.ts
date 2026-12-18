import { describe, expect, it } from 'vitest'
import { agenticConfig, agenticPresets, presetOf } from '@/mock/data/agentic'
import { FIELD_KEYS, GROUPS } from '@/views/agents/agenticFields'

const READONLY = ['enabled', 'langgraph', 'ready', 'preset', 'presets', 'limits']

describe('Agentic 策略表单（docs/20 §5）', () => {
  it('分组按 总控 → 感知 → 计划 → 执行 → 验证 → 资源与观测 排列', () => {
    expect(GROUPS.map((g) => g.key)).toEqual(['control', 'perceive', 'plan', 'execute', 'verify', 'resource'])
  })

  it('每个配置键都有且只有一个控件', () => {
    const keys = Object.keys(agenticConfig).filter((k) => !READONLY.includes(k)).sort()
    expect([...FIELD_KEYS].sort()).toEqual(keys)
    expect(new Set(FIELD_KEYS).size).toBe(FIELD_KEYS.length)
  })

  it('计划组包含路由与澄清；条件显示按配置切换', () => {
    const plan = GROUPS.find((g) => g.key === 'plan')!.fields.map((f) => f.key)
    expect(plan).toEqual(['policy', 'planMinConf', 'clarifyEnabled', 'clarifyMinConf', 'clarifyMode'])
    const clarify = GROUPS.find((g) => g.key === 'plan')!.fields.find((f) => f.key === 'clarifyMinConf')!
    expect(clarify.show!({ ...agenticConfig, clarifyEnabled: false })).toBe(false)
    expect(clarify.show!({ ...agenticConfig, clarifyEnabled: true })).toBe(true)
  })

  it('预设识别：准确优先 = 默认值；改动后为已自定义', () => {
    expect(presetOf({ ...agenticConfig, ...agenticPresets.accuracy })).toBe('accuracy')
    expect(presetOf({ ...agenticConfig, ...agenticPresets.fast })).toBe('fast')
    expect(presetOf({ ...agenticConfig, ...agenticPresets.fast, topK: 9 })).toBe('custom')
  })
})
