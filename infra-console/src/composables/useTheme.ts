import { computed, watch } from 'vue'
import { theme as antdTheme, type ConfigProviderProps } from 'ant-design-vue'
import { useAppStore } from '@/stores/app'

const LIGHT = {
  colorPrimary: '#0089ff',
  colorSuccess: '#00b578',
  colorWarning: '#ff8f1f',
  colorError: '#ff3141',
  colorInfo: '#0089ff',
  colorTextBase: '#171a1d',
  colorBorder: '#e5e6eb',
  colorBgLayout: '#f5f6f7',
}
const DARK = {
  colorPrimary: '#3aa0ff',
  colorSuccess: '#28c88e',
  colorWarning: '#ffa14a',
  colorError: '#ff5a66',
  colorInfo: '#3aa0ff',
  colorBgLayout: '#141414',
  colorBgContainer: '#1f1f1f',
  colorBgElevated: '#262626',
  colorBorder: '#303133',
}
const COMMON = {
  borderRadius: 6,
  borderRadiusLG: 8,
  fontFamily: "-apple-system, 'PingFang SC', 'Microsoft YaHei', 'Helvetica Neue', Arial, sans-serif",
  motionDurationMid: '0.2s',
  motionEaseOut: 'cubic-bezier(0.2, 0, 0, 1)',
}

let mql: MediaQueryList | null = null

/** 主题：亮 / 暗 / 跟随系统，同步 CSS 变量与 AntDV 算法 */
export function useThemeSetup() {
  const app = useAppStore()
  if (!mql && typeof window !== 'undefined' && window.matchMedia) {
    mql = window.matchMedia('(prefers-color-scheme: dark)')
    app.systemDark = mql.matches
    mql.addEventListener?.('change', (e) => (app.systemDark = e.matches))
  }
  let first = true
  watch(
    () => app.isDark,
    (dark) => {
      const html = document.documentElement
      if (!first) {
        html.classList.add('theme-transition')
        setTimeout(() => html.classList.remove('theme-transition'), 260)
      }
      first = false
      html.setAttribute('data-theme', dark ? 'dark' : 'light')
    },
    { immediate: true },
  )
  const themeConfig = computed<ConfigProviderProps['theme']>(() => ({
    algorithm: app.isDark ? antdTheme.darkAlgorithm : antdTheme.defaultAlgorithm,
    token: { ...COMMON, ...(app.isDark ? DARK : LIGHT) },
  }))
  return { themeConfig }
}

/** 图表配色，随主题切换 */
export function chartPalette(dark: boolean) {
  return dark
    ? ['#3aa0ff', '#28c88e', '#ffa14a', '#9b87ff', '#ff7aa2', '#36cfc9']
    : ['#0089ff', '#00b578', '#ff8f1f', '#7c5cfc', '#ff5a8e', '#13c2c2']
}
