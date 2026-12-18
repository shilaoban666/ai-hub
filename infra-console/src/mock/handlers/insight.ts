/** 领导驾驶舱 Mock（与后端 insight/service.py 同结构；演示模式与离线开发用） */
import type {
  DeptCompareRow,
  GapStatus,
  InsightSettings,
  InsightSignal,
  KnowledgeGap,
  ScatterPoint,
  SignalCode,
} from '@/types/insight'
import { employees, topDeptOf, topDepts } from '../data/org'
import { createRng, daysAgo, ymd } from '../random'
import { MockError, on } from '../router'

const rng = createRng(20261017)
const MIN_GROUP = 5
const range = () => ({ start: ymd(daysAgo(30)), end: ymd(daysAgo(1)) })
const DEPTS = topDepts.map((d) => ({ id: d.id, name: d.name }))
/** 知识来源部门：有知识库的部门（内置名单按名称挑；通讯录快照里没有这些名称时取前 5 个一级部门） */
const NAMED_OWNERS = DEPTS.filter((d) => ['人力资源部', '财务部', '研发中心', '行政部', '产品部'].includes(d.name))
const OWNERS = NAMED_OWNERS.length >= 3 ? NAMED_OWNERS : DEPTS.slice(0, 5)

let settings: InsightSettings = {
  weights: { activeDays: 0.3, bizQuestions: 0.2, bizShare: 0.15, specificity: 0.1, breadth: 0.1, newTopics: 0.1, roleCoverage: 0.05 },
  savedMinutes: 8, minGroup: MIN_GROUP, report: { enabled: true, userIds: [], weekday: 1, time: '08:45' },
}

on('GET', '/insight/overview', () => {
  const kpi = (value: number, prev: number | null = null) => ({ value, prev })
  const effective = 1834
  return {
    range: range(), headcount: employees.length, savedMinutes: settings.savedMinutes,
    kpi: {
      effectiveRate: kpi(0.72, 0.69), kbCoverage: kpi(0.86, 0.84), satisfaction: kpi(0.91, 0.9), crossDeptRate: kpi(0.31, 0.27),
      coverage: kpi(0.58), weeklyActive: kpi(Math.round(employees.length * 0.46)), perCapitaWeekly: kpi(3.4),
      savedHours: kpi(Math.round((effective * settings.savedMinutes) / 6) / 10, 221), bizQuestions: kpi(2547, 2390),
    },
    trend: Array.from({ length: 12 }, (_, i) => ({
      week: ymd(daysAgo(7 * (11 - i) + 6)), effectiveRate: 0.6 + i * 0.01 + rng.float(-0.02, 0.02),
      crossDeptRate: 0.2 + i * 0.01, weeklyActive: 50 + i * 3 + rng.int(-4, 4), biz: 500 + i * 20,
    })),
    highlights: [
      `${(DEPTS.find((d) => d.name === '销售部') ?? DEPTS[DEPTS.length - 1])?.name ?? '销售部'}有效解决率下降 12 个百分点，主要缺口「退货入库流程」（23 次未解决）`,
      `${OWNERS[0]?.name ?? '人力资源部'}的知识被 6 个部门引用 148 次`,
      '4 名入职 30 天以上的员工近 30 天没有提过业务问题（详见员工投入度）',
      '待处理的知识缺口 7 个（详见知识流通）',
    ],
  }
})

