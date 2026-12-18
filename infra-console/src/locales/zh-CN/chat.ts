export default {
  chat: {
    desc: '按日期、员工、部门、关键词检索员工与机器人的完整对话。',
    auditTip: '聊天记录涉及员工隐私，你的查看行为将被记录并用于审计。',
    empty: '没有符合条件的聊天记录',
    watermark: '内部资料 严禁外传',
    filter: {
      date: '日期', dept: '部门', user: '员工', keyword: '关键词', keywordPh: '匹配问题与回答，多个词用空格分隔',
      hit: '命中知识库', hitYes: '已命中', hitNo: '未命中', rating: '用户评价', source: '来源',
    },
    col: { user: '员工', dept: '部门', question: '首条问题', messages: '消息数', hits: '命中知识', rating: '评价', source: '来源', startedAt: '开始时间' },
    rating: { up: '赞', down: '踩', none: '未评价' },
    source: { single: '单聊', group: '群聊' },
    detail: {
      title: '会话详情', sessionId: '会话 ID', duration: '持续时长', tokens: '总 Token', latency: '耗时', score: '相似度',
      references: '引用来源（{n}）', openFile: '钉盘打开', openFolder: '所在目录', miss: '未命中', addPending: '加入待补充', pendingAdded: '已加入知识库待补充列表',
    },
    stats: {
      sessions: '会话数', questions: '提问数', kbQuestions: '知识库提问', hitRate: '知识库命中率',
      hitRateHint: '命中 = 调用了知识库且回答有引用；闲聊、通用问题不计入', hits: '命中 {h} / {n}',
      satisfaction: '满意度', votes: '赞 {up} · 踩 {down}', tokens: 'Token 消耗', noKb: '本段对话未涉及公司知识',
    },
    export: {
      started: '导出任务已开始', startedDesc: '完成后会在这里通知你下载', done: '导出完成，共 {n} 条', clickDownload: '点击下载 CSV 文件', failed: '导出失败',
    },
  },
  retrieval: {
    open: '检索过程', title: '检索过程', question: '问题', mode: '链路', defaultMode: '默认链路', result: '结果', hit: '找到依据', miss: '没找到依据',
    perception: '问题理解', queries: '查询', round: '第 {n} 轮', recalled: '召回 {n} 段', candidates: '候选资料（按综合分）',
    doc: '文档', score: '综合分', vector: '语义', bm25: '关键词', status: '结果', cited: '已引用', citations: '最终引用',
    noCitation: '这次回答没有引用知识库', noSnapshot: '这条回答在本功能上线前产生，没有保存检索过程', noKb: '这次回答没有查知识库（闲聊或直接回答）',
  },
}
