import type { ChatQuery, ChatSession } from '@/types/models'
import { buildLongSession, buildSessionDetail, sessionMap, sessions } from '../data/chat'
import { deptWithChildren } from '../data/org'
import { MockError, on, paginate, toArray } from '../router'

export const auditLogs: Array<{ at: string; account: string; action: string; target: string }> = []

const textCache = new Map<string, string>()
function fullText(s: ChatSession) {
  let t = textCache.get(s.id)
  if (t == null) {
    t = buildSessionDetail(s).messages.map((m) => m.content).join('\n').toLowerCase()
    textCache.set(s.id, t)
  }
  return t
}

export function filterSessions(q: ChatQuery & Record<string, any>): ChatSession[] {
  const start = q.start ? new Date(q.start).getTime() : -Infinity
  const end = q.end ? new Date(q.end).getTime() : Infinity
  const deptIds = toArray(q.deptIds)
  const depts = deptIds.length ? deptWithChildren(deptIds) : null
  const users = toArray(q.userIds)
  const ratings = toArray(q.ratings)
  const sources = toArray(q.sources)
  const words = String(q.keyword || '')
    .split(/\s+/)
    .map((w) => w.trim().toLowerCase())
    .filter(Boolean)
  return sessions.filter((s) => {
    const t = new Date(s.startedAt).getTime()
    if (t < start || t > end) return false
    if (depts && !depts.has(s.deptId)) return false
    if (users.length && !users.includes(s.userId)) return false
    if (q.hit === 'hit' && s.hitCount === 0) return false
    if (q.hit === 'miss' && s.hitCount > 0) return false
    if (ratings.length && !ratings.includes(s.rating)) return false
    if (sources.length && !sources.includes(s.source)) return false
    if (words.length) {
      // 问题与回答正文都参与匹配；多个词为“且”
      const text = fullText(s)
      if (!words.every((w) => text.includes(w))) return false
    }
    return true
  })
}

on('GET', '/chat/sessions', ({ query }) => {
  let list = filterSessions(query)
  if (query.sortField) {
    const f = query.sortField as keyof ChatSession
    const dir = query.sortOrder === 'ascend' ? 1 : -1
    list = [...list].sort((a, b) => ((a[f] as any) > (b[f] as any) ? dir : -dir))
  }
  return paginate(list, query.page, query.pageSize)
})
on('GET', '/chat/stats', ({ query }) => {
  const list = filterSessions(query)
  const questions = list.reduce((s, x) => s + Math.ceil(x.messageCount / 2), 0)
  const kb = list.reduce((s, x) => s + (x.kbCount ?? Math.ceil(x.messageCount / 2)), 0)
  const hits = list.reduce((s, x) => s + x.hitCount, 0)
  const up = list.filter((s) => s.rating === 'up').length
  const down = list.filter((s) => s.rating === 'down').length
  return {
    sessions: list.length,
    questions,
    kbQuestions: kb,
    hits,
    hitRate: kb ? hits / kb : 0,
    up,
    down,
    satisfaction: up + down ? up / (up + down) : 0,
    tokens: list.reduce((s, x) => s + x.totalTokens, 0),
    users: new Set(list.map((s) => s.userId)).size,
  }
})
on('GET', '/chat/sessions/:id', ({ params }) => {
  if (params.id === 's_long') return buildLongSession()
  const s = sessionMap.get(params.id)
  if (!s) throw new MockError(404, '会话不存在')
  return buildSessionDetail(s)
})
on('POST', '/chat/export', ({ body }) => {
  const rows = filterSessions(body || {}).slice(0, 5000)
  return { rows, total: rows.length }
})
on('POST', '/audit/log', ({ body, userId }) => {
  auditLogs.unshift({ at: new Date().toISOString(), account: userId || '', action: body?.action, target: body?.target })
  return { ok: true }
})
