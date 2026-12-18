import type { ChatMessage, ChatSession, ChatSessionDetail, Rating, Reference } from '@/types/models'
import { createRng, daysAgo, hashString } from '../random'
import { employees, topDeptOf } from './org'

export interface QA {
  q: string
  a: string
  category: string
  hit: boolean
  docs: Array<{ kbId: string; docName: string }>
}

export const CATEGORIES = ['人事制度', '财务报销', 'IT 支持', '行政后勤', '业务流程', '安全合规']

export const QA_POOL: QA[] = [
  { q: '年假怎么申请？', category: '人事制度', hit: true, docs: [{ kbId: 'kb1', docName: '员工手册 2026版.pdf' }],
    a: '年假申请流程如下：\n\n1. 打开钉钉 → **工作台** → **假勤**\n2. 选择「年假」，填写起止日期与事由\n3. 提交后由直属主管审批，3 天及以上需部门负责人加签\n\n> 入职满 1 年享 5 天年假，满 10 年 10 天，当年未休可顺延至次年 3 月 31 日。' },
  { q: '病假需要提供什么材料？', category: '人事制度', hit: true, docs: [{ kbId: 'kb1', docName: '考勤管理制度.docx' }],
    a: '病假 1 天以内无需材料；**2 天及以上**需在返岗后 3 个工作日内上传二级及以上医院出具的病假条和病历。病假期间工资按当地最低工资标准的 80% 发放。' },
  { q: '加班可以调休吗？', category: '人事制度', hit: true, docs: [{ kbId: 'kb1', docName: '考勤管理制度.docx' }],
    a: '工作日加班与周末加班均可申请调休，调休需在加班后 **3 个月内**使用；法定节假日加班按 3 倍工资结算，不安排调休。' },
  { q: '公积金缴纳比例是多少？', category: '人事制度', hit: true, docs: [{ kbId: 'kb1', docName: '薪酬福利说明.pdf' }],
    a: '公司按基数的 **12%** 为员工缴纳住房公积金，个人同样缴纳 12%。缴纳基数每年 7 月按上一年度月平均工资调整。' },
  { q: '离职交接流程是什么？', category: '人事制度', hit: true, docs: [{ kbId: 'kb1', docName: '员工手册 2026版.pdf' }],
    a: '离职交接分三步：\n\n1. 钉钉提交离职申请，主管审批\n2. 按《离职交接清单》完成工作、资产、账号交接\n3. 最后工作日到 HR 办理离职证明\n\n电脑等资产需交还 IT 并签字确认。' },
  { q: '差旅报销标准是多少？', category: '财务报销', hit: true, docs: [{ kbId: 'kb2', docName: '差旅费管理办法.pdf' }],
    a: '| 城市级别 | 住宿上限 / 晚 | 餐补 / 天 |\n| --- | --- | --- |\n| 一线城市 | 600 元 | 100 元 |\n| 二线城市 | 450 元 | 80 元 |\n| 其他城市 | 350 元 | 60 元 |\n\n超标部分需部门负责人特批。' },
  { q: '报销单多久能到账？', category: '财务报销', hit: true, docs: [{ kbId: 'kb2', docName: '费用报销流程.docx' }],
    a: '报销单审批通过后，财务在 **每周二、周四** 统一付款，一般 3~5 个工作日到账。发票不合规会被退回，请注意查看钉钉通知。' },
  { q: '发票抬头和税号是什么？', category: '财务报销', hit: true, docs: [{ kbId: 'kb2', docName: '开票信息.xlsx' }],
    a: '抬头：**示例科技有限公司**\n税号：91330100MA2XXXXXX8\n\n完整开票信息（地址、电话、开户行）见知识库《开票信息》。' },
  { q: '备用金怎么借？', category: '财务报销', hit: false, docs: [],
    a: '抱歉，我暂时没有找到关于备用金借款的明确规定。建议联系财务部同事确认，或在钉钉「财务服务」中提交咨询。' },
  { q: 'VPN 怎么连接？', category: 'IT 支持', hit: true, docs: [{ kbId: 'kb3', docName: 'VPN 使用指南.md' }],
    a: '1. 在工作台下载「企业安全连接」客户端\n2. 使用钉钉账号扫码登录\n3. 选择就近节点后点击连接\n\n如提示证书错误，请先更新客户端到最新版本。' },
  { q: '电脑密码忘了怎么重置？', category: 'IT 支持', hit: true, docs: [{ kbId: 'kb3', docName: 'IT 常见问题.md' }],
    a: '可通过钉钉工作台 → **IT 服务台** → 「域账号密码重置」自助重置，验证手机号后即可设置新密码。新密码需 8 位以上并包含大小写字母和数字。' },
  { q: '打印机连不上怎么办？', category: 'IT 支持', hit: true, docs: [{ kbId: 'kb3', docName: 'IT 常见问题.md' }],
    a: '请先确认连接的是公司内网（Corp-Office），然后在「设置 → 打印机」中添加 **\\\\print01\\floor-3**。仍无法打印请在 IT 服务台提交工单。' },
  { q: '新电脑怎么申领？', category: 'IT 支持', hit: true, docs: [{ kbId: 'kb3', docName: 'IT 资产管理规范.pdf' }],
    a: '在钉钉提交「IT 资产申领」审批，选择设备型号，经主管和 IT 审批后 3 个工作日内发放。研发岗可申请高配机型。' },
  { q: '会议室怎么预定？', category: '行政后勤', hit: true, docs: [{ kbId: 'kb4', docName: '行政服务指南.docx' }],
    a: '在钉钉 **工作台 → 会议室** 中选择时间段和会议室即可预定，单次最长 4 小时。大会议室（>20 人）需提前 1 天预定。' },
  { q: '门禁卡丢了怎么补办？', category: '行政后勤', hit: true, docs: [{ kbId: 'kb4', docName: '行政服务指南.docx' }],
    a: '请到前台登记并缴纳 20 元工本费，当天即可补办。原卡会立即挂失作废。' },
  { q: '快递可以寄到公司吗？', category: '行政后勤', hit: true, docs: [{ kbId: 'kb4', docName: '行政服务指南.docx' }],
    a: '可以，个人快递统一放在一楼快递柜，取件码会通过短信发送。大件快递请在前台登记后自取。' },
  { q: '停车位怎么申请？', category: '行政后勤', hit: false, docs: [],
    a: '抱歉，知识库中暂时没有停车位申请的相关说明。您可以联系行政部同事咨询。' },
  { q: '合同审批要走哪些节点？', category: '业务流程', hit: true, docs: [{ kbId: 'kb5', docName: '合同管理办法.pdf' }],
    a: '合同审批节点：业务负责人 → 法务 → 财务 → 分管副总。金额超过 **100 万** 需总经理审批。审批通过后到行政部用印。' },
  { q: '用印流程是什么？', category: '业务流程', hit: true, docs: [{ kbId: 'kb5', docName: '印章管理规定.docx' }],
    a: '钉钉提交「用印申请」，附上待盖章文件，审批通过后携带纸质文件到行政部盖章，并在用印登记簿上签字。' },
  { q: '采购申请流程？', category: '业务流程', hit: true, docs: [{ kbId: 'kb5', docName: '采购管理制度.pdf' }],
    a: '单笔 5000 元以下由部门负责人审批；5000 元及以上需走比价流程，至少提供 3 家供应商报价，由采购部审核。' },
  { q: '客户资料可以带回家吗？', category: '安全合规', hit: true, docs: [{ kbId: 'kb6', docName: '信息安全管理制度.pdf' }],
    a: '**不可以**。客户资料属于公司机密信息，禁止拷贝到个人设备或带离办公场所。如需远程办公，请通过 VPN 访问公司系统。' },
  { q: '保密协议有效期多久？', category: '安全合规', hit: true, docs: [{ kbId: 'kb6', docName: '保密协议范本.docx' }],
    a: '保密义务在劳动合同期间及离职后 **2 年内** 持续有效；涉及核心技术的岗位另行约定竞业限制。' },
  { q: '钓鱼邮件怎么识别？', category: '安全合规', hit: true, docs: [{ kbId: 'kb6', docName: '信息安全培训.pptx' }],
    a: '注意以下特征：发件人域名异常、催促紧急操作、要求输入账号密码、附件为压缩包或宏文档。可疑邮件请转发至 security@huaqi.example 。' },
  { q: '公司年会什么时候举办？', category: '行政后勤', hit: false, docs: [],
    a: '抱歉，我暂时没有查到今年年会的安排。年会通知一般会在钉钉「行政通知群」发布，请留意。' },
  { q: '试用期可以请年假吗？', category: '人事制度', hit: true, docs: [{ kbId: 'kb1', docName: '员工手册 2026版.pdf' }],
    a: '试用期内**不享受**年假，可申请事假。转正后按入职时间折算当年年假天数。' },
  { q: '出差住宿发票抬头写错了怎么办？', category: '财务报销', hit: false, docs: [],
    a: '抱歉，我没有找到这个问题的明确答案。建议联系酒店重新开具，或咨询财务部。' },
  { q: '钉钉审批被驳回后怎么修改？', category: 'IT 支持', hit: true, docs: [{ kbId: 'kb3', docName: 'IT 常见问题.md' }],
    a: '在审批详情页点击「重新提交」即可带出原内容修改；也可以撤回后重新发起。' },
  { q: '销售提成怎么计算？', category: '业务流程', hit: true, docs: [{ kbId: 'kb5', docName: '销售激励方案 2026.pdf' }],
    a: '销售提成按回款额阶梯计算：完成率 < 80% 提成 2%，80%~100% 提成 3%，超额部分 5%。每季度结算一次。' },
]

