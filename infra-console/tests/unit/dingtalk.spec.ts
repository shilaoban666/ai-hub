import { afterEach, describe, expect, it } from 'vitest'
import { dingtalkAuthorizeUrl, explainDingtalkError, takeDingtalkCallback } from '@/utils/dingtalk'

const STATE_KEY = 'fq_dd_login'

function visit(search: string) {
  history.replaceState(null, '', `/login${search}`)
}

describe('钉钉跳转登录', () => {
  afterEach(() => {
    sessionStorage.clear()
    visit('')
  })

  it('拼出官方登录页地址（回调地址做 URL 编码）', () => {
    const url = new URL(dingtalkAuthorizeUrl('dingabc', 'http://admin.example.com/login', 's1'))
    expect(url.origin + url.pathname).toBe('https://login.dingtalk.com/oauth2/auth')
    expect(Object.fromEntries(url.searchParams)).toEqual({
      redirect_uri: 'http://admin.example.com/login', response_type: 'code', client_id: 'dingabc',
      scope: 'openid', state: 's1', prompt: 'consent',
    })
  })

  it('回跳：state 一致才取授权码，并清掉地址栏里的授权码', () => {
    sessionStorage.setItem(STATE_KEY, JSON.stringify({ state: 'abc', redirect: '/robot/memory', at: Date.now() }))
    visit('?authCode=CODE1&state=abc&x=1')
    expect(takeDingtalkCallback()).toEqual({ code: 'CODE1', redirect: '/robot/memory' })
    expect(location.search).toBe('?x=1')
    expect(sessionStorage.getItem(STATE_KEY)).toBeNull()
  })

  it('state 不一致或超时：拒绝；没有授权码：不处理', () => {
    sessionStorage.setItem(STATE_KEY, JSON.stringify({ state: 'abc', at: Date.now() }))
    visit('?authCode=CODE1&state=evil')
    expect(takeDingtalkCallback()).toEqual({ error: 'state' })
    sessionStorage.setItem(STATE_KEY, JSON.stringify({ state: 'abc', at: Date.now() - 11 * 60 * 1000 }))
    visit('?authCode=CODE1&state=abc')
    expect(takeDingtalkCallback()).toEqual({ error: 'state' })
    visit('?error=access_denied&state=abc')
    expect(takeDingtalkCallback()).toEqual({ error: 'denied' })
    expect(location.search).toBe('')
    visit('?x=1')
    expect(takeDingtalkCallback()).toBeNull()
  })

  it('「应用不存在」补上配置提示，其它报错原样返回', () => {
    expect(explainDingtalkError('应用不存在', 'http://localhost:5173/login')).toContain('重定向 URL 中添加 http://localhost:5173/login')
    expect(explainDingtalkError('网络异常')).toBe('网络异常')
  })
})
