import type { LoginResult, RoleCode, UserInfo } from '@/types/models'
import { MOCK_PRIVATE_KEY, MOCK_PUBLIC_KEY } from '../keys'
import { MockError, on, sleep, type MockReq } from '../router'
import { nthEmployee } from '../data/org'

/** 与后端 service/access.py 的 ROLE_PERMISSIONS 保持一致 */
const MODULES = ['agent', 'dialog', 'memory', 'ops', 'routing', 'harness']
const VIEW = MODULES.map((m) => `${m}:view`)
const EDIT = MODULES.map((m) => `${m}:edit`)

export const ROLE_PERMISSIONS: Record<RoleCode, string[]> = {
  super_admin: [
    ...VIEW, ...EDIT, 'token:secret', 'chat:view', 'analysis:view',
    'kb:view', 'kb:edit', 'kb:doc:delete', 'vector:view', 'vector:edit', 'system:edit', 'access:edit',
  ],
  kb_admin: ['analysis:view', 'kb:view', 'kb:edit', 'kb:doc:delete', 'vector:view', 'vector:edit'],
  auditor: [...VIEW, 'chat:view', 'analysis:view', 'kb:view', 'vector:view'],
  dept_leader: ['chat:view', 'analysis:view'],
}

interface MockAccount {
  account: string
  password: string
  user: Omit<UserInfo, 'permissions'>
}
/** 演示账号对应演示名单里的第 1 / 12 / 20 位员工（名单来自通讯录快照时就是真实的人名与部门） */
const person = (n: number) => {
  const e = nthEmployee(n)
  return { id: e.id, name: e.name, deptName: e.deptName }
}
export const ACCOUNTS: MockAccount[] = [
  { account: 'admin', password: 'Admin@123', user: { ...person(1), account: 'admin', role: 'super_admin' } },
  { account: 'kb', password: 'Kb@123', user: { ...person(12), account: 'kb', role: 'kb_admin' } },
  { account: 'audit', password: 'Audit@123', user: { ...person(20), account: 'audit', role: 'auditor' } },
]

const TOKEN_TTL = 2 * 3600 // 秒
const failures = new Map<string, { count: number; lockedUntil: number }>()
const captchas = new Map<string, string>()
const qrcodes = new Map<string, { expiresAt: number; status: 'waiting' | 'scanned' | 'confirmed'; account?: string }>()

export function userInfoOf(account: string): UserInfo {
  const a = ACCOUNTS.find((x) => x.account === account)!
  return { ...a.user, permissions: ROLE_PERMISSIONS[a.user.role] }
}

function issue(account: string, remember: boolean): LoginResult {
  const exp = Date.now() + TOKEN_TTL * 1000
  const refresh = JSON.stringify({ account, exp: Date.now() + (remember ? 7 * 86400e3 : 12 * 3600e3) })
  // 模拟后端写入的 HttpOnly 刷新 Cookie
  try {
    ;(remember ? localStorage : sessionStorage).setItem('fancyqube-mock-refresh', refresh)
  } catch {
    /* ignore */
  }
  return { accessToken: `mock.${account}.${exp}`, expiresIn: TOKEN_TTL, user: userInfoOf(account) }
}

/**
 * 二次确认身份（查看记忆、密钥明文等；与后端 verify_reauth 同错误码）。
 * 连着后端时（有后端的演示模式）身份已由后端校验、凭证用的是后端的公钥，这里只要求带了密码或钉钉授权码。
 */
export async function verifyReauth(req: Pick<MockReq, 'userId' | 'body' | 'backend'>): Promise<void> {
  const body = req.body ?? {}
  if (req.backend) {
    if (!body.password && !body.authCode) throw new MockError(1001, '请验证身份')
    return
  }
  const acc = ACCOUNTS.find((a) => a.account === req.userId)
  const { JSEncrypt } = await import('jsencrypt')
  const d = new JSEncrypt()
  d.setPrivateKey(MOCK_PRIVATE_KEY)
  if (!acc || d.decrypt(body.password || '') !== acc.password) throw new MockError(1001, '密码错误')
}

/** 从 Authorization 解析出账号，失败返回 null */
export function verifyToken(auth?: string): string | null {
  const m = /^Bearer mock\.(\w+)\.(\d+)$/.exec(auth || '')
  if (!m) return null
  if (Number(m[2]) < Date.now()) return null
  return ACCOUNTS.some((a) => a.account === m[1]) ? m[1] : null
}

