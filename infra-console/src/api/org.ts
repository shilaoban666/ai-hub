import { http } from '@/utils/request'
import type { DeptNode, Employee } from '@/types/models'
import type { DeptStats, EmployeeDetail, EmployeeProfile, JobFamily } from '@/types/insight'

export const orgApi = {
  depts: () => http.get<DeptNode[]>('/org/depts', undefined, { keepOnRouteChange: true }),
  groups: () => http.get<Array<{ id: string; name: string }>>('/org/groups', undefined, { keepOnRouteChange: true }),
  users: (params: { keyword?: string; deptId?: string; ids?: string[]; limit?: number }) =>
    http.get<Employee[]>('/org/users', params),

  // ---- 组织与员工（docs/17 §5.2） ----
  employees: (q: { keyword?: string; deptId?: string; jobFamilyId?: string; excluded?: 'true' | 'false'; page?: number; pageSize?: number }) =>
    http.get<{ list: EmployeeProfile[]; total: number; page: number; pageSize: number }>('/org/employees', q),
  employee: (id: string) => http.get<EmployeeDetail>(`/org/employees/${encodeURIComponent(id)}`),
  updateEmployee: (id: string, body: { jobFamilyId?: string; analyticsExcluded?: boolean }) =>
    http.put<EmployeeProfile>(`/org/employees/${encodeURIComponent(id)}`, body),
  deptStats: () => http.get<DeptStats>('/org/dept-stats'),
  families: () => http.get<{ list: JobFamily[]; unassigned: number }>('/org/job-families'),
  createFamily: (f: { name: string; keywords: string[]; coreTopics: string[] }) => http.post<JobFamily>('/org/job-families', f),
  updateFamily: (id: string, f: Partial<{ name: string; keywords: string[]; coreTopics: string[] }>) => http.put<JobFamily>(`/org/job-families/${id}`, f),
  removeFamily: (id: string) => http.del<{ deleted: number; reset: number }>(`/org/job-families/${id}`),
  /** 部门职责（docs/25 §5）：机器人回答「某部门管什么」时引用 */
  duties: () => http.get<Record<string, string>>('/org/duties'),
  saveDuty: (deptId: string, text: string) => http.put<Record<string, string>>(`/org/duties/${encodeURIComponent(deptId)}`, { text }),
  /** 部门别名（docs/28 T1）：员工常说的简称 → 正式部门名 */
  deptAliases: () => http.get<DeptAliases>('/org/dept-aliases'),
  saveDeptAliases: (aliases: DeptAlias[]) => http.put<{ aliases: DeptAlias[] }>('/org/dept-aliases', { aliases }),
}

export interface DeptAlias { alias: string; name: string }
export interface DeptAliases { aliases: DeptAlias[]; builtin: DeptAlias[]; auto: DeptAlias[] }