const CAT_WEIGHT: Record<string, number> = {
  研发中心: 1.3, 销售部: 1.1, 客服部: 1.2, 人力资源部: 0.8, 财务部: 0.7, 总经办: 0.3, 行政部: 0.6, 产品部: 1, 市场部: 0.9,
}

const DAYS = 60
const rng = createRng(42)

export const sessions: ChatSession[] = []
;(function generate() {
  let n = 1
  const active = employees.filter(() => rng.bool(0.82))
  for (let d = DAYS - 1; d >= 0; d--) {
    const base = daysAgo(d)
    const weekday = base.getDay()
    const isWeekend = weekday === 0 || weekday === 6
    // 缓慢增长的使用量 + 周末低谷
    const count = Math.round((isWeekend ? 9 : 34) * (0.75 + ((DAYS - d) / DAYS) * 0.6) * rng.float(0.8, 1.2))
    for (let i = 0; i < count; i++) {
      const emp = rng.pick(active)
      const top = topDeptOf(emp.deptId)
      if (!rng.bool(Math.min(1, (CAT_WEIGHT[top.name] ?? 1) * 0.85))) continue
      const qa = rng.pick(QA_POOL)
      const hour = rng.weighted([9, 10, 11, 13, 14, 15, 16, 17, 18, 20, 22], [8, 14, 12, 6, 12, 13, 11, 9, 5, 3, 1])
      const ts = new Date(base)
      ts.setHours(hour, rng.int(0, 59), rng.int(0, 59))
      if (ts.getTime() > Date.now()) continue
      const rounds = rng.weighted([1, 2, 3, 4, 6], [40, 30, 16, 9, 5])
      const rating: Rating = qa.hit ? rng.weighted(['up', 'down', 'none'], [42, 5, 53]) : rng.weighted(['up', 'down', 'none'], [8, 38, 54])
      sessions.push({
        id: `s${String(n++).padStart(5, '0')}`,
        userId: emp.id,
        userName: emp.name,
        avatarColor: emp.avatarColor,
        deptId: emp.deptId,
        deptName: emp.deptName,
        firstQuestion: qa.q,
        messageCount: rounds * 2,
        // 与后端口径一致：命中数 ≤ 调用知识库的回答数 ≤ 提问数（rounds）
        ...(() => {
          const extra = qa.hit ? rng.int(1, 3) : 0 // 保持随机序列不变，其余 Mock 数据不受影响
          const kbCount = qa.hit || n % 2 === 0 ? rounds : rounds - 1
          return { kbCount, hitCount: qa.hit ? Math.max(1, kbCount - (extra === 3 && kbCount > 1 ? 1 : 0)) : 0 }
        })(),
        rating,
        source: rng.bool(0.78) ? 'single' : 'group',
        startedAt: ts.toISOString(),
        durationSec: rounds * rng.int(20, 90),
        totalTokens: rounds * rng.int(900, 2600),
        category: qa.category,
      })
    }
  }
  sessions.sort((a, b) => (a.startedAt < b.startedAt ? 1 : -1))
})()