function makeCaptcha() {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'
  const code = Array.from({ length: 4 }, () => chars[Math.floor(Math.random() * chars.length)]).join('')
  const id = Math.random().toString(36).slice(2)
  captchas.set(id, code)
  const letters = code
    .split('')
    .map((c, i) => {
      const rot = Math.round(Math.random() * 30 - 15)
      return `<text x="${14 + i * 22}" y="28" transform="rotate(${rot} ${14 + i * 22} 22)" font-size="22" font-family="monospace" font-weight="700" fill="#0089ff">${c}</text>`
    })
    .join('')
  const lines = Array.from({ length: 4 }, () => {
    const y1 = Math.random() * 40
    const y2 = Math.random() * 40
    return `<line x1="0" y1="${y1}" x2="100" y2="${y2}" stroke="#a2a3a5" stroke-width="1"/>`
  }).join('')
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="100" height="40" viewBox="0 0 100 40">${lines}${letters}</svg>`
  return { captchaId: id, image: `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`, answer: code }
}

async function decrypt(cipher: string) {
  const { JSEncrypt } = await import('jsencrypt')
  const d = new JSEncrypt()
  d.setPrivateKey(MOCK_PRIVATE_KEY)
  return d.decrypt(cipher) || ''
}

on('GET', '/auth/public-key', () => ({ publicKey: MOCK_PUBLIC_KEY }), true)

on('GET', '/auth/captcha', () => {
  const { captchaId, image, answer } = makeCaptcha()
  // 演示环境：把答案放在响应里，方便 E2E 自动化；真实后端不会返回
  return { captchaId, image, answer }
}, true)

on('POST', '/auth/login', async ({ body }) => {
  const { account, password, captcha, captchaId, remember } = body || {}
  const f = failures.get(account) ?? { count: 0, lockedUntil: 0 }
  if (f.lockedUntil > Date.now()) throw new MockError(1003, '账号已锁定', { lockedUntil: f.lockedUntil })
  if (f.count >= 3) {
    const ans = captchas.get(captchaId)
    captchas.delete(captchaId)
    if (!ans || String(captcha || '').toUpperCase() !== ans)
      throw new MockError(1002, '验证码错误', { failCount: f.count, needCaptcha: true })
  }
  const plain = await decrypt(password)
  const acc = ACCOUNTS.find((a) => a.account === account)
  if (!acc || acc.password !== plain) {
    f.count++
    if (f.count >= 5) {
      f.lockedUntil = Date.now() + 15 * 60e3
      f.count = 0
      failures.set(account, f)
      throw new MockError(1003, '账号已锁定', { lockedUntil: f.lockedUntil })
    }
    failures.set(account, f)
    throw new MockError(1001, '账号或密码错误', { failCount: f.count, needCaptcha: f.count >= 3 })
  }
  failures.delete(account)
  return issue(account, !!remember)
}, true)

// ---- 钉钉扫码（Mock） ----
on('POST', '/auth/qrcode', () => {
  const qrId = Math.random().toString(36).slice(2, 10)
  qrcodes.set(qrId, { expiresAt: Date.now() + 120e3, status: 'waiting' })
  return { qrId, expiresIn: 120, content: `https://login.dingtalk.com/mock?qr=${qrId}` }
}, true)
on('GET', '/auth/qrcode/:qrId', ({ params }) => {
  const q = qrcodes.get(params.qrId)
  if (!q || q.expiresAt < Date.now()) return { status: 'expired' }
  if (q.status === 'confirmed') {
    qrcodes.delete(params.qrId)
    return { status: 'confirmed', result: issue(q.account || 'admin', true) }
  }
  return { status: q.status }
}, true)
/** Mock 专用：模拟手机钉钉扫码并确认 */
on('POST', '/auth/qrcode/:qrId/mock-scan', async ({ params, body }) => {
  const q = qrcodes.get(params.qrId)
  if (!q) throw new MockError(1004, '二维码已失效')
  q.status = 'scanned'
  await sleep(600)
  q.status = 'confirmed'
  q.account = body?.account || 'admin'
  return { ok: true }
}, true)
on('POST', '/auth/dingtalk', ({ body }) => {
  if (!body?.authCode) throw new MockError(1005, '钉钉授权失败')
  return issue('admin', true)
}, true)

on('POST', '/auth/refresh', () => {
  let raw: string | null = null
  try {
    raw = sessionStorage.getItem('fancyqube-mock-refresh') || localStorage.getItem('fancyqube-mock-refresh')
  } catch {
    /* ignore */
  }
  if (!raw) throw new MockError(401, '登录已过期', null, 401)
  const r = JSON.parse(raw)
  if (r.exp < Date.now()) throw new MockError(401, '登录已过期', null, 401)
  const remember = (() => {
    try {
      return !!localStorage.getItem('fancyqube-mock-refresh')
    } catch {
      return false
    }
  })()
  return issue(r.account, remember)
}, true)

on('POST', '/auth/logout', () => {
  try {
    localStorage.removeItem('fancyqube-mock-refresh')
    sessionStorage.removeItem('fancyqube-mock-refresh')
  } catch {
    /* ignore */
  }
  return { ok: true }
}, true)

on('GET', '/auth/me', ({ userId }) => userInfoOf(userId!))

on('POST', '/auth/verify-password', async ({ body, userId }) => {
  const acc = ACCOUNTS.find((a) => a.account === userId)
  const plain = await decrypt(body?.password || '')
  if (!acc || acc.password !== plain) throw new MockError(1001, '密码错误')
  return { ok: true, ticket: `vt_${Date.now()}` }
})
