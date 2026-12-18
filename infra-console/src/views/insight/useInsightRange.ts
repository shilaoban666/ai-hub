import { computed } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import dayjs from 'dayjs'

/** 驾驶舱统一时间范围：近 7 / 30 / 90 天，截至昨天（汇总表夜间生成）；写进 URL，可分享给同事 */
export const RANGE_OPTIONS = [7, 30, 90] as const

export function useInsightRange() {
  const route = useRoute()
  const router = useRouter()
  const days = computed<number>({
    get: () => {
      const n = Number(route.query.days)
      return (RANGE_OPTIONS as readonly number[]).includes(n) ? n : 30
    },
    set: (n) => router.replace({ query: { ...route.query, days: String(n) } }),
  })
  const range = computed(() => {
    const end = dayjs().subtract(1, 'day')
    return { start: end.subtract(days.value - 1, 'day').format('YYYY-MM-DD'), end: end.format('YYYY-MM-DD') }
  })
  return { days, range }
}
