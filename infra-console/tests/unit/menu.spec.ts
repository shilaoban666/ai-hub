import { describe, expect, it } from 'vitest'
import { createMemoryHistory, createRouter } from 'vue-router'
import { LEGACY_PATHS, MENU, firstTab, menuOf, routes } from '@/router/routes'
import { isShell } from '@/router/guards'

const router = createRouter({ history: createMemoryHistory(), routes })

describe('菜单与路由', () => {
  it('每个菜单 tab 都对应一个已注册的路由', () => {
    for (const m of MENU) {
      expect(router.hasRoute(m.key)).toBe(true)
      for (const t of m.tabs) expect(router.hasRoute(t.name), t.name).toBe(true)
    }
  })

  it('只有菜单外壳会被守卫跳转：菜单 tab 本身（包括和菜单同名的 agents）不会，避免无限重定向', () => {
    for (const m of MENU) {
      for (const t of m.tabs) expect(isShell(router.resolve({ name: t.name })), t.name).toBe(false)
      const self = router.resolve({ name: m.key })
      expect(isShell(self), m.key).toBe(!m.tabs.some((t) => t.name === m.key))
    }
  })

  it('菜单顺序；Agentic 策略在「聊天设置」里（不再是 Agent 详情的页签）', () => {
    expect(MENU.map((m) => m.key)).toEqual(['agents', 'insight', 'analysis', 'org', 'dialog', 'memory', 'knowledge', 'harness', 'ops', 'routing', 'system'])
    expect(menuOf('dialog').tabs.map((t) => t.name)).toEqual(['dialog-attrs', 'dialog-language', 'dialog-safety', 'dialog-agentic'])
    expect(menuOf('dialog').tabs.find((t) => t.name === 'dialog-agentic')?.permission).toBe('agent:view')
    expect(router.hasRoute('agent-agentic')).toBe(false)
  })

  it('菜单进入第一个有权限的 tab；全无权限时返回空', () => {
    const can = (perms: string[]) => (p?: string) => !p || perms.includes(p)
    expect(firstTab('analysis', can(['analysis:view', 'chat:view']))).toBe('analysis-records')
    expect(firstTab('analysis', can(['analysis:view']))).toBe('analysis-dept')
    expect(firstTab('memory', can(['memory:view']))).toBe('memory-performance')
    expect(firstTab('ops', can(['chat:view']))).toBeUndefined()
  })

  it('旧地址全部重定向到新菜单（目标存在），并保留查询参数', () => {
    for (const [from, to] of Object.entries(LEGACY_PATHS)) {
      const r = router.resolve(`${from}?keyword=x`)
      const redirect = r.matched[r.matched.length - 1]?.redirect
      expect(typeof redirect, from).toBe('function')
      const target = (redirect as (r: unknown) => { path: string; query: Record<string, unknown> })(r)
      expect(target.path, from).toBe(to)
      expect(target.query.keyword).toBe('x')
      expect(router.resolve(to).name, to).not.toBe('404')
    }
  })
})
