<script setup lang="ts">
import { nextTick, ref, watch } from 'vue'
import { useRouter } from 'vue-router'
import { message } from 'ant-design-vue'
import { useI18n } from 'vue-i18n'
import { chatApi } from '@/api/chat'
import { evalApi } from '@/api/eval'
import { knowledgeApi } from '@/api/knowledge'
import RetrievalProcess from '@/components/RetrievalProcess.vue'
import type { AgentTrace, ChatMessage, ChatSessionDetail, Reference, RetrievalProcess as Retrieval } from '@/types/models'
import AgentTraceTree from '@/components/AgentTraceTree.vue'
import ChatBubbleList from '@/components/ChatBubbleList.vue'
import UserAvatar from '@/components/UserAvatar.vue'
import { fmtDateTime, fmtDuration, fmtNumber } from '@/utils/format'
import { usePermission } from '@/composables/usePermission'

const props = defineProps<{ sessionId: string | null; keyword?: string }>()
const emit = defineEmits<{ close: [] }>()
const { t } = useI18n()
const router = useRouter()
const { has } = usePermission()

const detail = ref<ChatSessionDetail | null>(null)
const loading = ref(false)
const list = ref<InstanceType<typeof ChatBubbleList>>()

watch(
  () => props.sessionId,
  async (id) => {
    detail.value = null
    if (!id) return
    loading.value = true
    try {
      detail.value = await chatApi.detail(id)
      chatApi.audit('view_session', id) // 查看行为留痕
      await nextTick()
      setTimeout(() => list.value?.scrollToFirstHit(), 320)
    } finally {
      loading.value = false
    }
  },
  { immediate: true },
)

function openRef(r: Reference) {
  if (!has('kb:view')) return
  router.push({ name: 'knowledge-detail', params: { id: r.kbId }, query: { doc: r.docId } })
}
// ---------- 推理轨迹 ----------
const trace = ref<AgentTrace | null>(null)
const traceOpen = ref(false)
const traceMissing = ref(false)
async function openTrace(m: ChatMessage) {
  trace.value = null
  traceMissing.value = false
  traceOpen.value = true
  try {
    trace.value = await chatApi.trace(m.id)
  } catch {
    traceMissing.value = true
  }
}
async function addPending(q: string) {
  if (!q) return
  await knowledgeApi.addPending(q, 'chat')
  message.success(t('chat.detail.pendingAdded'))
}
// ---------- 检索过程 ----------
const retrieval = ref<Retrieval | null>(null)
const retrievalOpen = ref(false)
async function openRetrieval(m: ChatMessage) {
  retrieval.value = null
  retrievalOpen.value = true
  retrieval.value = await chatApi.retrieval(m.id).catch(() => null)
  if (!retrieval.value) retrievalOpen.value = false
}
async function addEval(m: ChatMessage) {
  await evalApi.fromMessage(m.id)
  message.success(t('evalPage.added'))
}
</script>

<template>
  <a-drawer :open="!!sessionId" :width="720" :title="$t('chat.detail.title')" @close="emit('close')">
    <div data-test="session-drawer" class="drawer-body">
    <a-skeleton v-if="loading || !detail" active :paragraph="{ rows: 10 }" />
    <div v-else class="sd">
      <div class="sd-head">
        <UserAvatar :name="detail.userName" :color="detail.avatarColor" :size="40" />
        <div class="sd-user">
          <div class="sd-name">{{ detail.userName }} <span class="text-3">{{ detail.deptName }}</span></div>
          <div class="text-3 small">
            {{ $t('chat.detail.sessionId') }} <span class="mono">{{ detail.id }}</span>
          </div>
        </div>
      </div>
      <a-descriptions size="small" :column="4" class="sd-desc">
        <a-descriptions-item :label="$t('chat.col.source')">{{ $t(`chat.source.${detail.source}`) }}</a-descriptions-item>
        <a-descriptions-item :label="$t('chat.col.startedAt')">{{ fmtDateTime(detail.startedAt) }}</a-descriptions-item>
        <a-descriptions-item :label="$t('chat.detail.duration')">{{ fmtDuration(detail.durationSec) }}</a-descriptions-item>
        <a-descriptions-item :label="$t('chat.detail.tokens')">{{ fmtNumber(detail.totalTokens) }}</a-descriptions-item>
      </a-descriptions>
      <div class="sd-body">
        <ChatBubbleList
          ref="list"
          :messages="detail.messages"
          :keyword="keyword"
          :user-name="detail.userName"
          :user-color="detail.avatarColor"
          :can-add-pending="has('kb:edit')"
          :can-add-eval="has('kb:edit')"
          :can-retrieval="true"
          @open-reference="openRef"
          :can-trace="true"
          @add-pending="addPending"
          @add-eval="addEval"
          @open-retrieval="openRetrieval"
          @open-trace="openTrace"
        />
      </div>
    </div>
    </div>
    <a-drawer v-model:open="traceOpen" :width="640" :title="$t('trace.title')" data-test="trace-drawer">
      <a-empty v-if="traceMissing" :description="$t('trace.empty')" />
      <a-skeleton v-else-if="!trace" active />
      <AgentTraceTree v-else :trace="trace" />
    </a-drawer>
    <a-drawer v-model:open="retrievalOpen" :width="680" :title="$t('retrieval.title')" data-test="retrieval-drawer">
      <a-skeleton v-if="!retrieval" active />
      <RetrievalProcess v-else :data="retrieval" />
    </a-drawer>
  </a-drawer>
</template>

<style scoped lang="less">
.sd {
  display: flex;
  flex-direction: column;
  height: 100%;
}
.sd-head {
  display: flex;
  align-items: center;
  gap: var(--space-3);
}
.sd-name {
  font-weight: 600;
  font-size: var(--fs-md);
}
.small {
  font-size: 12px;
}
.sd-desc {
  margin: var(--space-4) 0;
  padding: var(--space-3);
  background: var(--color-bg-sunken);
  border-radius: var(--radius-md);
}
.sd-body {
  flex: 1;
  min-height: 0;
  overflow: auto;
  padding: var(--space-2) 2px;
}
</style>
