import type { ApiKey, DebugReply, Provider } from '@/types/models'
import { sessions, QA_POOL } from '../data/chat'
import { topDeptOf } from '../data/org'
import {
  apiKeys,
  modelConfig,
  models,
  preference,
  providers,
  publicKey,
  quota,
  refreshModelCounts,
  robotState,
} from '../data/robot'
import { createRng, daysAgo, hashString, startOfToday, uid, ymd } from '../random'
import { MockError, on, sleep } from '../router'
import { verifyReauth } from './auth'

const TOKEN_SCALE = 1 // 会话中已是真实量级

function tokensBetween(from: Date, to: Date) {
  return sessions
    .filter((s) => {
      const t = new Date(s.startedAt).getTime()
      return t >= from.getTime() && t < to.getTime()
    })
    .reduce((sum, s) => sum + s.totalTokens * TOKEN_SCALE, 0)
}

on('GET', '/robot/overview', () => {
  const today = startOfToday()
  const todaySessions = sessions.filter((s) => new Date(s.startedAt) >= today)
  const m = models.find((x) => x.id === modelConfig.modelId)
  return {
    name: robotState.name,
    avatar: '',
    online: robotState.online,
    currentModel: m?.name ?? '-',
    currentProvider: providers.find((p) => p.id === m?.providerId)?.name ?? '-',
    todaySessions: todaySessions.length,
    todayTokens: todaySessions.reduce((s, x) => s + x.totalTokens, 0),
    todayHitRate: todaySessions.length ? todaySessions.filter((s) => s.hitCount > 0).length / todaySessions.length : 0,
    todayKbQuestions: todaySessions.length,
    hitRate7d: sessions.length ? sessions.filter((s) => s.hitCount > 0).length / sessions.length : 0,
    kbQuestions7d: sessions.length,
  }
})
on('PUT', '/robot/status', ({ body }) => {
  robotState.online = !!body?.online
  return { online: robotState.online }
})

// ---- 供应商 ----
on('GET', '/robot/providers', () => {
  refreshModelCounts()
  return providers
})
on('POST', '/robot/providers', ({ body }) => {
  if (!body?.name || !body?.baseUrl) throw new MockError(400, '参数错误')
  const p: Provider = {
    id: uid('p'),
    name: body.name,
    type: body.type || 'openai_compatible',
    baseUrl: body.baseUrl,
    apiKeyId: body.apiKeyId ?? null,
    enabled: body.enabled ?? true,
    supportedParams: body.supportedParams?.length ? body.supportedParams : ['temperature', 'topP', 'maxTokens'],
    modelCount: 0,
  }
  providers.push(p)
  if (Array.isArray(body.models)) {
    for (const name of body.models as string[]) {
      models.push({ id: `${p.id}_${name}`, name, providerId: p.id, contextLength: 32768, inputPrice: 0, outputPrice: 0, tags: [], kind: 'chat' })
    }
  }
  refreshModelCounts()
  return p
})
on('PUT', '/robot/providers/:id', ({ params, body }) => {
  const p = providers.find((x) => x.id === params.id)
  if (!p) throw new MockError(404, '供应商不存在')
  Object.assign(p, body, { id: p.id })
  if (!p.enabled) {
    const inUse = models.find((m) => m.id === modelConfig.modelId)?.providerId === p.id
    if (inUse) {
      p.enabled = true
      throw new MockError(2001, '该供应商的模型正在使用，无法停用')
    }
  }
  return p
})
on('DELETE', '/robot/providers/:id', ({ params }) => {
  const inUse = models.find((m) => m.id === modelConfig.modelId)?.providerId === params.id
  if (inUse) throw new MockError(2001, '该供应商的模型正在使用，无法删除')
  const i = providers.findIndex((x) => x.id === params.id)
  if (i >= 0) providers.splice(i, 1)
  for (let j = models.length - 1; j >= 0; j--) if (models[j].providerId === params.id) models.splice(j, 1)
  return { ok: true }
})
on('POST', '/robot/providers/:id/test', async ({ params }) => {
  const p = providers.find((x) => x.id === params.id)
  await sleep(500)
  if (!p?.apiKeyId) throw new MockError(2002, '未配置 API Key，连通性测试失败')
  const latencyMs = 120 + (hashString(p.id + Date.now()) % 260)
  p.latencyMs = latencyMs
  return { ok: true, latencyMs }
})

