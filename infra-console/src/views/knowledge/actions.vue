<script setup lang="ts">
/**
 * 知识库 → 快捷操作（docs/20 §14.7）：登记「一键直达」按钮（审批发起页、表单、应用页面……）。
 * 回答引用了关联文档、或问题含关键词时，按钮出现在回答下面；模型不能自己编链接，按钮只来自这里。
 */
import { computed, onMounted, reactive, ref } from 'vue'
import { Modal, message } from 'ant-design-vue'
import { useI18n } from 'vue-i18n'
import { knowledgeApi } from '@/api/knowledge'
import type { KbAction, KbActionInput, KbActionKind } from '@/types/models'
import DeptTreeSelect from '@/components/DeptTreeSelect.vue'
import DocPicker from '@/components/DocPicker.vue'
import { usePermission } from '@/composables/usePermission'
import { fmtDateTime, fmtPercent } from '@/utils/format'

defineOptions({ name: 'KnowledgeActions' })
const { t } = useI18n()
const { has } = usePermission()
const canEdit = computed(() => has('kb:edit'))
const KINDS: KbActionKind[] = ['approval', 'app', 'yida', 'file', 'url', 'chat']

const rows = ref<KbAction[]>([])
const loading = ref(false)
async function load() {
  loading.value = true
  try {
    rows.value = await knowledgeApi.actions()
  } finally {
    loading.value = false
  }
}
onMounted(load)

const columns = computed(() => [
  { title: t('kbAction.col.name'), key: 'name' },
  { title: t('kbAction.col.kind'), key: 'kind', width: 110 },
  { title: t('kbAction.col.trigger'), key: 'trigger' },
  { title: t('kbAction.col.scope'), key: 'scope', width: 110 },
  { title: t('kbAction.col.usage'), key: 'usage', width: 150 },
  { title: t('kbAction.col.enabled'), key: 'enabled', width: 80 },
  { title: t('kbAction.col.updatedAt'), key: 'updatedAt', width: 160 },
  { title: '', key: 'ops', width: 120 },
])

// ---------- 编辑 ----------
const empty = (): KbActionInput & { id?: string } => ({
  name: '', kind: 'approval', url: '', docIds: [], keywords: [], visibility: { mode: 'all', deptIds: [] }, enabled: true, sort: 0,
})
const editor = reactive({ open: false, busy: false, form: empty() })
const docLabels = ref<Record<string, string>>({})
function edit(row?: KbAction) {
  editor.form = row
    ? { id: row.id, name: row.name, kind: row.kind, url: row.url, docIds: [...row.docIds], keywords: [...row.keywords],
        visibility: { mode: row.visibility.mode, deptIds: [...row.visibility.deptIds] }, enabled: row.enabled, sort: row.sort }
    : empty()
  docLabels.value = Object.fromEntries((row?.docs ?? []).map((d) => [d.id, d.title]))
  editor.open = true
}
async function submit() {
  const { id, ...data } = editor.form
  editor.busy = true
  try {
    if (id) await knowledgeApi.updateAction(id, data)
    else await knowledgeApi.createAction(data)
    message.success(t('kbAction.saved'))
    editor.open = false
    await load()
  } finally {
    editor.busy = false
  }
}
function remove(row: KbAction) {
  Modal.confirm({
    title: t('kbAction.removeConfirm', { name: row.name }),
    okType: 'danger',
    onOk: async () => {
      await knowledgeApi.removeAction(row.id)
      await load()
    },
  })
}
async function toggle(row: KbAction, enabled: boolean) {
  const { name, kind, url, docIds, keywords, visibility, sort } = row
  await knowledgeApi.updateAction(row.id, { name, kind, url, docIds, keywords, visibility, sort, enabled })
  row.enabled = enabled
}

</script>

