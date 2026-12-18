import { defineStore } from 'pinia'
import type { DeptNode } from '@/types/models'
import { orgApi } from '@/api/org'

const TTL = 10 * 60_000

export const useOrgStore = defineStore('org', {
  state: () => ({
    depts: [] as DeptNode[],
    groups: [] as Array<{ id: string; name: string }>,
    loadedAt: 0,
    loading: null as Promise<void> | null,
  }),
  getters: {
    deptName: (s) => {
      const map = new Map<string, string>()
      const walk = (list: DeptNode[]) =>
        list.forEach((d) => {
          map.set(d.id, d.name)
          if (d.children) walk(d.children)
        })
      walk(s.depts)
      return (id: string) => map.get(id) ?? id
    },
  },
  actions: {
    async ensure(force = false) {
      if (!force && this.loadedAt && Date.now() - this.loadedAt < TTL) return
      this.loading ||= (async () => {
        const [depts, groups] = await Promise.all([orgApi.depts(), orgApi.groups()])
        this.depts = depts
        this.groups = groups
        this.loadedAt = Date.now()
      })().finally(() => (this.loading = null))
      await this.loading
    },
  },
})
