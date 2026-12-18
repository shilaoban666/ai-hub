import { createI18n } from 'vue-i18n'
import zhCN from './zh-CN'

export type Locale = 'zh-CN' | 'en-US'
export const LOCALES: Array<{ value: Locale; label: string; short: string }> = [
  { value: 'zh-CN', label: '简体中文', short: '中' },
  { value: 'en-US', label: 'English', short: 'EN' },
]

function initialLocale(): Locale {
  try {
    const s = JSON.parse(localStorage.getItem('fancyqube-app') || '{}')
    if (s.locale === 'zh-CN' || s.locale === 'en-US') return s.locale
  } catch {
    /* ignore */
  }
  return (navigator.language || 'zh-CN').toLowerCase().startsWith('zh') ? 'zh-CN' : 'en-US'
}

export const i18n = createI18n({
  legacy: false,
  globalInjection: true,
  locale: 'zh-CN',
  fallbackLocale: 'zh-CN',
  messages: { 'zh-CN': zhCN } as Record<string, any>,
  missingWarn: false,
  fallbackWarn: false,
})

const loaded = new Set<Locale>(['zh-CN'])

/** 非默认语言按需加载 */
export async function loadLocale(locale: Locale) {
  if (!loaded.has(locale)) {
    const mod = await import('./en-US')
    i18n.global.setLocaleMessage(locale, mod.default)
    loaded.add(locale)
  }
  i18n.global.locale.value = locale
  document.documentElement.setAttribute('lang', locale)
}

export async function setupI18n() {
  const l = initialLocale()
  if (l !== 'zh-CN') await loadLocale(l)
  return i18n
}
