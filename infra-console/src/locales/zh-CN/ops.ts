export default {
  ops: {
    health: {
      database: '数据库', redis: 'Redis 热缓存', cold: '冷存储', dingtalk: '钉钉长连接', llm: '主模型', embedding: '向量化', vector: '向量库', kbsync: '知识库同步',
      status: { ok: '正常', warn: '降级', down: '不可用', off: '未启用' },
    },
    topo: {
      title: '系统拓扑', tip: '心形 = 组件健康状态，红色标签 = 触发中的告警数，点 ⋮ 看检查明细', alerts: '{n} 条告警', noAlerts: '无告警', admin: '管理后台', adminDesc: '浏览器访问',
      service: '机器人服务', serviceDesc: 'FastAPI · 问答 / 记忆 / 后台接口', connections: '{n} 条连接',
    },
    alerts: {
      level: '级别', title: '告警', source: '来源', count: '次数', firstAt: '首次发生', lastAt: '最近 / 恢复时间',
      levels: { critical: '严重', warning: '警告', info: '提示' },
      status: { firing: '触发中', acked: '已确认', resolved: '已恢复' },
      sources: { system: '系统巡检', memory: '记忆巡检', quota: '额度' },
      healthy: '健康组件', components: '组件健康', trend: '近 7 天告警趋势',
      ack: '确认', acked: '已确认，不再重复通知', ackedBy: '{who} 已确认',
      autoRefresh: '每 15 秒自动刷新 · 系统每 5 分钟巡检一次，条件消失后自动恢复',
    },
    perf: {
      replicaTip: '以下是处理本次请求的服务副本的进程内统计；多副本部署时每个副本各自统计，重启后清零。',
      trend: '近 24 小时趋势（按分钟）', requests: '请求数', errors: '错误数', stagesTitle: '各阶段耗时', stage: '阶段', samples: '样本数',
      process: '进程信息', host: '主机', uptime: '已运行', uptimeValue: '{d} 天 {h} 小时 {m} 分', leader: '负责定时任务', yes: '是', no: '否', dbPool: '数据库连接池',
      stages: {
        total: '总耗时', first_token: '首字', llm: '模型调用', memory_recall: '记忆召回', precheck: '预检查', queue: '排队',
        retrieve_vector: '向量检索', retrieve_bm25: '关键词检索', retrieve_rerank: '重排', card_create: '创建卡片', card_push: '推送卡片',
        directory: '通讯录查询', retrieve_multi: '多路检索', agentic_total: 'Agentic 全程',
      },
    },
  },
}
