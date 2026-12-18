<script setup lang="ts">
/** 系统设置：数据模式（演示 / 真实）。切换只换数据来源，登录状态不变（登录与本页始终走后端）。 */
import { computed, onMounted, ref } from 'vue'
import { message } from 'ant-design-vue'
import { useI18n } from 'vue-i18n'
import { systemApi } from '@/api/system'
import type { DataMode, SystemSettings } from '@/types/models'
import { BizError } from '@/utils/request'
import { runtime } from '@/utils/runtime'

defineOptions({ name: 'SystemSettings' })
const { t } = useI18n()
const settings = ref<SystemSettings | null>(null)
const draft = ref<DataMode | null>(null)
const saving = ref(false)
const MODES: DataMode[] = ['demo', 'live']

onMounted(async () => {
  settings.value = await systemApi.settings()
  draft.value = settings.value.dataMode
})
const changed = computed(() => !!settings.value && draft.value !== settings.value.dataMode)

async function save() {
  if (!draft.value || !settings.value) return
  saving.value = true
  try {
    const res = await systemApi.saveSettings({ dataMode: draft.value })
    settings.value = { ...settings.value, ...res }
    if (res.dataMode === runtime.dataMode) {
      // 演示包（无后端）或 VITE_DATA_MODE 固定时，生效模式不变：如实提示
      message.success(t('system.settings.pinned'))
      return
    }
    message.success(t('system.settings.switched', { mode: t(`system.settings.modes.${res.dataMode}`) }))
    // 刷新一次让各页面按新来源重新取数（缓存的列表、多标签页都是旧来源的数据）；登录令牌不受影响，不用重新登录
    setTimeout(() => window.location.reload(), 600)
  } catch (e) {
    message.error((e as BizError).message)
  } finally {
    saving.value = false
  }
}
</script>

<template>
  <div class="card settings" data-test="system-settings">
    <a-skeleton v-if="!draft" active />
    <a-form v-else layout="vertical">
      <a-form-item :label="$t('system.settings.dataMode')" :extra="$t('system.settings.fixedDemo')">
        <a-radio-group v-model:value="draft" class="modes" data-test="data-mode">
          <a-radio v-for="m in MODES" :key="m" :value="m" class="mode" :data-test="`mode-${m}`">
            <strong>{{ $t(`system.settings.modes.${m}`) }}</strong>
            <span class="text-3">{{ $t(`system.settings.modeDesc.${m}`) }}</span>
          </a-radio>
        </a-radio-group>
      </a-form-item>
      <a-button type="primary" :disabled="!changed" :loading="saving" data-test="system-save" @click="save">{{ $t('common.save') }}</a-button>
    </a-form>
  </div>
</template>

<style scoped lang="less">
.settings {
  max-width: 820px;
}
.modes {
  display: flex;
  flex-direction: column;
  gap: var(--space-3);
}
.mode {
  display: flex;
  align-items: flex-start;
  :deep(span + span) {
    display: flex;
    flex-direction: column;
    gap: 2px;
  }
}
</style>
