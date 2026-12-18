import { describe, expect, it } from 'vitest'
import { filterSessions } from '@/mock/handlers/chat'
import { sessions } from '@/mock/data/chat'
import { deptWithChildren, employees, flatDepts } from '@/mock/data/org'

describe('mock · 聊天记录筛选', () => {
  it('数据量足够且按时间倒序', () => {
    expect(sessions.length).toBeGreaterThan(1000)
    expect(sessions[0].startedAt >= sessions[1].startedAt).toBe(true)
  })
  it('部门筛选包含子部门', () => {
    // 名单可能来自通讯录快照：取「有下级部门、且子树人数最多」的部门，不写死部门编号
    const size = (id: string) => {
      const set = deptWithChildren([id])
      return employees.filter((e) => set.has(e.deptId)).length
    }
    const parent = flatDepts
      .filter((d) => d.parentId && flatDepts.some((c) => c.parentId === d.id))
      .sort((a, b) => size(b.id) - size(a.id))[0]!
    const set = deptWithChildren([parent.id])
    expect(set.has(flatDepts.find((c) => c.parentId === parent.id)!.id)).toBe(true)
    const list = filterSessions({ deptIds: [parent.id] })
    expect(list.length).toBeGreaterThan(0)
    expect(list.every((s) => set.has(s.deptId))).toBe(true)
  })
  it('多关键词为“且”关系，同时匹配问题与回答', () => {
    const list = filterSessions({ keyword: '年假 假勤' })
    expect(list.length).toBeGreaterThan(0)
    expect(filterSessions({ keyword: '年假 不存在的词xyz' })).toHaveLength(0)
  })
  it('未命中筛选', () => {
    expect(filterSessions({ hit: 'miss' }).every((s) => s.hitCount === 0)).toBe(true)
  })
})

describe('mock · 长期记忆', () => {
  it('统计与员工列表一致，删除后同步', async () => {
    await import('@/mock/handlers/memory')
    const { match } = await import('@/mock/router')
    const call = async (method: string, url: string, body?: unknown) => {
      const [path, qs] = url.split('?')
      const hit = match(method, path)!
      return hit.route.handler({ params: hit.params, query: Object.fromEntries(new URLSearchParams(qs)), body, headers: {}, userId: 'admin' }) as any
    }
    const stats = await call('GET', '/robot/memory/stats')
    const users = await call('GET', '/robot/memory/users?page=1&pageSize=100')
    expect(users.list.reduce((s: number, u: { count: number }) => s + u.count, 0)).toBe(stats.total)
    const first = users.list[0]
    const res = await call('DELETE', `/robot/memory/users/${first.userId}`)
    expect(res.deleted).toBe(first.count)
    expect((await call('GET', '/robot/memory/stats')).total).toBe(stats.total - first.count)
  })

  it('治理看板、审计、冷层恢复与后端同结构', async () => {
    await import('@/mock/handlers/memory')
    const { match } = await import('@/mock/router')
    const call = async (method: string, url: string, body?: unknown) => {
      const [path, qs] = url.split('?')
      const hit = match(method, path)!
      return hit.route.handler({ params: hit.params, query: Object.fromEntries(new URLSearchParams(qs)), body, headers: {}, userId: 'admin' }) as any
    }
    const gov = await call('GET', '/robot/memory/governance')
    expect(Object.keys(gov).sort()).toEqual(['alerts', 'cold', 'coldPurgePending', 'eval', 'history', 'lastDaily', 'limits'])
    expect(gov.cold).toMatchObject({ backend: 'oss', available: true })
    expect(gov.history.length).toBeGreaterThan(0)
    const alerts = await call('GET', '/robot/memory/audit?action=memory.alert&page=1&pageSize=10')
    expect(alerts.total).toBeGreaterThan(0)
    expect(alerts.list.every((r: { action: string }) => r.action === 'memory.alert')).toBe(true)
    expect((await call('PUT', '/robot/memory/config', { chatArchiveDays: 30 }).catch((e: Error) => e)).message).toContain('90')
    expect((await call('POST', '/robot/memory/cold/test')).ok).toBe(true)
    // 恢复：mock 里第 1 位员工有一个「工作职责」历史版本，恢复后同槽位只保留一条
    const { employees } = await import('@/mock/data/org')
    const uid = employees[0].id
    const res = await call('POST', `/robot/memory/users/${uid}/restore`, { key: `memory/${uid}/20260901-m0old-1.jsonl.gz`, id: 'm0old' })
    expect(['added', 'updated']).toContain(res.status)
    expect(res.id).toBeTruthy()
    await expect(call('POST', `/robot/memory/users/${uid}/restore`, { key: 'x', id: 'nope' })).rejects.toThrow('归档里没有')
  })

  it('记忆系统总览：三层、冷层文件、归档趋势与后端同结构且数字一致', async () => {
    await import('@/mock/handlers/memory')
    const { match } = await import('@/mock/router')
    const call = async (url: string) => {
      const [path, qs] = url.split('?')
      const hit = match('GET', path)!
      return hit.route.handler({ params: hit.params, query: Object.fromEntries(new URLSearchParams(qs)), body: undefined, headers: {}, userId: 'admin' }) as any
    }
    const tiers = await call('/robot/memory/tiers?days=7')
    expect(Object.keys(tiers).sort()).toEqual(['cold', 'days', 'flows', 'hot', 'warm'])
    const files = await call('/robot/memory/archive/files?limit=1000')
    expect(files.total).toBe(tiers.cold.objects)
    expect((await call('/robot/memory/archive/files?prefix=chat/')).list.every((f: { kind: string }) => f.kind === 'chat')).toBe(true)
    await expect(call('/robot/memory/archive/files?prefix=../etc')).rejects.toThrow('prefix')
    const stats = await call('/robot/memory/archive/stats?days=7')
    expect(stats.byDay).toHaveLength(7)
    expect(stats.byKind.memory.objects + stats.byKind.chat.objects).toBe(stats.objects)
  })
})

