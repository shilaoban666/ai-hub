import { computed, shallowRef, watch } from 'vue'
import dayjs from 'dayjs'
import 'dayjs/locale/zh-cn'
import 'dayjs/locale/en'
import zhCN from 'ant-design-vue/es/locale/zh_CN'
import { i18n, loadLocale, type Locale } from '@/locales'
import { useAppStore } from '@/stores/app'

const enLocale = shallowRef<any>(null)

export function useLocaleSetup() {
  const app = useAppStore()
  const current = computed(() => i18n.global.locale.value as Locale)
  watch(
    current,
    async (l) => {
      dayjs.locale(l === 'zh-CN' ? 'zh-cn' : 'en')
      if (l === 'en-US' && !enLocale.value) enLocale.value = (await import('ant-design-vue/es/locale/en_US')).default
    },
    { immediate: true },
  )
  const antdLocale = computed(() => (current.value === 'zh-CN' ? zhCN : enLocale.value ?? zhCN))
  async function setLocale(l: Locale) {
    await loadLocale(l)
    app.locale = l
  }
  return { current, antdLocale, setLocale }
}
