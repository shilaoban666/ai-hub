import { computed } from 'vue'
import { useRoute } from 'vue-router'
import dayjs from 'dayjs'
import type { AnalysisQuery } from '@/types/models'
import { defaultRange } from '@/composables/useRangeQuery'

/**
 * 分析页共享筛选（存放在 URL query：start / end / deptIds）。
 * 先算出字符串 key：其他 query（如打开抽屉的 userId）变化时不会触发重新加载。
 */
export function useAnalysisQuery() {
  const route = useRoute()
  let last = ''
  const key = computed(() => {
    // 离开分析页的过渡期间保持原值，避免触发多余请求
    if (last && route.meta.menu !== 'analysis') return last
    const [a, b] = defaultRange(30)
    const s = typeof route.query.start === 'string' ? dayjs(route.query.start) : a
    const e = typeof route.query.end === 'string' ? dayjs(route.query.end) : b
    const deptIds = typeof route.query.deptIds === 'string' && route.query.deptIds ? route.query.deptIds : ''
    last = JSON.stringify([(s.isValid() ? s : a).startOf('day').toISOString(), (e.isValid() ? e : b).endOf('day').toISOString(), deptIds])
    return last
  })
  return computed<AnalysisQuery>(() => {
    const [start, end, deptIds] = JSON.parse(key.value) as [string, string, string]
    return { start, end, deptIds: deptIds ? deptIds.split(',') : undefined }
  })
}
