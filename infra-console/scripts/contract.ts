/**
 * 契约测试：同一组请求分别交给「演示数据」（src/mock）和真实后端，逐字段比对响应结构。
 *
 * 演示数据就是接口契约：后端少字段、类型不一致时页面会空白或报错，这里提前发现。
 * 用法（后端需已启动并有数据）：
 *   npx tsx scripts/contract.ts --base http://127.0.0.1:8000 --account admin --password Admin@123
 * 退出码：0 = 全部一致；1 = 有不一致（逐条打印路径与原因）。
 */
import { match } from '../src/mock/router'
import '../src/mock/handlers/auth'
import '../src/mock/handlers/org'
import '../src/mock/handlers/robot'
import '../src/mock/handlers/memory'
import '../src/mock/handlers/chat'
import '../src/mock/handlers/analysis'
import '../src/mock/handlers/system'
import '../src/mock/handlers/agents'
import '../src/mock/handlers/ops'

const args = Object.fromEntries(
  process.argv.slice(2).reduce<string[][]>((acc, cur, i, arr) => (cur.startsWith('--') ? [...acc, [cur.slice(2), arr[i + 1]]] : acc), []),
)
const BASE = (args.base || 'http://127.0.0.1:8000').replace(/\/$/, '')

const now = new Date()
const start = new Date(now.getTime() - 30 * 86400e3).toISOString()
const end = now.toISOString()
const range = { start, end }

/** 本期接真实后端的模块（知识库 / 向量库在 RAG 阶段再切，不在契约范围内） */
const CASES: Array<[string, string, Record<string, any>?]> = [
  ['GET', '/app/config'],
  ['GET', '/auth/me'],
  ['GET', '/robot/overview'],
  ['GET', '/robot/providers'],
  ['GET', '/robot/models'],
  ['GET', '/robot/model-config'],
  ['GET', '/robot/preference'],
  ['GET', '/robot/tokens/summary'],
  ['GET', '/robot/tokens/trend', { days: 7 }],
  ['GET', '/robot/tokens/ranking'],
  ['GET', '/robot/tokens/keys'],
  ['GET', '/robot/tokens/quota'],
  ['GET', '/robot/safety'],
  ['GET', '/robot/safety/stats'],
  ['GET', '/robot/capabilities'],
  ['GET', '/robot/memory/config'],
  ['GET', '/robot/memory/stats'],
  ['GET', '/robot/memory/users', { page: 1, pageSize: 10 }],
  ['GET', '/robot/memory/governance'],
  ['GET', '/robot/memory/audit', { page: 1, pageSize: 10 }],
  ['GET', '/robot/memory/tiers'],
  ['GET', '/robot/memory/archive/files', { limit: 20 }],
  ['GET', '/robot/memory/archive/stats', { days: 7 }],
  ['GET', '/chat/sessions', { page: 1, pageSize: 10, ...range }],
  ['GET', '/chat/stats', range],
  ['GET', '/analysis/dept/overview', range],
  ['GET', '/analysis/dept/trend', range],
  ['GET', '/analysis/dept/ranking', range],
  ['GET', '/analysis/dept/heatmap', range],
  ['GET', '/analysis/dept/top-questions', range],
  ['GET', '/analysis/dept/unanswered', range],
  ['GET', '/analysis/dept/hot-words', range],
  ['GET', '/analysis/dept/table', range],
  ['GET', '/analysis/user/overview', range],
  ['GET', '/analysis/user/trend', range],
  ['GET', '/analysis/user/topics', range],
  ['GET', '/analysis/user/top', range],
  ['GET', '/analysis/user/heatmap', range],
  ['GET', '/analysis/user/distribution', range],
  ['GET', '/analysis/user/table', { page: 1, pageSize: 10, status: 'all', ...range }],
  ['GET', '/org/depts'],
  ['GET', '/org/groups'],
  ['GET', '/org/users', { limit: 5 }],
  ['GET', '/agents'],
  ['GET', '/ops/health'],
  ['GET', '/ops/alerts', { page: 1, pageSize: 10 }],
  ['GET', '/ops/alerts/trend', { days: 7 }],
  ['GET', '/ops/performance'],
  ['GET', '/system/settings'],
  ['GET', '/access/users'],
  ['GET', '/access/role-groups'],
  ['GET', '/eval/datasets'],
  ['GET', '/eval/cases', { page: 1, pageSize: 10 }],
  ['GET', '/eval/runs', { page: 1, pageSize: 10 }],
  ['GET', '/agents/kb-assistant/agentic'],
  ['GET', '/kb-actions'],
  ['GET', '/kb-faq'],
  ['GET', '/eval/semantic-cache'],
  ['GET', '/eval/online', { days: 7, limit: 10 }],
  ['GET', '/eval/online/sampling'],
  ['GET', '/analysis/agentic/shadow', { days: 3 }],
]

