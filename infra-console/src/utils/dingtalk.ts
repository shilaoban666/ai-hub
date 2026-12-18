/**
 * 钉钉登录：
 * * 内嵌扫码框（``mountDingtalkQr``，扫码登录、敏感操作二次确认共用）；
 * * 跳转钉钉官方登录页（``startDingtalkLogin``）：同一页面支持扫码，电脑上开着钉钉时还能「点击头像授权登录」，
 *   授权后带着 ``authCode`` 和 ``state`` 跳回登录页，由 ``takeDingtalkCallback`` 取出并校验 state（防 CSRF）。
 */
import { runtime } from './runtime'

const AUTHORIZE_URL = 'https://login.dingtalk.com/oauth2/auth'
const STATE_KEY = 'fq_dd_login'
const STATE_TTL_MS = 10 * 60 * 1000

/** 授权后回到哪里：默认就是当前页（登录页）地址，需在钉钉开发者后台「登录与分享 → 回调域名」里登记这个域名。 */
export function dingtalkRedirectUri(): string {
  return import.meta.env.VITE_DD_REDIRECT_URI || location.origin + location.pathname
}

/**
 * 钉钉登录组件的报错多半是开发者后台没配好，原文（如「应用不存在」）看不出原因，这里补上处理办法。
 * 「应用不存在」（Code 900103）：重定向 URL 没登记，或登记后没发布新版本。
 */
export function explainDingtalkError(msg: string, redirectUri = dingtalkRedirectUri()): string {
  if (/应用不存在|900103|redirect/i.test(msg)) {
    return `${msg}：请在钉钉开发者后台 → 本应用 → 开发配置 → 安全设置 → 重定向 URL 中添加 ${redirectUri}，保存后发布新版本再试`
  }
  return msg
}

/** 拼钉钉官方登录页地址（纯函数，便于单测）。 */
export function dingtalkAuthorizeUrl(clientId: string, redirectUri: string, state: string): string {
  const q = new URLSearchParams({
    redirect_uri: redirectUri,
    response_type: 'code',
    client_id: clientId,
    scope: 'openid',
    state,
    prompt: 'consent',
  })
  return `${AUTHORIZE_URL}?${q}`
}

/** 跳转钉钉官方登录页；``redirect`` 是登录成功后要回到的后台页面。未配置时返回 false。 */
export function startDingtalkLogin(redirect = ''): boolean {
  const clientId = runtime.dingtalk.clientId
  if (!runtime.dingtalk.loginEnabled || !clientId) return false
  // getRandomValues 在 http 内网地址下也可用（randomUUID 只在 https / localhost 可用）
  const state = Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) => b.toString(16).padStart(2, '0')).join('')
  try {
    sessionStorage.setItem(STATE_KEY, JSON.stringify({ state, redirect, at: Date.now() }))
  } catch {
    return false // 浏览器禁用了存储：无法校验 state，不走跳转
  }
  location.assign(dingtalkAuthorizeUrl(clientId, dingtalkRedirectUri(), state))
  return true
}

/**
 * 从回跳地址里取出授权码并校验 state；取出后立即清掉地址栏参数和本地 state（授权码只能用一次）。
 * 返回 ``null`` 表示不是钉钉回跳；``{ error: 'state' }`` 校验失败，``{ error: 'denied' }`` 员工取消或授权失败。
 */
export function takeDingtalkCallback(): { code: string; redirect: string } | { error: 'state' | 'denied' } | null {
  const params = new URLSearchParams(location.search)
  const code = params.get('authCode') || params.get('code')
  if (!code && !(params.has('error') && params.has('state'))) return null
  const state = params.get('state') || ''
  let saved: { state?: string; redirect?: string; at?: number } = {}
  try {
    saved = JSON.parse(sessionStorage.getItem(STATE_KEY) || '{}')
    sessionStorage.removeItem(STATE_KEY)
  } catch {
    /* 读不到按校验失败处理 */
  }
  for (const k of ['authCode', 'code', 'state', 'error']) params.delete(k)
  const rest = params.toString()
  history.replaceState(history.state, '', location.pathname + (rest ? `?${rest}` : '') + location.hash)
  if (!code) return { error: 'denied' } // 员工在钉钉页上取消或授权失败
  if (!state || state !== saved.state || Date.now() - (saved.at ?? 0) > STATE_TTL_MS) return { error: 'state' }
  return { code, redirect: saved.redirect || '' }
}

const DD_SCRIPT = 'https://g.alicdn.com/dingding/h5-dingtalk-login/0.21.0/ddlogin.js'

export function loadDdScript(): Promise<void> {
  return new Promise<void>((resolve, reject) => {
    if (window.DTFrameLogin) return resolve()
    const s = document.createElement('script')
    s.src = DD_SCRIPT
    s.onload = () => resolve()
    s.onerror = () => reject(new Error('load ddlogin.js failed'))
    document.head.appendChild(s)
  })
}

/** 钉钉内嵌扫码框的尺寸：官方要求最小 280、默认 300，容器尺寸要和它一致，否则二维码被裁掉扫不出来。 */
export const DD_QR_SIZE = 300

/** 在 ``elementId`` 里渲染扫码框，员工扫码确认后回调临时授权码。 */
export async function mountDingtalkQr(
  elementId: string,
  onCode: (authCode: string) => void,
  onError: (msg: string) => void,
  size = DD_QR_SIZE,
): Promise<boolean> {
  if (!runtime.dingtalk.loginEnabled || !runtime.dingtalk.clientId) return false
  size = Math.max(280, size)
  await loadDdScript()
  const box = document.getElementById(elementId)
  if (box) Object.assign(box.style, { width: `${size}px`, height: `${size}px` })
  window.DTFrameLogin!(
    { id: elementId, width: size, height: size },
    {
      redirect_uri: encodeURIComponent(dingtalkRedirectUri()),
      client_id: runtime.dingtalk.clientId,
      scope: 'openid',
      response_type: 'code',
      prompt: 'consent',
    },
    (res: { authCode: string }) => onCode(res.authCode),
    (err: string) => onError(explainDingtalkError(String(err || ''))),
  )
  return true
}