describe('mock · Agent / 告警性能 / 路由管理 / 检索调试与后端同结构', () => {
  const call = async (method: string, url: string, body?: unknown) => {
    await Promise.all([import('@/mock/handlers/agents'), import('@/mock/handlers/ops'), import('@/mock/handlers/routing'), import('@/mock/handlers/vector')])
    const { match } = await import('@/mock/router')
    const [path, qs] = url.split('?')
    const hit = match(method, path)!
    return hit.route.handler({ params: hit.params, query: Object.fromEntries(new URLSearchParams(qs)), body, headers: {}, userId: 'admin' }) as any
  }

  it('Agent 卡片墙：默认 Agent 由概览拼出', async () => {
    const [agent] = await call('GET', '/agents')
    expect(agent).toMatchObject({ id: 'kb-assistant', channels: ['dingtalk'] })
    expect(agent).toHaveProperty('currentModel')
    expect(agent).not.toHaveProperty('dingtalkStream')
  })

  it('告警：触发中排最前，确认后计数变化', async () => {
    const health = await call('GET', '/ops/health')
    expect(health.map((c: { key: string }) => c.key)).toEqual(['database', 'redis', 'cold', 'dingtalk', 'llm', 'embedding', 'vector', 'kbsync'])
    const page = await call('GET', '/ops/alerts?page=1&pageSize=10')
    expect(page.list[0].status).toBe('firing')
    const firing = page.counts.firing
    await call('POST', `/ops/alerts/${page.list[0].id}/ack`)
    expect((await call('GET', '/ops/alerts?page=1&pageSize=10')).counts.firing).toBe(firing - 1)
    await expect(call('POST', '/ops/alerts/1/ack')).rejects.toThrow('告警不存在')
    const trend = await call('GET', '/ops/alerts/trend?days=7')
    expect(trend).toHaveLength(7)
    expect(Object.keys(trend[0]).sort()).toEqual(['critical', 'date', 'info', 'warning'])
    const perf = await call('GET', '/ops/performance')
    expect(Object.keys(perf).sort()).toEqual(['process', 'stages', 'trend'])
    expect(perf.trend.every((p: { total?: object }) => p.total)).toBe(true)
  })

  it('路由：节点部署内容随模型启停变化，追踪可筛选', async () => {
    const nodeOf = async () => (await call('GET', '/routing/overview')).nodes.find((n: { name: string }) => n.name === 'gpu-node-03')
    const models = await call('GET', '/routing/local-models')
    const hr = models.find((m: { name: string }) => m.name === 'hq-hr-policy-7b-lora')
    expect((await nodeOf()).modelIds).toContain(hr.id)
    const stopped = await call('PUT', `/routing/local-models/${hr.id}`, { status: 'stopped' })
    expect(stopped.replicas).toBe(0)
    expect((await nodeOf()).modelIds).not.toContain(hr.id)
    await call('PUT', `/routing/local-models/${hr.id}`, { status: 'running' })
    // 拓扑：节点上的 Pod 与本地模型一致；云流量按供应商汇总
    const ov = await call('GET', '/routing/overview')
    expect(ov.cluster.name).toBeTruthy()
    for (const n of ov.nodes) expect(n.pods.map((p: { modelId: string }) => p.modelId)).toEqual(n.modelIds)
    expect(ov.providers.length).toBeGreaterThan(0)
    // 统计与列表同一组筛选：总数一致、耗时分桶加起来等于总数
    const stats = await call('GET', '/routing/traces/stats?target=cloud')
    const cloudPage = await call('GET', '/routing/traces?target=cloud&page=1&pageSize=1')
    expect(stats.total).toBe(cloudPage.total)
    expect(stats.latency.reduce((s: number, b: { count: number }) => s + b.count, 0)).toBe(stats.total)
    expect(stats.p95Ms).toBeGreaterThanOrEqual(stats.p50Ms)
    const traces = await call('GET', '/routing/traces?target=cloud&page=1&pageSize=20')
    expect(traces.total).toBeGreaterThan(0)
    expect(traces.list.every((t: { target: string; nodeName: string | null }) => t.target === 'cloud' && t.nodeName === null)).toBe(true)
    const one = await call('GET', `/routing/traces/${traces.list[0].id}`)
    expect(one.spans[0].name).toBe('route')
  })

  it('路由：修改存到本浏览器，恢复演示数据后回到初始值', async () => {
    const [m] = await call('GET', '/routing/cloud-models')
    const before = m.weight
    await call('PUT', `/routing/cloud-models/${m.id}`, { weight: before === 7 ? 8 : 7 })
    const saved = JSON.parse(localStorage.getItem('fq-routing-demo') || '{}')
    expect(saved.cloud[m.id].weight).toBe(before === 7 ? 8 : 7)
    expect(await call('POST', '/routing/reset')).toEqual({ ok: true })
    expect(localStorage.getItem('fq-routing-demo')).toBeNull()
    expect((await call('GET', '/routing/cloud-models'))[0].weight).toBe(before)
  })

  it('检索调试：默认走同一管线（可不选 Collection，返回阶段与页码），单路模式仍要 Collection', async () => {
    const r = await call('POST', '/vector/search', { text: '年假', topK: 3 })
    expect(r.mode).toBe('pipeline')
    expect(r.stages.queries).toEqual(['年假'])
    expect(r.hits.length).toBeGreaterThan(0)
    expect(r.hits[0].page).toBeTruthy()
    await expect(call('POST', '/vector/search', { mode: 'dense', text: '年假', topK: 3 })).rejects.toThrow()
  })
})

