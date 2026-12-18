import type { ChatSession, HeatmapData, HotWord, RadarAxis, TopQuestion, UserStatRow } from '@/types/models'
import { CATEGORIES, QA_POOL, sessions } from '../data/chat'
import { deptWithChildren, employeeMap, employees, topDeptOf, topDepts } from '../data/org'
import { MockError, on, paginate, toArray } from '../router'
import { ymd } from '../random'

function range(q: any) {
  const start = new Date(q.start).getTime()
  const end = new Date(q.end).getTime()
  return { start, end, span: end - start }
}
function scoped(q: any, shift = 0): ChatSession[] {
  const { start, end } = range(q)
  const ids = toArray(q.deptIds)
  const depts = ids.length ? deptWithChildren(ids) : null
  return sessions.filter((s) => {
    const t = new Date(s.startedAt).getTime()
    return t >= start - shift && t <= end - shift && (!depts || depts.has(s.deptId))
  })
}
function scopedEmployees(q: any) {
  const ids = toArray(q.deptIds)
  const depts = ids.length ? deptWithChildren(ids) : null
  return employees.filter((e) => !depts || depts.has(e.deptId))
}
const ratio = (a: number, b: number) => (b ? a / b : 0)
const mom = (cur: number, prev: number) => (prev ? (cur - prev) / prev : 0)
function satisfaction(list: ChatSession[]) {
  const up = list.filter((s) => s.rating === 'up').length
  const down = list.filter((s) => s.rating === 'down').length
  return ratio(up, up + down)
}
function questions(list: ChatSession[]) {
  return list.reduce((s, x) => s + x.messageCount / 2, 0)
}
function dateList(q: any) {
  const out: string[] = []
  const d = new Date(q.start)
  d.setHours(0, 0, 0, 0)
  const end = new Date(q.end)
  while (d <= end) {
    out.push(ymd(d))
    d.setDate(d.getDate() + 1)
  }
  return out
}
function checkRange(q: any) {
  if (!q.start || !q.end) throw new MockError(400, '缺少时间范围')
}

// ================== 部门分析 ==================
on('GET', '/analysis/dept/overview', ({ query }) => {
  checkRange(query)
  const { span } = range(query)
  const cur = scoped(query)
  const prev = scoped(query, span)
  const activeDepts = (l: ChatSession[]) => new Set(l.map((s) => topDeptOf(s.deptId).id)).size
  const activeUsers = (l: ChatSession[]) => new Set(l.map((s) => s.userId)).size
  const qpu = (l: ChatSession[]) => ratio(questions(l), activeUsers(l))
  const hit = (l: ChatSession[]) => ratio(l.filter((s) => s.hitCount > 0).length, l.length)
  return {
    activeDepts: { value: activeDepts(cur), mom: mom(activeDepts(cur), activeDepts(prev)) },
    sessions: { value: cur.length, mom: mom(cur.length, prev.length) },
    questionsPerUser: { value: +qpu(cur).toFixed(1), mom: mom(qpu(cur), qpu(prev)) },
    hitRate: { value: hit(cur), mom: mom(hit(cur), hit(prev)) },
    satisfaction: { value: satisfaction(cur), mom: mom(satisfaction(cur), satisfaction(prev)) },
  }
})

on('GET', '/analysis/dept/trend', ({ query }) => {
  checkRange(query)
  const dates = dateList(query)
  const list = scoped(query)
  const series = topDepts.map((d) => {
    const counts = new Map<string, number>()
    list.filter((s) => topDeptOf(s.deptId).id === d.id).forEach((s) => {
      const k = ymd(new Date(s.startedAt))
      counts.set(k, (counts.get(k) ?? 0) + 1)
    })
    return { id: d.id, name: d.name, data: dates.map((x) => counts.get(x) ?? 0) }
  }).filter((s) => s.data.some(Boolean))
  return { dates, series }
})

on('GET', '/analysis/dept/ranking', ({ query }) => {
  checkRange(query)
  const list = scoped(query)
  const m = new Map<string, number>()
  list.forEach((s) => {
    const id = topDeptOf(s.deptId).id
    m.set(id, (m.get(id) ?? 0) + 1)
  })
  return topDepts
    .map((d) => ({ id: d.id, name: d.name, value: m.get(d.id) ?? 0 }))
    .filter((x) => x.value > 0)
    .sort((a, b) => b.value - a.value)
})

