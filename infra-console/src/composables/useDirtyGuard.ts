import { computed, onBeforeUnmount, onMounted, type Ref } from 'vue'
import { onBeforeRouteLeave } from 'vue-router'
import { Modal } from 'ant-design-vue'
import { i18n } from '@/locales'

/** 表单与快照对比；有未保存修改时离开页面弹窗确认 */
export function useDirtyGuard<T>(current: Ref<T | undefined | null>, snapshot: Ref<string>) {
  const dirty = computed(() => !!current.value && JSON.stringify(current.value) !== snapshot.value)
  const beforeUnload = (e: BeforeUnloadEvent) => {
    if (dirty.value) {
      e.preventDefault()
      e.returnValue = ''
    }
  }
  onMounted(() => window.addEventListener('beforeunload', beforeUnload))
  onBeforeUnmount(() => window.removeEventListener('beforeunload', beforeUnload))
  onBeforeRouteLeave(() => {
    if (!dirty.value) return true
    const t = i18n.global.t
    return new Promise<boolean>((resolve) => {
      Modal.confirm({
        title: t('common.leaveTitle'),
        content: t('common.leaveDesc'),
        okText: t('common.leave'),
        cancelText: t('common.stay'),
        onOk: () => resolve(true),
        onCancel: () => resolve(false),
      })
    })
  })
  return { dirty }
}
