/**
 * 领导驾驶舱 / 组织与员工 / 投稿审核：mock ⇄ 后端契约（docs/17）。
 * 后端依据：`insight/service.py`（overview / flow / _gap_dto / signals / compare / kb_health / agent_stats）、
 * `admin/routes_org.py`（_profile / _family_dto）、`admin/routes_contributions.py`（_dto）。
 * 字段清单写成字面量并 `satisfies` 前端类型的 keyof：任一侧改名都会失败。
 */
import { describe, expect, it } from 'vitest'
import '@/mock'
import { match } from '@/mock/router'
import type { Contribution, DeptCompareRow, EmployeeProfile, InsightOverview, InsightSignal, JobFamily, KnowledgeGap } from '@/types/insight'

async function call(method: string, url: string, body?: unknown): Promise<any> {
  const [path, qs] = url.split('?')
  const hit = match(method, path)
  if (!hit) throw new Error(`mock 路由未注册：${method} ${path}`)
  return hit.route.handler({ params: hit.params, query: Object.fromEntries(new URLSearchParams(qs)), body, headers: {}, userId: 'admin' })
}
const keys = (o: object) => Object.keys(o).sort()
const same = (o: object, expected: readonly string[]) => expect(keys(o)).toEqual([...expected].sort())

describe('mock · 领导驾驶舱与后端同结构', () => {
  it('overview：kpi 九项、趋势 12 周、要点', async () => {
    const ov = (await call('GET', '/insight/overview')) as InsightOverview
    same(ov, ['range', 'headcount', 'kpi', 'savedMinutes', 'trend', 'highlights'] satisfies readonly (keyof InsightOverview)[])
    same(ov.kpi, ['effectiveRate', 'kbCoverage', 'satisfaction', 'crossDeptRate', 'coverage', 'weeklyActive', 'perCapitaWeekly', 'savedHours', 'bizQuestions'])
    expect(ov.trend).toHaveLength(12)
    same(ov.trend[0], ['week', 'effectiveRate', 'crossDeptRate', 'weeklyActive', 'biz'])
  })

  it('flow：矩阵与行列对齐，sankey 节点覆盖所有连线', async () => {
    const m = await call('GET', '/insight/flow/matrix')
    same(m, ['range', 'minGroup', 'rows', 'cols', 'matrix', 'output'])
    expect(m.matrix).toHaveLength(m.rows.length)
    for (const row of m.matrix) expect(row).toHaveLength(m.cols.length)
    same(m.output[0], ['deptId', 'name', 'cites', 'docs', 'index'])
    const s = await call('GET', '/insight/flow/sankey')
    const names = new Set(s.nodes.map((n: { name: string }) => n.name))
    for (const l of s.links) expect(names.has(l.source) && names.has(l.target)).toBe(true)
  })

  it('gaps：字段与 _gap_dto 一致；标记已补充 → 回测验证', async () => {
    const page = await call('GET', '/insight/gaps?status=open')
    same(page, ['list', 'total', 'page', 'pageSize', 'counts', 'closeHoursP50'])
    const gap = page.list[0] as KnowledgeGap
    same(gap, ['id', 'title', 'size', 'users', 'unresolved', 'depts', 'status', 'ownerDeptId', 'ownerDeptName', 'firstAt', 'lastAt',
      'gapAt', 'resolvedAt', 'closeHours'] satisfies readonly (keyof KnowledgeGap)[])
    expect((await call('PUT', `/insight/gaps/${gap.id}`, { status: 'filled' })).status).toBe('verified')
    await expect(call('PUT', `/insight/gaps/${gap.id}`, { status: 'nope' })).rejects.toThrow('状态只能改为')
  })

  it('signals：字段与后端一致，状态可改、非法状态报错', async () => {
    const page = await call('GET', '/insight/engagement/signals')
    same(page, ['list', 'total', 'counts'])
    const s = page.list[0] as InsightSignal
    same(s, ['id', 'userId', 'name', 'deptId', 'deptName', 'jobFamily', 'tenureDays', 'code', 'evidence', 'advice', 'knowledgeGap',
      'note', 'status', 'firstAt'] satisfies readonly (keyof InsightSignal)[])
    expect((await call('PUT', `/insight/engagement/signals/${encodeURIComponent(s.id)}`, { status: 'following', note: '已沟通' })).status).toBe('following')
    await expect(call('PUT', `/insight/engagement/signals/${encodeURIComponent(s.id)}`, { status: 'x' })).rejects.toThrow('状态只能是')
  })

  it('部门对比：人数不足的部门不给指标；散点、上手曲线、知识库健康结构', async () => {
    const cmp = await call('GET', '/insight/depts/compare')
    const row = cmp.list[0] as DeptCompareRow
    same(row, ['deptId', 'name', 'members', 'hidden', 'activeRate', 'effectiveRate', 'kbCoverage', 'satisfaction', 'crossOut',
      'bizQuestions', 'radar'] satisfies readonly (keyof DeptCompareRow)[])
    for (const r of cmp.list as DeptCompareRow[]) if (r.hidden) expect(r.effectiveRate).toBeNull()
    const point = (await call('GET', '/insight/engagement/scatter')).points[0]
    same(point, ['userId', 'name', 'deptId', 'deptName', 'jobFamily', 'bizQuestions', 'activity', 'quality', 'index', 'group'])
    const ob = await call('GET', '/insight/onboarding')
    expect(ob.band.p25).toHaveLength(ob.points.length)
    same(await call('GET', '/insight/kb-health'), ['range', 'kbCoverage', 'docs', 'coldDocs', 'coldRate', 'bases', 'topDocs', 'syncFailures', 'updateLatencyHours'])
  })

  it('口径设置：权重合计必须为 1', async () => {
    await expect(call('PUT', '/insight/settings', { weights: { activeDays: 0.9 } })).rejects.toThrow('合计必须等于 1')
    expect((await call('PUT', '/insight/settings', { savedMinutes: 10 })).savedMinutes).toBe(10)
  })

  it('Agent 卡片带 stats 四项', async () => {
    const [agent] = await call('GET', '/agents')
    same(agent.stats, ['servedUsers', 'questions7d', 'questions7dPrev', 'effectiveRate'])
  })
})

