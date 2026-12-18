<script setup lang="ts">
/** 记忆系统管理 → 记忆设置：开关与灰度、容量与时效、反思整合与归档。降流与偏好守门在「记忆降流与偏好」页。 */
import { computed, onMounted, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { robotApi } from '@/api/robot'
import type { ModelInfo } from '@/types/models'
import FooterToolbar from '@/components/FooterToolbar.vue'
import UserSelect from '@/components/UserSelect.vue'
import { useMemoryConfig } from '@/composables/useMemoryConfig'
import { usePermission } from '@/composables/usePermission'

defineOptions({ name: 'MemorySettings' })
const { tm } = useI18n()
const { has } = usePermission()
const canEdit = computed(() => has('memory:edit'))

const { conf, dirty, saving, save, reset } = useMemoryConfig()
const chatModels = ref<ModelInfo[]>([])
const commandList = computed(() => (tm('robot.memory.cmdList') as unknown as string[]) ?? [])
onMounted(async () => {
  chatModels.value = (await robotApi.models().catch(() => [])).filter((m) => m.kind === 'chat')
})
</script>

<template>
  <div class="memory-page" data-test="memory-settings">
    <a-skeleton v-if="!conf" active :paragraph="{ rows: 10 }" class="card" />
    <div v-else class="layout">
      <div class="main">
        <a-form layout="vertical" class="form" :disabled="!canEdit">
          <section class="card">
            <div class="head">
              <div>
                <h3 class="card-title">{{ $t('robot.memory.title') }}</h3>
                <p class="text-3 desc">{{ $t('robot.memory.desc') }}</p>
              </div>
              <label class="flex"><a-switch v-model:checked="conf.enabled" data-test="memory-enabled" /> {{ $t('robot.memory.enabled') }}</label>
            </div>
            <div class="switches">
              <label class="flex">
                <a-switch v-model:checked="conf.groupChats" size="small" data-test="memory-group" />
                <span>{{ $t('robot.memory.groupChats') }}</span>
                <span class="text-3 small">{{ $t('robot.memory.groupChatsHint') }}</span>
              </label>
              <label class="flex">
                <a-switch v-model:checked="conf.autoExtract" size="small" data-test="memory-auto" />
                <span>{{ $t('robot.memory.autoExtract') }}</span>
                <span class="text-3 small">{{ $t('robot.memory.autoExtractHint') }}</span>
              </label>
            </div>
            <div v-if="conf.autoExtract" class="grid2 mt">
              <a-form-item :label="$t('robot.memory.pilotUsers')" :extra="$t('robot.memory.pilotHint')">
                <UserSelect v-model="conf.pilotUsers" />
              </a-form-item>
              <a-form-item :label="$t('robot.memory.extractModel')">
                <a-select v-model:value="conf.extractModelId" data-test="memory-model">
                  <a-select-option value="">{{ $t('robot.memory.followPrimary') }}</a-select-option>
                  <a-select-option v-for="m in chatModels" :key="m.id" :value="m.id">{{ m.name }}</a-select-option>
                </a-select>
              </a-form-item>
              <a-form-item :label="$t('robot.memory.autoConfirm')" :extra="$t('robot.memory.thresholdHint')">
                <a-input-number v-model:value="conf.autoConfirm" :min="0" :max="1" :step="0.05" data-test="memory-auto-confirm" />
              </a-form-item>
              <a-form-item :label="$t('robot.memory.reviewThreshold')">
                <a-input-number v-model:value="conf.reviewThreshold" :min="0" :max="conf.autoConfirm" :step="0.05" data-test="memory-review-threshold" />
              </a-form-item>
              <a-form-item :label="$t('robot.memory.notifyAuto')" :extra="$t('robot.memory.notifyAutoHint')">
                <a-switch v-model:checked="conf.notifyAuto" size="small" data-test="memory-notify" />
              </a-form-item>
            </div>
          </section>

          <section class="card">
            <h3 class="card-title">{{ $t('robot.memory.limits') }}</h3>
            <div class="grid3">
              <a-form-item :label="$t('robot.memory.maxItems')">
                <a-input-number v-model:value="conf.maxItems" :min="1" :max="200" class="w-full" data-test="memory-max" />
              </a-form-item>
              <a-form-item :label="$t('robot.memory.budgetTokens')">
                <a-input-number v-model:value="conf.budgetTokens" :min="0" :max="2000" :step="50" class="w-full" />
              </a-form-item>
              <a-form-item :label="$t('robot.memory.ttlDays')" :extra="$t('robot.memory.ttlHint')">
                <a-input-number v-model:value="conf.ttlDays" :min="0" :max="3650" class="w-full" />
              </a-form-item>
            </div>
            <div class="switches">
              <label class="flex">
                <a-switch v-model:checked="conf.semanticRecall" size="small" data-test="memory-semantic" />
                <span>{{ $t('robot.memory.semanticRecall') }}</span>
                <span class="text-3 small">{{ $t('robot.memory.semanticRecallHint') }}</span>
              </label>
              <label v-if="conf.semanticRecall" class="flex">
                <span>{{ $t('robot.memory.semanticMinSim') }}</span>
                <a-input-number v-model:value="conf.semanticMinSim" :min="0" :max="1" :step="0.05" size="small" />
              </label>
              <label class="flex">
                <a-switch v-model:checked="conf.rollingSummary" size="small" data-test="memory-summary" />
                <span>{{ $t('robot.memory.rollingSummary') }}</span>
                <span class="text-3 small">{{ $t('robot.memory.rollingSummaryHint') }}</span>
              </label>
            </div>
          </section>

          <section class="card">
            <h3 class="card-title">{{ $t('robot.memory.lifecycle') }}</h3>
            <div class="switches">
              <label class="flex">
                <a-switch v-model:checked="conf.reflect" size="small" data-test="memory-reflect" />
                <span>{{ $t('robot.memory.reflect') }}</span>
                <span class="text-3 small">{{ $t('robot.memory.reflectHint') }}</span>
              </label>
              <label class="flex">
                <a-switch v-model:checked="conf.reflectLLM" size="small" :disabled="!conf.reflect" />
                <span>{{ $t('robot.memory.reflectLLM') }}</span>
                <span class="text-3 small">{{ $t('robot.memory.reflectLLMHint') }}</span>
              </label>
            </div>
            <div v-if="conf.reflect && conf.reflectLLM" class="grid2 mt">
              <a-form-item :label="$t('robot.memory.reflectMinFacts')">
                <a-input-number v-model:value="conf.reflectMinFacts" :min="2" :max="200" class="w-full" />
              </a-form-item>
              <a-form-item :label="$t('robot.memory.reflectModel')">
                <a-select v-model:value="conf.reflectModelId">
                  <a-select-option value="">{{ $t('robot.memory.followPrimary') }}</a-select-option>
                  <a-select-option v-for="m in chatModels" :key="m.id" :value="m.id">{{ m.name }}</a-select-option>
                </a-select>
              </a-form-item>
            </div>
            <div class="grid3 mt">
              <a-form-item :label="$t('robot.memory.decayDays')" :extra="$t('robot.memory.decayHint')">
                <a-input-number v-model:value="conf.decayDays" :min="0" :max="3650" class="w-full" />
              </a-form-item>
              <a-form-item :label="$t('robot.memory.archiveAfterDays')" :extra="$t('robot.memory.archiveHint')">
                <a-input-number v-model:value="conf.archiveAfterDays" :min="1" :max="3650" class="w-full" />
              </a-form-item>
              <a-form-item :label="$t('robot.memory.chatArchiveDays')" :extra="$t('robot.memory.chatArchiveHint')">
                <a-input-number v-model:value="conf.chatArchiveDays" :min="0" :max="3650" class="w-full" data-test="memory-chat-archive" />
              </a-form-item>
            </div>
          </section>

        </a-form>
      </div>
      <aside class="side">
        <section class="card">
          <h3 class="card-title">{{ $t('robot.memory.commands') }}</h3>
          <ul class="cmds">
            <li v-for="c in commandList" :key="c"><code>{{ c }}</code></li>
          </ul>
        </section>
      </aside>
    </div>
    <FooterToolbar :visible="dirty && canEdit" :saving="saving" @save="save" @reset="reset" />
  </div>
</template>

<style scoped lang="less">
.memory-page {
  padding-bottom: 72px;
}
.layout {
  display: grid;
  grid-template-columns: minmax(0, 1fr) 340px;
  gap: var(--space-4);
  align-items: start;
}
@media (max-width: 1200px) {
  .layout {
    grid-template-columns: 1fr;
  }
}
.main .card + .card,
.form .card + .card,
.side .card + .card {
  margin-top: var(--space-4);
}
.form + .card,
.gov {
  margin-top: var(--space-4);
}
.head {
  display: flex;
  justify-content: space-between;
  align-items: flex-start;
  gap: var(--space-4);
}
.desc {
  margin: 4px 0 0;
}
.switches {
  display: flex;
  flex-direction: column;
  gap: var(--space-2);
  margin-top: var(--space-3);
  .flex {
    gap: var(--space-2);
    flex-wrap: wrap;
  }
}
.grid2 {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 0 var(--space-4);
}
.grid3 {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 0 var(--space-4);
}
@media (max-width: 760px) {
  .grid2,
  .grid3 {
    grid-template-columns: 1fr;
  }
}
.w-full {
  width: 100%;
}
.mt {
  margin-top: var(--space-3);
}
.small {
  font-size: 12px;
}
.cmds {
  margin: 0;
  padding-left: 18px;
  li + li {
    margin-top: 6px;
  }
}
</style>
