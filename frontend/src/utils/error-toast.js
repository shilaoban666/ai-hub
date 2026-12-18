import { ElMessage } from 'element-plus'

const recentErrors = new Map()
const DEDUPE_WINDOW_MS = 3000

/**
 * Extract structured { code, message, hint, action } from an Axios error (T12).
 */
export function extractStructuredError(error, fallback = '操作失败，请稍后重试') {
  const data = error?.response?.data
  if (data && typeof data === 'object') {
    const message =
      (typeof data.message === 'string' && data.message.trim()) ||
      (typeof data.detail === 'string' && data.detail.trim()) ||
      (typeof data.detail?.message === 'string' && data.detail.message.trim()) ||
      error?.friendlyMessage ||
      fallback
    return {
      code: data.error_code || (data.code ? `HTTP_${data.code}` : 'UNKNOWN'),
      message,
      hint: typeof data.hint === 'string' ? data.hint : '',
      action: data.action && typeof data.action === 'object' ? data.action : null,
    }
  }
  return {
    code: 'NETWORK_ERROR',
    message: error?.friendlyMessage || error?.message || fallback,
    hint: '',
    action: null,
  }
}

/**
 * Show a deduplicated error toast so identical errors never pop up 3 times in a row (T12).
 */
export function showDedupedError(errorOrMessage, fallback = '操作失败，请稍后重试') {
  const structured =
    typeof errorOrMessage === 'string'
      ? { code: 'MESSAGE', message: errorOrMessage, hint: '' }
      : extractStructuredError(errorOrMessage, fallback)
  const text = structured.hint ? `${structured.message}（${structured.hint}）` : structured.message
  const now = Date.now()
  const last = recentErrors.get(text) || 0
  if (now - last < DEDUPE_WINDOW_MS) return structured
  recentErrors.set(text, now)
  if (recentErrors.size > 50) {
    for (const [key, ts] of recentErrors.entries()) {
      if (now - ts >= DEDUPE_WINDOW_MS) recentErrors.delete(key)
    }
  }
  ElMessage.error({ message: text, grouping: true })
  return structured
}
