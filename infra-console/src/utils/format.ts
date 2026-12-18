import dayjs from 'dayjs'
import { i18n } from '@/locales'

const isZh = () => i18n.global.locale.value === 'zh-CN'

/** 按语言格式化日期：zh 2026-09-28 / en Sep 28, 2026 */
export function fmtDate(v?: string | number | Date | null) {
  if (!v) return '-'
  return isZh() ? dayjs(v).format('YYYY-MM-DD') : dayjs(v).format('MMM D, YYYY')
}
export function fmtDateTime(v?: string | number | Date | null) {
  if (!v) return '-'
  return isZh() ? dayjs(v).format('YYYY-MM-DD HH:mm') : dayjs(v).format('MMM D, YYYY HH:mm')
}
export function fmtTime(v?: string | number | Date | null) {
  if (!v) return '-'
  return dayjs(v).format('HH:mm:ss')
}

/** 数字千分位 */
export function fmtNumber(n?: number | null, digits = 0) {
  if (n == null || Number.isNaN(n)) return '-'
  return new Intl.NumberFormat(isZh() ? 'zh-CN' : 'en-US', {
    maximumFractionDigits: digits,
    minimumFractionDigits: digits,
  }).format(n)
}

/** 大数缩写：zh 1.2万 / en 12K */
export function fmtCompact(n?: number | null) {
  if (n == null) return '-'
  return new Intl.NumberFormat(isZh() ? 'zh-CN' : 'en-US', { notation: 'compact', maximumFractionDigits: 1 }).format(n)
}

export function fmtMoney(n?: number | null) {
  if (n == null) return '-'
  return new Intl.NumberFormat(isZh() ? 'zh-CN' : 'en-US', {
    style: 'currency',
    currency: 'CNY',
    maximumFractionDigits: 2,
  }).format(n)
}

export function fmtPercent(n?: number | null, digits = 1) {
  if (n == null || Number.isNaN(n)) return '-'
  return `${(n * 100).toFixed(digits)}%`
}

export function fmtBytes(bytes?: number | null) {
  if (bytes == null) return '-'
  const units = ['B', 'KB', 'MB', 'GB', 'TB']
  let i = 0
  let v = bytes
  while (v >= 1024 && i < units.length - 1) {
    v /= 1024
    i++
  }
  return `${v.toFixed(i === 0 ? 0 : 1)} ${units[i]}`
}

export function fmtDuration(sec: number) {
  const m = Math.floor(sec / 60)
  const s = sec % 60
  if (isZh()) return m ? `${m} 分 ${s} 秒` : `${s} 秒`
  return m ? `${m}m ${s}s` : `${s}s`
}

/** 关键词高亮：先转义再包 <mark>，结果可安全 v-html */
export function escapeHtml(s: string) {
  return s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!)
}
export function highlight(text: string, keyword?: string) {
  const safe = escapeHtml(text || '')
  const words = (keyword || '')
    .split(/\s+/)
    .map((w) => w.trim())
    .filter(Boolean)
  if (!words.length) return safe
  const re = new RegExp(`(${words.map((w) => escapeHtml(w).replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|')})`, 'gi')
  return safe.replace(re, '<mark class="hl">$1</mark>')
}

export function downloadText(filename: string, content: string, mime = 'text/csv;charset=utf-8') {
  const blob = new Blob(['﻿' + content], { type: mime })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

export function toCsv(rows: Array<Record<string, unknown>>, columns: Array<{ key: string; title: string }>) {
  const esc = (v: unknown) => {
    const s = v == null ? '' : String(v)
    return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s
  }
  return [columns.map((c) => esc(c.title)).join(','), ...rows.map((r) => columns.map((c) => esc(r[c.key])).join(','))].join(
    '\n',
  )
}
