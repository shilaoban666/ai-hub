import { describe, expect, it } from 'vitest'
import { createI18n } from 'vue-i18n'
import zhCN from '@/locales/zh-CN'
import enUS from '@/locales/en-US'

/** 所有叶子文案：[路径, 文案] */
function leaves(obj: Record<string, any>, prefix = ''): [string, string][] {
  return Object.entries(obj).flatMap(([k, v]) =>
    typeof v === 'string' ? [[`${prefix}${k}`, v] as [string, string]] : v && typeof v === 'object' ? leaves(v, `${prefix}${k}.`) : [],
  )
}

describe('界面文案', () => {
  // 文案里裸写「@」「|」「{」会被 vue-i18n 当成链接 / 复数 / 占位语法，页面直接报「页面加载出错 10」
  it.each([
    ['zh-CN', zhCN],
    ['en-US', enUS],
  ])('%s 每条文案都能编译', (locale, messages) => {
    const i18n = createI18n({ legacy: false, locale, messages: { [locale]: messages } as any, missingWarn: false, fallbackWarn: false })
    const bad: string[] = []
    for (const [key] of leaves(messages as any)) {
      try {
        i18n.global.t(key, { n: 1, name: 'x', model: 'm', dataset: 'd', max: 2 })
      } catch (e) {
        bad.push(`${key}: ${(e as Error).message}`)
      }
    }
    expect(bad).toEqual([])
  })
})
