import type { EmployeeProfile, JobFamily } from '@/types/insight'
import { buildDeptTree, deptMap, deptWithChildren, employees, groups, topDeptOf } from '../data/org'
import { createRng, daysAgo } from '../random'
import { MockError, on, toArray } from '../router'

on('GET', '/org/depts', () => buildDeptTree())
on('GET', '/org/groups', () => groups)
on('GET', '/org/users', ({ query }) => {
  const ids = toArray(query.ids)
  if (ids.length) return employees.filter((e) => ids.includes(e.id))
  const kw = String(query.keyword || '').trim().toLowerCase()
  const depts = query.deptId ? deptWithChildren([String(query.deptId)]) : null
  return employees
    .filter((e) => !depts || depts.has(e.deptId))
    .filter((e) => !kw || e.name.includes(kw) || e.pinyin.includes(kw) || e.jobNo.toLowerCase().includes(kw))
    .slice(0, Number(query.limit) || 20)
})

// ---------- 组织与员工（与后端 admin/routes_org.py 同结构） ----------
const rng = createRng(20261019)
const families: Array<Omit<JobFamily, 'members'>> = [
  { id: 'jf_eng', name: '研发', keywords: ['工程师'], coreTopics: ['IT 支持', '业务知识', '办公写作'] },
  { id: 'jf_mgr', name: '管理', keywords: ['主管', '经理', '总监'], coreTopics: ['人事考勤', '财务报销', '业务知识'] },
]
/** 员工档案里后端独有的字段（入职日期、手工岗位族、豁免、最近活跃） */
const extra = new Map(employees.map((e) => [e.id, {
  hiredAt: daysAgo(rng.int(5, 900)).toISOString(), jobFamily: '', excluded: rng.bool(0.03),
  lastActiveAt: rng.bool(0.8) ? daysAgo(rng.int(0, 40)).toISOString() : null, questionCount: rng.int(0, 120),
}]))

function familyOf(id: string, title: string): string {
  const manual = extra.get(id)?.jobFamily
  if (manual && families.some((f) => f.id === manual)) return manual
  return [...families].sort((a, b) => a.name.localeCompare(b.name)).find((f) => f.keywords.some((k) => title.includes(k)))?.id ?? ''
}
function profile(e: (typeof employees)[number]): EmployeeProfile {
  const x = extra.get(e.id)!
  const fid = familyOf(e.id, e.title)
  const top = topDeptOf(e.deptId)
  return {
    ...e, email: '', deptPath: deptMap.get(e.deptId)?.name ?? '', topDeptId: top?.id ?? '', topDeptName: top?.name ?? '',
    jobFamilyId: fid, jobFamily: families.find((f) => f.id === fid)?.name ?? '', jobFamilyManual: !!x.jobFamily && x.jobFamily === fid,
    hiredAt: x.hiredAt, lastActiveAt: x.lastActiveAt, firstSeenAt: x.hiredAt, questionCount: x.questionCount,
    analyticsExcluded: x.excluded, active: true, isBoss: false, syncedAt: daysAgo(0).toISOString(),
  }
}

