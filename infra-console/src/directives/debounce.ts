import type { Directive } from 'vue'

/** v-debounce:click="handler"（默认 300ms） */
export const vDebounce: Directive<HTMLElement & { __db?: (e: Event) => void }, (e: Event) => void> = {
  mounted(el, binding) {
    let t: ReturnType<typeof setTimeout> | undefined
    const ev = binding.arg || 'click'
    el.__db = (e: Event) => {
      clearTimeout(t)
      t = setTimeout(() => binding.value(e), 300)
    }
    el.addEventListener(ev, el.__db)
  },
  unmounted(el, binding) {
    if (el.__db) el.removeEventListener(binding.arg || 'click', el.__db)
  },
}
