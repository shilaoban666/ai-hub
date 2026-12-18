import { describe, expect, it } from 'vitest'
import snapshot from '@/mock/data/org-snapshot.json'
import { employees, flatDepts, nthEmployee, ROOT_DEPT, usingSnapshot } from '@/mock/data/org'
import { ACCOUNTS } from '@/mock/handlers/auth'

const snap = snapshot as unknown as { depts: Array<Record<string, unknown>>; users: Array<Record<string, unknown>> }

describe('mock · 通讯录快照（演示数据用真实部门与姓名）', () => {
  it('快照只含演示需要的字段，编号已重排（不含钉钉 ID、手机号、邮箱、工号）', () => {
    const ids = new Set(snap.depts.map((d) => d.id))
    for (const d of snap.depts) {
      expect(Object.keys(d).sort()).toEqual(['id', 'name', 'parentId'])
      expect(String(d.id)).toMatch(/^d\d+$/)
      expect(d.parentId === null || ids.has(d.parentId)).toBe(true)
    }
    for (const u of snap.users) {
      expect(Object.keys(u).sort()).toEqual(['deptId', 'id', 'name', 'title'])
      expect(String(u.id)).toMatch(/^u\d+$/)
      expect(ids.has(u.deptId)).toBe(true)
    }
  })

  it('有快照时演示名单就是快照里的人；没有时用内置名单', () => {
    if (usingSnapshot) {
      expect(employees.map((e) => e.name)).toEqual(snap.users.map((u) => u.name))
      expect(flatDepts.map((d) => d.id)).toEqual(snap.depts.map((d) => d.id))
    } else {
      expect(employees.length).toBeGreaterThan(100)
    }
    expect(flatDepts.find((d) => d.id === ROOT_DEPT)?.parentId).toBeNull()
    expect(employees.every((e) => flatDepts.some((d) => d.id === e.deptId))).toBe(true)
  })

  it('演示账号、固定示例对应名单里的人（不依赖具体编号）', () => {
    expect(ACCOUNTS[0]!.user.id).toBe(nthEmployee(1).id)
    expect(ACCOUNTS[0]!.user.name).toBe(nthEmployee(1).name)
    expect(nthEmployee(employees.length + 1).id).toBe(employees[0]!.id)
  })
})
