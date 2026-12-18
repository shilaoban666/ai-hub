import type { RouteLocationNormalized, Router } from 'vue-router'
import { useUserStore } from '@/stores/user'
import { useAppStore } from '@/stores/app'
import { cancelPendingRequests } from '@/utils/request'
import { i18n } from '@/locales'
import { APP_TITLE } from '@/utils/env'
import { runtime } from '@/utils/runtime'
import { LEGACY_PATHS, MENU, firstTab } from './routes'
import { routeLoading } from '@/composables/useRouteLoading'

/** 菜单可见：菜单下任意一个页面有权限 */
export function visibleMenus() {
  const user = useUserStore()
  return MENU.filter((m) => firstTab(m.key, (p) => user.has(p)))
}

/** 登录后默认进入第一个有权限的页面（返回路由名，没有可进的页面返回 403） */
export function firstAccessiblePath(): { name: string } {
  const user = useUserStore()
  for (const m of MENU) {
    const name = firstTab(m.key, (p) => user.has(p))
    if (name) return { name }
  }
  return { name: '403' }
}

/** 多标签栏里缓存的改版前标签：换成新地址；已不存在的页面丢掉 */
function migrateTabs(router: Router) {
  const app = useAppStore()
  app.tabs = app.tabs.flatMap((t) => {
    const [path, query = ''] = t.path.split('?')
    const target = LEGACY_PATHS[path] ? `${LEGACY_PATHS[path]}${query ? `?${query}` : ''}` : t.path
    const r = router.resolve(target)
    if (!r.name || r.name === '404' || !r.meta.titleKey) return []
    return [{ path: r.fullPath, name: String(r.name), titleKey: r.meta.titleKey }]
  })
}

/** 目标是一级菜单外壳本身（而不是它下面的页面）。meta 会被子路由继承，所以只看最末一级记录 */
export function isShell(to: Pick<RouteLocationNormalized, 'matched'>) {
  return !!to.matched[to.matched.length - 1]?.meta.shell
}

export function updateTitle(titleKey?: string) {
  const t = i18n.global.t
  const app = runtime.title || t('app.title') || APP_TITLE
  document.title = titleKey ? `${t(titleKey)} - ${app}` : app
}

export function setupGuards(router: Router) {
  let tabsMigrated = false
  router.beforeEach(async (to, from) => {
    if (!tabsMigrated) {
      tabsMigrated = true // 此时 pinia 已就绪
      migrateTabs(router)
    }
    if (to.path !== from.path) cancelPendingRequests()
    routeLoading.start()
    const user = useUserStore()

    if (to.meta.public) {
      if (to.name === 'login' && user.isLoggedIn) return firstAccessiblePath()
      return true
    }
    if (!user.isLoggedIn) {
      const ok = await user.restore()
      if (!ok) return { name: 'login', query: to.fullPath !== '/' ? { redirect: to.fullPath } : {} }
    }
    if (to.path === '/' || to.name === 'root') return firstAccessiblePath()
    // 点一级菜单（或直接访问菜单根地址）：进该菜单第一个有权限的页面。
    // 只认菜单外壳路由——「Agent 管理」这类菜单的 key 和页面路由同名，按名字判断会无限跳转
    if (isShell(to)) {
      const name = firstTab(String(to.meta.menu), (p) => user.has(p))
      return name ? { name, query: to.query } : { name: '403', query: { from: to.fullPath } }
    }
    // 需要所有匹配记录的权限
    const denied = to.matched.some((r) => r.meta.permission && !user.has(r.meta.permission))
    if (denied) return { name: '403', query: { from: to.fullPath } }
    return true
  })

  router.afterEach((to) => {
    routeLoading.done()
    updateTitle(to.meta.titleKey)
    if (!to.meta.public && !to.meta.noTab && to.name && to.meta.titleKey) {
      useAppStore().addTab({ path: to.fullPath, name: String(to.name), titleKey: to.meta.titleKey })
    }
  })

  // 发版后旧 chunk 404：自动刷新一次
  router.onError((err, to) => {
    routeLoading.done()
    const msg = String(err?.message || err)
    if (/Failed to fetch dynamically imported module|Importing a module script failed|Loading chunk/i.test(msg)) {
      const key = 'fancyqube-chunk-reload'
      try {
        if (sessionStorage.getItem(key) !== to.fullPath) {
          sessionStorage.setItem(key, to.fullPath)
          window.location.assign(to.fullPath)
          return
        }
      } catch {
        /* ignore */
      }
    }
    console.error(err)
  })
}
