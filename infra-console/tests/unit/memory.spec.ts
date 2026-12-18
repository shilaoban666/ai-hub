/**
 * 记忆治理 mock ⇄ 后端契约（docs/17 §6）：配置新字段、stats.quality、待审核通过 / 驳回。
 * 后端依据：`admin/routes_memory.py`（review / stats）、`memory/warm/store.py`（quality / review / as_dict）。
 */
import { describe, expect, it } from 'vitest'
import '@/mock'
import { match } from '@/mock/router'
import type { MemoryConfig, MemoryQuality, MemoryReviewResult } from '@/types/models'

async function call(method: string, url: string, body?: unknown): Promise<any> {
  const hit = match(method, url)
  if (!hit) throw new Error(`mock 路由未注册：${method} ${url}`)
  return hit.route.handler({ params: hit.params, query: {}, body, headers: {}, userId: 'admin' })
}

describe('mock · 记忆治理与后端同结构', () => {
  it('配置：默认自动整理开启，置信度分流与提示开关', async () => {
    const cfg = (await call('GET', '/robot/memory/config')) as MemoryConfig
    expect(cfg).toMatchObject({ autoExtract: true, autoConfirm: 0.8, reviewThreshold: 0.5, notifyAuto: true })
    await expect(call('PUT', '/robot/memory/config', { autoConfirm: 1.5 })).rejects.toThrow('0 ~ 1')
    await expect(call('PUT', '/robot/memory/config', { autoConfirm: 0.4 })).rejects.toThrow('不能高于')
  })

  it('stats.quality 五个字段；通过 / 驳回返回 {approved, rejected, kept}', async () => {
    const QUALITY_KEYS = ['pending', 'reviewed', 'autoAdded', 'accuracy', 'deleteRate'] as const satisfies readonly (keyof MemoryQuality)[]
    const before = (await call('GET', '/robot/memory/stats')).quality as MemoryQuality
    expect(Object.keys(before).sort()).toEqual([...QUALITY_KEYS].sort())
    expect((await call('GET', '/robot/memory/stats')).bySource).toHaveProperty('backfill')
    const RESULT_KEYS = ['approved', 'rejected', 'kept'] as const satisfies readonly (keyof MemoryReviewResult)[]
    const res = await call('POST', '/robot/memory/review', { ids: ['pv0'], action: 'approve' })
    expect(Object.keys(res).sort()).toEqual([...RESULT_KEYS].sort())
    expect(res.approved).toBe(1)
    expect((await call('POST', '/robot/memory/review', { ids: ['pv1'], action: 'reject' })).rejected).toBe(1)
    expect(((await call('GET', '/robot/memory/stats')).quality as MemoryQuality).pending).toBe(before.pending - 2)
    await expect(call('POST', '/robot/memory/review', { ids: [], action: 'approve' })).rejects.toThrow('请选择')
  })
})