on('GET', '/analysis/dept/heatmap', ({ query }): HeatmapData => {
  checkRange(query)
  const list = scoped(query)
  const ys = topDepts.filter((d) => list.some((s) => topDeptOf(s.deptId).id === d.id))
  const data: Array<[number, number, number]> = []
  ys.forEach((d, yi) => {
    CATEGORIES.forEach((c, xi) => {
      data.push([xi, yi, list.filter((s) => s.category === c && topDeptOf(s.deptId).id === d.id).length])
    })
  })
  return { x: CATEGORIES, y: ys.map((d) => d.name), data }
})

function topQuestions(list: ChatSession[], onlyMiss = false): TopQuestion[] {
  const m = new Map<string, number>()
  list.forEach((s) => m.set(s.firstQuestion, (m.get(s.firstQuestion) ?? 0) + 1))
  return [...m.entries()]
    .map(([question, count]) => ({ question, count, hit: QA_POOL.find((x) => x.q === question)?.hit ?? false }))
    .filter((x) => !onlyMiss || !x.hit)
    .sort((a, b) => b.count - a.count)
    .slice(0, 10)
}
on('GET', '/analysis/dept/top-questions', ({ query }) => topQuestions(scoped(query)))
on('GET', '/analysis/dept/unanswered', ({ query }) => topQuestions(scoped(query), true))

const DICT = ['年假', '病假', '加班', '调休', '公积金', '离职', '报销', '差旅', '发票', '备用金', 'VPN', '密码', '打印机', '电脑', '会议室', '门禁卡', '快递', '停车位', '合同', '用印', '采购', '客户资料', '保密协议', '钓鱼邮件', '年会', '试用期', '审批', '提成']
on('GET', '/analysis/dept/hot-words', ({ query }): HotWord[] => {
  const list = scoped(query)
  const m = new Map<string, number>()
  for (const s of list) for (const w of DICT) if (s.firstQuestion.includes(w)) m.set(w, (m.get(w) ?? 0) + 1)
  return [...m.entries()].map(([word, weight]) => ({ word, weight })).sort((a, b) => b.weight - a.weight).slice(0, 24)
})

on('GET', '/analysis/dept/table', ({ query }) => {
  checkRange(query)
  const list = scoped(query)
  const ids = toArray(query.deptIds)
  const tops = ids.length ? topDepts.filter((d) => ids.some((i) => deptWithChildren([d.id]).has(i) || deptWithChildren([i]).has(d.id))) : topDepts
  return tops.map((d) => {
    const set = deptWithChildren([d.id])
    const own = list.filter((s) => set.has(s.deptId))
    const members = employees.filter((e) => set.has(e.deptId)).length
    return {
      deptId: d.id,
      deptName: d.name,
      members,
      activeMembers: new Set(own.map((s) => s.userId)).size,
      sessions: own.length,
      hitRate: ratio(own.filter((s) => s.hitCount > 0).length, own.length),
      satisfaction: satisfaction(own),
      tokens: own.reduce((s, x) => s + x.totalTokens, 0),
    }
  })
})

// ================== 员工分析 ==================
/** 话题标签（与后端 service/topics.py 的 7 类一致） */
export const TOPICS = ['人事考勤', '财务报销', '行政后勤', 'IT 支持', '业务知识', '办公写作', '闲聊其他']
const CATEGORY_TOPIC: Record<string, string> = {
  人事制度: '人事考勤', 财务报销: '财务报销', 行政后勤: '行政后勤', 'IT 支持': 'IT 支持', 业务流程: '业务知识', 安全合规: '业务知识',
}
function hash(s: string) {
  let h = 0
  for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) | 0
  return Math.abs(h)
}
export function topicOf(s: ChatSession) {
  if (s.hitCount === 0) {
    const r = hash(s.id) % 4
    if (r === 0) return '办公写作'
    if (r === 1) return '闲聊其他'
  }
  return CATEGORY_TOPIC[s.category] ?? '业务知识'
}
function topicCounts(list: ChatSession[]) {
  const m = new Map<string, number>(TOPICS.map((t) => [t, 0] as [string, number]))
  list.forEach((s) => m.set(topicOf(s), m.get(topicOf(s))! + Math.max(1, s.messageCount / 2)))
  return m
}
function deptPath(deptId: string, leaf: string) {
  const top = topDeptOf(deptId)
  return top && top.id !== deptId ? `${top.name} / ${leaf}` : leaf
}
const kbOf = (s: ChatSession) => s.kbCount ?? s.messageCount / 2
const kbRatio = (l: ChatSession[]) => ratio(l.reduce((a, s) => a + kbOf(s), 0), questions(l))
/** 命中率：命中的回答 / 调用知识库的回答（与后端口径一致） */
const hitRate = (l: ChatSession[]) => ratio(l.reduce((a, s) => a + s.hitCount, 0), l.reduce((a, s) => a + kbOf(s), 0))

