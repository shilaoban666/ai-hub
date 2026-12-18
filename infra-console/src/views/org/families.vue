<script setup lang="ts">
/** 组织与员工 → 岗位族：把五花八门的「职位」归并（如 仓储专员 / 仓管员 → 仓储），投入度只在同岗位族里比较。
 *  规则：职位包含关键词即自动归入；员工详情里手工指定的优先。核心话题留空 = 按同岗位族员工的常问话题自动取。 */
import { computed, onMounted, ref } from 'vue'
import { message, Modal } from 'ant-design-vue'
import { useI18n } from 'vue-i18n'
import { PlusOutlined } from '@ant-design/icons-vue'
import { orgApi } from '@/api/org'
import type { JobFamily } from '@/types/insight'
import { usePermission } from '@/composables/usePermission'
import { BizError } from '@/utils/request'

defineOptions({ name: 'OrgFamilies' })
const { t } = useI18n()
const { has } = usePermission()
const canEdit = computed(() => has('system:edit'))
const TOPICS = ['人事考勤', '财务报销', '行政后勤', 'IT 支持', '业务知识', '办公写作']

const list = ref<JobFamily[]>([])
const unassigned = ref(0)
const loading = ref(false)
async function load() {
  loading.value = true
  try {
    const res = await orgApi.families()
    list.value = res.list
    unassigned.value = res.unassigned
  } finally {
    loading.value = false
  }
}
onMounted(load)

const editing = ref<{ id?: string; name: string; keywords: string[]; coreTopics: string[] } | null>(null)
const saving = ref(false)
function edit(f?: JobFamily) {
  editing.value = f ? { id: f.id, name: f.name, keywords: [...f.keywords], coreTopics: [...f.coreTopics] } : { name: '', keywords: [], coreTopics: [] }
}
async function save() {
  const f = editing.value
  if (!f) return
  if (!f.name.trim()) {
    message.warning(t('org.familyNameRequired'))
    return
  }
  saving.value = true
  try {
    const body = { name: f.name.trim(), keywords: f.keywords, coreTopics: f.coreTopics }
    if (f.id) await orgApi.updateFamily(f.id, body)
    else await orgApi.createFamily(body)
    message.success(t('common.saved'))
    editing.value = null
    await load()
  } catch (e) {
    message.error((e as BizError).message)
  } finally {
    saving.value = false
  }
}
function remove(f: JobFamily) {
  Modal.confirm({
    title: t('org.familyDeleteConfirm', { name: f.name }),
    okButtonProps: { danger: true },
    async onOk() {
      const res = await orgApi.removeFamily(f.id)
      message.success(t('org.familyDeleted', { n: res.reset }))
      await load()
    },
  })
}
const columns = computed(() => [
  { title: t('org.familyName'), dataIndex: 'name', key: 'name', width: 160 },
  { title: t('org.keywords'), key: 'keywords' },
  { title: t('org.coreTopics'), key: 'core' },
  { title: t('org.members'), dataIndex: 'members', key: 'members', width: 90 },
  ...(canEdit.value ? [{ title: t('common.actions'), key: 'actions', width: 140 }] : []),
])
</script>

<template>
  <section class="card" data-test="org-families">
    <div class="toolbar">
      <span class="text-3 small">{{ $t('org.familiesHint', { n: unassigned }) }}</span>
      <span class="spacer" />
      <a-button v-if="canEdit" type="primary" size="small" data-test="family-new" @click="edit()"><PlusOutlined /> {{ $t('org.familyNew') }}</a-button>
    </div>
    <a-table :columns="columns" :data-source="list" row-key="id" size="small" :pagination="false" :loading="loading">
      <template #emptyText><a-empty :description="$t('org.familiesEmpty')" /></template>
      <template #bodyCell="{ column, record }">
        <template v-if="column.key === 'keywords'"><a-tag v-for="k in record.keywords" :key="k">{{ k }}</a-tag></template>
        <template v-else-if="column.key === 'core'">
          <a-tag v-for="k in record.coreTopics" :key="k" color="blue">{{ k }}</a-tag>
          <span v-if="!record.coreTopics.length" class="text-3 small">{{ $t('org.coreAuto') }}</span>
        </template>
        <template v-else-if="column.key === 'actions'">
          <a-button type="link" size="small" @click="edit(record as JobFamily)">{{ $t('common.edit') }}</a-button>
          <a-button type="link" size="small" danger @click="remove(record as JobFamily)">{{ $t('common.delete') }}</a-button>
        </template>
      </template>
    </a-table>
    <a-modal :open="!!editing" :title="editing?.id ? $t('common.edit') : $t('org.familyNew')" :confirm-loading="saving" @cancel="editing = null" @ok="save">
      <a-form v-if="editing" layout="vertical">
        <a-form-item :label="$t('org.familyName')" required>
          <a-input v-model:value="editing.name" :maxlength="64" data-test="family-name" />
        </a-form-item>
        <a-form-item :label="$t('org.keywords')" :extra="$t('org.keywordsHint')">
          <a-select v-model:value="editing.keywords" mode="tags" :token-separators="[',', '，', ' ']" />
        </a-form-item>
        <a-form-item :label="$t('org.coreTopics')" :extra="$t('org.coreHint')">
          <a-select v-model:value="editing.coreTopics" mode="tags" :options="TOPICS.map((v) => ({ value: v }))" />
        </a-form-item>
      </a-form>
    </a-modal>
  </section>
</template>

<style scoped>
.toolbar {
  display: flex;
  align-items: center;
  gap: var(--space-2);
  margin-bottom: var(--space-3);
}
.spacer {
  flex: 1;
}
</style>
