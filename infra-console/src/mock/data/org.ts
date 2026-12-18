/**
 * 演示数据的组织架构：优先用钉钉通讯录快照（org-snapshot.json，真实的部门与姓名、重新编号，
 * 由后端 `python -m fancyqube_robot org-snapshot` 导出）；快照为空时用下面的内置名单。
 * 对话记录、统计数字仍是模拟的。
 */
import type { DeptNode, Employee } from '@/types/models'
import { createRng } from '../random'
import snapshot from './org-snapshot.json'

interface FlatDept {
  id: string
  name: string
  parentId: string | null
}

interface Snapshot {
  company: string
  depts: FlatDept[]
  users: Array<{ id: string; name: string; deptId: string; title: string }>
}

const SNAP = snapshot as Snapshot
/** 是否在用通讯录快照（少于 10 人视为没导出） */
export const usingSnapshot = SNAP.users.length >= 10 && SNAP.depts.some((d) => d.id === 'd0')
/** 根部门（公司）：快照与内置名单都是 d0 */
export const ROOT_DEPT = 'd0'

const BUILTIN: FlatDept[] = [
  { id: 'd0', name: '示例科技', parentId: null },
  { id: 'd1', name: '总经办', parentId: 'd0' },
  { id: 'd2', name: '人力资源部', parentId: 'd0' },
  { id: 'd3', name: '财务部', parentId: 'd0' },
  { id: 'd4', name: '研发中心', parentId: 'd0' },
  { id: 'd41', name: '前端组', parentId: 'd4' },
  { id: 'd42', name: '后端组', parentId: 'd4' },
  { id: 'd43', name: '测试组', parentId: 'd4' },
  { id: 'd5', name: '产品部', parentId: 'd0' },
  { id: 'd6', name: '市场部', parentId: 'd0' },
  { id: 'd7', name: '销售部', parentId: 'd0' },
  { id: 'd71', name: '华东大区', parentId: 'd7' },
  { id: 'd72', name: '华南大区', parentId: 'd7' },
  { id: 'd8', name: '客服部', parentId: 'd0' },
  { id: 'd9', name: '行政部', parentId: 'd0' },
]

// 叶子部门人数
const SIZE: Record<string, number> = {
  d1: 6, d2: 10, d3: 9, d41: 14, d42: 18, d43: 9, d5: 12, d6: 11, d71: 16, d72: 13, d8: 15, d9: 7,
}

const SURNAMES = '王李张刘陈杨黄赵吴周徐孙马朱胡郭何林罗高郑梁谢宋唐许韩冯邓曹彭曾萧田董潘袁蔡蒋余于杜叶程魏苏吕丁任沈姚卢姜'
const GIVEN = ['伟', '芳', '娜', '敏', '静', '磊', '洋', '勇', '艳', '杰', '娟', '涛', '明', '超', '秀英', '霞', '平', '刚', '桂英', '晨', '欣怡', '子涵', '浩然', '雨桐', '思远', '嘉怡', '宇轩', '梓萱', '一鸣', '若曦', '俊杰', '佳琪', '文博', '诗涵', '天佑', '晓彤', '志强', '婷婷', '建华', '海燕']
const PINYIN: Record<string, string> = {
  王: 'wang', 李: 'li', 张: 'zhang', 刘: 'liu', 陈: 'chen', 杨: 'yang', 黄: 'huang', 赵: 'zhao', 吴: 'wu', 周: 'zhou',
  徐: 'xu', 孙: 'sun', 马: 'ma', 朱: 'zhu', 胡: 'hu', 郭: 'guo', 何: 'he', 林: 'lin', 罗: 'luo', 高: 'gao', 郑: 'zheng',
  梁: 'liang', 谢: 'xie', 宋: 'song', 唐: 'tang', 许: 'xu', 韩: 'han', 冯: 'feng', 邓: 'deng', 曹: 'cao', 彭: 'peng',
  曾: 'zeng', 萧: 'xiao', 田: 'tian', 董: 'dong', 潘: 'pan', 袁: 'yuan', 蔡: 'cai', 蒋: 'jiang', 余: 'yu', 于: 'yu',
  杜: 'du', 叶: 'ye', 程: 'cheng', 魏: 'wei', 苏: 'su', 吕: 'lv', 丁: 'ding', 任: 'ren', 沈: 'shen', 姚: 'yao', 卢: 'lu', 姜: 'jiang',
}
const TITLES = ['专员', '主管', '经理', '工程师', '高级工程师', '助理', '顾问', '总监']
const COLORS = ['#0089FF', '#00B578', '#FF8F1F', '#7C5CFC', '#FF5A8E', '#13C2C2', '#FAAD14', '#2F54EB']

