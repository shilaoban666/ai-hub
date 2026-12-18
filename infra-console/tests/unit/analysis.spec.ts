import { describe, expect, it } from 'vitest'
import { TOPICS, topicOf, userRows } from '@/mock/handlers/analysis'
import { sessions } from '@/mock/data/chat'
import { match } from '@/mock/router'

const now = new Date()
const range = { start: new Date(now.getTime() - 30 * 86400_000).toISOString(), end: now.toISOString() }

describe('mock · 员工分析', () => {
  it('每个会话都归入 7 类话题之一', () => {
    expect(TOPICS).toHaveLength(7)
    expect(sessions.every((s) => TOPICS.includes(topicOf(s)))).toBe(true)
  })
  it('明细：默认只含区间内使用过的员工，按提问数倒序，部门为完整路径', () => {
    const rows = userRows(range)
    expect(rows.length).toBeGreaterThan(0)
    expect(rows.every((r) => r.sessions > 0)).toBe(true)
    expect(rows[0].questions >= rows[rows.length - 1].questions).toBe(true)
    expect(rows.some((r) => r.deptName.includes(' / '))).toBe(true)
  })
  it('明细：未使用 + 已使用 = 全部员工', () => {
    const active = userRows({ ...range, status: 'active' }).length
    const inactive = userRows({ ...range, status: 'inactive' }).length
    const all = userRows({ ...range, status: 'all' }).length
    expect(active + inactive).toBe(all)
  })
  it('明细：关键词匹配姓名 / 工号，职位筛选', () => {
    const first = userRows(range)[0]
    expect(userRows({ ...range, keyword: first.jobNo }).map((r) => r.userId)).toContain(first.userId)
    const byTitle = userRows({ ...range, title: first.title })
    expect(byTitle.every((r) => r.title === first.title || (r.title ?? '').includes(first.title ?? ''))).toBe(true)
  })
  it('画像：话题雷达 7 轴合计 100%，提问足够时有 6 轴行为雷达', async () => {
    const top = userRows(range)[0]
    const m = match('GET', `/analysis/user/profile/${top.userId}`)!
    const profile: any = await m.route.handler({ params: m.params, query: range, body: null, headers: {}, userId: 'admin' })
    const sum = profile.radar.topics.reduce((a: number, x: any) => a + x.user, 0)
    expect(profile.radar.topics).toHaveLength(7)
    expect(Math.abs(sum - 1)).toBeLessThan(0.01)
    expect(profile.hours).toHaveLength(24)
    if (profile.questions >= 5) expect(profile.radar.behavior).toHaveLength(6)
    else expect(profile.radar.insufficient).toBe(true)
  })
})