on('GET', '/analysis/user/overview', ({ query }) => {
  checkRange(query)
  const { start, span } = range(query)
  const cur = scoped(query)
  const prev = scoped(query, span)
  const total = scopedEmployees(query).length
  const active = (l: ChatSession[]) => new Set(l.map((s) => s.userId)).size
  const spu = (l: ChatSession[]) => ratio(l.length, active(l))
  const qpu = (l: ChatSession[]) => ratio(questions(l), active(l))
  const before = new Set(sessions.filter((s) => new Date(s.startedAt).getTime() < start).map((s) => s.userId))
  const newUsers = new Set(cur.filter((s) => !before.has(s.userId)).map((s) => s.userId)).size
  const beforePrev = new Set(sessions.filter((s) => new Date(s.startedAt).getTime() < start - span).map((s) => s.userId))
  const newPrev = new Set(prev.filter((s) => !beforePrev.has(s.userId)).map((s) => s.userId)).size
  const stat = (f: (l: ChatSession[]) => number, digits?: number) => ({
    value: digits != null ? +f(cur).toFixed(digits) : f(cur),
    mom: mom(f(cur), f(prev)),
  })
  return {
    activeUsers: stat(active),
    penetration: { value: ratio(active(cur), total), mom: mom(active(cur), active(prev)) },
    sessionsPerUser: stat(spu, 1),
    newUsers: { value: newUsers, mom: mom(newUsers, newPrev) },
    satisfaction: stat(satisfaction),
    hitRate: stat(hitRate),
    questions: stat((l) => Math.round(questions(l))),
    questionsPerUser: stat(qpu, 1),
    kbRatio: stat(kbRatio),
  }
})
on('GET', '/analysis/user/trend', ({ query }) => {
  checkRange(query)
  const dates = dateList(query)
  const list = scoped(query)
  const users = new Map<string, Set<string>>()
  const qs = new Map<string, number>()
  list.forEach((s) => {
    const k = ymd(new Date(s.startedAt))
    if (!users.has(k)) users.set(k, new Set())
    users.get(k)!.add(s.userId)
    qs.set(k, (qs.get(k) ?? 0) + s.messageCount / 2)
  })
  return {
    dates,
    series: [
      { id: 'active', name: 'active', data: dates.map((d) => users.get(d)?.size ?? 0) },
      { id: 'questions', name: 'questions', data: dates.map((d) => Math.round(qs.get(d) ?? 0)) },
    ],
  }
})
on('GET', '/analysis/user/topics', ({ query }) => {
  checkRange(query)
  const m = topicCounts(scoped(query))
  const total = [...m.values()].reduce((a, b) => a + b, 0)
  return TOPICS.map((name) => ({ name, value: Math.round(m.get(name)!), ratio: ratio(m.get(name)!, total) }))
})
on('GET', '/analysis/user/top', ({ query }) => {
  checkRange(query)
  const m = new Map<string, ChatSession[]>()
  scoped(query).forEach((s) => {
    if (!m.has(s.userId)) m.set(s.userId, [])
    m.get(s.userId)!.push(s)
  })
  return [...m.entries()]
    .map(([userId, ss]) => {
      const e = employeeMap.get(userId)!
      return { userId, userName: e.name, deptName: deptPath(e.deptId, e.deptName), questions: Math.round(questions(ss)), sessions: ss.length }
    })
    .sort((a, b) => b.questions - a.questions || a.userId.localeCompare(b.userId))
    .slice(0, Number(query.limit) || 10)
})
on('GET', '/analysis/user/heatmap', ({ query }): HeatmapData => {
  checkRange(query)
  const list = scoped(query)
  const grid = new Map<string, number>()
  list.forEach((s) => {
    const d = new Date(s.startedAt)
    const wd = (d.getDay() + 6) % 7 // 周一 = 0
    const k = `${d.getHours()}-${wd}`
    grid.set(k, (grid.get(k) ?? 0) + 1)
  })
  const data: Array<[number, number, number]> = []
  for (let h = 0; h < 24; h++) for (let w = 0; w < 7; w++) data.push([h, w, grid.get(`${h}-${w}`) ?? 0])
  return { x: Array.from({ length: 24 }, (_, i) => String(i)), y: ['1', '2', '3', '4', '5', '6', '7'], data }
})
on('GET', '/analysis/user/distribution', ({ query }) => {
  checkRange(query)
  const list = scoped(query)
  const m = new Map<string, number>()
  list.forEach((s) => m.set(s.userId, (m.get(s.userId) ?? 0) + 1))
  const buckets = ['1', '2-5', '6-10', '11-20', '21+']
  const counts = [0, 0, 0, 0, 0]
  m.forEach((n) => {
    const i = n <= 1 ? 0 : n <= 5 ? 1 : n <= 10 ? 2 : n <= 20 ? 3 : 4
    counts[i]++
  })
  return { buckets, counts }
})
/** 员工明细：status=active 只看区间内用过的员工；inactive 看没用过的；all 看范围内全部员工 */
export function userRows(query: any): UserStatRow[] {
  const list = scoped(query)
  const m = new Map<string, ChatSession[]>()
  list.forEach((s) => {
    if (!m.has(s.userId)) m.set(s.userId, [])
    m.get(s.userId)!.push(s)
  })
  const status = String(query.status || 'active')
  const base = status === 'active' ? [...m.keys()].map((id) => employeeMap.get(id)!) : scopedEmployees(query).filter((e) => status === 'all' || !m.has(e.id))
  const kw = String(query.keyword || '').trim().toLowerCase()
  const title = String(query.title || '').trim()
  let rows: UserStatRow[] = base.map((e) => {
    const ss = m.get(e.id) ?? []
    return {
      userId: e.id,
      userName: e.name,
      avatarColor: e.avatarColor,
      jobNo: e.jobNo,
      title: e.title,
      email: `${e.pinyin || e.id}@example.com`,
      deptId: e.deptId,
      deptName: deptPath(e.deptId, e.deptName),
      sessions: ss.length,
      questions: Math.round(questions(ss)),
      lastActiveAt: ss.reduce<string | null>((a, s) => (!a || s.startedAt > a ? s.startedAt : a), null),
      firstSeenAt: sessions.filter((s) => s.userId === e.id).reduce<string | null>((a, s) => (!a || s.startedAt < a ? s.startedAt : a), null),
      satisfaction: satisfaction(ss),
      tokens: ss.reduce((a, s) => a + s.totalTokens, 0),
      hitRate: hitRate(ss),
    }
  })
  if (kw) rows = rows.filter((r) => [r.userName, r.deptName, r.jobNo, r.userId].some((v) => String(v ?? '').toLowerCase().includes(kw)))
  if (title) rows = rows.filter((r) => (r.title ?? '').includes(title))
  const f = (query.sortField as keyof UserStatRow) || 'questions'
  const dir = query.sortOrder === 'ascend' ? 1 : -1
  rows.sort((a, b) => {
    const x = a[f] ?? ''
    const y = b[f] ?? ''
    return x > y ? dir : x < y ? -dir : a.userId.localeCompare(b.userId)
  })
  return rows
}
on('GET', '/analysis/user/table', ({ query }) => {
  checkRange(query)
  return paginate(userRows(query), query.page, query.pageSize)
})
on('POST', '/analysis/user/export', ({ query, body }) => {
  checkRange(query)
  const rows = userRows({ ...query, ...(body || {}) })
  return { rows: rows.slice(0, 5000), total: rows.length }
})

