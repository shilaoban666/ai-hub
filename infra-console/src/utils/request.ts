import axios, {
  AxiosError,
  type AxiosAdapter,
  type AxiosInstance,
  type AxiosRequestConfig,
  type InternalAxiosRequestConfig,
} from 'axios'
import { message } from 'ant-design-vue'
import type { ApiResponse } from '@/types/models'
import { API_BASE } from './env'
import { hasBackend, isMockPath, runtime } from './runtime'
import { i18n } from '@/locales'
import { useUserStore } from '@/stores/user'

export class BizError extends Error {
  code: number
  data: unknown
  status?: number
  constructor(code: number, msg: string, data?: unknown, status?: number) {
    super(msg)
    this.name = 'BizError'
    this.code = code
    this.data = data
    this.status = status
  }
}

export interface RequestOptions extends AxiosRequestConfig {
  /** 出错时不弹全局提示，由调用方处理 */
  silent?: boolean
  /** 不随路由切换取消 */
  keepOnRouteChange?: boolean
}

// ---------- 路由切换时取消未完成的请求 ----------
const pending = new Set<AbortController>()
export function cancelPendingRequests() {
  pending.forEach((c) => c.abort())
  pending.clear()
}

// ---------- 数据来源适配器 ----------
// 每个请求按当前数据模式决定：走浏览器端演示数据（src/mock，按需懒加载）还是真实后端。
// 模式在运行时切换（utils/runtime.ts），不需要重新打包。
const realAdapter = axios.getAdapter(['xhr', 'fetch', 'http'])
let offlineWarned = false
const dataAdapter: AxiosAdapter = async (config) => {
  const path = String(config.url || '').replace(/^\/api/, '')
  if (isMockPath(path)) {
    const { handleMock } = await import('@/mock')
    // 连着后端时令牌由后端签发（演示模式、真实模式里的「仅演示」模块），Mock 只校验已登录
    const res = await handleMock(config, hasBackend())
    // 没连上后端时「保存成功」只是存在浏览器里：明确提醒，避免误以为配置已生效
    if (runtime.source === 'offline' && config.method && config.method.toLowerCase() !== 'get' && !offlineWarned) {
      offlineWarned = true
      message.warning({ content: i18n.global.t('layout.offlineSave'), duration: 8 })
    }
    return res
  }
  return realAdapter(config)
}

const instance: AxiosInstance = axios.create({
  baseURL: API_BASE,
  timeout: 20000,
  withCredentials: true,
  adapter: dataAdapter,
})

instance.interceptors.request.use(async (config: InternalAxiosRequestConfig & RequestOptions) => {
  const user = useUserStore()
  if (user.accessToken) config.headers.set('Authorization', `Bearer ${user.accessToken}`)
  config.headers.set('Accept-Language', i18n.global.locale.value)
  if (!config.signal && !config.keepOnRouteChange) {
    const ctrl = new AbortController()
    config.signal = ctrl.signal
    pending.add(ctrl)
    ;(config as any).__ctrl = ctrl
  }
  return config
})

let refreshing: Promise<boolean> | null = null

function errorText(code: number, fallback: string): string {
  // 动态 key 用宽松类型，避免 vue-i18n 的深层类型推导
  const g = i18n.global as unknown as { te: (k: string) => boolean; t: (k: string) => string }
  const key = `errors.${code}`
  // 参数错误时后端给的说明更具体（如「第 2 条规则的正则写法有误」），优先显示
  if (code === 400 && fallback) return fallback
  return g.te(key) ? g.t(key) : fallback || g.t('errors.unknown')
}

instance.interceptors.response.use(
  (res) => {
    const ctrl = (res.config as any).__ctrl
    if (ctrl) pending.delete(ctrl)
    const body = res.data as ApiResponse
    if (body && typeof body === 'object' && 'code' in body) {
      if (body.code === 0) return res
      throw new BizError(body.code, errorText(body.code, body.message), body.data, res.status)
    }
    return res
  },
  async (err: AxiosError<ApiResponse>) => {
    const ctrl = (err.config as any)?.__ctrl
    if (ctrl) pending.delete(ctrl)
    if (axios.isCancel(err) || err.code === 'ERR_CANCELED') throw err
    const status = err.response?.status
    const body = err.response?.data
    const config = err.config as (InternalAxiosRequestConfig & RequestOptions & { __retried?: boolean }) | undefined

    // 401：尝试静默刷新一次，失败则回到登录页
    if (status === 401 && config && !config.__retried && !String(config.url).includes('/auth/')) {
          const user = useUserStore()
      refreshing ||= user.refresh().finally(() => (refreshing = null))
      const ok = await refreshing
      if (ok) {
        config.__retried = true
        return instance.request(config)
      }
      await user.logout(true)
      throw new BizError(401, errorText(401, ''), null, 401)
    }
    const code = body?.code ?? status ?? -1
    throw new BizError(code, errorText(code, body?.message || err.message), body?.data, status)
  },
)

export async function request<T>(config: RequestOptions): Promise<T> {
  try {
    const res = await instance.request<ApiResponse<T>>(config)
    return (res.data as ApiResponse<T>).data
  } catch (e) {
    if (axios.isCancel(e) || (e as AxiosError)?.code === 'ERR_CANCELED') throw e
    if (!config.silent && e instanceof BizError && e.code !== 401) {
      if (e.code === 403) message.warning(e.message)
      else message.error(e.message)
    }
    throw e
  }
}

export const http = {
  get: <T>(url: string, params?: object, opt?: RequestOptions) => request<T>({ ...opt, url, method: 'GET', params }),
  post: <T>(url: string, data?: object, opt?: RequestOptions) => request<T>({ ...opt, url, method: 'POST', data }),
  put: <T>(url: string, data?: object, opt?: RequestOptions) => request<T>({ ...opt, url, method: 'PUT', data }),
  patch: <T>(url: string, data?: object, opt?: RequestOptions) => request<T>({ ...opt, url, method: 'PATCH', data }),
  del: <T>(url: string, params?: object, opt?: RequestOptions) => request<T>({ ...opt, url, method: 'DELETE', params }),
}

/** 带登录令牌下载文件（浏览器直接打开链接不会带 Authorization 头） */
export async function downloadFile(url: string, name: string): Promise<void> {
  const res = await instance.request<Blob>({ url, method: 'GET', responseType: 'blob', keepOnRouteChange: true } as RequestOptions)
  const href = URL.createObjectURL(res.data)
  const a = document.createElement('a')
  a.href = href
  a.download = name
  a.click()
  setTimeout(() => URL.revokeObjectURL(href), 1000)
}

export function isCanceled(e: unknown) {
  return axios.isCancel(e) || (e as AxiosError)?.code === 'ERR_CANCELED'
}
