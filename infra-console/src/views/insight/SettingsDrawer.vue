<script setup lang="ts">
/** 驾驶舱口径设置：投入度权重（合计 1）、节省工时分钟数、最小聚合人数、领导周报。 */
import { computed, ref, watch } from 'vue'
import { message } from 'ant-design-vue'
import { useI18n } from 'vue-i18n'
import UserSelect from '@/components/UserSelect.vue'
import { insightApi } from '@/api/insight'
import { WEIGHT_KEYS, type InsightSettings } from '@/types/insight'

const open = defineModel<boolean>('open', { default: false })
const { t } = useI18n()
const form = ref<InsightSettings | null>(null)
const saving = ref(false)
const sum = computed(() => Math.round(WEIGHT_KEYS.reduce((s, k) => s + (form.value?.weights[k] ?? 0), 0) * 100) / 100)

watch(open, async (v) => {
  if (v) form.value = await insightApi.settings()
})

async function save() {
  if (!form.value) return
  if (Math.abs(sum.value - 1) > 0.01) {
    message.warning(t('insight.settings.sumHint', { sum: sum.value }))
    return
  }
  saving.value = true
  try {
    form.value = await insightApi.saveSettings(form.value)
    message.success(t('common.saved'))
    open.value = false
  } finally {
    saving.value = false
  }
}
</script>

<template>
  <a-drawer v-model:open="open" :title="$t('insight.settings.title')" :width="480" data-test="insight-settings-drawer">
    <a-skeleton v-if="!form" active />
    <a-form v-else layout="vertical">
      <h4>{{ $t('insight.settings.weights') }} <span class="text-3 small" :class="{ bad: Math.abs(sum - 1) > 0.01 }">{{ $t('insight.settings.sum', { sum }) }}</span></h4>
      <div class="grid2">
        <a-form-item v-for="k in WEIGHT_KEYS" :key="k" :label="$t(`insight.weight.${k}`)">
          <a-input-number v-model:value="form.weights[k]" :min="0" :max="1" :step="0.05" class="w-full" />
        </a-form-item>
      </div>
      <div class="grid2">
        <a-form-item :label="$t('insight.settings.savedMinutes')" :extra="$t('insight.settings.savedMinutesHint')">
          <a-input-number v-model:value="form.savedMinutes" :min="0" :max="240" class="w-full" data-test="saved-minutes" />
        </a-form-item>
        <a-form-item :label="$t('insight.settings.minGroup')" :extra="$t('insight.settings.minGroupHint')">
          <a-input-number v-model:value="form.minGroup" :min="1" :max="50" class="w-full" />
        </a-form-item>
      </div>
      <h4>{{ $t('insight.settings.report') }}</h4>
      <a-form-item>
        <a-switch v-model:checked="form.report.enabled" size="small" /> <span>{{ $t('insight.settings.reportEnabled') }}</span>
      </a-form-item>
      <a-form-item :label="$t('insight.settings.reportUsers')">
        <UserSelect v-model="form.report.userIds" />
      </a-form-item>
      <div class="grid2">
        <a-form-item :label="$t('insight.settings.weekday')">
          <a-select v-model:value="form.report.weekday" :options="[1, 2, 3, 4, 5, 6, 7].map((d) => ({ value: d, label: $t(`insight.weekdays.${d}`) }))" />
        </a-form-item>
        <a-form-item :label="$t('insight.settings.time')">
          <a-input v-model:value="form.report.time" placeholder="08:45" />
        </a-form-item>
      </div>
    </a-form>
    <template #footer>
      <a-button type="primary" :loading="saving" data-test="insight-settings-save" @click="save">{{ $t('common.save') }}</a-button>
    </template>
  </a-drawer>
</template>

<style scoped>
.grid2 {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 0 12px;
}
.bad {
  color: var(--color-error);
}
</style>
