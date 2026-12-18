<script setup lang="ts" generic="T">
/**
 * 不定高虚拟列表：预估高度 + ResizeObserver 实测，支持 scrollToIndex。
 */
import { computed, nextTick, onBeforeUnmount, onMounted, ref, shallowRef, watch } from 'vue'

const props = withDefaults(defineProps<{ items: T[]; estimate?: number; overscan?: number; itemKey: (item: T) => string }>(), {
  estimate: 120,
  overscan: 6,
})

const scroller = ref<HTMLElement>()
const scrollTop = ref(0)
const viewH = ref(600)
const heights = shallowRef<number[]>([])
const version = ref(0)

watch(
  () => props.items.length,
  (n) => {
    const h = heights.value.slice(0, n)
    while (h.length < n) h.push(props.estimate)
    heights.value = h
    version.value++
  },
  { immediate: true },
)

const offsets = computed(() => {
  void version.value
  const o = new Array(heights.value.length + 1)
  o[0] = 0
  for (let i = 0; i < heights.value.length; i++) o[i + 1] = o[i] + heights.value[i]
  return o as number[]
})
const total = computed(() => offsets.value[offsets.value.length - 1])

function findIndex(y: number) {
  let lo = 0
  let hi = heights.value.length - 1
  while (lo < hi) {
    const mid = (lo + hi) >> 1
    if (offsets.value[mid + 1] <= y) lo = mid + 1
    else hi = mid
  }
  return lo
}
const range = computed(() => {
  const start = Math.max(0, findIndex(scrollTop.value) - props.overscan)
  const end = Math.min(props.items.length, findIndex(scrollTop.value + viewH.value) + props.overscan + 1)
  return { start, end }
})
const visible = computed(() => props.items.slice(range.value.start, range.value.end).map((item, i) => ({ item, index: range.value.start + i })))

let ro: ResizeObserver | null = null
const observed = new Map<Element, number>()
function measure(el: Element | null, index: number) {
  if (!el || !ro) return
  if (observed.get(el) === index) return
  observed.set(el, index)
  ro.observe(el)
}
onMounted(() => {
  viewH.value = scroller.value?.clientHeight || 600
  ro = new ResizeObserver((entries) => {
    let changed = false
    const h = heights.value
    for (const e of entries) {
      const idx = observed.get(e.target)
      if (idx == null) continue
      const nh = Math.ceil((e.target as HTMLElement).offsetHeight)
      if (nh && h[idx] !== nh) {
        h[idx] = nh
        changed = true
      }
      if (!(e.target as HTMLElement).isConnected) {
        ro!.unobserve(e.target)
        observed.delete(e.target)
      }
    }
    if (changed) version.value++
    viewH.value = scroller.value?.clientHeight || viewH.value
  })
  if (scroller.value) ro.observe(scroller.value)
})
onBeforeUnmount(() => ro?.disconnect())

function onScroll(e: Event) {
  scrollTop.value = (e.target as HTMLElement).scrollTop
}
async function scrollToIndex(index: number) {
  if (!scroller.value) return
  scroller.value.scrollTop = offsets.value[index] ?? 0
  scrollTop.value = scroller.value.scrollTop
  // 实测高度后再校正一次
  await nextTick()
  requestAnimationFrame(() => {
    if (scroller.value) scroller.value.scrollTop = offsets.value[index] ?? 0
  })
}
defineExpose({ scrollToIndex })
</script>

<template>
  <div ref="scroller" class="vl" @scroll.passive="onScroll">
    <div class="vl-inner" :style="{ height: `${total}px` }">
      <div class="vl-window" :style="{ transform: `translateY(${offsets[range.start]}px)` }">
        <div v-for="v in visible" :key="itemKey(v.item)" :ref="(el) => measure(el as Element, v.index)" :data-index="v.index">
          <slot :item="v.item" :index="v.index" />
        </div>
      </div>
    </div>
  </div>
</template>

<style scoped>
.vl {
  overflow-y: auto;
  height: 100%;
  position: relative;
  contain: strict;
}
.vl-inner {
  position: relative;
}
.vl-window {
  position: absolute;
  left: 0;
  right: 0;
  top: 0;
  will-change: transform;
}
</style>
