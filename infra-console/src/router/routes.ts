import type { RouteLocation, RouteRecordRaw } from 'vue-router'
import type { PageTab } from '@/types/ui'

declare module 'vue-router' {
  interface RouteMeta {
    titleKey?: string
    icon?: string
    permission?: string
    keepAlive?: boolean
    hideInMenu?: boolean
    /** 所属一级菜单 */
    menu?: string
    public?: boolean
    /** 不进入多标签栏 */
    noTab?: boolean
    /** 页面自带筛选条件，菜单级的公共筛选不显示 */
    ownFilters?: boolean
    /** 一级菜单外壳（本身不是页面）：守卫把它跳到菜单里第一个有权限的 tab。
     *  注意 meta 会被子路由继承，判断时只看最末一级记录（见 guards.ts 的 isShell） */
    shell?: boolean
  }
}

/** 目前唯一的 Agent；多 Agent 落地前，原「机器人管理」的配置都归它 */
export const DEFAULT_AGENT = 'kb-assistant'

export interface MenuItem {
  key: string
  titleKey: string
  descKey?: string
  icon: string
  /** 菜单下的页面（tab）：任意一个有权限就显示菜单，点菜单进第一个有权限的 */
  tabs: PageTab[]
}

/** 左侧栏：唯一的菜单定义，侧栏、页内 tab、默认落地页都从这里取。
 *  顺序按使用频率：Agent → 领导驾驶舱 → 聊天分析 → 组织与员工 → 聊天设置 → 记忆 → 知识库 → Harness → 告警 → 路由 → 系统 */
export const MENU: MenuItem[] = [
  { key: 'agents', titleKey: 'menu.agents', icon: 'AppstoreOutlined', tabs: [{ name: 'agents', labelKey: 'menu.agents', permission: 'agent:view' }] },
  {
    // 领导驾驶舱（docs/17 §7）：原型阶段与聊天分析同权限，P3 再细分
    key: 'insight', titleKey: 'menu.insight', descKey: 'menuDesc.insight', icon: 'DashboardOutlined',
    tabs: [
      { name: 'insight-overview', labelKey: 'insight.tabs.overview', permission: 'analysis:view' },
      { name: 'insight-flow', labelKey: 'insight.tabs.flow', permission: 'analysis:view' },
      { name: 'insight-kb', labelKey: 'insight.tabs.kb', permission: 'analysis:view' },
      { name: 'insight-engagement', labelKey: 'insight.tabs.engagement', permission: 'analysis:view' },
      { name: 'insight-depts', labelKey: 'insight.tabs.depts', permission: 'analysis:view' },
    ],
  },
  {
    key: 'analysis', titleKey: 'menu.analysis', icon: 'BarChartOutlined',
    tabs: [
      { name: 'analysis-records', labelKey: 'menuTabs.records', permission: 'chat:view' },
      { name: 'analysis-dept', labelKey: 'analysis.tabs.dept', permission: 'analysis:view' },
      { name: 'analysis-user', labelKey: 'analysis.tabs.user', permission: 'analysis:view' },
      { name: 'analysis-user-detail', labelKey: 'analysis.tabs.userDetail', permission: 'analysis:view' },
    ],
  },
  {
    key: 'org', titleKey: 'menu.org', descKey: 'menuDesc.org', icon: 'TeamOutlined',
    tabs: [
      { name: 'org-employees', labelKey: 'org.tabs.employees', permission: 'analysis:view' },
      { name: 'org-families', labelKey: 'org.tabs.families', permission: 'analysis:view' },
    ],
  },
  {
    key: 'dialog', titleKey: 'menu.dialog', descKey: 'menuDesc.dialog', icon: 'MessageOutlined',
    tabs: [
      { name: 'dialog-attrs', labelKey: 'menuTabs.dialogAttrs', permission: 'dialog:view' },
      { name: 'dialog-language', labelKey: 'menuTabs.dialogLanguage', permission: 'dialog:view' },
      { name: 'dialog-safety', labelKey: 'robot.tabs.safety', permission: 'dialog:view' },
      // Agentic 策略（检索与推理的运行方式）：所有对话共用，从 Agent 详情移到这里；权限仍是 Agent 管理的
      { name: 'dialog-agentic', labelKey: 'agentic.tab', permission: 'agent:view' },
    ],
  },
  {
    key: 'memory', titleKey: 'menu.memory', descKey: 'menuDesc.memory', icon: 'DatabaseOutlined',
    tabs: [
      { name: 'memory-performance', labelKey: 'menuTabs.memoryPerformance', permission: 'memory:view' },
      { name: 'memory-settings', labelKey: 'menuTabs.memorySettings', permission: 'memory:view' },
      { name: 'memory-items', labelKey: 'menuTabs.memoryItems', permission: 'memory:view' },
      { name: 'memory-review', labelKey: 'menuTabs.memoryReview', permission: 'memory:view' },
      { name: 'memory-limits', labelKey: 'menuTabs.memoryLimits', permission: 'memory:view' },
    ],
  },
  {
    key: 'knowledge', titleKey: 'menu.knowledge', icon: 'BookOutlined',
    tabs: [
      { name: 'knowledge-base', labelKey: 'knowledge.tabs.base', permission: 'kb:view' },
      { name: 'knowledge-sync', labelKey: 'knowledge.tabs.sync', permission: 'kb:view' },
      { name: 'knowledge-contributions', labelKey: 'knowledge.tabs.contributions', permission: 'kb:view' },
      { name: 'knowledge-eval', labelKey: 'knowledge.tabs.eval', permission: 'kb:view' },
      { name: 'knowledge-actions', labelKey: 'knowledge.tabs.actions', permission: 'kb:view' },
      { name: 'knowledge-faq', labelKey: 'knowledge.tabs.faq', permission: 'kb:view' },
      { name: 'knowledge-vector', labelKey: 'knowledge.tabs.vector', permission: 'vector:view' },
    ],
  },
  {
    key: 'harness', titleKey: 'menu.harness', descKey: 'menuDesc.harness', icon: 'ToolOutlined',
    tabs: [{ name: 'harness-capabilities', labelKey: 'robot.tabs.capabilities', permission: 'harness:view' }],
  },
  {
    key: 'ops', titleKey: 'menu.ops', descKey: 'menuDesc.ops', icon: 'MonitorOutlined',
    tabs: [
      { name: 'ops-alerts', labelKey: 'menuTabs.opsAlerts', permission: 'ops:view' },
      { name: 'ops-performance', labelKey: 'menuTabs.opsPerformance', permission: 'ops:view' },
    ],
  },
  {
    key: 'routing', titleKey: 'menu.routing', descKey: 'menuDesc.routing', icon: 'DeploymentUnitOutlined',
    tabs: [
      { name: 'routing-dashboard', labelKey: 'menuTabs.routingDashboard', permission: 'routing:view' },
      { name: 'routing-local', labelKey: 'menuTabs.routingLocal', permission: 'routing:view' },
      { name: 'routing-cloud', labelKey: 'menuTabs.routingCloud', permission: 'routing:view' },
      { name: 'routing-traces', labelKey: 'menuTabs.routingTraces', permission: 'routing:view' },
    ],
  },
  {
    key: 'system', titleKey: 'menu.system', icon: 'SettingOutlined',
    tabs: [
      { name: 'system-settings', labelKey: 'system.tabs.settings', permission: 'system:edit' },
      { name: 'system-access', labelKey: 'system.tabs.access', permission: 'access:edit' },
    ],
  },
]

