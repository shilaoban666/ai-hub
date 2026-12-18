import type { AxiosResponse, InternalAxiosRequestConfig } from 'axios'
import { match, MockError, sleep } from './router'
import { verifyToken } from './handlers/auth'
import './handlers/auth'
import './handlers/org'
import './handlers/robot'
import './handlers/memory'
import './handlers/chat'
import './handlers/analysis'
import './handlers/knowledge'
import './handlers/vector'
import './handlers/system'
import './handlers/agents'
import './handlers/ops'
import './handlers/routing'
import './handlers/agentic'
import './handlers/kbsync'
import './handlers/insight'
import './handlers/eval'
import './handlers/kbActions'

function latency() {
  let override: string | null = null
  try {
    override = localStorage.getItem('fancyqube-mock-latency')
  } catch {
    /* ignore */
  }
  if (override != null) return Number(override)
  return 120 + Math.random() * 230
}

function cloneResponse<T>(data: T): T {
  if (data == null || typeof data !== 'object' || data instanceof Blob) return data
  try {
    return structuredClone(data)
  } catch {
    return data
  }
}

/** axios 适配器：把请求交给本地 Mock 路由处理，返回与真实后端相同的 {code,message,data} */
/** ``backend``：连着后端（令牌由后端签发、身份已由后端校验），Mock 只要求已登录 */
export async function handleMock(config: InternalAxiosRequestConfig, backend = false): Promise<AxiosResponse> {
  const method = (config.method || 'get').toUpperCase()
  const url = new URL(config.url || '', 'http://mock.local')
  const path = url.pathname.replace(/^\/api/, '')
  const query: Record<string, any> = Object.fromEntries(url.searchParams.entries())
  Object.assign(query, config.params || {})
  let body: any = config.data
  if (typeof body === 'string') {
    try {
      body = JSON.parse(body)
    } catch {
      /* keep raw */
    }
  }
  const headers = Object.fromEntries(Object.entries(config.headers || {}).map(([k, v]) => [k.toLowerCase(), String(v)]))

  await sleep(latency())
  if (config.signal?.aborted) {
    const err: any = new Error('canceled')
    err.code = 'ERR_CANCELED'
    err.__CANCEL__ = true
    throw err
  }

  const respond = (status: number, data: unknown): AxiosResponse => {
    const res = { data, status, statusText: String(status), headers: {}, config, request: {} } as AxiosResponse
    if (status >= 400) {
      const err: any = new Error(`Request failed with status code ${status}`)
      err.response = res
      err.config = config
      err.code = 'ERR_BAD_RESPONSE'
      err.isAxiosError = true
      throw err
    }
    return res
  }

  const m = match(method, path)
  if (!m) return respond(404, { code: 404, message: `Mock: ${method} ${path} 未定义`, data: null })

  // 连着后端：令牌由真实后端签发，Mock 模块只要求已登录（按演示管理员身份处理）
  const account = verifyToken(headers['authorization']) ?? (backend && headers['authorization'] ? 'admin' : null)
  if (!m.route.public && !account) return respond(401, { code: 401, message: '登录已过期', data: null })

  try {
    // 与真实网络一致：每次返回新对象。否则页面拿到的是 Mock 内存数据本身，
    // 新增/修改后重新拉取得到同一个数组引用，Vue 认为没变化，列表不刷新。
    const data = cloneResponse(await m.route.handler({ params: m.params, query, body, headers, userId: account, backend }))
    if (import.meta.env.DEV) console.debug('[mock]', method, path, { query, body, data })
    return respond(200, { code: 0, message: 'ok', data })
  } catch (e) {
    if (e instanceof MockError) return respond(e.status, { code: e.code, message: e.message, data: e.data })
    console.error('[mock] handler error', e)
    return respond(500, { code: 500, message: (e as Error).message, data: null })
  }
}
