/** 极简 Mock 路由：method + path 模式匹配 */
export interface MockReq {
  params: Record<string, string>
  query: Record<string, any>
  body: any
  headers: Record<string, string>
  userId: string | null
  /** 连着后端（有后端时的演示模式）：身份已由后端校验，二次确认只看有没有带凭证 */
  backend?: boolean
}
export type Handler = (req: MockReq) => unknown | Promise<unknown>

export class MockError extends Error {
  constructor(
    public code: number,
    msg: string,
    public data: unknown = null,
    public status = 200,
  ) {
    super(msg)
  }
}

interface Route {
  method: string
  re: RegExp
  keys: string[]
  handler: Handler
  public: boolean
}
export const routes: Route[] = []

function compile(path: string) {
  const keys: string[] = []
  const re = new RegExp(
    '^' +
      path.replace(/:([a-zA-Z]+)/g, (_, k) => {
        keys.push(k)
        return '([^/]+)'
      }) +
      '$',
  )
  return { re, keys }
}

export function on(method: string, path: string, handler: Handler, isPublic = false) {
  routes.push({ method: method.toUpperCase(), ...compile(path), handler, public: isPublic })
}

export function match(method: string, path: string) {
  for (const r of routes) {
    if (r.method !== method.toUpperCase()) continue
    const m = r.re.exec(path)
    if (!m) continue
    const params: Record<string, string> = {}
    r.keys.forEach((k, i) => (params[k] = decodeURIComponent(m[i + 1])))
    return { route: r, params }
  }
  return null
}

export function paginate<T>(list: T[], page = 1, pageSize = 20) {
  const p = Math.max(1, Number(page) || 1)
  const ps = Math.min(200, Math.max(1, Number(pageSize) || 20))
  return { list: list.slice((p - 1) * ps, p * ps), total: list.length, page: p, pageSize: ps }
}

export const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))

export function toArray(v: unknown): string[] {
  if (v == null || v === '') return []
  if (Array.isArray(v)) return v.map(String)
  return String(v).split(',').filter(Boolean)
}