describe('mock · 组织与员工、投稿审核与后端同结构', () => {
  it('员工档案字段与 _profile 一致；改岗位族与豁免', async () => {
    const res = await call('GET', '/org/employees?pageSize=5')
    const p = res.list[0] as EmployeeProfile
    same(p, ['id', 'name', 'pinyin', 'jobNo', 'deptId', 'deptName', 'avatarColor', 'title', 'email', 'deptPath', 'topDeptId', 'topDeptName',
      'jobFamilyId', 'jobFamily', 'jobFamilyManual', 'hiredAt', 'lastActiveAt', 'firstSeenAt', 'questionCount', 'analyticsExcluded',
      'active', 'isBoss', 'syncedAt'] satisfies readonly (keyof EmployeeProfile)[])
    const fam = (await call('GET', '/org/job-families')).list[0] as JobFamily
    same(fam, ['id', 'name', 'keywords', 'coreTopics', 'members'] satisfies readonly (keyof JobFamily)[])
    const edited = await call('PUT', `/org/employees/${p.id}`, { jobFamilyId: fam.id, analyticsExcluded: true })
    expect(edited.jobFamilyManual && edited.analyticsExcluded).toBe(true)
    await expect(call('PUT', `/org/employees/${p.id}`, { jobFamilyId: 'nope' })).rejects.toThrow('岗位族不存在')
    const detail = await call('GET', `/org/employees/${p.id}`)
    expect(detail.usage).toBeNull()   // 豁免后不给使用概况
  })

  it('投稿：字段与 _dto 一致；驳回必须填原因', async () => {
    const res = await call('GET', '/knowledge/contributions')
    same(res, ['list', 'total', 'page', 'pageSize', 'pending'])
    const c = res.list[0] as Contribution
    same(c, ['id', 'name', 'size', 'note', 'folder', 'userId', 'userName', 'deptName', 'kbId', 'kbName', 'status', 'reviewer', 'reason',
      'versionId', 'sensitive', 'available', 'createdAt', 'reviewedAt'] satisfies readonly (keyof Contribution)[])
    await expect(call('POST', `/knowledge/contributions/${c.id}/reject`, {})).rejects.toThrow('驳回原因')
    expect((await call('GET', `/knowledge/contributions/${c.id}/preview`)).text).toContain(c.name)
  })
})
