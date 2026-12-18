<script setup lang="ts">
import { computed, nextTick, ref } from 'vue'
import type { ChatMessage, Reference } from '@/types/models'
import { renderMarkdown, highlightHtml } from '@/utils/markdown'
import ChatBubble from './ChatBubble.vue'
import VirtualList from './VirtualList.vue'

const props = withDefaults(
  defineProps<{
    messages: ChatMessage[]
    keyword?: string
    userName?: string
    userColor?: string
    botName?: string
    showMeta?: boolean
    canAddPending?: boolean
    canTrace?: boolean
    canAddEval?: boolean
    canRetrieval?: boolean
    virtualThreshold?: number
  }>(),
  { showMeta: true, virtualThreshold: 200, botName: '' },
)
const emit = defineEmits<{ openReference: [ref: Reference]; addPending: [question: string]; openTrace: [message: ChatMessage]; addEval: [message: ChatMessage]; openRetrieval: [message: ChatMessage] }>()

const html = computed(() => {
  const map = new Map<string, string>()
  for (const m of props.messages) {
    const base = m.role === 'bot' ? renderMarkdown(m.content) : renderMarkdown(m.content.replace(/[<>]/g, (c) => (c === '<' ? '&lt;' : '&gt;')))
    map.set(m.id, highlightHtml(base, props.keyword))
  }
  return map
})
const useVirtual = computed(() => props.messages.length > props.virtualThreshold)

function prevQuestion(index: number) {
  for (let i = index - 1; i >= 0; i--) if (props.messages[i].role === 'user') return props.messages[i].content
  return ''
}

const plainRoot = ref<HTMLElement>()
const vlist = ref<{ scrollToIndex: (index: number) => Promise<void> } | null>(null)

/** 滚动到首个关键词命中处 */
async function scrollToFirstHit() {
  const words = (props.keyword || '').toLowerCase().split(/\s+/).filter(Boolean)
  if (!words.length) return
  const idx = props.messages.findIndex((m) => words.some((w) => m.content.toLowerCase().includes(w)))
  if (idx < 0) return
  await nextTick()
  if (useVirtual.value) {
    await vlist.value?.scrollToIndex(idx)
  } else {
    const el = plainRoot.value?.querySelector(`[data-index="${idx}"]`) as HTMLElement | null
    el?.scrollIntoView({ block: 'center', behavior: 'smooth' })
  }
}
defineExpose({ scrollToFirstHit })
</script>

<template>
  <div class="cbl" :class="{ virtual: useVirtual }" data-test="chat-bubbles">
    <VirtualList v-if="useVirtual" ref="vlist" :items="messages" :item-key="(m: ChatMessage) => m.id" :estimate="140">
      <template #default="{ item, index }">
        <div class="cbl-row-wrap">
          <ChatBubble
            :message="item"
            :html="html.get(item.id) || ''"
            :user-name="userName"
            :user-color="userColor"
            :show-meta="showMeta"
            :can-add-pending="canAddPending"
            :can-trace="canTrace"
            :can-add-eval="canAddEval"
            :can-retrieval="canRetrieval"
            @open-reference="emit('openReference', $event)"
            @add-pending="emit('addPending', prevQuestion(index))"
            @open-trace="emit('openTrace', item)"
            @add-eval="emit('addEval', item)"
            @open-retrieval="emit('openRetrieval', item)"
          />
        </div>
      </template>
    </VirtualList>
    <div v-else ref="plainRoot" class="cbl-plain">
      <div v-for="(m, index) in messages" :key="m.id" :data-index="index">
        <ChatBubble
          :message="m"
          :html="html.get(m.id) || ''"
          :user-name="userName"
          :user-color="userColor"
          :show-meta="showMeta"
          :can-add-pending="canAddPending"
          :can-trace="canTrace"
          :can-add-eval="canAddEval"
          :can-retrieval="canRetrieval"
          @open-reference="emit('openReference', $event)"
          @add-pending="emit('addPending', prevQuestion(index))"
          @open-trace="emit('openTrace', m)"
          @add-eval="emit('addEval', m)"
          @open-retrieval="emit('openRetrieval', m)"
        />
      </div>
    </div>
  </div>
</template>

<style scoped>
.cbl {
  height: 100%;
}
.cbl-plain {
  display: flex;
  flex-direction: column;
  gap: var(--space-4);
}
.cbl-row-wrap {
  padding-bottom: var(--space-4);
}
</style>
