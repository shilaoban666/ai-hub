export default {
  analysis: {
    desc: '从部门和员工两个维度查看机器人使用情况、员工关注的话题与知识缺口。',
    tabs: { dept: '部门分析', user: '员工总体分析', userDetail: '员工详细分析' },
    weekday: { 1: '周一', 2: '周二', 3: '周三', 4: '周四', 5: '周五', 6: '周六', 7: '周日' },
    col: {
      dept: '部门', members: '人数', active: '活跃人数', sessions: '会话数', hitRate: '命中率', satisfaction: '满意度', tokens: 'Token 消耗',
      user: '员工', lastActive: '最近使用', firstSeen: '首次使用', title: '职位', jobNo: '工号', email: '邮箱', questions: '提问数',
    },
    dept: {
      activeDepts: '活跃部门', sessions: '总会话数', qpu: '人均提问', hitRate: '知识命中率', satisfaction: '满意度',
      hitRateHint: '调用知识库的回答中，找到依据并给出引用的比例（闲聊不计入）', satisfactionHint: '赞 /（赞 + 踩）',
      trend: '部门会话趋势', max5: '最多同时对比 5 个部门', ranking: '部门使用量排行', rankHint: '点击柱子可聚焦该部门的明细，再次点击取消',
      clearFocus: '取消聚焦', heatmap: '部门 × 问题分类', topQuestions: '高频问题 Top 10', hotWords: '热词', unanswered: '未命中问题',
      detail: '部门明细', drill: '查看员工',
    },
    user: {
      activeUsers: '活跃员工', penetration: '渗透率', penetrationHint: '活跃员工 / 范围内员工总数', spu: '人均会话', newUsers: '新增用户',
      trend: '活跃员工趋势', heatmap: '使用时段（星期 × 小时）', distribution: '员工提问次数分布', bucket: '{b} 次', people: '人数',
      detail: '员工明细', searchPh: '姓名 / 工号 / 部门', profile: '员工画像', viewRecords: '查看聊天记录',
      domains: '关注领域', portrait: '用户画像', frequent: '常问问题', recent: '最近会话',
      questions: '提问数', questionsUnit: '提问', qpu: '人均提问', kbRatio: '知识库提问占比', kbRatioHint: '调用了知识库的提问 / 全部提问',
      topicDist: '提问话题分布', topicHint: '按引用部门与关键词归类，归不了的由模型校正', topUsers: '提问最多的员工', topHint: '点击查看员工画像',
      titlePh: '职位', status: { active: '区间内使用过', inactive: '区间内未使用', all: '全部员工' },
      inactiveHint: '「未使用」「全部员工」来自钉钉通讯录，需先在后端运行 scripts\\win\\sync_org.cmd 同步通讯录。',
      detailBtn: '详情', exported: '已导出 {n} 名员工', exportLimit: '共 {total} 名，单次最多导出 {n} 名，请缩小筛选范围', exportFailed: '导出失败，请稍后重试',
    },
    profile: {
      deptBaseline: '部门同事', median: '全员中位', pct: '超过 {n}% 的员工', notFound: '员工不存在或已离职',
      firstSeen: '首次使用', lastActive: '最近使用',
      topicRadar: '话题偏好', topicRadarHint: '该员工各话题提问占比，虚线为同部门同事',
      behaviorRadar: '使用习惯', behaviorRadarHint: '在全体活跃员工中的百分位，虚线为中位数（50）',
      insufficient: '提问少于 {n} 条（当前 {m} 条），暂不生成使用习惯雷达图',
      hours: '提问时段（24 小时）', noSummary: '提问满 20 条后由模型自动生成画像总结。', updatedAt: '画像更新于',
    },
  },
}
