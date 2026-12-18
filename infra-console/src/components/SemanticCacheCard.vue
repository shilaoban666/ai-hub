<script setup lang="ts">
/** 语义缓存（docs/20 §14.3）：开关、匹配阈值、有效期，命中率与最近命中（误命中抽检）。 */
import { computed, onMounted, reactive, ref } from 'vue'
import { message } from 'ant-design-vue'
import { useI18n } from 'vue-i18n'
import { evalApi } from '@/api/eval'
import type { SemanticCacheOverview } from '@/types/eval'
import { usePermission } from '@/composables/usePermission'
import { fmtDateTime, fmtPercent } from '@/utils/format'

const { t } = useI18n()
const { has } = usePermission()
const canEdit = computed(() => has('kb:edit'))
const data = ref<SemanticCacheOverview | null>(null)
const form = reactive({ enabled: false, threshold: 0.95, ttlHours: 24 })
const saving = ref(false)

async function load() {
  data.value = await evalApi.semanticCache().catch(() => null)
  if (data.value) Object.assign(form, { enabled: data.value.enabled, threshold: data.value.threshold, ttlHours: data.value.ttlHours })
}
onMounted(load)
async function save() {
  saving.value = true
  try {
    data.value = await evalApi.saveSemanticCache({ ...form })
    message.success(t('evalPage.cache.saved'))
  } finally {
    saving.value = false
  }
}
async function clear() {
  data.value = await evalApi.clearSemanticCache()
}
</script>

<template>
  <div v-if="data" class="card sc" data-test="semantic-cache">
    <div class="head">
      <strong>{{ $t('evalPage.cache.title') }}</strong>
      <a-tag v-if="!data.available" color="warning">{{ $t('evalPage.cache.noEmbedding') }}</a-tag>
    </div>
    <p class="text-3 small">{{ $t('evalPage.cache.desc') }}</p>
    <div class="row">
      <a-switch v-model:checked="form.enabled" :disabled="!canEdit" data-test="semantic-cache-switch" />
      <span>{{ $t('evalPage.cache.enabled') }}</span>
      <span class="text-3">{{ $t('evalPage.cache.threshold') }}</span>
      <a-input-number v-model:value="form.threshold" :min="0.85" :max="0.99" :step="0.01" size="small" :disabled="!canEdit" />
      <span class="text-3">{{ $t('evalPage.cache.ttl') }}</span>
      <a-input-number v-model:value="form.ttlHours" :min="1" :max="168" size="small" :disabled="!canEdit" />
      <a-button v-if="canEdit" size="small" type="primary" :loading="saving" @click="save">{{ $t('common.save') }}</a-button>
      <a-button v-if="canEdit" size="small" @click="clear">{{ $t('evalPage.cache.clear') }}</a-button>
    </div>
    <div class="stats">
      <span>{{ $t('evalPage.cache.hitRate') }} <strong>{{ fmtPercent(data.hitRate) }}</strong></span>
      <span>{{ $t('evalPage.cache.hits') }} <strong>{{ data.hits }}</strong> / {{ data.lookups }}</span>
      <span>{{ $t('evalPage.cache.entries') }} <strong>{{ data.entries }}</strong></span>
      <span>{{ $t('evalPage.cache.expired') }} <strong>{{ data.expired }}</strong></span>
      <span>{{ $t('evalPage.cache.forgotten') }} <strong>{{ data.forgotten }}</strong></span>
    </div>
    <table v-if="data.recent.length" class="recent">
      <tr><th>{{ $t('evalPage.cache.question') }}</th><th>{{ $t('evalPage.cache.cachedQuestion') }}</th><th>{{ $t('evalPage.cache.similarity') }}</th><th /></tr>
      <tr v-for="(r, i) in data.recent" :key="i">
        <td>{{ r.question }}</td><td>{{ r.cachedQuestion }}</td><td class="mono">{{ r.similarity }}</td>
        <td class="text-3 small">{{ fmtDateTime(new Date(r.at * 1000).toISOString()) }}</td>
      </tr>
    </table>
  </div>
</template>

<style scoped lang="less">
.sc {
  padding: var(--space-4) var(--space-6);
}
.head {
  display: flex;
  align-items: center;
  gap: var(--space-2);
}
.row,
.stats {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: var(--space-3);
  margin: var(--space-2) 0;
}
.small {
  font-size: 12px;
}
.recent {
  width: 100%;
  font-size: 13px;
  th,
  td {
    padding: 4px 6px;
    border-bottom: 1px solid var(--color-border-light);
    text-align: left;
  }
}
</style>