export function menuOf(key: string): MenuItem {
  return MENU.find((m) => m.key === key)!
}

/** 菜单里第一个有权限的页面（路由名）；一个都没有返回 undefined */
export function firstTab(key: string, has: (p?: string) => boolean): string | undefined {
  return menuOf(key).tabs.find((t) => has(t.permission))?.name
}

/** 改版前的地址 → 新地址（书签、钉钉里分享过的链接、多标签栏缓存都靠它） */
export const LEGACY_PATHS: Record<string, string> = {
  '/robot': '/agents',
  '/robot/model': `/agents/${DEFAULT_AGENT}/model`,
  '/robot/token': `/agents/${DEFAULT_AGENT}/token`,
  '/robot/preference': '/dialog/attrs',
  '/dialog/preference': '/dialog/attrs',
  '/robot/safety': '/dialog/safety',
  '/robot/memory': '/memory/items',
  '/robot/capabilities': '/harness/capabilities',
  '/chat-records': '/analysis/records',
  '/memory/records': '/analysis/records',
  [`/agents/${DEFAULT_AGENT}/agentic`]: '/dialog/agentic',
}

const page = (path: string, name: string, menu: string, permission: string, titleKey: string, component: RouteRecordRaw['component'], extra: object = {}): RouteRecordRaw =>
  ({ path, name, component, meta: { menu, permission, titleKey, ...extra } }) as RouteRecordRaw

/** 一级菜单的外壳：没有自己的权限，访问根地址时跳到第一个有权限的 tab（由守卫处理） */
const menuShell = (key: string, component: RouteRecordRaw['component'], children: RouteRecordRaw[]): RouteRecordRaw =>
  ({ path: key, name: key, component, meta: { menu: key, titleKey: menuOf(key).titleKey, shell: true }, children }) as RouteRecordRaw

const legacyRedirects: RouteRecordRaw[] = Object.entries(LEGACY_PATHS).map(([from, to]) => ({
  path: from.slice(1),
  redirect: (r: RouteLocation) => ({ path: to, query: r.query }),
}))

