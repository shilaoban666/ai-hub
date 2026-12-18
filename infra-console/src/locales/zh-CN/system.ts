export default {
  system: {
    title: '系统管理', desc: '数据模式、后台权限与操作日志（仅超级管理员）。',
    tabs: { settings: '系统设置', access: '权限管理' },
    settings: {
      dataMode: '数据模式', modes: { demo: '演示', live: '真实' },
      modeDesc: {
        demo: '业务页面全部使用演示数据（部门与人名来自钉钉通讯录快照，对话为模拟），适合给领导展示、培训；登录状态不变，随时可切回。',
        live: '全部使用真实后端数据。',
      },
      fixedDemo: '「路由管理」「告警性能管理」两种模式下都使用演示数据。',
      switched: '已切换到{mode}数据', pinned: '已保存，但当前前端是演示包或固定了数据模式，页面不会切换',
    },
    access: {
      admins: '后台用户', roleGroups: '钉钉角色组授权', logs: '操作日志', sync: '同步通讯录', synced: '同步完成：{d} 个部门、{u} 名员工、{l} 人标记离职', role: '后台角色', source: '来源',
      sources: { manual: '手动授权', auto: '自动映射' }, grant: '授权', revoke: '收回', restoreAuto: '恢复自动', dingtalkAdmin: '钉钉管理员',
      grantTip: '后台用户全部来自钉钉通讯录：钉钉管理员自动成为超级管理员，部门主管自动成为部门负责人（只看本部门）；也可以按人或按钉钉角色组手动授权，离职立即失效。', unbound: '旧后台账号（未绑定钉钉，请按人重新授权）', noGrant: '不授权', autoRule: '钉钉管理员 → 超级管理员；部门主管 → 部门负责人', self: '不能修改自己的权限',
      logCols: { time: '时间', account: '操作人', action: '操作', target: '对象' },
    },
  },
}