/** 跨部门矩阵：对角线（本部门）偏多，人数少的格子为 null */
const MATRIX = DEPTS.map((asker) => OWNERS.map((owner) => (asker.id === owner.id ? rng.int(60, 140) : rng.bool(0.15) ? null : rng.int(3, 80))))
on('GET', '/insight/flow/matrix', () => ({
  range: range(), minGroup: settings.minGroup, rows: DEPTS, cols: OWNERS, matrix: MATRIX,
  output: OWNERS.map((o, j) => {
    const cites = DEPTS.reduce((s, a, i) => s + (a.id === o.id ? 0 : MATRIX[i][j] ?? 0), 0)
    const docs = rng.int(12, 80)
    return { deptId: o.id, name: o.name, cites, docs, index: Math.round((cites / docs) * 100) / 100 }
  }).sort((a, b) => b.cites - a.cites),
}))
on('GET', '/insight/flow/sankey', () => {
  const links = DEPTS.flatMap((a, i) => OWNERS.map((o, j) => ({ source: `知识·${o.name}`, target: `提问·${a.name}`, value: MATRIX[i][j] ?? 0 })))
    .filter((l) => l.value > 0)
  const nodes = [...new Set(links.flatMap((l) => [l.source, l.target]))].map((name) => ({ name }))
  return { range: range(), nodes, links }
})

const GAP_TITLES = ['退货入库流程怎么走', '海外差旅补贴标准', '新版合同审批需要哪些人签', '供应商准入资料清单', '试用期转正答辩安排',
  '项目奖金怎么发', '公司 VPN 换电脑后怎么重新绑定', '客户发票抬头变更流程', '样品寄送的费用归属']
const gaps: KnowledgeGap[] = GAP_TITLES.map((title, i) => {
  const asked = DEPTS.filter(() => rng.bool(0.35)).slice(0, 3)
  const status: GapStatus = i < 6 ? 'open' : i < 8 ? 'filled' : 'verified'
  const gapAt = daysAgo(rng.int(3, 25)).toISOString()
  const owner = i % 3 === 0 ? OWNERS[i % OWNERS.length] : null
  return {
    id: `qc_${i}`, title, size: rng.int(6, 40), users: rng.int(5, 22), unresolved: rng.int(3, 23),
    depts: (asked.length ? asked : [DEPTS[i % DEPTS.length]]).map((d) => ({ id: d.id, name: d.name, count: rng.int(1, 12) })),
    status, ownerDeptId: owner?.id ?? '', ownerDeptName: owner?.name ?? '', firstAt: daysAgo(40).toISOString(),
    lastAt: daysAgo(rng.int(0, 3)).toISOString(), gapAt, resolvedAt: status === 'verified' ? daysAgo(1).toISOString() : null,
    closeHours: status === 'verified' ? rng.int(20, 200) : null,
  }
}).sort((a, b) => b.unresolved - a.unresolved)
on('GET', '/insight/gaps', ({ query }) => {
  const statuses = String(query.status || 'open,filled,verified').split(',')
  const page = Number(query.page || 1)
  const size = Number(query.pageSize || 20)
  const rows = gaps.filter((g) => statuses.includes(g.status) && (!query.dept || g.ownerDeptId === query.dept || g.depts.some((d) => d.id === query.dept)))
  const counts: Record<string, number> = {}
  for (const g of rows) counts[g.status] = (counts[g.status] ?? 0) + 1
  return { list: rows.slice((page - 1) * size, page * size), total: rows.length, page, pageSize: size, counts, closeHoursP50: 72 }
})
on('PUT', '/insight/gaps/:id', ({ params, body }) => {
  const g = gaps.find((x) => x.id === params.id)
  if (!g) throw new MockError(404, '知识缺口不存在')
  if (body?.status && !['open', 'filled', 'ignored'].includes(body.status)) throw new MockError(400, '状态只能改为 open / filled / ignored')
  if (body?.ownerDeptId != null) {
    g.ownerDeptId = body.ownerDeptId
    g.ownerDeptName = DEPTS.find((d) => d.id === body.ownerDeptId)?.name ?? ''
  }
  if (body?.status) g.status = body.status
  if (g.status === 'filled') {   // 演示：补充后回测立即命中
    Object.assign(g, { status: 'verified', resolvedAt: new Date().toISOString(), closeHours: 30 })
  }
  return structuredClone(g)
})

