/**
 * 构建期环境变量（均可通过 .env.local 覆盖，见 README）。
 * 演示 / 真实数据的切换在运行时完成，见 utils/runtime.ts。
 */
const env = import.meta.env
export const API_BASE = env.VITE_API_BASE || '/api'
export const APP_TITLE = env.VITE_APP_TITLE || '示例科技 · 钉钉 AI 知识库机器人助手'
export const ROUTER_HISTORY = env.VITE_ROUTER_HISTORY === 'hash' ? 'hash' : 'history'