describe('mock · 文件目录的钉盘映射（docs/25 §3）', () => {
  it('同步来源给出钉盘来源与路径，上传来源没有', async () => {
    await import('@/mock/handlers/kbsync')
    const { match } = await import('@/mock/router')
    const { documents } = await import('@/mock/data/knowledge')
    const tree = (kbId: string, path = '') => {
      const hit = match('GET', `/knowledge/bases/${kbId}/tree`)!
      return hit.route.handler({ params: hit.params, query: { path }, body: null, headers: {}, userId: 'admin' }) as any
    }
    const synced = documents.find((d) => d.source !== 'upload')!
    const root = tree(synced.kbId)
    expect(root.drive.source).toBeTruthy()
    const sub = tree(synced.kbId, '制度')
    expect(sub.drive.path.endsWith(' / 制度')).toBe(true)
    expect(sub.files.every((f: any) => f.versions.every((v: any) => v.driveUrl.includes('previewDentry')))).toBe(true)
    const kbsOnlyUpload = [...new Set(documents.map((d) => d.kbId))].filter((k) => documents.filter((d) => d.kbId === k).every((d) => d.source === 'upload'))
    if (kbsOnlyUpload.length) expect(tree(kbsOnlyUpload[0]).drive).toBeNull()
  })
})

describe('mock · 办公工具谁能查谁（docs/25 §5）', () => {
  it('默认全员可查，改一项只动一项，非法值报错', async () => {
    await import('@/mock/handlers/system')
    const { match } = await import('@/mock/router')
    const call = (method: string, body?: unknown) => {
      const hit = match(method, '/robot/capabilities')!
      return hit.route.handler({ params: hit.params, query: {}, body, headers: {}, userId: 'admin' }) as any
    }
    const caps = call('GET')
    expect(caps.office).toEqual({ phone: 'all', attendance: 'all', calendar: 'all', rooms: 'all' })
    expect(caps.tools.map((t: any) => t.name)).toContain('dingtalk_office')
    expect(call('PUT', { office: { phone: 'self' } }).office.phone).toBe('self')
    expect(call('GET').office.attendance).toBe('all')
    expect(() => call('PUT', { office: { phone: 'everyone' } })).toThrow()
    call('PUT', { office: { phone: 'all' } })
    // 联网（docs/28 T4）：默认关闭，可改每月上限
    expect(caps.tools.find((t: any) => t.name === 'web_search').enabled).toBe(false)
    expect(call('PUT', { web: { monthlyLimit: 500 } }).web.monthlyLimit).toBe(500)
    expect(() => call('PUT', { web: { monthlyLimit: -1 } })).toThrow()
  })

  it('部门别名：读写与校验（docs/28 T1）', async () => {
    await import('@/mock/handlers/org')
    const { match } = await import('@/mock/router')
    const call = (method: string, body?: unknown) => {
      const hit = match(method, '/org/dept-aliases')!
      return hit.route.handler({ params: hit.params, query: {}, body, headers: {}, userId: 'admin' }) as any
    }
    expect(call('GET').aliases).toEqual([{ alias: '视觉部', name: '视觉传达部' }])
    expect(call('PUT', { aliases: [{ alias: ' 美工部 ', name: '视觉传达部' }] }).aliases).toEqual([{ alias: '美工部', name: '视觉传达部' }])
    expect(() => call('PUT', { aliases: [{ alias: '', name: 'x' }] })).toThrow()
  })
})
