import type { Directive } from 'vue'
import { useUserStore } from '@/stores/user'

/** v-permission="'kb:doc:delete'" 无权限时移除元素 */
export const vPermission: Directive<HTMLElement, string | string[]> = {
  mounted(el, binding) {
    if (!useUserStore().has(binding.value)) el.parentNode?.removeChild(el)
  },
}
