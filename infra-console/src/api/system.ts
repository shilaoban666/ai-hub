import { http } from '@/utils/request'
import { API_BASE } from '@/utils/env'
import { runtime, isMockPath } from '@/utils/runtime'
import { useUserStore } from '@/stores/user'
import type {
  AccessOverview,
  AccessUser,
  AuditEntry,
  Capabilities,
  DebugReply,
  ModelConfig,
  RoleCode,
  RoleGroup,
  SafetyConfig,
  SafetyPreview,
  SafetyStats,
  SystemSettings,
  WebSettings,
} from '@/types/models'

export const systemApi = {
  settings: () => http.get<SystemSettings>('/system/settings'),
  /** 切换数据模式：不需要二次验证、不用重新登录（登录与本接口始终走后端） */
  saveSettings: (p: Pick<SystemSettings, 'dataMode'>) => http.put<SystemSettings>('/system/settings', p, { silent: true }),
}

export const safetyApi = {
  get: () => http.get<SafetyConfig>('/robot/safety'),
  save: (c: SafetyConfig) => http.put<SafetyConfig>('/robot/safety', c),
  preview: (text: string, config?: SafetyConfig) => http.post<SafetyPreview>('/robot/safety/preview', { text, config }),
  stats: (params?: { start?: string; end?: string }) => http.get<SafetyStats>('/robot/safety/stats', params),
}

export const capabilityApi = {
  list: () => http.get<Capabilities>('/robot/capabilities'),
  save: (p: { tools?: Record<string, boolean>; skills?: Record<string, boolean>; office?: Partial<Capabilities['office']>; web?: Partial<Pick<WebSettings, 'monthlyLimit' | 'searchOnMiss' | 'blockDomains'>> }) =>
    http.put<Capabilities>('/robot/capabilities', p),
}

export const accessApi = {
  users: () => http.get<AccessOverview>('/access/users'),
  grant: (userId: string, role: RoleCode | 'none' | 'auto') => http.put<AccessUser>(`/access/users/${userId}`, { role }),
  roleGroups: () => http.get<RoleGroup[]>('/access/role-groups'),
  grantRole: (roleId: string | number, role: RoleCode | null) =>
    http.put<{ roleId: string; grant: RoleCode | null }>(`/access/role-groups/${roleId}`, { role }),
  logs: (limit = 100) => http.get<AuditEntry[]>('/access/logs', { limit }),
  syncOrg: () => http.post<{ departments: number; users: number; left: number }>('/org/sync'),
}

/** progress：正文出来前的过程文案（「正在查找：《xxx》等 3 份文件」） */
export type DebugEvent =
  | { type: 'status'; value: string }
  | { type: 'progress'; value: string }
  | { type: 'delta'; value: string }
  | { type: 'done'; value: DebugReply }

/**
 * 在线调试（逐字输出）：真实后端走 SSE；演示数据模式下没有流，退回整段接口并一次性给出结果。
 */
export async function debugStream(
  body: { question: string; config: ModelConfig; modelId?: string },
  onEvent: (e: DebugEvent) => void,
  signal?: AbortSignal,
): Promise<DebugReply> {
  if (isMockPath('/robot/debug')) {
    const reply = await http.post<DebugReply>('/robot/debug', body)
    onEvent({ type: 'delta', value: reply.content })
    onEvent({ type: 'done', value: reply })
    return reply
  }
  const user = useUserStore()
  const res = await fetch(`${API_BASE}/robot/debug/stream`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${user.accessToken}` },
    body: JSON.stringify(body),
    credentials: 'include',
    signal,
  })
  if (!res.ok || !res.body) throw new Error(`HTTP ${res.status}`)
  const reader = res.body.getReader()
  const decoder = new TextDecoder()
  let buffer = ''
  let result: DebugReply | null = null
  for (;;) {
    const { value, done } = await reader.read()
    if (done) break
    buffer += decoder.decode(value, { stream: true })
    let idx: number
    while ((idx = buffer.indexOf('\n\n')) >= 0) {
      const frame = buffer.slice(0, idx)
      buffer = buffer.slice(idx + 2)
      const kind = /^event: (.*)$/m.exec(frame)?.[1]
      const data = /^data: (.*)$/m.exec(frame)?.[1]
      if (!kind || data == null) continue
      const parsed = JSON.parse(data)
      if (kind === 'error') throw new Error(parsed.message || 'debug failed')
      if (kind === 'done') result = parsed
      onEvent({ type: kind, value: parsed } as DebugEvent)
    }
  }
  if (!result) throw new Error('stream ended without result')
  return result
}

export { runtime }
