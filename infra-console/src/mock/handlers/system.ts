/** 演示数据：运行时配置、系统设置、安全过滤、能力列表、权限管理（与后端 admin/routes_system.py 同一契约） */
import { normalizeMode } from '@/utils/runtime'
import type { AccessUser, AuditEntry, RoleCode, RoleGroup, SafetyConfig, SafetyPreview, SystemSettings } from '@/types/models'
import { MockError, on } from '../router'
import { employeeMap, employees, flatDepts, nthEmployee } from '../data/org'
import { preference } from '../data/robot'

const BUILTIN_NAMES: Record<string, string> = { idcard: '身份证号', mobile: '手机号', bankcard: '银行卡号', email: '邮箱', intranet_ip: '内网IP' }
const BUILTIN_RE: Record<string, RegExp> = {
  idcard: /[1-9]\d{5}(?:19|20)\d{2}(?:0[1-9]|1[0-2])(?:0[1-9]|[12]\d|3[01])\d{3}[\dXx]/g,
  mobile: /(?<!\d)1[3-9]\d{9}(?!\d)/g,
  bankcard: /(?<!\d)(?:62|4\d|5[1-5])\d{2}(?:[ -]?\d{4}){2,3}(?!\d)/g,
  email: /[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)*\.[A-Za-z]{2,}/g,
  intranet_ip: /(?<![\d.])(?:10(?:\.\d{1,3}){3}|192\.168(?:\.\d{1,3}){2})(?![\d.])/g,
}

const settings: SystemSettings = { dataMode: 'demo' }

let safety: SafetyConfig = {
  enabled: true,
  builtins: Object.fromEntries(Object.keys(BUILTIN_NAMES).map((k) => [k, { enabled: true, action: 'restore', scope: 'both' }])),
  rules: [
    { id: 'r1', name: '项目代号', type: 'keyword', pattern: '星河计划,北极星', action: 'restore', scope: 'both', enabled: true },
    { id: 'r2', name: '合同编号', type: 'regex', pattern: 'HT-\\d{6}', action: 'mask', scope: 'both', enabled: true },
  ],
  refuseText: '抱歉，你的问题包含公司敏感信息，我不能处理。如需帮助请联系相关部门。',
  storeMasked: false,
}

function previewOf(text: string, conf: SafetyConfig): SafetyPreview {
  const hits: Record<string, number> = {}
  const seen = new Map<string, string>()
  const counters: Record<string, number> = {}
  let refused: string | null = null
  let toModel = text
  const replace = (re: RegExp, name: string, action: string) => {
    toModel = toModel.replace(re, (m) => {
      hits[name] = (hits[name] ?? 0) + 1
      if (action === 'mask') return '***'
      if (!seen.has(m)) seen.set(m, `[${name}${(counters[name] = (counters[name] ?? 0) + 1)}]`)
      return seen.get(m)!
    })
  }
  if (conf.enabled) {
    for (const r of conf.rules.filter((x) => x.enabled && x.pattern.trim())) {
      let re: RegExp
      try {
        re = r.type === 'regex' ? new RegExp(r.pattern, 'g') : new RegExp(r.pattern.split(/[\n,，;；|]/).map((w) => w.trim()).filter(Boolean).map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|'), 'g')
      } catch {
        continue
      }
      if (r.action === 'refuse') {
        if (re.test(text) && r.scope !== 'output') refused = r.name
        continue
      }
      replace(re, r.name, r.action)
    }
    for (const [key, b] of Object.entries(conf.builtins)) if (b.enabled) replace(BUILTIN_RE[key], BUILTIN_NAMES[key], b.action)
  }
  const words = preference.safety.sensitiveWords.find((w) => text.includes(w))
  if (words) refused = '敏感词'
  let toUser = toModel
  seen.forEach((ph, orig) => (toUser = toUser.split(ph).join(orig)))
  return { refused, toModel, toUser, stored: conf.storeMasked ? toModel.replace(/\[[^\]\d]+\d+\]/g, '***') : text, hits }
}

on('GET', '/app/config', () => ({
  appName: 'InfraAIRobot', title: '示例科技 · 钉钉 AI 知识库机器人助手', company: '示例科技',
  botName: preference.persona.name, version: 'demo', dataMode: 'demo', backendReady: false,
  dingtalk: { clientId: '', corpId: '', loginEnabled: false },
}), true)

