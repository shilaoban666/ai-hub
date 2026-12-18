import { onMounted, ref } from 'vue'
import { message } from 'ant-design-vue'
import { memoryApi } from '@/api/robot'
import type { MemoryConfig } from '@/types/models'
import { i18n } from '@/locales'
import { useDirtyGuard } from './useDirtyGuard'

/**
 * 记忆配置表单（记忆设置、记忆降流与偏好两页共用）：加载、未保存提醒、保存、重置。
 * 两页编辑同一份配置的不同字段，保存时提交整份（后端按字段校验合并）。
 */
export function useMemoryConfig() {
  const conf = ref<MemoryConfig | null>(null)
  const snapshot = ref('')
  const saving = ref(false)
  const { dirty } = useDirtyGuard(conf, snapshot)

  onMounted(async () => {
    const c = await memoryApi.config()
    conf.value = c
    snapshot.value = JSON.stringify(c)
  })

  async function save() {
    if (!conf.value) return
    saving.value = true
    try {
      conf.value = await memoryApi.saveConfig(conf.value)
      snapshot.value = JSON.stringify(conf.value)
      message.success(i18n.global.t('common.saved'))
    } finally {
      saving.value = false
    }
  }
  function reset() {
    conf.value = JSON.parse(snapshot.value)
  }
  return { conf, dirty, saving, save, reset }
}