on('GET', '/insight/kb-health', () => ({
  range: range(), kbCoverage: 0.86, docs: 412, coldDocs: 97, coldRate: 0.2354,
  bases: ['员工手册', '财务制度', '研发规范', '行政指南', '产品资料'].map((name, i) => {
    const docs = rng.int(30, 120)
    const cold = rng.int(3, Math.round(docs / 2))
    return { kbId: `kb${i}`, name, docs, cold, cites: rng.int(40, 600), coldRate: Math.round((cold / docs) * 1e4) / 1e4 }
  }),
  topDocs: ['年假与调休制度', '差旅报销标准', '试用期考核办法', '会议室预订规则', 'VPN 使用说明', '采购审批流程'].map((title, i) => ({
    docId: `doc${i}`, title, kbName: i < 3 ? '员工手册' : '行政指南', cites: 180 - i * 22,
    depts: DEPTS.slice(i % 3, (i % 3) + 3).map((d) => ({ id: d.id, name: d.name, count: rng.int(5, 40) })),
  })),
  syncFailures: [{ code: 'no_permission', count: 6 }, { code: 'scanned_pdf', count: 3 }, { code: 'encrypted', count: 2 }],
  updateLatencyHours: { p50: 0.4, p95: 3.2, samples: 128 },
}))

/** 员工投入度：每人活跃度 / 质量分位与指数（豁免名单不出现） */
const people: ScatterPoint[] = employees.slice(0, 120).map((e) => {
  const activity = rng.next()
  const quality = Math.min(1, Math.max(0, activity * 0.5 + rng.float(-0.2, 0.5)))
  return {
    userId: e.id, name: e.name, deptId: topDeptOf(e.deptId)?.id ?? '', deptName: topDeptOf(e.deptId)?.name ?? '',
    jobFamily: e.title.includes('工程师') ? '研发' : '', bizQuestions: Math.round(activity * 60), activity: Math.round(activity * 1e4) / 1e4,
    quality: Math.round(quality * 1e4) / 1e4, index: Math.round((activity * 0.6 + quality * 0.4) * 1000) / 10,
    group: e.title.includes('工程师') ? 'family:jf_eng' : `dept:${topDeptOf(e.deptId)?.id}`,
  }
})
on('GET', '/insight/engagement/scatter', ({ query }) => ({
  points: people.filter((p) => (!query.dept || p.deptId === query.dept)),
}))

const EVIDENCE: Record<SignalCode, [string, string]> = {
  silent: ['近 30 天没有业务提问；最近一次使用：无', '可能不会用、岗位不需要或员工是该领域专家；新人优先了解'],
  chitchat: ['近 30 天提问 14 次，业务提问占 14%', '引导在业务场景使用（制度、流程、系统操作）'],
  repeat: ['同一类问题已得到有效回答后又问了 4 次', '安排针对性培训，或整理成个人备忘'],
  slow_onboarding: ['入职 45 天，岗位知识覆盖 20%，低于同岗位新人 P25', '安排带教'],
  poor_experience: ['👎 4 次 / 评价 9 次；有效解决 5/14', '先查知识库：多数是知识缺口'],
  high_potential: ['话题广度与新话题探索都在组内前 10%', '可作为知识共建 / 内部讲师人选'],
}
const CODES = Object.keys(EVIDENCE) as SignalCode[]
const signals: InsightSignal[] = people.filter(() => rng.bool(0.18)).map((p, i) => {
  const code = CODES[i % CODES.length]
  return {
    id: `${p.userId}:${code}`, userId: p.userId, name: p.name, deptId: p.deptId, deptName: p.deptName, jobFamily: p.jobFamily,
    tenureDays: code === 'slow_onboarding' ? 45 : rng.int(60, 900), code, evidence: EVIDENCE[code][0], advice: EVIDENCE[code][1],
    knowledgeGap: code === 'poor_experience', note: '', status: 'open', firstAt: daysAgo(rng.int(1, 20)).toISOString(),
  }
})
on('GET', '/insight/engagement/signals', ({ query }) => {
  const rows = signals.filter((s) => (!query.dept || s.deptId === query.dept) && (!query.signal || s.code === query.signal)
    && (!query.status || s.status === query.status))
  const counts: Record<string, number> = {}
  for (const s of signals) if (s.status !== 'resolved') counts[s.code] = (counts[s.code] ?? 0) + 1
  const page = Number(query.page || 1)
  const size = Number(query.pageSize || 50)
  return { list: rows.slice((page - 1) * size, page * size), total: rows.length, counts }
})
on('PUT', '/insight/engagement/signals/:id', ({ params, body }) => {
  const s = signals.find((x) => x.id === decodeURIComponent(params.id))
  if (!s) throw new MockError(404, '信号不存在')
  if (!['open', 'following', 'resolved'].includes(body?.status)) throw new MockError(400, '状态只能是 open / following / resolved')
  s.status = body.status
  if (body.note != null) s.note = String(body.note)
  return { id: s.id, status: s.status, note: s.note, firstAt: s.firstAt }
})

