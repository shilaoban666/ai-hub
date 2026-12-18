<script setup lang="ts">
import { onMounted, provide, ref } from 'vue'
import { message } from 'ant-design-vue'
import { RobotOutlined } from '@ant-design/icons-vue'
import { useI18n } from 'vue-i18n'
import PageContainer from '@/components/PageContainer.vue'
import type { PageTab } from '@/types/ui'
import { robotApi } from '@/api/robot'
import type { RobotOverview } from '@/types/models'
import { fmtCompact, fmtNumber, fmtPercent } from '@/utils/format'
import { usePermission } from '@/composables/usePermission'

defineOptions({ name: 'RobotIndex' })
const { t } = useI18n()
const { has } = usePermission()
const tabs: PageTab[] = [
  { name: 'robot-model', labelKey: 'robot.tabs.model' },
  { name: 'robot-token', labelKey: 'robot.tabs.token' },
  { name: 'robot-preference', labelKey: 'robot.tabs.preference' },
  { name: 'robot-safety', labelKey: 'robot.tabs.safety' },
  { name: 'robot-memory', labelKey: 'robot.tabs.memory' },
  { name: 'robot-capabilities', labelKey: 'robot.tabs.capabilities' },
]
const overview = ref<RobotOverview | null>(null)
const switching = ref(false)
async function loadOverview() {
  overview.value = await robotApi.overview().catch(() => overview.value)
}
provide('refreshRobotOverview', loadOverview)
onMounted(loadOverview)

async function toggleOnline(v: boolean | string | number) {
  switching.value = true
  try {
    await robotApi.setOnline(!!v)
    overview.value!.online = !!v
    message.success(v ? t('robot.overview.onlineOk') : t('robot.overview.offlineOk'))
  } finally {
    switching.value = false
  }
}
</script>

<template>
  <PageContainer :title="$t('menu.robot')" :description="$t('robot.desc')" :tabs="tabs">
    <template #header>
      <div class="overview card" data-test="robot-overview">
        <a-skeleton v-if="!overview" active avatar :paragraph="{ rows: 1 }" />
        <template v-else>
          <div class="ov-id">
            <span class="ov-avatar"><RobotOutlined /></span>
            <div>
              <div class="ov-name">{{ overview.name }}</div>
              <div class="ov-status">
                <a-badge :status="overview.online ? 'success' : 'default'" :text="overview.online ? $t('status.online') : $t('status.offline')" />
              </div>
            </div>
            <a-switch
              :checked="overview.online"
              :loading="switching"
              :disabled="!has('robot:edit')"
              :checked-children="$t('robot.overview.on')"
              :un-checked-children="$t('robot.overview.off')"
              data-test="robot-online"
              @change="toggleOnline"
            />
          </div>
          <div class="ov-stats">
            <div class="ov-stat">
              <span class="text-3">{{ $t('robot.overview.model') }}</span>
              <strong class="mono" data-test="current-model">{{ overview.currentModel }}</strong>
              <span class="text-3 small">{{ overview.currentProvider }}</span>
            </div>
            <div class="ov-stat">
              <span class="text-3">{{ $t('robot.overview.todaySessions') }}</span>
              <strong>{{ fmtNumber(overview.todaySessions) }}</strong>
            </div>
            <div class="ov-stat">
              <span class="text-3">{{ $t('robot.overview.todayTokens') }}</span>
              <strong>{{ fmtCompact(overview.todayTokens) }}</strong>
            </div>
            <div class="ov-stat" data-test="today-hit-rate">
              <a-tooltip :title="$t('robot.overview.hitRateHint')">
                <span class="text-3">{{ $t('robot.overview.todayHitRate') }}</span>
              </a-tooltip>
              <strong>{{ overview.todayKbQuestions ? fmtPercent(overview.todayHitRate ?? 0) : '-' }}</strong>
              <span class="text-3 small">{{ $t('robot.overview.kbQuestions', { n: overview.todayKbQuestions ?? 0 }) }}</span>
            </div>
            <div class="ov-stat" data-test="week-hit-rate">
              <span class="text-3">{{ $t('robot.overview.hitRate7d') }}</span>
              <strong>{{ overview.kbQuestions7d ? fmtPercent(overview.hitRate7d ?? 0) : '-' }}</strong>
              <span class="text-3 small">{{ $t('robot.overview.kbQuestions', { n: overview.kbQuestions7d ?? 0 }) }}</span>
            </div>
          </div>
        </template>
      </div>
    </template>
    <router-view v-slot="{ Component }">
      <Transition name="fade" mode="out-in">
        <component :is="Component" />
      </Transition>
    </router-view>
  </PageContainer>
</template>

<style scoped lang="less">
.overview {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-6);
  padding: var(--space-4) var(--space-6);
  margin-bottom: var(--space-4);
  flex-wrap: wrap;
}
.ov-id {
  display: flex;
  align-items: center;
  gap: var(--space-3);
}
.ov-avatar {
  width: 44px;
  height: 44px;
  border-radius: 12px;
  background: var(--color-primary);
  color: #fff;
  font-size: 22px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
}
.ov-name {
  font-size: var(--fs-md);
  font-weight: 600;
}
.ov-status {
  font-size: 12px;
}
.ov-stats {
  display: flex;
  gap: 40px;
  flex-wrap: wrap;
}
.ov-stat {
  display: flex;
  flex-direction: column;
  gap: 2px;
  strong {
    font-size: var(--fs-md);
    color: var(--color-text-1);
  }
  .small {
    font-size: 12px;
  }
}
</style>
