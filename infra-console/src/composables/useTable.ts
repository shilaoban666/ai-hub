import { computed, reactive, ref, shallowRef } from 'vue'
import type { TablePaginationConfig } from 'ant-design-vue'
import type { PageResult } from '@/types/models'
import { isCanceled } from '@/utils/request'
import { i18n } from '@/locales'

/** 远程分页表格：分页、排序、加载态、错误态 */
export function useTable<T, Q extends object>(fetcher: (q: Q & { page: number; pageSize: number; sortField?: string; sortOrder?: string | null }) => Promise<PageResult<T>>, getQuery: () => Q, pageSize = 20) {
  const list = shallowRef<T[]>([])
  const total = ref(0)
  const loading = ref(false)
  const error = ref<unknown>(null)
  const state = reactive({ page: 1, pageSize, sortField: undefined as string | undefined, sortOrder: null as string | null })
  let seq = 0

  async function load() {
    const my = ++seq
    loading.value = true
    error.value = null
    try {
      const res = await fetcher({ ...getQuery(), page: state.page, pageSize: state.pageSize, sortField: state.sortField, sortOrder: state.sortOrder })
      if (my !== seq) return
      list.value = res.list
      total.value = res.total
    } catch (e) {
      if (!isCanceled(e) && my === seq) error.value = e
    } finally {
      if (my === seq) loading.value = false
    }
  }
  function search() {
    state.page = 1
    return load()
  }
  function onChange(p: TablePaginationConfig, _f: unknown, sorter: any) {
    state.page = p.current ?? 1
    state.pageSize = p.pageSize ?? state.pageSize
    const s = Array.isArray(sorter) ? sorter[0] : sorter
    state.sortField = s?.order ? (s.columnKey ?? s.field) : undefined
    state.sortOrder = s?.order ?? null
    load()
  }
  const pagination = computed<TablePaginationConfig>(() => ({
    current: state.page,
    pageSize: state.pageSize,
    total: total.value,
    showSizeChanger: true,
    pageSizeOptions: ['10', '20', '50', '100'],
    showTotal: (n: number) => i18n.global.t('common.total', { n }),
  }))
  return { list, total, loading, error, state, load, search, onChange, pagination }
}
