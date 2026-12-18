import type { ApiKey, ModelConfig, ModelInfo, PreferenceConfig, Provider, QuotaConfig } from '@/types/models'
import { daysAgo } from '../random'
import { nthEmployee, ROOT_DEPT } from './org'

const ALL_PARAMS: Provider['supportedParams'] = ['temperature', 'topP', 'maxTokens', 'presencePenalty', 'frequencyPenalty']

export const providers: Provider[] = [
  { id: 'p_dashscope', name: '通义千问（阿里云百炼）', type: 'dashscope', baseUrl: 'https://dashscope.aliyuncs.com/compatible-mode/v1', apiKeyId: 'k1', enabled: true, supportedParams: ALL_PARAMS, modelCount: 0 },
  { id: 'p_deepseek', name: 'DeepSeek', type: 'deepseek', baseUrl: 'https://api.deepseek.com/v1', apiKeyId: 'k2', enabled: true, supportedParams: ['temperature', 'topP', 'maxTokens', 'presencePenalty', 'frequencyPenalty'], modelCount: 0 },
  { id: 'p_zhipu', name: '智谱 AI', type: 'zhipu', baseUrl: 'https://open.bigmodel.cn/api/paas/v4', apiKeyId: 'k3', enabled: true, supportedParams: ['temperature', 'topP', 'maxTokens'], modelCount: 0 },
  { id: 'p_moonshot', name: 'Kimi（月之暗面）', type: 'moonshot', baseUrl: 'https://api.moonshot.cn/v1', apiKeyId: 'k4', enabled: false, supportedParams: ['temperature', 'topP', 'maxTokens', 'presencePenalty', 'frequencyPenalty'], modelCount: 0 },
  { id: 'p_doubao', name: '豆包（火山方舟）', type: 'doubao', baseUrl: 'https://ark.cn-beijing.volces.com/api/v3', apiKeyId: null, enabled: false, supportedParams: ['temperature', 'topP', 'maxTokens', 'frequencyPenalty'], modelCount: 0 },
]

export const models: ModelInfo[] = [
  { id: 'qwen-max', name: 'qwen-max', providerId: 'p_dashscope', contextLength: 32768, inputPrice: 0.02, outputPrice: 0.06, tags: ['recommended'], kind: 'chat' },
  { id: 'qwen-plus', name: 'qwen-plus', providerId: 'p_dashscope', contextLength: 131072, inputPrice: 0.0008, outputPrice: 0.002, tags: ['recommended', 'cheap'], kind: 'chat' },
  { id: 'qwen-turbo', name: 'qwen-turbo', providerId: 'p_dashscope', contextLength: 1000000, inputPrice: 0.0003, outputPrice: 0.0006, tags: ['fast', 'cheap'], kind: 'chat' },
  { id: 'text-embedding-v3', name: 'text-embedding-v3', providerId: 'p_dashscope', contextLength: 8192, inputPrice: 0.0005, outputPrice: 0, tags: [], kind: 'embedding', dimension: 1024 },
  { id: 'deepseek-chat', name: 'deepseek-chat', providerId: 'p_deepseek', contextLength: 65536, inputPrice: 0.002, outputPrice: 0.008, tags: ['recommended'], kind: 'chat' },
  { id: 'deepseek-reasoner', name: 'deepseek-reasoner', providerId: 'p_deepseek', contextLength: 65536, inputPrice: 0.004, outputPrice: 0.016, tags: [], kind: 'chat' },
  { id: 'glm-4-plus', name: 'glm-4-plus', providerId: 'p_zhipu', contextLength: 128000, inputPrice: 0.05, outputPrice: 0.05, tags: [], kind: 'chat' },
  { id: 'glm-4-flash', name: 'glm-4-flash', providerId: 'p_zhipu', contextLength: 128000, inputPrice: 0, outputPrice: 0, tags: ['fast', 'cheap'], kind: 'chat' },
  { id: 'embedding-3', name: 'embedding-3', providerId: 'p_zhipu', contextLength: 8192, inputPrice: 0.0005, outputPrice: 0, tags: [], kind: 'embedding', dimension: 2048 },
  { id: 'moonshot-v1-32k', name: 'moonshot-v1-32k', providerId: 'p_moonshot', contextLength: 32768, inputPrice: 0.024, outputPrice: 0.024, tags: [], kind: 'chat' },
  { id: 'doubao-pro-32k', name: 'doubao-pro-32k', providerId: 'p_doubao', contextLength: 32768, inputPrice: 0.0008, outputPrice: 0.002, tags: ['cheap'], kind: 'chat' },
]