type Problem = { path: string; field: string; reason: string }

function kind(v: unknown): string {
  if (v === null || v === undefined) return 'null'
  if (Array.isArray(v)) return 'array'
  return typeof v
}

/** mock 里出现的每个字段，后端都必须有且类型兼容（null 与任意类型兼容；后端多出的字段不算错） */
function compare(mock: unknown, real: unknown, field: string, out: Problem[], path: string) {
  const mk = kind(mock)
  const rk = kind(real)
  if (mk === 'null' || rk === 'null') return
  if (mk !== rk) {
    out.push({ path, field: field || '(root)', reason: `类型不一致：演示数据 ${mk}，后端 ${rk}` })
    return
  }
  if (mk === 'array') {
    const [m0] = mock as unknown[]
    const [r0] = real as unknown[]
    if (m0 !== undefined && r0 !== undefined) compare(m0, r0, `${field}[0]`, out, path)
    return
  }
  if (mk === 'object') {
    const m = mock as Record<string, unknown>
    const r = real as Record<string, unknown>
    for (const key of Object.keys(m)) {
      if (!(key in r)) {
        out.push({ path, field: field ? `${field}.${key}` : key, reason: '后端缺少该字段' })
        continue
      }
      compare(m[key], r[key], field ? `${field}.${key}` : key, out, path)
    }
  }
}

async function rsa(plain: string, pem: string): Promise<string> {
  // 后端用 PKCS#1 v1.5 解密（与浏览器端 jsencrypt 一致）
  const { publicEncrypt, constants } = await import('node:crypto')
  return publicEncrypt({ key: pem, padding: constants.RSA_PKCS1_PADDING }, Buffer.from(plain)).toString('base64')
}

async function realToken(): Promise<string> {
  const pub = await (await fetch(`${BASE}/api/auth/public-key`)).json()
  const password = await rsa(args.password || 'Admin@123', pub.data.publicKey)
  const res = await (
    await fetch(`${BASE}/api/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ account: args.account || 'admin', password }),
    })
  ).json()
  if (res.code !== 0) throw new Error(`后端登录失败：${res.message}`)
  return res.data.accessToken
}

async function main() {
  const token = await realToken()
  const problems: Problem[] = []
  let passed = 0
  for (const [method, path, params] of CASES) {
    const m = match(method, path)
    if (!m) {
      problems.push({ path, field: '', reason: '演示数据没有这个接口' })
      continue
    }
    const mock = await m.route.handler({ params: m.params, query: params ?? {}, body: null, headers: {}, userId: 'admin' })
    const qs = params ? `?${new URLSearchParams(Object.entries(params).map(([k, v]) => [k, String(v)]))}` : ''
    const res = await fetch(`${BASE}/api${path}${qs}`, { method, headers: { Authorization: `Bearer ${token}` } })
    const body = await res.json().catch(() => ({}))
    if (res.status !== 200 || body.code !== 0) {
      problems.push({ path, field: '', reason: `后端返回 HTTP ${res.status} code=${body.code} ${body.message ?? ''}` })
      continue
    }
    const before = problems.length
    compare(mock, body.data, '', problems, path)
    if (problems.length === before) passed++
  }
  for (const p of problems) console.log(`✗ ${p.path}  ${p.field}  ${p.reason}`)
  console.log(`\n契约测试：${passed}/${CASES.length} 个接口结构一致，${problems.length} 处不一致`)
  process.exit(problems.length ? 1 : 0)
}

main().catch((e) => {
  console.error(e)
  process.exit(2)
})
