import { ref } from 'vue'

/** 顶部路由加载条（仅在加载超过 120ms 时显示，避免闪烁） */
const visible = ref(false)
const progress = ref(0)
let timer: ReturnType<typeof setTimeout> | undefined
let tick: ReturnType<typeof setInterval> | undefined

export const routeLoading = {
  visible,
  progress,
  start() {
    clearTimeout(timer)
    clearInterval(tick)
    progress.value = 0
    timer = setTimeout(() => {
      visible.value = true
      progress.value = 20
      tick = setInterval(() => {
        progress.value = Math.min(90, progress.value + (90 - progress.value) * 0.15)
      }, 200)
    }, 120)
  },
  done() {
    clearTimeout(timer)
    clearInterval(tick)
    if (!visible.value) return
    progress.value = 100
    setTimeout(() => {
      visible.value = false
      progress.value = 0
    }, 240)
  },
}