<template>
  <div class="actions-page" data-test="kb-actions-page">
    <a-alert type="info" show-icon class="mb" :message="$t('kbAction.hint')" />
    <div class="card">
      <div class="toolbar">
        <span class="text-3">{{ $t('kbAction.total', { n: rows.length }) }}</span>
        <a-button v-if="canEdit" type="primary" data-test="kb-action-add" @click="edit()">{{ $t('kbAction.add') }}</a-button>
      </div>
      <a-table :columns="columns" :data-source="rows" :loading="loading" row-key="id" :pagination="false" size="middle" data-test="kb-action-table">
        <template #bodyCell="{ column, record }">
          <template v-if="column.key === 'name'">
            <a :href="record.url" target="_blank" rel="noopener">{{ record.name }}</a>
          </template>
          <template v-else-if="column.key === 'kind'">{{ $t(`kbAction.kind.${record.kind}`) }}</template>
          <template v-else-if="column.key === 'trigger'">
            <a-tag v-for="d in record.docs" :key="d.id" color="blue">{{ d.title }}</a-tag>
            <a-tag v-for="k in record.keywords" :key="k">{{ k }}</a-tag>
          </template>
          <template v-else-if="column.key === 'scope'">
            {{ record.visibility.mode === 'all' ? $t('kbAction.scopeAll') : $t('kbAction.scopeDepts', { n: record.visibility.deptIds.length }) }}
          </template>
          <template v-else-if="column.key === 'usage'">
            <span class="mono">{{ record.clicks }} / {{ record.shown }}</span>
            <span class="text-3"> · {{ fmtPercent(record.clickRate) }}</span>
          </template>
          <template v-else-if="column.key === 'enabled'">
            <a-switch :checked="record.enabled" :disabled="!canEdit" size="small" @change="(v: any) => toggle(record as KbAction, !!v)" />
          </template>
          <template v-else-if="column.key === 'updatedAt'">{{ fmtDateTime(record.updatedAt) }}</template>
          <template v-else-if="column.key === 'ops' && canEdit">
            <a-space>
              <a @click="edit(record as KbAction)">{{ $t('common.edit') }}</a>
              <a class="danger" @click="remove(record as KbAction)">{{ $t('common.delete') }}</a>
            </a-space>
          </template>
        </template>
        <template #emptyText><a-empty :description="$t('kbAction.empty')" /></template>
      </a-table>
    </div>

    <a-modal v-model:open="editor.open" :title="editor.form.id ? $t('kbAction.edit') : $t('kbAction.add')" :confirm-loading="editor.busy" :width="640" @ok="submit">
      <a-form layout="vertical" data-test="kb-action-form">
        <div class="grid grid-2">
          <a-form-item :label="$t('kbAction.field.name')" required>
            <a-input v-model:value="editor.form.name" :maxlength="64" :placeholder="$t('kbAction.field.namePh')" data-test="kb-action-name" />
          </a-form-item>
          <a-form-item :label="$t('kbAction.field.kind')">
            <a-select v-model:value="editor.form.kind">
              <a-select-option v-for="k in KINDS" :key="k" :value="k">{{ $t(`kbAction.kind.${k}`) }}</a-select-option>
            </a-select>
          </a-form-item>
        </div>
        <a-form-item :label="$t('kbAction.field.url')" :extra="$t('kbAction.field.urlHint')" required>
          <a-input v-model:value="editor.form.url" placeholder="https://aflow.dingtalk.com/…" data-test="kb-action-url" />
        </a-form-item>
        <a-form-item :label="$t('kbAction.field.keywords')" :extra="$t('kbAction.field.keywordsHint')">
          <a-select v-model:value="editor.form.keywords" mode="tags" :token-separators="[',', '，', ' ']" data-test="kb-action-keywords" />
        </a-form-item>
        <a-form-item :label="$t('kbAction.field.docs')" :extra="$t('kbAction.field.docsHint')">
          <DocPicker v-model="editor.form.docIds" :labels="docLabels" />
        </a-form-item>
        <div class="grid grid-2">
          <a-form-item :label="$t('kbAction.field.scope')">
            <a-radio-group v-model:value="editor.form.visibility.mode">
              <a-radio value="all">{{ $t('kbAction.scopeAll') }}</a-radio>
              <a-radio value="depts">{{ $t('kbAction.field.scopeDepts') }}</a-radio>
            </a-radio-group>
          </a-form-item>
          <a-form-item :label="$t('kbAction.field.sort')"><a-input-number v-model:value="editor.form.sort" :min="0" style="width: 100%" /></a-form-item>
        </div>
        <a-form-item v-if="editor.form.visibility.mode === 'depts'" :label="$t('kbAction.field.depts')">
          <DeptTreeSelect v-model="editor.form.visibility.deptIds" />
        </a-form-item>
        <a-checkbox v-model:checked="editor.form.enabled">{{ $t('kbAction.field.enabled') }}</a-checkbox>
      </a-form>
    </a-modal>
  </div>
</template>

<style scoped lang="less">
.mb {
  margin-bottom: var(--space-4);
}
.card {
  padding: var(--space-4) var(--space-6);
}
.toolbar {
  display: flex;
  justify-content: space-between;
  align-items: center;
  margin-bottom: var(--space-3);
}
.danger {
  color: var(--color-error);
}
</style>