export const sessionMap = new Map(sessions.map((s) => [s.id, s]))

const FOLLOW_UPS = [
  { q: '需要哪些人审批？', a: '由直属主管审批，特殊情况需部门负责人加签。' },
  { q: '在手机上也能操作吗？', a: '可以，钉钉手机端的操作入口与电脑端一致。' },
  { q: '有模板可以下载吗？', a: '有的，相关模板已上传到知识库，可以在钉钉网盘「公共资料 / 模板」目录下载。' },
  { q: '大概多久能处理完？', a: '正常情况下 1~3 个工作日内处理完成，进度可在钉钉审批中查看。' },
  { q: '好的，谢谢', a: '不客气！还有其他问题随时问我 😊' },
  { q: '如果超过了截止时间怎么办？', a: '超期未处理的需要补充说明原因，并由部门负责人审批后才能继续办理。' },
]

function referencesFor(qa: QA, r: ReturnType<typeof createRng>): Reference[] {
  return qa.docs.map((d, i) => ({
    docId: `doc_${hashString(d.docName) % 100000}`,
    docName: d.docName,
    kbId: d.kbId,
    chunk: qa.a.replace(/[#>*|\-]/g, '').slice(0, 90) + '……',
    score: +(0.92 - i * 0.07 - r.float(0, 0.08)).toFixed(3),
    // 钉盘直达链接（docs/20 §4）：与后端 kb/links.py 同格式
    url: `https://qr.dingtalk.com/page/yunpan?route=previewDentry&spaceId=4246018960&fileId=${168089404217 + (hashString(d.docName) % 1000)}&type=file`,
    folderUrl: 'https://qr.dingtalk.com/page/yunpan?route=previewDentry&spaceId=4246018960&fileId=168089404000&type=folder',
    folderName: d.kbId === 'kb_hr' ? '人事制度' : '公司制度',
  }))
}

/** 按会话 id 确定性生成完整对话 */
export function buildSessionDetail(s: ChatSession): ChatSessionDetail {
  const r = createRng(hashString(s.id))
  const qa = QA_POOL.find((x) => x.q === s.firstQuestion) ?? QA_POOL[0]
  const messages: ChatMessage[] = []
  let t = new Date(s.startedAt).getTime()
  const rounds = s.messageCount / 2
  for (let i = 0; i < rounds; i++) {
    const fu = i === 0 ? null : r.pick(FOLLOW_UPS)
    const q = fu ? fu.q : qa.q
    const a = fu ? fu.a : qa.a
    messages.push({ id: `${s.id}_m${i * 2}`, role: 'user', content: q, createdAt: new Date(t).toISOString() })
    const latency = r.int(600, 3200)
    t += latency
    messages.push({
      id: `${s.id}_m${i * 2 + 1}`,
      role: 'bot',
      content: a,
      createdAt: new Date(t).toISOString(),
      latencyMs: latency,
      tokens: r.int(300, 1400),
      rating: i === rounds - 1 ? s.rating : 'none',
      references: i === 0 || qa.hit ? referencesFor(qa, r) : [],
      hit: qa.hit,
      // 部分回答走了 Agentic（有推理轨迹）
      traceId: i % 2 === 0 ? `tr_${s.id}_${i}` : undefined,
    })
    t += r.int(15, 80) * 1000
  }
  return { ...s, messages }
}

/** 生成一个超长会话（用于验证虚拟滚动） */
export function buildLongSession(): ChatSessionDetail {
  const base = sessions[0]
  const s: ChatSession = { ...base, id: 's_long', messageCount: 400, firstQuestion: QA_POOL[0].q }
  return buildSessionDetail(s)
}

export const categoryOf = (q: string) => QA_POOL.find((x) => x.q === q)?.category ?? '其他'
