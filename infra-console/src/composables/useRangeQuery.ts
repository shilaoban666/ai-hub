import dayjs, { type Dayjs } from 'dayjs'
import { i18n } from '@/locales'

/** 日期范围快捷项：今天 / 近 7 天 / 近 30 天 / 本月 */
export function rangePresets() {
  const t = i18n.global.t
  return [
    { label: t('common.range.today'), value: [dayjs().startOf('day'), dayjs().endOf('day')] as [Dayjs, Dayjs] },
    { label: t('common.range.last7'), value: [dayjs().subtract(6, 'day').startOf('day'), dayjs().endOf('day')] as [Dayjs, Dayjs] },
    { label: t('common.range.last30'), value: [dayjs().subtract(29, 'day').startOf('day'), dayjs().endOf('day')] as [Dayjs, Dayjs] },
    { label: t('common.range.thisMonth'), value: [dayjs().startOf('month'), dayjs().endOf('day')] as [Dayjs, Dayjs] },
  ]
}
export function defaultRange(days = 7): [Dayjs, Dayjs] {
  return [dayjs().subtract(days - 1, 'day').startOf('day'), dayjs().endOf('day')]
}
export function toIsoRange(r?: [Dayjs, Dayjs] | null) {
  if (!r) return {}
  return { start: r[0].startOf('day').toISOString(), end: r[1].endOf('day').toISOString() }
}
export function fromQueryRange(start?: unknown, end?: unknown): [Dayjs, Dayjs] | null {
  if (typeof start !== 'string' || typeof end !== 'string') return null
  const a = dayjs(start)
  const b = dayjs(end)
  return a.isValid() && b.isValid() ? [a, b] : null
}