export const routes: RouteRecordRaw[] = [
  {
    path: '/login',
    name: 'login',
    component: () => import('@/views/login/index.vue'),
    meta: { public: true, titleKey: 'login.title', noTab: true },
  },
  {
    path: '/',
    name: 'root',
    component: () => import('@/layouts/BasicLayout.vue'),
    children: [
      // ---------- Agent 管理 ----------
      page('agents', 'agents', 'agents', 'agent:view', 'menu.agents', () => import('@/views/agents/index.vue')),
      {
        path: 'agents/:agentId',
        name: 'agent',
        component: () => import('@/views/agents/detail.vue'),
        redirect: (r) => ({ name: 'agent-model', params: r.params }),
        meta: { menu: 'agents', permission: 'agent:view', titleKey: 'agents.detail', hideInMenu: true },
        children: [
          page('model', 'agent-model', 'agents', 'agent:view', 'robot.tabs.model', () => import('@/views/agents/model.vue')),
          page('token', 'agent-token', 'agents', 'agent:view', 'robot.tabs.token', () => import('@/views/agents/token.vue')),
        ],
      },
      // ---------- 对话管理 ----------
      menuShell('dialog', () => import('@/views/dialog/index.vue'), [
        page('attrs', 'dialog-attrs', 'dialog', 'dialog:view', 'menuTabs.dialogAttrs', () => import('@/views/dialog/attrs.vue')),
        page('language', 'dialog-language', 'dialog', 'dialog:view', 'menuTabs.dialogLanguage', () => import('@/views/dialog/language.vue')),
        page('safety', 'dialog-safety', 'dialog', 'dialog:view', 'robot.tabs.safety', () => import('@/views/dialog/safety.vue')),
        page('agentic', 'dialog-agentic', 'dialog', 'agent:view', 'agentic.tab', () => import('@/views/agents/agentic.vue')),
      ]),
      // ---------- 记忆管理 ----------
      menuShell('memory', () => import('@/views/memory/index.vue'), [
        page('settings', 'memory-settings', 'memory', 'memory:view', 'menuTabs.memorySettings', () => import('@/views/memory/settings.vue')),
        page('items', 'memory-items', 'memory', 'memory:view', 'menuTabs.memoryItems', () => import('@/views/memory/items.vue')),
        page('review', 'memory-review', 'memory', 'memory:view', 'menuTabs.memoryReview', () => import('@/views/memory/review.vue')),
        page('performance', 'memory-performance', 'memory', 'memory:view', 'menuTabs.memoryPerformance', () => import('@/views/memory/performance.vue')),
        page('limits', 'memory-limits', 'memory', 'memory:view', 'menuTabs.memoryLimits', () => import('@/views/memory/limits.vue')),
      ]),
      // ---------- 知识库管理 ----------
      {
        path: 'knowledge',
        name: 'knowledge',
        component: () => import('@/views/knowledge/index.vue'),
        meta: { menu: 'knowledge', titleKey: 'menu.knowledge', shell: true },
        children: [
          page('base', 'knowledge-base', 'knowledge', 'kb:view', 'knowledge.tabs.base', () => import('@/views/knowledge/base.vue'), { keepAlive: true }),
          page('sync', 'knowledge-sync', 'knowledge', 'kb:view', 'knowledge.tabs.sync', () => import('@/views/knowledge/sync.vue')),
          page('contributions', 'knowledge-contributions', 'knowledge', 'kb:view', 'knowledge.tabs.contributions', () => import('@/views/knowledge/contributions.vue')),
          page('eval', 'knowledge-eval', 'knowledge', 'kb:view', 'knowledge.tabs.eval', () => import('@/views/knowledge/eval.vue')),
          page('actions', 'knowledge-actions', 'knowledge', 'kb:view', 'knowledge.tabs.actions', () => import('@/views/knowledge/actions.vue')),
          page('faq', 'knowledge-faq', 'knowledge', 'kb:view', 'knowledge.tabs.faq', () => import('@/views/knowledge/faq.vue')),
          page('vector', 'knowledge-vector', 'knowledge', 'vector:view', 'knowledge.tabs.vector', () => import('@/views/knowledge/vector.vue')),
        ],
      },
      page('knowledge/base/:id', 'knowledge-detail', 'knowledge', 'kb:view', 'knowledge.detail.title', () => import('@/views/knowledge/base-detail.vue'), { hideInMenu: true }),
      // ---------- 数据分析 ----------
      {
        path: 'analysis',
        name: 'analysis',
        component: () => import('@/views/analysis/index.vue'),
        meta: { menu: 'analysis', titleKey: 'menu.analysis', shell: true },
        children: [
          page('dept', 'analysis-dept', 'analysis', 'analysis:view', 'analysis.tabs.dept', () => import('@/views/analysis/dept.vue')),
          page('user', 'analysis-user', 'analysis', 'analysis:view', 'analysis.tabs.user', () => import('@/views/analysis/user.vue')),
          page('user-detail', 'analysis-user-detail', 'analysis', 'analysis:view', 'analysis.tabs.userDetail', () => import('@/views/analysis/detail.vue')),
          // 聊天记录查询：自带筛选条件，不显示分析页顶部的时间 / 部门筛选
          page('records', 'analysis-records', 'analysis', 'chat:view', 'menuTabs.records', () => import('@/views/analysis/records.vue'), { keepAlive: true, ownFilters: true }),
        ],
      },
      // ---------- 领导驾驶舱 ----------
      menuShell('insight', () => import('@/views/insight/index.vue'), [
        page('overview', 'insight-overview', 'insight', 'analysis:view', 'insight.tabs.overview', () => import('@/views/insight/overview.vue'), { ownFilters: true }),
        page('flow', 'insight-flow', 'insight', 'analysis:view', 'insight.tabs.flow', () => import('@/views/insight/flow.vue'), { ownFilters: true }),
        page('kb', 'insight-kb', 'insight', 'analysis:view', 'insight.tabs.kb', () => import('@/views/insight/kb-health.vue'), { ownFilters: true }),
        page('engagement', 'insight-engagement', 'insight', 'analysis:view', 'insight.tabs.engagement', () => import('@/views/insight/engagement.vue'), { ownFilters: true }),
        page('depts', 'insight-depts', 'insight', 'analysis:view', 'insight.tabs.depts', () => import('@/views/insight/depts.vue'), { ownFilters: true }),
      ]),
      // ---------- 组织与员工 ----------
      menuShell('org', () => import('@/views/org/index.vue'), [
        page('employees', 'org-employees', 'org', 'analysis:view', 'org.tabs.employees', () => import('@/views/org/employees.vue'), { keepAlive: true }),
        page('families', 'org-families', 'org', 'analysis:view', 'org.tabs.families', () => import('@/views/org/families.vue')),
      ]),
      page('analysis/profile/:userId', 'analysis-user-profile', 'analysis', 'analysis:view', 'analysis.user.profile', () => import('@/views/analysis/profile.vue'), { hideInMenu: true }),
      // ---------- 路由管理（本期演示数据） ----------
      menuShell('routing', () => import('@/views/routing/index.vue'), [
        page('dashboard', 'routing-dashboard', 'routing', 'routing:view', 'menuTabs.routingDashboard', () => import('@/views/routing/dashboard.vue')),
        page('local-models', 'routing-local', 'routing', 'routing:view', 'menuTabs.routingLocal', () => import('@/views/routing/local-models.vue')),
        page('cloud-models', 'routing-cloud', 'routing', 'routing:view', 'menuTabs.routingCloud', () => import('@/views/routing/cloud-models.vue')),
        page('traces', 'routing-traces', 'routing', 'routing:view', 'menuTabs.routingTraces', () => import('@/views/routing/traces.vue')),
      ]),
      // ---------- 告警与性能 ----------
      menuShell('ops', () => import('@/views/ops/index.vue'), [
        page('alerts', 'ops-alerts', 'ops', 'ops:view', 'menuTabs.opsAlerts', () => import('@/views/ops/alerts.vue')),
        page('performance', 'ops-performance', 'ops', 'ops:view', 'menuTabs.opsPerformance', () => import('@/views/ops/performance.vue')),
      ]),
      // ---------- Harness 管理 ----------
      menuShell('harness', () => import('@/views/harness/index.vue'), [
        page('capabilities', 'harness-capabilities', 'harness', 'harness:view', 'robot.tabs.capabilities', () => import('@/views/harness/capabilities.vue')),
      ]),
      // ---------- 系统设置 ----------
      {
        path: 'system',
        name: 'system',
        component: () => import('@/views/system/index.vue'),
        meta: { menu: 'system', titleKey: 'menu.system', shell: true },
        children: [
          page('settings', 'system-settings', 'system', 'system:edit', 'system.tabs.settings', () => import('@/views/system/settings.vue')),
          page('access', 'system-access', 'system', 'access:edit', 'system.tabs.access', () => import('@/views/system/access.vue')),
        ],
      },
      ...legacyRedirects,
      { path: '403', name: '403', component: () => import('@/views/error/403.vue'), meta: { titleKey: 'error.403.title', noTab: true } },
      { path: ':pathMatch(.*)*', name: '404', component: () => import('@/views/error/404.vue'), meta: { titleKey: 'error.404.title', noTab: true } },
    ],
  },
]