const BEHAVIOR = ['活跃度', '持续性', '对话深度', '知识库依赖', '命中率', '满意度']
function behaviorOf(ss: ChatSession[]): number[] {
  const q = questions(ss)
  const days = new Set(ss.map((s) => s.startedAt.slice(0, 10))).size
  return [q, days, ratio(q, ss.length), kbRatio(ss), hitRate(ss), satisfaction(ss)]
}
function percentile(all: number[], v: number) {
  if (!all.length) return 0
  const below = all.filter((x) => x < v).length
  const eq = all.filter((x) => x === v).length
  return Math.min(99, Math.round(((below + eq / 2) / all.length) * 100))
}
on('GET', '/analysis/user/profile/:id', ({ params, query }) => {
  const user = employeeMap.get(params.id)
  if (!user) throw new MockError(404, '员工不存在')
  const inRange = (s: ChatSession) => !query.start || (s.startedAt >= query.start && s.startedAt <= query.end)
  const scopedAll = sessions.filter(inRange)
  const own = scopedAll.filter((s) => s.userId === user.id)
  const q = Math.round(questions(own))
  // 话题偏好：本人占比 vs 同部门同事占比
  const mine = topicCounts(own)
  const dept = topicCounts(scopedAll.filter((s) => s.deptId === user.deptId))
  const sum = (m: Map<string, number>) => [...m.values()].reduce((a, b) => a + b, 0)
  const topics: RadarAxis[] = TOPICS.map((name) => ({
    name,
    user: +ratio(mine.get(name)!, sum(mine)).toFixed(4),
    baseline: +ratio(dept.get(name)!, sum(dept)).toFixed(4),
    count: Math.round(mine.get(name)!),
  }))
  // 使用习惯：在全体活跃员工中的百分位
  const byUser = new Map<string, ChatSession[]>()
  scopedAll.forEach((s) => {
    if (!byUser.has(s.userId)) byUser.set(s.userId, [])
    byUser.get(s.userId)!.push(s)
  })
  const metrics = [...byUser.values()].map(behaviorOf)
  const insufficient = q < 5
  const ownMetrics = behaviorOf(own)
  const behavior: RadarAxis[] | null = insufficient
    ? null
    : BEHAVIOR.map((name, i) => ({ name, user: percentile(metrics.map((m) => m[i]), ownMetrics[i]), baseline: 50, raw: +ownMetrics[i].toFixed(3) }))
  const diffs = topics.map((a) => [a.user - a.baseline, a.name] as const).sort((a, b) => b[0] - a[0])
  const parts: string[] = []
  if (diffs[0] && diffs[0][0] >= 0.05) parts.push(`比部门同事更关注${diffs[0][1]}（+${Math.round(diffs[0][0] * 100)}%）`)
  const last = diffs[diffs.length - 1]
  if (last && last[0] <= -0.05) parts.push(`较少问${last[1]}（${Math.round(last[0] * 100)}%）`)
  if (behavior) {
    const top = behavior.reduce((a, b) => (b.user > a.user ? b : a))
    if (top.user >= 70) parts.push(`${top.name}高于 ${top.user}% 的员工`)
  }
  const hours = Array.from({ length: 24 }, () => 0)
  own.forEach((s) => (hours[new Date(s.startedAt).getHours()] += Math.max(1, Math.round(s.messageCount / 2))))
  const cats = new Map<string, number>()
  own.forEach((s) => cats.set(topicOf(s), (cats.get(topicOf(s)) ?? 0) + 1))
  const times = own.map((s) => s.startedAt).sort()
  return {
    user: { ...user, deptPath: deptPath(user.deptId, user.deptName) },
    sessions: own.length,
    questions: q,
    tokens: own.reduce((a, s) => a + s.totalTokens, 0),
    satisfaction: satisfaction(own),
    hitRate: hitRate(own),
    frequentQuestions: topQuestions(own).slice(0, 5),
    domains: [...cats.entries()].map(([name, weight]) => ({ name, weight })).sort((a, b) => b.weight - a.weight),
    radar: {
      topics,
      behavior,
      insufficient,
      minQuestions: 5,
      insight: own.length ? (parts.length ? parts.join('，') + '。' : '话题与使用习惯与部门同事接近。') : '暂无提问记录。',
    },
    hours,
    recent: [...own].sort((a, b) => (a.startedAt < b.startedAt ? 1 : -1)).slice(0, 8),
    email: `${user.pinyin || user.id}@example.com`,
    firstSeenAt: times[0] ?? null,
    lastActiveAt: times[times.length - 1] ?? null,
    summary: own.length >= 5 ? `${user.name}主要关注${diffs[0]?.[1] ?? '业务知识'}相关问题，常在工作日使用机器人。` : '',
    tags: own.length >= 5 ? [diffs[0]?.[1] ?? '业务知识', '常用用户'] : [],
  }
})
