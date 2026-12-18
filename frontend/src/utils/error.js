import { extractStructuredError, showDedupedError } from '@/utils/error-toast'
import { trackUxEvent } from '@/utils/ux-telemetry'

/**
 * 获取友好的错误提示信息
 * @param {Error} error - axios 错误对象
 * @param {string} fallback - 默认提示信息
 * @returns {string} 友好的错误提示
 */
export function getErrorMessage(error, fallback = '操作失败') {
  return extractStructuredError(error, fallback).message
}

/**
 * 显示去重后的结构化错误提示，并上报页面错误埋点 (T12 + T23)
 * @param {Error} error - axios 错误对象
 * @param {string} fallback - 默认提示信息
 */
export function showError(error, fallback = '操作失败') {
  const structured = showDedupedError(error, fallback)
  trackUxEvent({
    event_type: 'page_error',
    page: typeof window !== 'undefined' ? window.location.pathname : '',
    error_code: structured.code,
    detail: structured.message?.slice(0, 200),
  })
}
