import { beforeEach, describe, expect, it } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'
import { useAppStore } from '@/stores/app'

describe('app store · 多标签', () => {
  beforeEach(() => setActivePinia(createPinia()))
  const tab = (n: number) => ({ name: `t${n}`, path: `/t${n}`, titleKey: 'x' })

  it('去重并最多保留 12 个', () => {
    const app = useAppStore()
    for (let i = 0; i < 15; i++) app.addTab(tab(i))
    app.addTab(tab(14))
    expect(app.tabs).toHaveLength(12)
    expect(app.tabs[0].name).toBe('t3')
  })
  it('关闭其他 / 左侧 / 右侧 / 拖拽排序', () => {
    const app = useAppStore()
    for (let i = 0; i < 5; i++) app.addTab(tab(i))
    app.closeSide('t2', 'left')
    expect(app.tabs.map((t) => t.name)).toEqual(['t2', 't3', 't4'])
    app.closeSide('t3', 'right')
    expect(app.tabs.map((t) => t.name)).toEqual(['t2', 't3'])
    app.moveTab(0, 1)
    expect(app.tabs.map((t) => t.name)).toEqual(['t3', 't2'])
    app.closeOthers('t2')
    expect(app.tabs.map((t) => t.name)).toEqual(['t2'])
  })
  it('屏宽 < 1280 默认收起侧边栏，手动设置优先', () => {
    const app = useAppStore()
    app.viewportWidth = 1200
    expect(app.sidebarCollapsed).toBe(true)
    app.toggleSidebar()
    expect(app.sidebarCollapsed).toBe(false)
  })
})
