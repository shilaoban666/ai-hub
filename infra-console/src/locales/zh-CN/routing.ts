export default {
  routing: {
    demo: { tip: '路由管理尚未接入真实网关，页面为演示数据；启停、副本、权重等修改保存在本浏览器，刷新后仍在。', reset: '恢复演示数据', resetConfirm: '清掉本浏览器保存的修改，恢复初始演示数据？', resetDone: '已恢复初始演示数据' },
    target: { local: '本地 GPU', cloud: '云模型' },
    kpi: { qps: '实时 QPS', tokensToday: '今日 Token', localShare: '本地承载占比', p95: '端到端 P95', errorRate: '错误率', gpuUtil: 'GPU 平均利用率' },
    dashboard: {
      autoRefresh: '每 10 秒自动刷新', screen: '大屏模式', exitScreen: '退出大屏',
      topology: '节点部署流量图', topologyTip: '集群 → Deployment → Pod；Service 默认收起，点 ⋮ 看所在节点等明细',
      flow: 'Token 流向（QPS）', trend: '近 24 小时 Token 量', nodes: 'K8s GPU 节点',
    },
    nodeStatus: { healthy: '正常', busy: '繁忙', degraded: '降级', offline: '离线' },
    topo: {
      replicas: '{n} 副本', restarts: '重启 {n} 次', pods: '{n} 个 Pod', pending: '{n} 个等待调度', ram: '内存', scheduled: 'Pod 调度到节点',
      gateway: '模型网关', nodes: '{n} 台节点', node: '调度节点', nodesLabel: '节点', restartsLabel: '重启次数' },
    node: { gpuUtil: 'GPU', mem: '显存', temp: '温度', empty: '未部署模型' },
    kind: { finetuned: '微调', base: '开源基座', embedding: '向量', rerank: '重排' },
    deploy: { running: '运行中', stopped: '已停止', deploying: '部署中' },
    local: {
      tip: '模型部署在公司 K8s 集群的 GPU 节点上；同名模型的多个版本按灰度权重分流。',
      name: '模型', kind: '类型', nodes: '部署节点', replicas: '副本数', weight: '灰度权重', gpuMem: '显存占用', updatedAt: '更新时间',
      qpsChart: '运行中模型的 QPS 与 P95 耗时', memChart: '各节点显存分配（GB）',
      adjust: '调整', start: '启动', stop: '停止', startConfirm: '启动这个模型？', stopConfirm: '停止后副本数归零，流量会分给同类其它模型或云模型。确定停止？',
      replicasTip: '每个副本占一份显存；为 0 时不接流量。', weightTip: '同名模型多个版本之间的流量比例，用于灰度发布新版本。',
    },
    role: {
      direct: '直连', overflow: '溢出', fallback: '兜底',
      directTip: '指定任务直接走这个云模型', overflowTip: '本地 GPU 满载时把多出来的请求转到这里', fallbackTip: '本地模型出错时自动改走这里',
    },
    cloud: {
      tip: '本地 GPU 优先承载；云模型按角色接住溢出和故障流量。API Key 与价格在「Agent 管理 → 模型配置」维护。',
      usageChart: '今日 Token 与费用', roleChart: '实时流量（按路由角色）',
      model: '模型', role: '路由角色', tokensToday: '今日 Token', costToday: '今日费用', errorRate: '错误率',
    },
    trace: {
      at: '时间', user: '员工', target: '去向', model: '模型', reason: '路由原因', latency: '总耗时', keyword: '员工 / 部门 / 模型 / 节点 / 追踪号',
      calls: '调用次数', byHour: '近 24 小时调用量', latencyDist: '总耗时分布', reasonDist: '路由原因',
      detail: '路由追踪详情', id: '追踪号', agent: 'Agent', waterfall: '耗时分解',
      noContent: '追踪只记录路由与耗时，不保存对话内容。', toRecords: '到聊天记录查询看这位员工的对话',
    },
    reason: { default: '默认路由', gray: '灰度分流', overflow: '本地满载溢出', fallback: '本地失败兜底', sensitive: '敏感内容强制本地' },
    traceStatus: { ok: '成功', fallback: '已兜底', error: '失败' },
    span: { route: '路由决策', local_failed: '本地失败', queue: '排队', first_token: '首字', stream: '流式输出' },
  },
}