// 只有没连后端（纯演示包、离线）时才会走到这里：连着后端时系统设置始终走后端（utils/runtime.ts 的 BACKEND_PATHS）
on('GET', '/system/settings', () => ({ ...settings, modes: ['demo', 'live'] }))
on('PUT', '/system/settings', ({ body }) => {
  if (body?.dataMode != null && !['demo', 'live'].includes(body.dataMode)) throw new MockError(400, '数据模式只能是 demo / live')
  // 没有后端可连：只记录设置，页面仍是演示数据
  settings.dataMode = normalizeMode(body?.dataMode ?? settings.dataMode)
  return { dataMode: 'demo' }
})

on('GET', '/robot/safety', () => ({ ...safety, builtinNames: BUILTIN_NAMES, sensitiveWords: preference.safety.sensitiveWords }))
on('PUT', '/robot/safety', ({ body }) => {
  for (const [i, r] of (body?.rules ?? []).entries()) {
    if (r.type !== 'regex') continue
    try {
      new RegExp(r.pattern)
    } catch (e) {
      throw new MockError(400, `第 ${i + 1} 条规则的正则写法有误：${(e as Error).message}`)
    }
  }
  const { builtinNames: _b, sensitiveWords: _w, ...rest } = body ?? {}
  void _b
  void _w
  safety = { ...safety, ...rest }
  return safety
})
on('POST', '/robot/safety/preview', ({ body }) => previewOf(String(body?.text ?? ''), body?.config ?? safety))
on('GET', '/robot/safety/stats', () => {
  const days = Array.from({ length: 7 }, (_, i) => new Date(Date.now() - (6 - i) * 86400e3).toISOString().slice(0, 10))
  return {
    byRule: [{ rule: '手机号', count: 37 }, { rule: '邮箱', count: 21 }, { rule: '项目代号', count: 9 }, { rule: '身份证号', count: 3 }],
    byDay: days.map((date, i) => ({ date, 手机号: 3 + (i % 4), 邮箱: 2 + (i % 3) })),
  }
})

const caps = {
  tools: [
    { name: 'search_company_knowledge', title: '知识库检索', kind: 'tool', enabled: true, calls: 1284,
      description: '检索本公司内部知识库（员工手册、规章制度、操作规范、流程指引、通知公告等）。' },
    { name: 'search_colleagues', title: '通讯录查询', kind: 'tool', enabled: true, calls: 216,
      description: '查询本公司钉钉通讯录：某个部门有哪些同事、某位同事在哪个部门 / 什么职位。只返回姓名、部门和职位。' },
    { name: 'kb_files', title: '钉盘文件查询', kind: 'tool', enabled: true, calls: 37,
      description: '查询知识库里的文件：某目录下有多少文件 / 子目录、按名称或内容找文件、某文件是干什么的。只返回提问人有权看到的文件。' },
    { name: 'dingtalk_office', title: '钉钉办公查询', kind: 'tool', enabled: true, calls: 12,
      description: '钉钉办公信息（只读）：查同事手机号、考勤打卡记录、日程安排、会议室。查询他人会记审计日志。' },
    { name: 'send_kb_file', title: '发文件给同事（需确认）', kind: 'tool', enabled: false, calls: 0,
      description: '把知识库里的文件发给同事（先生成待确认请求，员工点「确认发送」后才发出）。' },
    { name: 'read_doc_link', title: '读钉钉文档链接', kind: 'tool', enabled: true, calls: 3,
      description: '读取员工发来的钉钉在线文档 / 在线表格链接的内容（按员工本人的权限读取）。' },
    { name: 'web_fetch', title: '读网页链接（联网）', kind: 'tool', enabled: false, calls: 0,
      description: '读取员工发来的公开网页链接的正文（不能读公司内网和需要登录的页面）。' },
    { name: 'web_search', title: '联网搜索', kind: 'tool', enabled: false, calls: 0,
      description: '联网搜索公司外部的公开信息（政策法规、行业资料、新闻等）。公司制度、同事、内部流程不要用它查。' },
  ],
  skills: [] as any[],
  mcp: [] as any[],
  office: { phone: 'all', attendance: 'all', calendar: 'all', rooms: 'all' } as Record<string, string>,
  web: { monthlyLimit: 3000, searchOnMiss: true, blockDomains: [] as string[], used: 0, keyConfigured: false },
}
const SCOPES = ['all', 'self', 'off']
on('GET', '/robot/capabilities', () => caps)
on('PUT', '/robot/capabilities', ({ body }) => {
  for (const [name, v] of Object.entries(body?.tools ?? {})) {
    const t = caps.tools.find((x) => x.name === name)
    if (t) t.enabled = !!v
  }
  const office = body?.office ?? {}
  if (Object.entries(office).some(([k, v]) => !(k in caps.office) || !SCOPES.includes(String(v)))) throw new MockError(400, '办公工具设置不正确')
  Object.assign(caps.office, office)
  const web = body?.web ?? {}
  if ('monthlyLimit' in web && !(Number.isInteger(web.monthlyLimit) && web.monthlyLimit >= 0)) throw new MockError(400, '每月联网次数上限应为整数')
  Object.assign(caps.web, web)
  return caps
})

