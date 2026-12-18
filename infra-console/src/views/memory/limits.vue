<script setup lang="ts">
/**
 * 记忆系统管理 → 记忆降流与偏好：
 * 运行状态（模式、召回熔断、今日记忆模型用量、被限流次数）、降流设置（运行模式、写入限流、模型每日预算、召回告警阈值与通知人）、
 * 偏好守门（不记录的员工、不记录的词）。配置与「记忆设置」是同一份，各管各的字段。
 */
import { computed, onMounted, ref } from 'vue'
import { ReloadOutlined } from '@ant-design/icons-vue'
import { memoryApi } from '@/api/robot'
import type { MemoryGovernance } from '@/types/models'
import FooterToolbar from '@/components/FooterToolbar.vue'
import UserSelect from '@/components/UserSelect.vue'
import { useMemoryConfig } from '@/composables/useMemoryConfig'
import { usePermission } from '@/composables/usePermission'
import { fmtNumber } from '@/utils/format'

defineOptions({ name: 'MemoryLimits' })
const { has } = usePermission()
const canEdit = computed(() => has('memory:edit'))
const MODES = ['normal', 'readonly', 'off'] as const

const { conf, dirty, saving, save, reset } = useMemoryConfig()

const gov = ref<MemoryGovernance | null>(null)
const loading = ref(false)
async function loadStatus() {
  loading.value = true
  try {
    gov.value = await memoryApi.governance()
  } catch {
    // 拿不到运行状态不影响改配置
  } finally {
    loading.value = false
  }
}
onMounted(loadStatus)

const budget = computed(() => {
  const l = gov.value?.limits
  if (!l || !l.llmBudget) return null
  return { used: Math.max(0, l.llmUsedToday), total: l.llmBudget, percent: Math.min(100, Math.round((Math.max(0, l.llmUsedToday) / l.llmBudget) * 100)) }
})
</script>

