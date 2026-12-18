export default {
  insight: {
    tabs: { overview: '总览', flow: '知识流通', kb: '知识库健康', engagement: '员工投入度', depts: '部门对比' },
    dataNote: '数据截至昨天', privacyTip: '驾驶舱只用汇总数据：不展示个人提问原文；聚合人数不足的格子不显示；分析豁免名单不参与统计。',
    rebuild: '立即重算昨天', rebuilt: '已重算，共 {n} 条提问',
    lastDays: '近 {n} 天', vsPrev: '较上期', rangeText: '{start} ~ {end} · 在职员工 {n} 人', trend: '近 12 周趋势',
    highlights: '本周要点', noHighlights: '暂无明显变化', agentLive: '{name} · 实时',
    kpi: {
      effectiveRate: '有效解决率', coverage: '覆盖员工率', crossDeptRate: '跨部门知识自助率', satisfaction: '满意度',
      savedHours: '节省工时（估算）', weeklyActive: '周活跃员工', kbCoverage: '知识覆盖率', perCapitaWeekly: '人均业务提问 / 周', bizQuestions: '业务提问',
    },
    kpiHint: {
      effectiveRate: '有效回答 ÷ 业务提问；有效 = 有引用、没被 👎、10 分钟内没有相近的重问',
      coverage: '近 30 天提过业务问题的员工 ÷ 在职员工（不含分析豁免）',
      crossDeptRate: '引用了「非提问人部门」知识库的有效回答 ÷ 业务提问：越高说明越多人不用找人就拿到了别的部门的知识',
      satisfaction: '👍 ÷（👍 + 👎）', savedHours: '有效回答数 × 每次 {minutes} 分钟 ÷ 60（分钟数可在「口径设置」里改）',
      weeklyActive: '近 7 天提过业务问题的员工数', kbCoverage: '调用知识库且有引用的回答 ÷ 调用知识库的回答',
      perCapitaWeekly: '近 7 天业务提问 ÷ 在职员工', bizQuestions: '话题不是「闲聊其他」的提问',
    },
    settings: {
      title: '口径设置', weights: '投入度指数权重', sum: '合计 {sum}', sumHint: '权重合计需要等于 1（当前 {sum}）',
      savedMinutes: '每次有效回答节省（分钟）', savedMinutesHint: '「节省工时」= 有效回答 × 分钟数，默认 8 分钟',
      minGroup: '最小聚合人数', minGroupHint: '少于这么多人的格子 / 部门不显示数字，防止反推个人',
      report: '领导周报', reportEnabled: '每周推送钉钉周报（只有聚合数字，不含个人姓名与提问原文）', reportUsers: '接收人',
      weekday: '发送日', time: '发送时间',
    },
    weekdays: { 1: '周一', 2: '周二', 3: '周三', 4: '周四', 5: '周五', 6: '周六', 7: '周日' },
    weight: {
      activeDays: '活跃天数率', bizQuestions: '业务提问数', bizShare: '业务提问占比', specificity: '提问具体度',
      breadth: '话题广度', newTopics: '新话题探索', roleCoverage: '岗位知识覆盖',
    },
    flow: {
      hint: '行 = 提问部门，列 = 知识来源部门；对角线（本部门）已淡化',
      matrix: '跨部门知识调用矩阵', sankey: '知识流向', output: '部门知识输出指数', source: '知识来源', asker: '提问部门',
      hidden: '人数不足 {n} 人，不显示', cell: '有效回答 {n} 次', dept: '部门', cites: '被其他部门有效引用', docs: '文档数', index: '输出指数',
    },
    gap: {
      board: '知识缺口', hint: '没得到有效回答的同类问题；负责部门补充文档后标记「已补充」，系统会用问题回测，命中即「已验证」',
      title: '代表问题', unresolved: '未解决', users: '人数', depts: '提问部门', owner: '负责部门', lastAt: '最近出现',
      status: { open: '待处理', filled: '已补充', verified: '已验证', ignored: '已忽略' },
      assign: '指派', markFilled: '已补充', ignore: '忽略', reopen: '重新打开', verifiedNow: '回测命中，已验证',
      closeP50: '闭环时长中位数 {h} 小时', closeHours: '{h} 小时闭环', empty: '没有知识缺口',
    },
    kb: {
      quality: '检索质量（近 7 天找到答案）', qualityHint: '员工走知识库的提问里命中文档的比例；点开看本周最差问题', qualityMom: '比上周',
      cites: '引用次数', coldRate: '冷文档占比', coldHint: '近 90 天没被引用过的当前版本文档 ÷ 全部文档', docs: '当前文档数',
      latency: '知识更新延迟 P50', latencyHint: '钉盘修改时间 → 可检索时间', hours: '小时', bases: '各知识库引用与冷文档',
      failures: '同步失败原因', topDocs: '文档引用 Top 20', doc: '文档', kb: '知识库', askedBy: '提问部门',
      fail: {
        no_permission: '无权限', scanned_pdf: '扫描件', encrypted: '加密文件', object_missing: '原文件丢失', unknown: '其它',
        parse_failed: '解析失败', too_large: '文件过大', unsupported_type: '不支持的格式', corrupted: '文件损坏',
      },
    },
    quadrant: { core: '骨干', precise: '精准但少用', shallow: '常用但浅', attention: '需要关注' },
    engage: {
      hint: '分位数在「岗位族 + 入职时长」组内计算，人数不足逐级放宽到部门 / 全公司',
      scatter: '四象限：活跃度 × 提问质量', activity: '活跃度（组内分位）', quality: '提问质量（组内分位）',
      index: '投入度指数', biz: '业务提问', signals: '需要关注的信号',
      signalsHint: '每条信号都附证据与可能原因，用于辅导和改进知识库，不作为绩效依据',
      signal: '信号', evidence: '证据', advice: '建议动作', firstAt: '首次出现', new: '新出现', note: '备注',
      knowledgeGap: '主要是知识缺口', noSignals: '暂无需要关注的信号', onboarding: '新人上手曲线',
      onboardingHint: '近 180 天入职的 {n} 名新人：岗位知识覆盖率随入职天数的变化，灰带为同岗位新人 P25 ~ P75', dayN: '第 {n} 天',
    },
    signal: {
      silent: '长期沉默', chitchat: '只闲聊', repeat: '答了还问', slow_onboarding: '上手偏慢', poor_experience: '体验不佳', high_potential: '高潜力',
    },
    signalStatus: { open: '待处理', following: '跟进中', resolved: '已处理' },
    dept: {
      hint: '人数少于 {n} 人的部门不显示指标', radar: '部门雷达', ranking: '部门排行', members: '在职人数', biz: '业务提问',
      activeRate: '活跃率', effectiveRate: '有效解决率', crossOut: '跨部门输出', kbCoverage: '知识覆盖', satisfaction: '满意度', hidden: '人数不足',
    },
  },
}