const rng = createRng(20260928)

const FLAT: FlatDept[] = usingSnapshot ? SNAP.depts : BUILTIN
export const flatDepts = FLAT
export const deptMap = new Map(FLAT.map((d) => [d.id, d]))

export const employees: Employee[] = []
if (usingSnapshot) {
  // 真实姓名没有拼音数据：拼音字段用编号，搜索按姓名匹配；工号、头像颜色是模拟的
  SNAP.users.forEach((u, i) => {
    employees.push({
      id: u.id,
      name: u.name,
      pinyin: u.id,
      jobNo: `FQ${String(10001 + i)}`,
      deptId: deptMap.has(u.deptId) ? u.deptId : ROOT_DEPT,
      deptName: deptMap.get(u.deptId)?.name ?? FLAT[0]!.name,
      avatarColor: rng.pick(COLORS),
      title: u.title || rng.pick(TITLES),
    })
  })
} else {
  let no = 1
  for (const [deptId, n] of Object.entries(SIZE)) {
    for (let i = 0; i < n; i++) {
      const sur = rng.pick(SURNAMES.split(''))
      const given = rng.pick(GIVEN)
      employees.push({
        id: `u${no}`,
        name: sur + given,
        pinyin: `${PINYIN[sur] ?? 'x'}${no}`,
        jobNo: `FQ${String(10000 + no)}`,
        deptId,
        deptName: deptMap.get(deptId)!.name,
        avatarColor: rng.pick(COLORS),
        title: rng.pick(TITLES),
      })
      no++
    }
  }
}
export const employeeMap = new Map(employees.map((e) => [e.id, e]))

/** 演示数据里「第 n 位员工」（从 1 起，超出人数时循环）：固定的示例（演示账号、联系人、投稿人）不依赖具体名单 */
export function nthEmployee(n: number): Employee {
  return employees[(n - 1) % employees.length]!
}

/** 下级部门索引（快照有几百个部门，避免每次全表扫描） */
const CHILDREN = new Map<string | null, FlatDept[]>()
for (const d of FLAT) CHILDREN.set(d.parentId, [...(CHILDREN.get(d.parentId) ?? []), d])

/** 部门及其所有子部门 id */
export function deptWithChildren(ids: string[]): Set<string> {
  const out = new Set<string>()
  const walk = (id: string) => {
    if (out.has(id)) return
    out.add(id)
    CHILDREN.get(id)?.forEach((d) => walk(d.id))
  }
  ids.forEach(walk)
  return out
}

export function buildDeptTree(): DeptNode[] {
  const direct = new Map<string, number>()
  for (const e of employees) direct.set(e.deptId, (direct.get(e.deptId) ?? 0) + 1)
  const build = (parentId: string | null): DeptNode[] =>
    (CHILDREN.get(parentId) ?? []).map((d) => {
      const children = build(d.id)
      const memberCount = (direct.get(d.id) ?? 0) + children.reduce((n, c) => n + c.memberCount, 0)
      return { ...d, memberCount, children: children.length ? children : undefined }
    })
  return build(null)
}

/** 一级业务部门（用于分析维度）；员工直接挂在公司下时归到公司本身 */
export const topDepts = FLAT.filter((d) => d.parentId === ROOT_DEPT)
const TOP = new Map<string, FlatDept>()
export function topDeptOf(deptId: string): FlatDept {
  let top = TOP.get(deptId)
  if (!top) {
    let d = deptMap.get(deptId)
    while (d && d.parentId && d.parentId !== ROOT_DEPT) d = deptMap.get(d.parentId)
    top = d ?? FLAT[0]!
    TOP.set(deptId, top)
  }
  return top
}

export const groups = [
  { id: 'g1', name: '全员交流群', memberCount: employees.length, memberSource: 'full', lastActiveAt: null as string | null },
  { id: 'g2', name: '研发中心大群', memberCount: 41, memberSource: 'full', lastActiveAt: null as string | null },
  { id: 'g3', name: '销售战队', memberCount: 29, memberSource: 'partial', lastActiveAt: null as string | null },
  { id: 'g4', name: '新员工入职群', memberCount: 12, memberSource: 'full', lastActiveAt: null as string | null },
  { id: 'g5', name: '行政通知群', memberCount: 8, memberSource: 'partial', lastActiveAt: null as string | null },
]