// ---------------- 权限管理 ----------------
const grants: { users: Record<string, string>; roleGroups: Record<string, RoleCode> } = { users: {}, roleGroups: { '12': 'auditor' } }
/** 演示：第 1 位员工是钉钉管理员（也是演示账号 admin 本人），第 2、8 位是部门主管 */
const SELF = nthEmployee(1).id
const DINGTALK_ADMINS = new Set([SELF])
const MANAGERS = new Set([nthEmployee(2).id, nthEmployee(8).id])
const ROLE_GROUPS: RoleGroup[] = [
  { groupId: 1, name: '职能', roles: [{ id: 11, name: '人事' }, { id: 12, name: '财务' }, { id: 13, name: '行政' }] },
  { groupId: 2, name: '默认', roles: [{ id: 21, name: '主管理员' }, { id: 22, name: '负责人' }] },
]
const LABELS: Record<string, string> = { super_admin: '超级管理员', kb_admin: '知识库管理员', auditor: '审计员', dept_leader: '部门负责人' }
const logs: AuditEntry[] = []

function roleOf(id: string): RoleCode | null {
  const manual = grants.users[id]
  if (manual) return manual === 'none' ? null : (manual as RoleCode)
  if (DINGTALK_ADMINS.has(id)) return 'super_admin'
  if (MANAGERS.has(id)) return 'dept_leader'
  const hrRole = Number(id.replace(/\D/g, '')) % 7 === 0 ? grants.roleGroups['12'] : undefined
  return hrRole ?? null
}
function row(id: string): AccessUser {
  const e = employeeMap.get(id)
  const role = roleOf(id)
  const manual = grants.users[id] ?? null
  return {
    userId: id, name: e?.name ?? id, deptName: e?.deptName ?? '', title: e?.title ?? '', role, roleLabel: role ? LABELS[role] : '',
    manual, source: manual ? 'manual' : role ? 'auto' : '', isDingtalkAdmin: DINGTALK_ADMINS.has(id), dingtalkRoles: [],
  }
}
function audit(action: string, target: string) {
  logs.unshift({ id: logs.length + 1, account: 'admin', action, target, ip: '127.0.0.1', detail: {}, createdAt: new Date().toISOString() })
}

on('GET', '/access/users', () => ({
  list: employees.map((e) => row(e.id)).filter((r) => r.role || r.manual),
  roles: Object.entries(LABELS).map(([value, label]) => ({ value, label })),
  unbound: [],
}))
on('PUT', '/access/users/:id', ({ params, body }) => {
  if (params.id === SELF) throw new MockError(400, '不能修改自己的权限')
  const role = String(body?.role ?? 'auto')
  if (role === 'auto') delete grants.users[params.id]
  else grants.users[params.id] = role
  audit('grant', `user:${params.id}=${role}`)
  return row(params.id)
})
on('GET', '/access/role-groups', () =>
  ROLE_GROUPS.map((g) => ({ ...g, roles: g.roles.map((r) => ({ ...r, grant: grants.roleGroups[String(r.id)] ?? null })) })),
)
on('PUT', '/access/role-groups/:id', ({ params, body }) => {
  if (body?.role) grants.roleGroups[params.id] = body.role
  else delete grants.roleGroups[params.id]
  audit('grant', `role:${params.id}=${body?.role ?? null}`)
  return { roleId: params.id, grant: body?.role ?? null }
})
on('GET', '/access/logs', () => logs)
on('POST', '/org/sync', () => ({ departments: flatDepts.length, users: employees.length, left: 0 }))
