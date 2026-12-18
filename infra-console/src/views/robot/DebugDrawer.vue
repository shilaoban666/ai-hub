<script setup lang="ts">
import { computed, nextTick, ref } from 'vue'
import { SendOutlined, ClearOutlined } from '@ant-design/icons-vue'
import type { ChatMessage, ModelConfig, ModelInfo } from '@/types/models'
import { debugStream } from '@/api/system'
import ChatBubbleList from '@/components/ChatBubbleList.vue'

const props = defineProps<{ open: boolean; config: ModelConfig; models: ModelInfo[] }>()
const emit = defineEmits<{ 'update:open': [v: boolean] }>()

const compare = ref(false)
const compareModel = ref<string>()
const question = ref('')
const sending = ref(false)
const panes = ref<Record<'a' | 'b', ChatMessage[]>>({ a: [], b: [] })
const bodyA = ref<HTMLElement>()
const bodyB = ref<HTMLElement>()

const chatModels = computed(() => props.models.filter((m) => m.kind === 'chat').map((m) => ({ label: m.name, value: m.id })))
const modelName = (id?: string) => props.models.find((m) => m.id === id)?.name ?? id

async function ask(pane: 'a' | 'b', modelId: string, q: string) {
  const list = panes.value[pane]
  list.push({ id: `q${Date.now()}${pane}`, role: 'user', content: q, createdAt: new Date().toISOString() })
  list.push({ id: `r${Date.now()}${pane}`, role: 'bot', content: '…', createdAt: new Date().toISOString() })
  // 取响应式代理再修改，保证界面更新
  const placeholder = list[list.length - 1]
  try {
    // 与钉钉同一条对话链路：同一个模型配置、工具与安全过滤，逐字显示
    let streamed = false   // 正文开始后不再显示过程文案
    const r = await debugStream({ question: q, config: props.config, modelId }, (e) => {
      if (e.type === 'delta') {
        streamed = true
        placeholder.content = e.value
      }
      else if (e.type === 'status' && e.value === 'searching' && placeholder.content === '…') placeholder.content = '正在查询公司资料…'
      else if (e.type === 'progress' && !streamed) placeholder.content = `${e.value}…`
      panes.value = { ...panes.value }
    })
    Object.assign(placeholder, { content: r.content, latencyMs: r.latencyMs, tokens: r.tokens, references: r.references, hit: r.references.length > 0, createdAt: new Date().toISOString() })
  } catch (e: any) {
    placeholder.content = `⚠️ ${e?.message ?? 'error'}`
  }
  panes.value = { ...panes.value }
}

async function send() {
  const q = question.value.trim()
  if (!q || sending.value) return
  question.value = ''
  sending.value = true
  const jobs = [ask('a', props.config.modelId, q)]
  if (compare.value && compareModel.value) jobs.push(ask('b', compareModel.value, q))
  panes.value = { ...panes.value }
  await Promise.all(jobs)
  sending.value = false
  await nextTick()
  ;[bodyA.value, bodyB.value].forEach((el) => el?.scrollTo({ top: el.scrollHeight, behavior: 'smooth' }))
}
function clear() {
  panes.value = { a: [], b: [] }
}
</script>

<template>
  <a-drawer :open="open" :title="$t('robot.debug.title')" :width="compare ? 1000 : 560" @close="emit('update:open', false)">
    <div data-test="debug-drawer" class="drawer-body">
    
    <a-alert type="info" show-icon :message="$t('robot.debug.tip')" class="tip" />
    <div class="panes" :class="{ two: compare }">
      <div class="pane">
        <div class="pane-head">{{ modelName(config.modelId) }} <a-tag>{{ $t('robot.debug.current') }}</a-tag></div>
        <div ref="bodyA" class="pane-body">
          <a-empty v-if="!panes.a.length" :description="$t('robot.debug.empty')" />
          <ChatBubbleList v-else :messages="panes.a" user-name="Me" user-color="#7c5cfc" />
        </div>
      </div>
      <div v-if="compare" class="pane">
        <div class="pane-head">{{ modelName(compareModel) || $t('robot.debug.pickModel') }}</div>
        <div ref="bodyB" class="pane-body">
          <a-empty v-if="!panes.b.length" :description="$t('robot.debug.empty')" />
          <ChatBubbleList v-else :messages="panes.b" user-name="Me" user-color="#7c5cfc" />
        </div>
      </div>
    </div>
    </div>
    <template #extra>
      <div class="flex">
        <a-switch v-model:checked="compare" size="small" data-test="debug-compare" />
        <span>{{ $t('robot.debug.compare') }}</span>
        <a-select v-if="compare" v-model:value="compareModel" :options="chatModels" size="small" style="width: 180px" :placeholder="$t('robot.debug.pickModel')" />
        <a-button size="small" @click="clear"><ClearOutlined /></a-button>
      </div>
    </template>
    <template #footer>
      <div class="composer">
        <a-textarea
          v-model:value="question"
          :auto-size="{ minRows: 1, maxRows: 4 }"
          :placeholder="$t('robot.debug.placeholder')"
          data-test="debug-input"
          @press-enter.exact.prevent="send"
        />
        <a-button type="primary" :loading="sending" data-test="debug-send" @click="send"><SendOutlined /></a-button>
      </div>
    </template>
  </a-drawer>
</template>

<style scoped>
.tip {
  margin-bottom: var(--space-4);
}
.panes {
  display: grid;
  gap: var(--space-4);
  height: calc(100% - 64px);
}
.panes.two {
  grid-template-columns: 1fr 1fr;
}
.pane {
  display: flex;
  flex-direction: column;
  border: 1px solid var(--color-border);
  border-radius: var(--radius-md);
  min-height: 0;
  background: var(--color-bg-sunken);
}
.pane-head {
  padding: 8px 12px;
  border-bottom: 1px solid var(--color-border);
  font-weight: 500;
}
.pane-body {
  flex: 1;
  overflow: auto;
  padding: var(--space-3);
}
.composer {
  display: flex;
  gap: var(--space-2);
  align-items: flex-end;
}
</style>
