<script setup lang="ts">
import { ref } from 'vue'
import { LikeOutlined, DislikeOutlined, RobotOutlined, FileTextOutlined, PlusCircleOutlined } from '@ant-design/icons-vue'
import type { ChatMessage, Reference } from '@/types/models'
import { fmtNumber, fmtTime } from '@/utils/format'
import UserAvatar from './UserAvatar.vue'

defineProps<{
  message: ChatMessage
  html: string
  userName?: string
  userColor?: string
  showMeta?: boolean
  canAddPending?: boolean
  canTrace?: boolean
  canAddEval?: boolean
  canRetrieval?: boolean
}>()
const emit = defineEmits<{ openReference: [ref: Reference]; addPending: []; openTrace: []; addEval: []; openRetrieval: [] }>()
const open = ref(false)
</script>

<template>
  <div :class="['row', message.role]">
        <UserAvatar v-if="message.role === 'user'" :name="userName" :color="userColor" />
        <span v-else class="bot-avatar"><RobotOutlined /></span>
        <div class="bubble-col">
          <div class="bubble md" v-html="html" />
          <div v-if="showMeta" class="meta">
            <span>{{ fmtTime(message.createdAt) }}</span>
            <template v-if="message.role === 'bot'">
              <span v-if="message.latencyMs">· {{ $t('chat.detail.latency') }} {{ (message.latencyMs / 1000).toFixed(1) }}s</span>
              <span v-if="message.tokens">· {{ fmtNumber(message.tokens) }} tokens</span>
              <span v-if="message.rating === 'up'" class="rate up"><LikeOutlined /></span>
              <span v-if="message.rating === 'down'" class="rate down"><DislikeOutlined /></span>
              <a v-if="message.references?.length" class="ref-toggle" @click="open = !open">
                {{ $t('chat.detail.references', { n: message.references.length }) }}
              </a>
              <a-tag v-if="message.hit === false" color="warning" class="miss-tag">{{ $t('chat.detail.miss') }}</a-tag>
              <a v-if="canTrace && message.traceId" class="add-pending" data-test="open-trace" @click="emit('openTrace')">{{ $t('trace.open') }}</a>
              <a v-if="canRetrieval && (message.references?.length || message.hit === false)" class="add-pending" data-test="open-retrieval" @click="emit('openRetrieval')">{{ $t('retrieval.open') }}</a>
              <a
                v-if="canAddPending && (message.hit === false || message.rating === 'down')"
                class="add-pending"
                data-test="add-pending"
                @click="emit('addPending')"
              >
                <PlusCircleOutlined /> {{ $t('chat.detail.addPending') }}
              </a>
              <a v-if="canAddEval" class="add-pending" data-test="add-eval" @click="emit('addEval')">{{ $t('evalPage.addToEval') }}</a>
            </template>
          </div>
          <Transition name="fade">
            <div v-if="open && message.references?.length" class="refs">
              <div v-for="r in message.references" :key="r.docId + r.score" class="ref" @click="emit('openReference', r)">
                <div class="ref-head">
                  <FileTextOutlined />
                  <span class="ref-name">{{ r.docName }}</span>
                  <a-tag color="blue">{{ $t('chat.detail.score') }} {{ r.score.toFixed(3) }}</a-tag>
                  <a v-if="r.url" :href="r.url" target="_blank" rel="noopener" data-test="ref-link" @click.stop>{{ $t('chat.detail.openFile') }}</a>
                  <a v-if="r.folderUrl" :href="r.folderUrl" target="_blank" rel="noopener" @click.stop>{{ r.folderName || $t('chat.detail.openFolder') }}</a>
                </div>
                <div class="ref-chunk">{{ r.chunk }}</div>
              </div>
            </div>
          </Transition>
        </div>
      </div>
</template>

<style scoped lang="less">
.cbl {
  height: 100%;
}
.cbl.virtual {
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
.row {
  display: flex;
  gap: var(--space-2);
  align-items: flex-start;
  &.user {
    flex-direction: row-reverse;
    .bubble {
      background: var(--color-bubble-self);
      color: var(--color-bubble-self-text);
      border-radius: 12px 2px 12px 12px;
      :deep(a) {
        color: inherit;
        text-decoration: underline;
      }
    }
    .meta {
      justify-content: flex-end;
    }
  }
}
.bot-avatar {
  width: 28px;
  height: 28px;
  border-radius: 50%;
  background: var(--color-primary-bg);
  color: var(--color-primary);
  display: inline-flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
}
.bubble-col {
  max-width: 78%;
  min-width: 0;
  display: flex;
  flex-direction: column;
}
.row.user .bubble-col {
  align-items: flex-end;
}
.bubble {
  background: var(--color-bubble-bot);
  border: 1px solid var(--color-border-light);
  border-radius: 2px 12px 12px 12px;
  padding: 10px 14px;
  word-break: break-word;
  box-shadow: var(--shadow-card);
}
.meta {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  align-items: center;
  font-size: var(--fs-xs);
  color: var(--color-text-3);
  margin-top: 4px;
}
.rate.up {
  color: var(--color-success);
}
.rate.down {
  color: var(--color-error);
}
.miss-tag {
  margin: 0;
  font-size: 11px;
  line-height: 18px;
}
.ref-toggle,
.add-pending {
  font-size: var(--fs-xs);
}
.refs {
  margin-top: var(--space-2);
  display: flex;
  flex-direction: column;
  gap: var(--space-2);
}
.ref {
  border: 1px solid var(--color-border);
  border-radius: var(--radius-md);
  padding: var(--space-2) var(--space-3);
  background: var(--color-bg-sunken);
  cursor: pointer;
  transition: border-color var(--dur-fast);
  &:hover {
    border-color: var(--color-primary);
  }
}
.ref-head {
  display: flex;
  align-items: center;
  gap: 6px;
  color: var(--color-text-1);
}
.ref-name {
  flex: 1;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.ref-chunk {
  margin-top: 4px;
  color: var(--color-text-2);
  font-size: var(--fs-xs);
}
.md {
  :deep(p) {
    margin: 0 0 6px;
    &:last-child {
      margin-bottom: 0;
    }
  }
  :deep(ol),
  :deep(ul) {
    padding-left: 20px;
    margin: 4px 0;
  }
  :deep(blockquote) {
    margin: 6px 0;
    padding: 2px 10px;
    border-left: 3px solid var(--color-primary);
    color: var(--color-text-2);
  }
  :deep(table) {
    border-collapse: collapse;
    margin: 6px 0;
    font-size: var(--fs-xs);
  }
  :deep(th),
  :deep(td) {
    border: 1px solid var(--color-border);
    padding: 4px 8px;
  }
  :deep(code) {
    font-family: var(--font-mono);
    background: var(--color-bg-hover);
    padding: 0 4px;
    border-radius: 4px;
  }
}
</style>
