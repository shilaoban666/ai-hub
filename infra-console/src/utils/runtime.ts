/**
 * 运行时配置：启动时从后端 GET /api/app/config 读取（系统名称、数据模式、钉钉扫码参数）。
 *
 * 数据模式（管理员在「系统管理 → 系统设置」切换，不需要重新打包、重新登录）：
 * - demo 演示：业务数据全部走浏览器内的演示数据（src/mock），给领导展示、培训用；
 *   连着后端时，登录 / 账号与「系统设置」仍走后端，所以随时能切回真实，登录状态不变
 * - live 真实：全部走后端
 * 两种模式下「路由管理」「告警性能管理」都固定走演示数据（MOCK_ONLY_MODULES）。
 * 后端连不上（纯演示包、离线）时自动进入演示模式，账号也用演示账号。
 *
 * 开发时可用 VITE_DATA_MODE 强制指定（旧的 VITE_USE_MOCK=true 等同 demo；旧的 hybrid 按 live 处理）。
 */
import { reactive } from 'vue'
import { API_BASE } from './env'

export type DataMode = 'demo' | 'live'

/** 旧版本存过的「混合模式」一律按真实处理；未知值按演示处理（与后端 routes_system.normalize_mode 一致） */
export function normalizeMode(value: unknown): DataMode {
  return value === 'live' || value === 'hybrid' ? 'live' : 'demo'
}

export interface AppRuntime {
  appName: string
  title: string
  company: string
  botName: string
  version: string
  dataMode: DataMode
  backendReady: boolean
  dingtalk: { clientId: string; corpId: string; loginEnabled: boolean }
  /** 配置来源：backend = 后端下发；forced = 环境变量强制；offline = 后端连不上 */
  source: 'backend' | 'forced' | 'offline'
}

const env = import.meta.env
const legacyMock = env.VITE_USE_MOCK === 'true' ? 'demo' : undefined
const forced = ['demo', 'hybrid', 'live'].includes(env.VITE_DATA_MODE) ? env.VITE_DATA_MODE : legacyMock
export const FORCED_MODE: DataMode | undefined = forced ? normalizeMode(forced) : undefined

export const runtime = reactive<AppRuntime>({
  appName: 'InfraAIRobot',
  title: '',
  company: '',
  botName: '',
  version: '',
  dataMode: FORCED_MODE ?? 'demo',
  backendReady: false,
  dingtalk: { clientId: '', corpId: '', loginEnabled: false },
  source: FORCED_MODE ? 'forced' : 'offline',
})

/** 读取后端配置（3 秒超时）；强制演示模式时不请求后端。 */
export async function loadRuntime(fetcher: typeof fetch = fetch): Promise<AppRuntime> {
  if (FORCED_MODE === 'demo') return runtime
  try {
    const ctrl = new AbortController()
    const timer = setTimeout(() => ctrl.abort(), 3000)
    const res = await fetcher(`${API_BASE}/app/config`, { credentials: 'include', signal: ctrl.signal })
    clearTimeout(timer)
    const body = await res.json()
    if (body?.code !== 0) throw new Error(body?.message || 'bad response')
    const data = { ...(body.data ?? {}) }
    delete data.mockModules // 旧版后端还会下发（混合模式已取消）
    Object.assign(runtime, data, { dataMode: FORCED_MODE ?? normalizeMode(data.dataMode), source: FORCED_MODE ? 'forced' : 'backend' })
  } catch {
    // 后端不可用：进入演示模式，页面照常可看
    Object.assign(runtime, { dataMode: FORCED_MODE ?? 'demo', source: FORCED_MODE ? 'forced' : 'offline' })
  }
  return runtime
}

/**
 * 当前已与 ai-hub 统一后端打通的真实数据模块/接口：
 * - routing 路由管理（Model Gateway 流量与模型配置）
 * - ops 告警性能管理（数据库/Redis/MCP/Skill 健康与运行延迟）
 * - /robot/capabilities Harness 能力管理（Skill + MCP + 沙箱策略）
 * - /app/config, /system/settings 运行时与系统设置
 * 其余尚未接入真实后端的分析/组织/知识库模块自动走内置演示数据，保证全站 100% 可交互。
 */
export const MOCK_ONLY_MODULES: string[] = []
export const LIVE_PREFIXES = ['/app/config', '/system/settings', '/routing', '/ops', '/robot/capabilities']

/** 演示模式下仍走后端的接口（连着后端时）：系统设置——随时能切回真实 */
export const BACKEND_PATHS = ['/system/settings']

type ModeState = Pick<AppRuntime, 'dataMode' | 'source' | 'backendReady'>

/** 有没有可用的后端：纯演示包（VITE_DATA_MODE=demo）、后端连不上、后端数据库未就绪时都没有 */
export function hasBackend(state: Pick<AppRuntime, 'source' | 'backendReady'> = runtime): boolean {
  if (state.source === 'forced') return FORCED_MODE === 'live'
  return state.source === 'backend' && state.backendReady !== false
}

const under = (path: string, prefix: string) => path === prefix || path.startsWith(`${prefix}/`)

/** 接口归属的模块（路径第一段），例如 /routing/overview 属于 routing */
export function moduleOf(path: string): string | undefined {
  return path.split('/')[1] || undefined
}

/** 这个接口路径（不含 /api 前缀）是否走演示数据 */
export function isMockPath(path: string, state: ModeState = runtime): boolean {
  const owner = moduleOf(path)
  if (owner && MOCK_ONLY_MODULES.includes(owner)) return true
  if (state.dataMode !== 'demo') {
    if (hasBackend(state) && LIVE_PREFIXES.some((p) => under(path, p))) return false
    return true
  }
  return !(hasBackend(state) && BACKEND_PATHS.some((p) => under(path, p)))
}

/** 登录令牌属于哪套账号体系：有后端就是后端签发的令牌（与数据模式无关）；没有后端时是演示账号 */
export function authRealm(state: Pick<AppRuntime, 'source' | 'backendReady'> = runtime): 'demo' | 'backend' {
  return hasBackend(state) ? 'backend' : 'demo'
}

/** 是否正在使用演示数据（顶栏「演示数据」标签） */
export function usingDemoData(state: Pick<AppRuntime, 'dataMode'> = runtime): boolean {
  return state.dataMode === 'demo'
}