on('GET', '/robot/models', () => models)
on('GET', '/robot/model-config', () => structuredClone(modelConfig))
on('PUT', '/robot/model-config', ({ body }) => {
  const m = models.find((x) => x.id === body?.modelId)
  if (!m) throw new MockError(400, '模型不存在')
  const p = providers.find((x) => x.id === m.providerId)
  if (!p?.enabled) throw new MockError(2003, '所选模型的供应商未启用')
  Object.assign(modelConfig, structuredClone(body))
  return structuredClone(modelConfig)
})

function bestAnswer(question: string) {
  const score = (a: string) => {
    let n = 0
    for (const ch of new Set(question.replace(/\s/g, ''))) if (a.includes(ch)) n++
    return n / Math.max(4, a.length)
  }
  return [...QA_POOL].sort((a, b) => score(b.q) - score(a.q))[0]
}
on('POST', '/robot/debug', async ({ body }) => {
  const question = String(body?.question || '')
  const cfg = body?.config ?? modelConfig
  const modelId = body?.modelId || cfg.modelId
  const r = createRng(hashString(question + modelId))
  const latency = r.int(500, 1600)
  await sleep(latency)
  const qa = bestAnswer(question)
  const matched = qa && [...new Set(question)].filter((c) => qa.q.includes(c)).length >= 3
  const content = matched
    ? qa.a
    : preference.fallback.text
  const reply: DebugReply = {
    content,
    latencyMs: latency,
    tokens: r.int(400, 1600),
    references:
      matched && qa.docs.length
        ? qa.docs.map((d) => ({
            docId: `doc_${hashString(d.docName) % 100000}`,
            docName: d.docName,
            kbId: d.kbId,
            chunk: qa.a.replace(/[#>*|]/g, '').slice(0, 80) + '……',
            score: +(cfg.retrieval?.threshold ?? 0.5) + r.float(0.15, 0.35),
          }))
        : [],
  }
  reply.references.forEach((x) => (x.score = Math.min(0.99, +x.score.toFixed(3))))
  return reply
})

// ---- Token ----
on('GET', '/robot/tokens/summary', () => {
  const today = startOfToday()
  const tomorrow = new Date(today.getTime() + 86400e3)
  const monthStart = new Date(today.getFullYear(), today.getMonth(), 1)
  const t = tokensBetween(today, tomorrow)
  const y = tokensBetween(daysAgo(1), today)
  const month = tokensBetween(monthStart, tomorrow)
  const lastMonthStart = new Date(today.getFullYear(), today.getMonth() - 1, 1)
  const lastMonthSame = new Date(lastMonthStart.getTime() + (tomorrow.getTime() - monthStart.getTime()))
  const lm = tokensBetween(lastMonthStart, lastMonthSame) || 1
  return {
    today: t,
    month,
    monthBudget: quota.monthlyBudget,
    remaining: Math.max(0, quota.monthlyBudget - month),
    todayMoM: y ? (t - y) / y : 0,
    monthMoM: (month - lm) / lm,
  }
})
const PROVIDER_SHARE: Record<string, number> = { p_dashscope: 0.72, p_deepseek: 0.2, p_zhipu: 0.08 }
on('GET', '/robot/tokens/trend', ({ query }) => {
  const days = Number(query.days) || 30
  const share = query.providerId ? PROVIDER_SHARE[String(query.providerId)] ?? 0 : 1
  return Array.from({ length: days }, (_, i) => {
    const d = daysAgo(days - 1 - i)
    const total = tokensBetween(d, new Date(d.getTime() + 86400e3)) * share
    return { date: ymd(d), input: Math.round(total * 0.68), output: Math.round(total * 0.32) }
  })
})
on('GET', '/robot/tokens/keys', () => apiKeys.map(publicKey))
on('POST', '/robot/tokens/keys', ({ body }) => {
  if (!body?.name || !body?.providerId || !body?.secret) throw new MockError(400, '参数错误')
  const k = { id: uid('k'), name: body.name, providerId: body.providerId, providerName: '', masked: '', secret: body.secret, enabled: true, createdAt: new Date().toISOString(), lastUsedAt: null }
  apiKeys.unshift(k)
  return publicKey(k)
})
on('PUT', '/robot/tokens/keys/:id', ({ params, body }) => {
  const k = apiKeys.find((x) => x.id === params.id)
  if (!k) throw new MockError(404, 'Key 不存在')
  const patch: Partial<ApiKey & { secret: string }> = {}
  if (body.name != null) patch.name = body.name
  if (body.enabled != null) patch.enabled = body.enabled
  if (body.secret) patch.secret = body.secret
  Object.assign(k, patch)
  return publicKey(k)
})
on('DELETE', '/robot/tokens/keys/:id', ({ params }) => {
  if (providers.some((p) => p.apiKeyId === params.id && p.enabled))
    throw new MockError(2004, '该 Key 正被启用中的供应商使用，无法删除')
  const i = apiKeys.findIndex((x) => x.id === params.id)
  if (i >= 0) apiKeys.splice(i, 1)
  return { ok: true }
})
on('POST', '/robot/tokens/keys/:id/reveal', async (req) => {
  await verifyReauth(req)
  const { params } = req
  const k = apiKeys.find((x) => x.id === params.id)
  if (!k) throw new MockError(404, 'Key 不存在')
  return { secret: k.secret }
})
on('POST', '/robot/tokens/keys/:id/test', async ({ params }) => {
  await sleep(400)
  const k = apiKeys.find((x) => x.id === params.id)
  if (!k?.enabled) throw new MockError(2005, 'Key 已停用')
  return { ok: true, latencyMs: 90 + (hashString(params.id) % 200) }
})
on('GET', '/robot/tokens/quota', () => structuredClone(quota))
on('PUT', '/robot/tokens/quota', ({ body }) => {
  Object.assign(quota, body)
  return structuredClone(quota)
})
on('GET', '/robot/tokens/ranking', () => {
  const since = daysAgo(30)
  const recent = sessions.filter((s) => new Date(s.startedAt) >= since)
  const byDept = new Map<string, { name: string; value: number }>()
  const byUser = new Map<string, { name: string; value: number; extra: string }>()
  for (const s of recent) {
    const top = topDeptOf(s.deptId)
    const d = byDept.get(top.id) ?? { name: top.name, value: 0 }
    d.value += s.totalTokens
    byDept.set(top.id, d)
    const u = byUser.get(s.userId) ?? { name: s.userName, value: 0, extra: s.deptName }
    u.value += s.totalTokens
    byUser.set(s.userId, u)
  }
  const top10 = <T extends { value: number }>(m: Map<string, T>) =>
    [...m.entries()].map(([id, v]) => ({ id, ...v })).sort((a, b) => b.value - a.value).slice(0, 10)
  return { depts: top10(byDept), users: top10(byUser) }
})

// ---- 聊天偏好 ----
on('GET', '/robot/preference', () => structuredClone(preference))
on('PUT', '/robot/preference', ({ body }) => {
  if (body?.welcome?.questions?.length > 6) throw new MockError(400, '推荐问题最多 6 条')
  Object.assign(preference, structuredClone(body))
  if (preference.persona.name) robotState.name = preference.persona.name
  return structuredClone(preference)
})

