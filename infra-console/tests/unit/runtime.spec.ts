import { describe, expect, it } from 'vitest'
import { authRealm, isMockPath, loadRuntime, moduleOf, normalizeMode, runtime, usingDemoData } from '@/utils/runtime'
import { verifyReauth } from '@/mock/handlers/auth'
import { match } from '@/mock/router'
import '@/mock/handlers/system'

describe('运行时数据模式', () => {
  const backend = { source: 'backend' as const, backendReady: true }
  const offline = { source: 'offline' as const, backendReady: false }

  it('演示模式 · 连着后端：业务接口走演示数据，登录与系统设置仍走后端（切换不用重新登录、随时能切回）', () => {
    const s = { dataMode: 'demo' as const, ...backend }
    expect(isMockPath('/robot/overview', s)).toBe(true)
    expect(isMockPath('/insight/agent', s)).toBe(true)
    expect(isMockPath('/auth/login', s)).toBe(false)
    expect(isMockPath('/auth/me', s)).toBe(false)
    expect(isMockPath('/system/settings', s)).toBe(false)
    expect(isMockPath('/system/access', s)).toBe(true)
    expect(isMockPath('/authx', s)).toBe(true)
    expect(usingDemoData(s)).toBe(true)
    expect(authRealm(s)).toBe('backend')
  })
  it('演示模式 · 没有后端（演示包 / 离线 / 数据库未就绪）：全部走演示数据，账号也用演示账号', () => {
    for (const st of [offline, { source: 'backend' as const, backendReady: false }]) {
      const s = { dataMode: 'demo' as const, ...st }
      expect(isMockPath('/auth/login', s)).toBe(true)
      expect(isMockPath('/system/settings', s)).toBe(true)
      expect(authRealm(s)).toBe('demo')
    }
  })
  it('真实模式：全部走后端；令牌体系只看有没有后端，与数据模式无关', () => {
    const s = { dataMode: 'live' as const, ...backend }
    expect(isMockPath('/knowledge/bases', s)).toBe(false)
    expect(usingDemoData(s)).toBe(false)
    expect(authRealm(s)).toBe('backend')
  })
  it('路由管理、告警性能管理暂用演示数据：任何模式都走演示数据', () => {
    for (const dataMode of ['demo', 'live'] as const) {
      expect(isMockPath('/routing/overview', { dataMode, ...backend })).toBe(true)
      expect(isMockPath('/ops/alerts', { dataMode, ...backend })).toBe(true)
    }
    expect(isMockPath('/routing-x', { dataMode: 'live', ...backend })).toBe(false)
    expect(isMockPath('/agents', { dataMode: 'live', ...backend })).toBe(false)
    expect(moduleOf('/robot/memory/tiers')).toBe('robot')
  })
  it('旧的「混合」模式按真实处理；未知值按演示', () => {
    expect(normalizeMode('hybrid')).toBe('live')
    expect(normalizeMode('live')).toBe('live')
    expect(normalizeMode('demo')).toBe('demo')
    expect(normalizeMode(undefined)).toBe('demo')
  })
  it('读取后端配置（旧后端下发的 hybrid / mockModules 忽略）；后端连不上时进入演示模式', async () => {
    const ok = async () =>
      new Response(JSON.stringify({ code: 0, data: { dataMode: 'hybrid', mockModules: ['vector'], botName: '企业AI知识库助手', backendReady: true } }))
    await loadRuntime(ok as typeof fetch)
    expect(runtime.dataMode).toBe('live')
    expect('mockModules' in runtime).toBe(false)
    expect(runtime.source).toBe('backend')
    await loadRuntime((async () => {
      throw new Error('offline')
    }) as typeof fetch)
    expect(runtime.dataMode).toBe('demo')
    expect(runtime.source).toBe('offline')
  })
})

describe('mock · 二次确认身份', () => {
  it('没有后端：校验演示账号密码；连着后端：身份已由后端校验，只要求带凭证', async () => {
    await expect(verifyReauth({ userId: 'admin', body: { password: 'x' } })).rejects.toThrow('密码错误')
    await expect(verifyReauth({ userId: 'admin', body: {}, backend: true })).rejects.toThrow('请验证身份')
    await expect(verifyReauth({ userId: 'admin', body: { authCode: 'dd-code' }, backend: true })).resolves.toBeUndefined()
  })
})

describe('mock · 安全过滤预览', () => {
  it('手机号替换为占位符，员工看到原文；项目代号关键词也被替换', async () => {
    const m = match('POST', '/robot/safety/preview')!
    const r: any = await m.route.handler({ params: {}, query: {}, body: { text: '星河计划负责人 13812345678' }, headers: {}, userId: 'admin' })
    expect(r.toModel).toBe('[项目代号1]负责人 [手机号1]')
    expect(r.toUser).toBe('星河计划负责人 13812345678')
    expect(r.hits).toEqual({ 项目代号: 1, 手机号: 1 })
  })
})