on('GET', '/org/employees', ({ query }) => {
  const kw = String(query.keyword || '').trim()
  const depts = query.deptId ? deptWithChildren([String(query.deptId)]) : null
  const page = Number(query.page || 1)
  const size = Number(query.pageSize || 20)
  let rows = employees.filter((e) => (!depts || depts.has(e.deptId)) && (!kw || e.name.includes(kw) || e.title.includes(kw) || e.jobNo.includes(kw))).map(profile)
  if (query.excluded === 'true' || query.excluded === 'false') rows = rows.filter((r) => r.analyticsExcluded === (query.excluded === 'true'))
  if (query.jobFamilyId) rows = rows.filter((r) => r.jobFamilyId === (query.jobFamilyId === 'none' ? '' : query.jobFamilyId))
  return { list: rows.slice((page - 1) * size, page * size), total: rows.length, page, pageSize: size }
})
on('GET', '/org/employees/:id', ({ params }) => {
  const e = employees.find((x) => x.id === params.id)
  if (!e) throw new MockError(404, '员工不存在')
  const p = profile(e)
  const biz = rng.int(0, 40)
  return {
    ...p, memoryCount: rng.int(0, 8),
    usage: p.analyticsExcluded ? null : {
      userId: e.id, index: rng.int(20, 95), group: p.jobFamilyId ? `family:${p.jobFamilyId}` : `dept:${p.topDeptId}`,
      questions: biz + rng.int(0, 10), bizQuestions: biz, effective: Math.round(biz * 0.7), tenureDays: rng.int(10, 900),
      raw: { activeDays: rng.float(0, 1), bizQuestions: biz, bizShare: rng.float(0.4, 1), specificity: rng.float(0.2, 0.9), breadth: rng.float(0, 1), newTopics: rng.int(0, 4), roleCoverage: rng.float(0, 1) },
    },
  }
})
on('PUT', '/org/employees/:id', ({ params, body }) => {
  const e = employees.find((x) => x.id === params.id)
  const x = extra.get(params.id)
  if (!e || !x) throw new MockError(404, '员工不存在')
  if (body?.jobFamilyId != null) {
    if (body.jobFamilyId && !families.some((f) => f.id === body.jobFamilyId)) throw new MockError(400, '岗位族不存在')
    x.jobFamily = body.jobFamilyId
  }
  if (body?.analyticsExcluded != null) x.excluded = !!body.analyticsExcluded
  return profile(e)
})
// 部门职责（docs/25 §5）
const duties: Record<string, string> = {}
on('GET', '/org/duties', () => ({ ...duties }))
on('PUT', '/org/duties/:id', ({ params, body }) => {
  if (!deptMap.has(params.id)) throw new MockError(404, '部门不存在')
  const text = String(body?.text ?? '').trim()
  if (text.length > 300) throw new MockError(400, '职责说明最多 300 字')
  if (text) duties[params.id] = text
  else delete duties[params.id]
  return { ...duties }
})
// 部门别名（docs/28 T1）
let deptAliases: Array<{ alias: string; name: string }> = [{ alias: '视觉部', name: '视觉传达部' }]
on('GET', '/org/dept-aliases', () => ({ aliases: deptAliases, builtin: [{ alias: 'HR', name: '人力资源部' }], auto: [{ alias: '软件部', name: '软件开发部' }] }))
on('PUT', '/org/dept-aliases', ({ body }) => {
  const rows = (body?.aliases ?? []) as Array<{ alias: string; name: string }>
  if (rows.some((r) => !String(r.alias ?? '').trim() || !String(r.name ?? '').trim())) throw new MockError(400, '别名和部门都要填')
  deptAliases = rows.map((r) => ({ alias: r.alias.trim(), name: r.name.trim() }))
  return { aliases: deptAliases }
})
on('GET', '/org/dept-stats', () => {
  const out: Record<string, { members: number; active30d: number }> = {}
  for (const e of employees) {
    const s = (out[e.deptId] ??= { members: 0, active30d: 0 })
    s.members += 1
    const at = extra.get(e.id)?.lastActiveAt
    if (at && Date.now() - new Date(at).getTime() < 30 * 86400_000) s.active30d += 1
  }
  return out
})
on('GET', '/org/job-families', () => {
  const counts = new Map<string, number>()
  for (const e of employees) counts.set(familyOf(e.id, e.title), (counts.get(familyOf(e.id, e.title)) ?? 0) + 1)
  return { list: families.map((f) => ({ ...f, members: counts.get(f.id) ?? 0 })), unassigned: counts.get('') ?? 0 }
})
on('POST', '/org/job-families', ({ body }) => {
  const name = String(body?.name ?? '').trim()
  if (!name) throw new MockError(400, '请填写岗位族名称')
  if (families.some((f) => f.name === name)) throw new MockError(400, '岗位族名称已存在')
  const f = { id: `jf_${Date.now()}`, name, keywords: [...new Set<string>(body.keywords ?? [])], coreTopics: [...new Set<string>(body.coreTopics ?? [])] }
  families.push(f)
  return { ...f, members: 0 }
})
on('PUT', '/org/job-families/:id', ({ params, body }) => {
  const f = families.find((x) => x.id === params.id)
  if (!f) throw new MockError(404, '岗位族不存在')
  if (body?.name && families.some((x) => x.name === body.name && x.id !== f.id)) throw new MockError(400, '岗位族名称已存在')
  Object.assign(f, { ...(body?.name ? { name: body.name } : {}), ...(body?.keywords ? { keywords: body.keywords } : {}), ...(body?.coreTopics ? { coreTopics: body.coreTopics } : {}) })
  return { ...f, members: 0 }
})
on('DELETE', '/org/job-families/:id', ({ params }) => {
  const i = families.findIndex((x) => x.id === params.id)
  if (i < 0) throw new MockError(404, '岗位族不存在')
  families.splice(i, 1)
  let reset = 0
  for (const x of extra.values()) {
    if (x.jobFamily !== params.id) continue
    x.jobFamily = ''
    reset++
  }
  return { deleted: 1, reset }
})
