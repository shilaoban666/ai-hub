import { defineStore } from 'pinia'
import type { LoginResult, UserInfo } from '@/types/models'
import { session } from '@/utils/storage'
import { authApi } from '@/api/auth'
import { cancelPendingRequests } from '@/utils/request'
import { router } from '@/router'
import { authRealm } from '@/utils/runtime'

const TOKEN_KEY = 'fancyqube-token'
let refreshTimer: ReturnType<typeof setTimeout> | undefined

interface Saved {
  accessToken: string
  expiresAt: number
  user: UserInfo
  /** 令牌来自演示账号还是后端；切换数据模式后旧令牌作废 */
  realm?: 'demo' | 'backend'
}

export const useUserStore = defineStore('user', {
  state: () => {
    const saved = session.get<Saved>(TOKEN_KEY)
    const valid = saved && saved.expiresAt > Date.now() && (saved.realm ?? 'demo') === authRealm()
    return {
      accessToken: valid ? saved!.accessToken : '',
      expiresAt: valid ? saved!.expiresAt : 0,
      user: (valid ? saved!.user : null) as UserInfo | null,
    }
  },
  getters: {
    isLoggedIn: (s) => !!s.accessToken && s.expiresAt > Date.now(),
    permissions: (s) => new Set(s.user?.permissions ?? []),
  },
  actions: {
    has(perm?: string | string[]) {
      if (!perm) return true
      const list = Array.isArray(perm) ? perm : [perm]
      return list.every((p) => this.permissions.has(p))
    },
    applyLogin(res: LoginResult) {
      this.accessToken = res.accessToken
      this.expiresAt = Date.now() + res.expiresIn * 1000
      this.user = res.user
      session.set(TOKEN_KEY, { accessToken: this.accessToken, expiresAt: this.expiresAt, user: this.user, realm: authRealm() })
      this.scheduleRefresh()
    },
    /** 过期前 5 分钟静默刷新 */
    scheduleRefresh() {
      clearTimeout(refreshTimer)
      if (!this.expiresAt) return
      const delay = Math.max(10_000, this.expiresAt - Date.now() - 5 * 60_000)
      refreshTimer = setTimeout(() => this.refresh(), Math.min(delay, 2 ** 31 - 1))
    },
    async refresh(): Promise<boolean> {
      try {
        const res = await authApi.refresh()
        this.applyLogin(res)
        return true
      } catch {
        return false
      }
    },
    /** 启动时：会话内无 Token 但勾选过自动登录 → 尝试刷新 */
    async restore() {
      if (this.isLoggedIn) {
        this.scheduleRefresh()
        return true
      }
      return this.refresh()
    },
    clear() {
      clearTimeout(refreshTimer)
      this.accessToken = ''
      this.expiresAt = 0
      this.user = null
      session.remove(TOKEN_KEY)
    },
    async logout(expired = false) {
      cancelPendingRequests()
      if (!expired) await authApi.logout().catch(() => undefined)
      this.clear()
      const cur = router.currentRoute.value
      if (cur.name !== 'login')
        await router.replace({ name: 'login', query: expired ? { redirect: cur.fullPath, expired: '1' } : {} })
    },
  },
})