export function refreshModelCounts() {
  providers.forEach((p) => (p.modelCount = models.filter((m) => m.providerId === p.id).length))
}
refreshModelCounts()

export const apiKeys: Array<ApiKey & { secret: string }> = [
  { id: 'k1', name: '百炼-生产', providerId: 'p_dashscope', providerName: '', masked: '', secret: 'sk-7f3a9c21d84b4e0f9a6c3b2d1e5fa1b2', enabled: true, createdAt: daysAgo(120).toISOString(), lastUsedAt: new Date().toISOString() },
  { id: 'k2', name: 'DeepSeek-备用', providerId: 'p_deepseek', providerName: '', masked: '', secret: 'sk-2b8e4d6f0a1c3e5b7d9f1a3c5e7b9d0c', enabled: true, createdAt: daysAgo(90).toISOString(), lastUsedAt: daysAgo(1).toISOString() },
  { id: 'k3', name: '智谱-测试', providerId: 'p_zhipu', providerName: '', masked: '', secret: 'a91c3e5f.7b9d1f3a5c7e9b1d3f5a7c9e', enabled: true, createdAt: daysAgo(60).toISOString(), lastUsedAt: daysAgo(6).toISOString() },
  { id: 'k4', name: 'Kimi-评估', providerId: 'p_moonshot', providerName: '', masked: '', secret: 'sk-moon5e7b9d1f3a5c7e9b1d3f5a7c9e1f', enabled: false, createdAt: daysAgo(30).toISOString(), lastUsedAt: null },
]

export function maskSecret(s: string) {
  return `${s.slice(0, 3)}****${s.slice(-4)}`
}
export function publicKey(k: ApiKey & { secret: string }): ApiKey {
  const { secret, ...rest } = k
  return { ...rest, masked: maskSecret(secret), providerName: providers.find((p) => p.id === k.providerId)?.name ?? '-' }
}

export const modelConfig: ModelConfig = {
  modelId: 'qwen-plus',
  params: { temperature: 0.3, topP: 0.8, maxTokens: 2048, presencePenalty: 0, frequencyPenalty: 0 },
  retrieval: { topK: 8, threshold: 0.55, rerank: true, unified: true, recallK: 100, candidates: 150, maxPerDoc: 3, rerankMode: 'on', deptBoost: true },
  fallback: { enabled: true, modelId: 'deepseek-chat' },
  embeddingModelId: 'text-embedding-v3',
}

export const quota: QuotaConfig = {
  monthlyBudget: 5_000_000,
  perUserDaily: 200_000,
  perDialog: 16_000,
  alertAt80: true,
  alertAt100: true,
  notifyUserIds: [nthEmployee(1).id, nthEmployee(2).id],
}

export const preference: PreferenceConfig = {
  persona: {
    name: '企业AI知识库助手',
    avatar: '',
    systemPrompt:
      '你是示例科技的内部知识助手「企业AI知识库助手」。\n请根据知识库内容回答 {员工姓名}（{部门}）的问题：\n- 只依据检索到的资料作答，不编造制度条款\n- 涉及金额、日期时给出出处\n- 无法回答时明确告知并给出联系人',
  },
  style: { tone: 'friendly', length: 'medium', cite: true, markdown: true, stream: true, lengthAdaptive: true, expression: true, voice: '', bannedPhrases: [] },
  welcome: {
    text: '你好，我是企业AI知识库助手 👋 公司制度、报销、IT、行政问题都可以问我。',
    questions: ['年假怎么申请？', '差旅报销标准是多少？', 'VPN 怎么连接？', '会议室怎么预定？'],
  },
  fallback: { text: '抱歉，这个问题我暂时没有找到答案，已帮你记录，稍后会有同事跟进。', transfer: true, contactUserIds: [nthEmployee(8).id] },
  safety: { sensitiveWords: ['薪资明细', '身份证号', '银行卡号'], refuseTopics: ['政治', '股价预测'], contextRounds: 6 },
  scope: { deptIds: [ROOT_DEPT], groupIds: ['g1', 'g4'], activeHours: null },
  card: { templateId: '', contentKey: 'content', feedback: true, suggestions: true, ratingPush: false },
}

export const robotState = { name: '企业AI知识库助手', online: true }