on('GET', '/insight/onboarding', () => {
  const points = Array.from({ length: 13 }, (_, i) => (i + 1) * 7)
  const curve = (speed: number) => points.map((n) => Math.min(1, Math.round((1 - Math.exp(-n / speed)) * 100) / 100))
  return {
    points, core: ['人事考勤', '财务报销', '业务知识', 'IT 支持', '办公写作'], newbies: 9,
    band: { p25: curve(60), p75: curve(25) },
    users: employees.slice(0, 3).map((e, i) => ({ userId: e.id, name: e.name, curve: curve([20, 40, 90][i]) })),
  }
})

on('GET', '/insight/depts/compare', () => ({
  range: range(), minGroup: settings.minGroup,
  list: DEPTS.map((d): DeptCompareRow => {
    const members = employees.filter((e) => topDeptOf(e.deptId)?.id === d.id).length
    const hidden = members < settings.minGroup
    const r = { activeRate: rng.float(0.3, 0.9), effectiveRate: rng.float(0.5, 0.85), kbCoverage: rng.float(0.7, 0.95), satisfaction: rng.float(0.8, 0.98) }
    const crossOut = rng.int(0, 160)
    return {
      deptId: d.id, name: d.name, members, hidden,
      activeRate: hidden ? null : r.activeRate, effectiveRate: hidden ? null : r.effectiveRate, kbCoverage: hidden ? null : r.kbCoverage,
      satisfaction: hidden ? null : r.satisfaction, crossOut: hidden ? null : crossOut, bizQuestions: hidden ? null : rng.int(40, 600),
      radar: hidden ? null : { activeRate: Math.round(r.activeRate * 100), effectiveRate: Math.round(r.effectiveRate * 100), crossOut: Math.round((crossOut / 160) * 100), kbCoverage: Math.round(r.kbCoverage * 100), satisfaction: Math.round(r.satisfaction * 100) },
    }
  }),
}))

on('GET', '/insight/settings', () => structuredClone(settings))
on('PUT', '/insight/settings', ({ body }) => {
  if (body?.weights) {
    const sum = Object.values(body.weights as Record<string, number>).reduce((s, w) => s + Number(w), 0)
    if (Math.abs(sum - 1) > 0.01) throw new MockError(400, '权重不能为负，且合计必须等于 1')
  }
  if (body?.minGroup != null && !(body.minGroup >= 1 && body.minGroup <= 50)) throw new MockError(400, 'minGroup 取值范围 1 ~ 50')
  settings = { ...settings, ...body, weights: { ...settings.weights, ...(body?.weights ?? {}) }, report: { ...settings.report, ...(body?.report ?? {}) } }
  return structuredClone(settings)
})
on('POST', '/insight/export', ({ body }) => {
  if (!['signals', 'engagement', 'gaps', 'depts'].includes(body?.kind)) throw new MockError(400, '导出类型只能是 signals / engagement / gaps / depts')
  return { filename: `insight-${body.kind}-${ymd(new Date()).replace(/-/g, '')}.csv`, content: '﻿name,deptName\n演示,研发中心\n' }
})
on('POST', '/insight/rebuild', ({ body }) => ({ days: Number(body?.days || 1), questions: 0 }))
