import { defineStore } from 'pinia'
import type { Locale } from '@/locales'

export type ThemeMode = 'light' | 'dark' | 'system'
export interface VisitedTab {
  path: string // fullPath
  name: string // route name
  titleKey: string
}

const MAX_TABS = 12

export const useAppStore = defineStore('app', {
  state: () => ({
    collapsed: null as boolean | null, // null = 未手动设置，按屏宽自动
    themeMode: 'system' as ThemeMode,
    locale: null as Locale | null,
    tabs: [] as VisitedTab[],
    systemDark: false,
    viewportWidth: typeof window === 'undefined' ? 1440 : window.innerWidth,
  }),
  getters: {
    isDark: (s) => s.themeMode === 'dark' || (s.themeMode === 'system' && s.systemDark),
    sidebarCollapsed: (s) => (s.collapsed == null ? s.viewportWidth < 1280 : s.collapsed),
  },
  actions: {
    toggleSidebar() {
      this.collapsed = !this.sidebarCollapsed
    },
    setTheme(mode: ThemeMode) {
      this.themeMode = mode
    },
    addTab(tab: VisitedTab) {
      const i = this.tabs.findIndex((t) => t.name === tab.name)
      if (i >= 0) {
        this.tabs[i] = tab
        return
      }
      this.tabs.push(tab)
      while (this.tabs.length > MAX_TABS) this.tabs.shift()
    },
    closeTab(name: string) {
      this.tabs = this.tabs.filter((t) => t.name !== name)
    },
    closeOthers(name: string) {
      this.tabs = this.tabs.filter((t) => t.name === name)
    },
    closeSide(name: string, side: 'left' | 'right') {
      const i = this.tabs.findIndex((t) => t.name === name)
      if (i < 0) return
      this.tabs = side === 'left' ? this.tabs.slice(i) : this.tabs.slice(0, i + 1)
    },
    closeAll() {
      this.tabs = []
    },
    moveTab(from: number, to: number) {
      if (from === to) return
      const list = this.tabs.slice()
      const [t] = list.splice(from, 1)
      list.splice(to, 0, t)
      this.tabs = list
    },
  },
  persist: {
    key: 'fancyqube-app',
    pick: ['collapsed', 'themeMode', 'locale', 'tabs'],
  },
})
