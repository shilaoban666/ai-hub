export const isMac = /mac|iphone|ipad/i.test(globalThis.navigator?.platform || '')

// One list drives the key handling, the hints beside buttons and the help dialog.
export const SHORTCUTS = {
  search: { label: '搜索对话', key: 'k' },
  newChat: { label: '新建对话', key: 'o', shift: true },
  toggleSidebar: { label: '展开或收起侧栏', key: 'b' },
  help: { label: '查看快捷键', key: '/' },
}

export const shortcutKeys = ({ key, shift }, mac = isMac) => [
  mac ? '⌘' : 'Ctrl',
  ...(shift ? [mac ? '⇧' : 'Shift'] : []),
  key.toUpperCase(),
]

export const matchesShortcut = (event, { key, shift = false }, mac = isMac) => {
  if (event.isComposing || event.altKey || event.shiftKey !== shift) return false
  const mod = mac ? event.metaKey && !event.ctrlKey : event.ctrlKey && !event.metaKey
  return mod && event.key.toLowerCase() === key
}
