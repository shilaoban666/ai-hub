<script setup lang="ts">
/** Agent 管理 → 卡片墙：每个 Agent 一张卡，点进去是模型配置、Token 管理（服务人数等运营指标在领导驾驶舱 → 总览）。 */
import { computed, onMounted, ref } from 'vue'
import { useRouter } from 'vue-router'
import { message } from 'ant-design-vue'
import { PlusOutlined, RobotOutlined } from '@ant-design/icons-vue'
import { useI18n } from 'vue-i18n'
import PageContainer from '@/components/PageContainer.vue'
import StatCard from '@/components/StatCard.vue'
import { agentsApi } from '@/api/agents'
import { robotApi } from '@/api/robot'
import type { AgentSummary } from '@/types/agents'
import { usePermission } from '@/composables/usePermission'
import { fmtCompact, fmtNumber, fmtPercent } from '@/utils/format'

defineOptions({ name: 'AgentList' })
const { t } = useI18n()
const router = useRouter()
const { has } = usePermission()

const agents = ref<AgentSummary[] | null>(null)
const switching = ref<string>()
async function load() {
  agents.value = await agentsApi.list().catch(() => [])
}
onMounted(load)

const totals = computed(() => {
  const list = agents.value ?? []
  return {
    count: list.length,
    online: list.filter((a) => a.online).length,
    sessions: list.reduce((s, a) => s + a.todaySessions, 0),
    tokens: list.reduce((s, a) => s + a.todayTokens, 0),
  }
})

function open(a: AgentSummary) {
  router.push({ name: 'agent', params: { agentId: a.id } })
}

// 多 Agent 前，上下线就是默认 Agent 的上下线
async function toggle(a: AgentSummary, v: boolean) {
  switching.value = a.id
  try {
    await robotApi.setOnline(v)
    a.online = v
    message.success(v ? t('robot.overview.onlineOk') : t('robot.overview.offlineOk'))
  } finally {
    switching.value = undefined
  }
}
</script>

<template>
  <PageContainer :title="$t('menu.agents')" :description="$t('agents.desc')">
    <div class="stats">
      <StatCard :title="$t('agents.count')" :value="totals.count" :loading="!agents" />
      <StatCard :title="$t('agents.online')" :value="totals.online" :loading="!agents" />
      <StatCard :title="$t('robot.overview.todaySessions')" :value="totals.sessions" :loading="!agents" />
      <StatCard :title="$t('robot.overview.todayTokens')" :value="totals.tokens" format="compact" :loading="!agents" />
    </div>

    <a-skeleton v-if="!agents" active :paragraph="{ rows: 6 }" class="card" />
    <div v-else class="wall" data-test="agent-wall">
      <article v-for="a in agents" :key="a.id" class="agent card" data-test="agent-card" tabindex="0" @click="open(a)" @keyup.enter="open(a)">
        <header class="agent-head">
          <span class="avatar"><img v-if="a.avatar" :src="a.avatar" alt="" /><RobotOutlined v-else /></span>
          <div class="agent-id">
            <strong class="agent-name">{{ a.name }}</strong>
            <a-badge :status="a.online ? 'success' : 'default'" :text="a.online ? $t('status.online') : $t('status.offline')" />
          </div>
          <a-switch
            size="small"
            :checked="a.online"
            :loading="switching === a.id"
            :disabled="!has('agent:edit')"
            data-test="agent-online"
            @click.stop
            @change="(v: any) => toggle(a, !!v)"
          />
        </header>
        <dl class="agent-meta">
          <div><dt>{{ $t('robot.overview.model') }}</dt><dd class="mono">{{ a.currentModel }}</dd></div>
          <div><dt>{{ $t('agents.channels') }}</dt><dd>{{ a.channels.length ? a.channels.map((c) => $t(`agents.channel.${c}`)).join('、') : '-' }}</dd></div>
          <div><dt>{{ $t('robot.overview.todaySessions') }}</dt><dd>{{ fmtNumber(a.todaySessions) }}</dd></div>
          <div><dt>{{ $t('robot.overview.todayTokens') }}</dt><dd>{{ fmtCompact(a.todayTokens) }}</dd></div>
          <div><dt>{{ $t('robot.overview.hitRate7d') }}</dt><dd>{{ a.kbQuestions7d ? fmtPercent(a.hitRate7d ?? 0) : '-' }}</dd></div>
          <div><dt>{{ $t('agents.memory') }}</dt><dd>{{ a.memoryEnabled ? $t('agents.on') : $t('agents.off') }}</dd></div>
        </dl>
        <footer class="agent-foot text-3">{{ $t('agents.enter') }} →</footer>
      </article>
      <article class="agent card placeholder" data-test="agent-new">
        <PlusOutlined class="plus" />
        <strong>{{ $t('agents.create') }}</strong>
        <span class="text-3">{{ $t('agents.planned') }}</span>
      </article>
    </div>
  </PageContainer>
</template>

<style scoped lang="less">
.stats {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: var(--space-4);
  margin-bottom: var(--space-4);
}
.wall {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(320px, 1fr));
  gap: var(--space-4);
}
@media (max-width: 900px) {
  .stats {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}
.agent {
  margin: 0;
  display: flex;
  flex-direction: column;
  gap: var(--space-3);
  cursor: pointer;
  transition: box-shadow var(--dur-base), transform var(--dur-base);
  &:hover,
  &:focus-visible {
    box-shadow: var(--shadow-float);
    transform: translateY(-2px);
  }
}
.agent-head {
  display: flex;
  align-items: center;
  gap: var(--space-3);
}
.avatar {
  width: 44px;
  height: 44px;
  border-radius: 12px;
  background: var(--color-primary);
  color: #fff;
  font-size: 22px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  overflow: hidden;
  img {
    width: 100%;
    height: 100%;
    object-fit: cover;
  }
}
.agent-id {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
}
.agent-name {
  font-size: var(--fs-md);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.agent-meta {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: var(--space-2) var(--space-4);
  margin: 0;
  dt {
    font-size: 12px;
    color: var(--color-text-3);
  }
  dd {
    margin: 0;
    color: var(--color-text-1);
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
}
.agent-foot {
  font-size: 12px;
  text-align: right;
}
.placeholder {
  cursor: default;
  align-items: center;
  justify-content: center;
  min-height: 220px;
  border: 1px dashed var(--color-border);
  background: transparent;
  box-shadow: none;
  &:hover {
    transform: none;
    box-shadow: none;
  }
  .plus {
    font-size: 28px;
    color: var(--color-text-3);
  }
}
</style>