<template>
  <div class="limits-page" data-test="memory-limits">
    <a-skeleton v-if="!conf" active :paragraph="{ rows: 10 }" class="card" />
    <div v-else class="layout">
      <a-form layout="vertical" class="form" :disabled="!canEdit">
        <section class="card">
          <h3 class="card-title">{{ $t('robot.memory.governance') }}</h3>
          <a-form-item :label="$t('robot.memory.mode')" :extra="$t('robot.memory.modeHint')">
            <a-radio-group v-model:value="conf.mode" button-style="solid" data-test="memory-mode">
              <a-radio-button v-for="m in MODES" :key="m" :value="m">{{ $t(`robot.memory.modes.${m}`) }}</a-radio-button>
            </a-radio-group>
          </a-form-item>
          <div class="grid3">
            <a-form-item :label="$t('robot.memory.writesPerHour')" :extra="$t('robot.memory.zeroUnlimited')">
              <a-input-number v-model:value="conf.writesPerHour" :min="0" :max="1000" class="w-full" />
            </a-form-item>
            <a-form-item :label="$t('robot.memory.llmDailyTokens')" :extra="$t('robot.memory.zeroUnlimited')">
              <a-input-number v-model:value="conf.llmDailyTokens" :min="0" :max="100000000" :step="10000" class="w-full" />
            </a-form-item>
            <a-form-item :label="$t('robot.memory.alertRecallP95Ms')">
              <a-input-number v-model:value="conf.alertRecallP95Ms" :min="5" :max="10000" class="w-full" addon-after="ms" />
            </a-form-item>
          </div>
          <a-form-item :label="$t('robot.memory.alertUserIds')" :extra="$t('robot.memory.alertHint')">
            <UserSelect v-model="conf.alertUserIds" />
          </a-form-item>
        </section>

        <section class="card">
          <h3 class="card-title">{{ $t('robot.memory.limitsPage.preference') }}</h3>
          <p class="text-3 small">{{ $t('robot.memory.limitsPage.preferenceDesc') }}</p>
          <a-form-item :label="$t('robot.memory.optOutUsers')">
            <UserSelect v-model="conf.optOutUsers" />
          </a-form-item>
          <a-form-item :label="$t('robot.memory.blockedWords')" :extra="$t('robot.memory.blockedHint')">
            <a-select v-model:value="conf.blockedWords" mode="tags" :token-separators="[',', '，', '、']" data-test="memory-blocked" />
          </a-form-item>
        </section>
      </a-form>

      <aside class="side">
        <section class="card" data-test="memory-limit-status">
          <div class="head">
            <h3 class="card-title">{{ $t('robot.memory.limitsPage.status') }}</h3>
            <a-button size="small" :loading="loading" @click="loadStatus"><ReloadOutlined /></a-button>
          </div>
          <a-skeleton v-if="!gov" active :paragraph="{ rows: 4 }" :loading="loading">
            <a-empty :description="$t('robot.memory.gov.unavailable')" />
          </a-skeleton>
          <ul v-else class="stat-list">
            <li>
              <span>{{ $t('robot.memory.gov.mode') }}</span>
              <a-tag :color="gov.limits.mode === 'normal' ? 'green' : 'orange'">{{ $t(`robot.memory.modes.${gov.limits.mode}`) }}</a-tag>
            </li>
            <li>
              <span>{{ $t('robot.memory.gov.recall') }}</span>
              <a-badge :status="gov.limits.recallPaused ? 'error' : 'success'" :text="gov.limits.recallPaused ? $t('robot.memory.gov.paused') : $t('robot.memory.hotOk')" />
            </li>
            <li class="col">
              <span>{{ $t('robot.memory.gov.budget') }}</span>
              <template v-if="budget">
                <a-progress :percent="budget.percent" :status="budget.percent >= 100 ? 'exception' : 'normal'" size="small" />
                <span class="text-3 small">{{ fmtNumber(budget.used) }} / {{ fmtNumber(budget.total) }}</span>
              </template>
              <span v-else>{{ $t('robot.memory.gov.unlimited') }}</span>
            </li>
            <li><span>{{ $t('robot.memory.gov.limited') }}</span><strong>{{ gov.limits.limited }}</strong></li>
            <li><span>{{ $t('robot.memory.limitsPage.breakerOpened') }}</span><strong>{{ gov.limits.breaker_opened }}</strong></li>
            <li><span>{{ $t('robot.memory.limitsPage.budgetExhausted') }}</span><strong>{{ gov.limits.budget_exhausted }}</strong></li>
          </ul>
          <p class="text-3 small">{{ $t('robot.memory.limitsPage.statusHint') }}</p>
        </section>
      </aside>
    </div>
    <FooterToolbar :visible="dirty && canEdit" :saving="saving" @save="save" @reset="reset" />
  </div>
</template>

<style scoped lang="less">
.limits-page {
  padding-bottom: 72px;
}
.layout {
  display: grid;
  grid-template-columns: minmax(0, 1fr) 340px;
  gap: var(--space-4);
  align-items: start;
}
@media (max-width: 1100px) {
  .layout {
    grid-template-columns: 1fr;
  }
}
.card {
  margin: 0;
}
.form .card + .card {
  margin-top: var(--space-4);
}
.grid3 {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 0 var(--space-4);
}
@media (max-width: 900px) {
  .grid3 {
    grid-template-columns: 1fr;
  }
}
.w-full {
  width: 100%;
}
.head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  .card-title {
    margin: 0;
  }
}
.stat-list {
  list-style: none;
  padding: 0;
  margin: var(--space-3) 0;
  li {
    display: flex;
    justify-content: space-between;
    align-items: center;
    padding: 6px 0;
    border-bottom: 1px dashed var(--color-border-light);
    &.col {
      flex-direction: column;
      align-items: stretch;
      gap: 4px;
    }
  }
}
</style>
