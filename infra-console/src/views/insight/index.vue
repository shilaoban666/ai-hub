<script setup lang="ts">
/** 领导驾驶舱外壳：五个页签 + 口径设置 + 立即重算（docs/17 §7）。 */
import { ref } from 'vue'
import { message } from 'ant-design-vue'
import { useI18n } from 'vue-i18n'
import { InfoCircleOutlined, ReloadOutlined, SettingOutlined } from '@ant-design/icons-vue'
import MenuPage from '@/components/MenuPage.vue'
import { insightApi } from '@/api/insight'
import { usePermission } from '@/composables/usePermission'
import SettingsDrawer from './SettingsDrawer.vue'

defineOptions({ name: 'InsightIndex' })
const { t } = useI18n()
const { has } = usePermission()
const settingsOpen = ref(false)
const rebuilding = ref(false)

async function rebuild() {
  rebuilding.value = true
  try {
    const res = await insightApi.rebuild(1)
    message.success(t('insight.rebuilt', { n: res.questions ?? 0 }))
    setTimeout(() => location.reload(), 400)
  } finally {
    rebuilding.value = false
  }
}
</script>

<template>
  <MenuPage menu="insight">
    <template #extra>
      <a-tooltip :title="$t('insight.privacyTip')">
        <span class="text-3 small note"><InfoCircleOutlined /> {{ $t('insight.dataNote') }}</span>
      </a-tooltip>
      <a-button v-if="has('system:edit')" size="small" :loading="rebuilding" data-test="insight-rebuild" @click="rebuild">
        <ReloadOutlined /> {{ $t('insight.rebuild') }}
      </a-button>
      <a-button size="small" data-test="insight-settings" @click="settingsOpen = true"><SettingOutlined /> {{ $t('insight.settings.title') }}</a-button>
      <!-- 抽屉放在插槽里：页面必须是单根节点，否则外层路由的 Transition（out-in）切页会卡住 -->
      <SettingsDrawer v-model:open="settingsOpen" />
    </template>
  </MenuPage>
</template>

<style scoped>
.note {
  margin-right: 8px;
}
</style>
