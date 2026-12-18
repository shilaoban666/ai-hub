<script setup lang="ts">
/** 选知识库文档（先选库，再按标题搜索，可多选）。``labels`` 传入已选文档的标题，避免只显示 ID。 */
import { computed, onMounted, ref, watch } from 'vue'
import { knowledgeApi } from '@/api/knowledge'
import type { KbDocument, KnowledgeBase } from '@/types/models'

const props = defineProps<{ labels?: Record<string, string> }>()
const model = defineModel<string[]>({ required: true })

const bases = ref<KnowledgeBase[]>([])
const kbId = ref<string>()
const options = ref<KbDocument[]>([])
const names = ref<Record<string, string>>({ ...(props.labels ?? {}) })
watch(() => props.labels, (v) => Object.assign(names.value, v ?? {}))

onMounted(async () => {
  bases.value = await knowledgeApi.bases().catch(() => [])
})
async function search(keyword = '') {
  if (!kbId.value) return
  options.value = (await knowledgeApi.documents(kbId.value, { keyword, pageSize: 50 })).list
  for (const d of options.value) names.value[d.id] = d.name
}
const selectOptions = computed(() => {
  const ids = new Set([...model.value, ...options.value.map((d) => d.id)])
  return [...ids].map((id) => ({ value: id, label: names.value[id] ?? id }))
})
</script>

<template>
  <div class="doc-picker" data-test="doc-picker">
    <a-select v-model:value="kbId" :placeholder="$t('kbAction.field.pickKb')" class="kb" :options="bases.map((b) => ({ value: b.id, label: b.name }))" @change="search()" />
    <a-select v-model:value="model" mode="multiple" show-search :filter-option="false" :options="selectOptions" class="docs" @search="search" />
  </div>
</template>

<style scoped lang="less">
.doc-picker {
  display: flex;
  gap: var(--space-2);
  flex-wrap: wrap;
}
.kb {
  width: 200px;
}
.docs {
  flex: 1;
  min-width: 220px;
}
</style>
