import { onActivated, onBeforeUnmount, onDeactivated, onMounted, watch } from 'vue'
import { useDocumentVisibility } from '@vueuse/core'

/**
 * 定时刷新：只在浏览器标签页可见、组件处于激活状态（含 KeepAlive）时运行；
 * 从后台切回来立即刷新一次。首次加载由页面自己负责。
 */
export function usePolling(fn: () => unknown, ms: number) {
  const visibility = useDocumentVisibility()
  let timer: ReturnType<typeof setInterval> | undefined
  let active = false

  const stop = () => {
    clearInterval(timer)
    timer = undefined
  }
  const start = () => {
    stop()
    if (active && visibility.value === 'visible') timer = setInterval(fn, ms)
  }
  const activate = () => {
    active = true
    start()
  }
  const deactivate = () => {
    active = false
    stop()
  }

  watch(visibility, (v) => {
    if (v === 'visible' && active) fn()
    start()
  })
  onMounted(activate)
  onActivated(activate)
  onDeactivated(deactivate)
  onBeforeUnmount(deactivate)
}
