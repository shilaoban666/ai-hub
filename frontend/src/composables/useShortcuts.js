import { onBeforeUnmount, onMounted } from 'vue'
import { SHORTCUTS, matchesShortcut } from '@/utils/shortcuts'

// handlers: { search: () => {}, newChat: () => {} }, keyed by the names in SHORTCUTS.
export function useShortcuts(handlers) {
  const onKeydown = event => {
    // An editor that already used the key (for example Ctrl+B for bold) keeps it.
    if (event.defaultPrevented) return
    const name = Object.keys(handlers).find(item => matchesShortcut(event, SHORTCUTS[item]))
    if (!name) return
    event.preventDefault()
    if (!event.repeat) handlers[name]()
  }
  onMounted(() => window.addEventListener('keydown', onKeydown))
  onBeforeUnmount(() => window.removeEventListener('keydown', onKeydown))
}
