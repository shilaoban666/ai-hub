import { createApp } from 'vue'
import { message } from 'ant-design-vue'
import App from './App.vue'
import { router } from './router'
import { pinia } from './stores'
import { setupI18n, i18n } from './locales'
import { vPermission } from './directives/permission'
import { vDebounce } from './directives/debounce'
import './styles/global.less'
import { loadRuntime } from './utils/runtime'

async function bootstrap() {
  // 先读运行时配置（数据模式、钉钉扫码参数），再挂载页面
  await Promise.all([setupI18n(), loadRuntime()])
  const app = createApp(App)
  app.use(pinia)
  app.use(i18n)
  app.use(router)
  app.directive('permission', vPermission)
  app.directive('debounce', vDebounce)

  // 全局错误兜底：记录并提示，不让单个组件异常拖垮整页
  app.config.errorHandler = (err: any, _vm, info) => {
    if (err?.code === 'ERR_CANCELED' || err?.name === 'CanceledError' || err?.name === 'BizError') return
    console.error('[app error]', info, err)
    message.error(i18n.global.t('errors.runtime'))
  }
  window.addEventListener('unhandledrejection', (e) => {
    const r: any = e.reason
    if (r?.code === 'ERR_CANCELED' || r?.name === 'CanceledError' || r?.name === 'BizError') {
      e.preventDefault()
    }
  })

  message.config({ top: '64px', maxCount: 3 })
  await router.isReady().catch(() => undefined)
  app.mount('#app')
  reportVitals()
}

/** Web Vitals 简易上报（控制台 + window.__vitals，供性能脚本读取） */
function reportVitals() {
  const vitals: Record<string, number> = {}
  ;(window as any).__vitals = vitals
  try {
    new PerformanceObserver((list) => {
      const entries = list.getEntries()
      const last = entries[entries.length - 1]
      if (last) vitals.LCP = Math.round(last.startTime)
    }).observe({ type: 'largest-contentful-paint', buffered: true })
    new PerformanceObserver((list) => {
      for (const e of list.getEntries() as any[]) if (!e.hadRecentInput) vitals.CLS = +((vitals.CLS || 0) + e.value).toFixed(4)
    }).observe({ type: 'layout-shift', buffered: true })
    const nav = performance.getEntriesByType('navigation')[0] as PerformanceNavigationTiming | undefined
    if (nav) vitals.TTFB = Math.round(nav.responseStart)
  } catch {
    /* 老浏览器不支持时忽略 */
  }
}

bootstrap()
