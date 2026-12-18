<script setup lang="ts">
import { ref, watch } from 'vue'
import { message } from 'ant-design-vue'
import { EditOutlined, CheckOutlined, CloseOutlined } from '@ant-design/icons-vue'
import { useI18n } from 'vue-i18n'
import { knowledgeApi } from '@/api/knowledge'
import type { Chunk, KbDocument } from '@/types/models'
import { usePermission } from '@/composables/usePermission'

const props = defineProps<{ docId: string | null }>()
const emit = defineEmits<{ close: [] }>()
const { t } = useI18n()
const { has } = usePermission()

const doc = ref<KbDocument | null>(null)
const original = ref('')
const chunks = ref<Chunk[]>([])
const loading = ref(false)
const editing = ref<string | null>(null)
const draft = ref('')
const active = ref<number | null>(null)
const report = ref<Record<string, number>>({})
const flags = ref({ ocr: false, suspicious: false })

watch(
  () => props.docId,
  async (id) => {
    doc.value = null
    editing.value = null
    if (!id) return
    loading.value = true
    try {
      const r = await knowledgeApi.chunks(id)
      doc.value = r.document
      original.value = r.original
      chunks.value = r.chunks
      report.value = r.cleanReport ?? {}
      flags.value = { ocr: !!r.ocr, suspicious: !!r.suspicious }
    } finally {
      loading.value = false
    }
  },
  { immediate: true },
)
function startEdit(c: Chunk) {
  editing.value = c.id
  draft.value = c.content
}
async function saveEdit(c: Chunk) {
  await knowledgeApi.updateChunk(c.id, { content: draft.value, enabled: c.enabled })
  c.content = draft.value
  c.overridden = true
  editing.value = null
  message.success(t('knowledge.chunk.saved'))
}
async function toggle(c: Chunk, v: boolean) {
  await knowledgeApi.updateChunk(c.id, { content: c.content, enabled: v })
  c.enabled = v
}
</script>

<template>
  <a-drawer :open="!!docId" :width="1040" :title="doc?.name ?? $t('knowledge.chunk.title')" @close="emit('close')">
    <div data-test="chunk-drawer" class="drawer-body">
    <a-skeleton v-if="loading" active :paragraph="{ rows: 12 }" />
    <div v-else class="split">
      <section class="pane">
        <h4 class="pane-title">{{ $t('knowledge.chunk.original') }}</h4>
        <div v-if="Object.keys(report).length || flags.ocr || flags.suspicious" class="report text-3" data-test="clean-report">
          {{ $t('knowledge.chunk.cleanReport') }}：
          <a-tag v-for="(n, rule) in report" :key="rule">{{ rule }} −{{ n }}</a-tag>
          <a-tag v-if="flags.ocr" color="purple">OCR</a-tag>
          <a-tag v-if="flags.suspicious" color="error">!</a-tag>
        </div>
        <div class="original">
          <p v-for="(c, i) in chunks" :key="c.id" :class="{ hl: active === i }">{{ c.content }}</p>
          <p v-if="!chunks.length" class="text-3">{{ original || $t('common.noData') }}</p>
        </div>
      </section>
      <section class="pane">
        <h4 class="pane-title">{{ $t('knowledge.chunk.list', { n: chunks.length }) }}</h4>
        <div class="chunks">
          <div
            v-for="(c, i) in chunks"
            :key="c.id"
            class="chunk"
            :class="{ off: !c.enabled, active: active === i }"
            data-test="chunk-item"
            @mouseenter="active = i"
            @mouseleave="active = null"
          >
            <div class="chunk-head">
              <span class="mono text-3">#{{ c.index + 1 }} · {{ c.tokens }} tokens
                <a-tag v-if="c.parentId" class="mini">{{ $t('knowledge.chunk.parents') }}</a-tag>
                <a-tag v-if="c.overridden" color="orange" class="mini">{{ $t('knowledge.chunk.overridden') }}</a-tag>
              </span>
              <span class="flex">
                <a-switch size="small" :checked="c.enabled" :disabled="!has('kb:edit')" @change="(v: any) => toggle(c, !!v)" />
                <a-button v-if="has('kb:edit') && editing !== c.id" size="small" type="text" data-test="chunk-edit" @click="startEdit(c)"><EditOutlined /></a-button>
              </span>
            </div>
            <template v-if="editing === c.id">
              <a-textarea v-model:value="draft" :auto-size="{ minRows: 3, maxRows: 10 }" data-test="chunk-draft" />
              <div class="edit-ops">
                <a-button size="small" @click="editing = null"><CloseOutlined /></a-button>
                <a-button size="small" type="primary" data-test="chunk-save" @click="saveEdit(c)"><CheckOutlined /></a-button>
              </div>
            </template>
            <div v-else class="chunk-text">{{ c.content }}</div>
          </div>
        </div>
      </section>
    </div>
    </div>
    
  </a-drawer>
</template>

<style scoped lang="less">
.split {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: var(--space-4);
  height: 100%;
}
.pane {
  display: flex;
  flex-direction: column;
  min-height: 0;
}
.report {
  margin-bottom: var(--space-2);
  font-size: 12px;
}
.mini {
  margin-left: 4px;
  font-size: 11px;
}
.pane-title {
  margin: 0 0 var(--space-2);
  font-weight: 600;
}
.original,
.chunks {
  flex: 1;
  overflow: auto;
  border: 1px solid var(--color-border);
  border-radius: var(--radius-md);
  padding: var(--space-3);
  background: var(--color-bg-sunken);
}
.original p {
  white-space: pre-wrap;
  margin: 0 0 12px;
  padding: 4px 6px;
  border-radius: 4px;
  transition: background-color var(--dur-fast);
  &.hl {
    background: var(--color-primary-bg);
  }
}
.chunk {
  background: var(--color-bg-card);
  border: 1px solid var(--color-border);
  border-radius: var(--radius-md);
  padding: 10px 12px;
  margin-bottom: 10px;
  transition: border-color var(--dur-fast);
  &.active {
    border-color: var(--color-primary);
  }
  &.off {
    opacity: 0.55;
  }
}
.chunk-head {
  display: flex;
  justify-content: space-between;
  align-items: center;
  margin-bottom: 4px;
  font-size: 12px;
}
.chunk-text {
  white-space: pre-wrap;
  font-size: 13px;
}
.edit-ops {
  display: flex;
  justify-content: flex-end;
  gap: 6px;
  margin-top: 6px;
}
</style>
