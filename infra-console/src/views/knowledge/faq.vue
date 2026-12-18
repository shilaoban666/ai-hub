<script setup lang="ts">
/**
 * 知识库 → FAQ 直答（docs/20 §6.7、§14.1）：人工审核过的问答，员工问到时直接用人工答案（附「依据：《文档》xx 版」），不调模型。
 * 来源文档一换版，FAQ 自动停止直答、进入「待复核」：比对答案里的数字 / 关键句在新版本中是否仍然存在，确认后一键续期。
 */
import { computed, onMounted, reactive, ref, watch } from 'vue'
import { Modal, message } from 'ant-design-vue'
import { useI18n } from 'vue-i18n'
import { knowledgeApi } from '@/api/knowledge'
import type { KbFaq, KbFaqCheck, KbFaqInput, KbFaqStatus } from '@/types/models'
import DocPicker from '@/components/DocPicker.vue'
import { usePermission } from '@/composables/usePermission'
import { fmtDateTime } from '@/utils/format'

defineOptions({ name: 'KnowledgeFaq' })
const { t } = useI18n()
const { has } = usePermission()
const canEdit = computed(() => has('kb:edit'))

const status = ref<KbFaqStatus | 'all'>('all')
const rows = ref<KbFaq[]>([])
const counts = ref<Partial<Record<KbFaqStatus, number>>>({})
const loading = ref(false)
async function load() {
  loading.value = true
  try {
    const res = await knowledgeApi.faqs(status.value === 'all' ? undefined : status.value)
    rows.value = res.list
    if (status.value === 'all') counts.value = res.counts
  } finally {
    loading.value = false
  }
}
watch(status, load)
onMounted(load)

const columns = computed(() => [
  { title: t('kbFaq.col.question'), key: 'question' },
  { title: t('kbFaq.col.docs'), key: 'docs', width: 220 },
  { title: t('kbFaq.col.status'), key: 'status', width: 120 },
  { title: t('kbFaq.col.hits'), dataIndex: 'hits', width: 90 },
  { title: t('kbFaq.col.verified'), key: 'verified', width: 170 },
  { title: '', key: 'ops', width: 170 },
])
const COLOR: Record<KbFaqStatus, string> = { active: 'success', stale: 'warning', disabled: 'default' }

// ---------- 编辑 ----------
const editor = reactive<{ open: boolean; busy: boolean; id?: string; form: KbFaqInput; labels: Record<string, string> }>({
  open: false, busy: false, form: { question: '', aliases: [], answer: '', docIds: [] }, labels: {},
})
function edit(row?: KbFaq) {
  editor.id = row?.id
  editor.form = row
    ? { question: row.question, aliases: [...row.aliases], answer: row.answer, docIds: row.docs.map((d) => d.id) }
    : { question: '', aliases: [], answer: '', docIds: [] }
  editor.labels = Object.fromEntries((row?.docs ?? []).map((d) => [d.id, d.title]))
  editor.open = true
}
async function submit() {
  editor.busy = true
  try {
    if (editor.id) await knowledgeApi.updateFaq(editor.id, editor.form)
    else await knowledgeApi.createFaq(editor.form)
    message.success(t('kbFaq.saved'))
    editor.open = false
    await load()
  } finally {
    editor.busy = false
  }
}

// ---------- 复核 ----------
const review = reactive<{ open: boolean; row: KbFaq | null; check: KbFaqCheck | null; busy: boolean }>({ open: false, row: null, check: null, busy: false })
async function openReview(row: KbFaq) {
  Object.assign(review, { open: true, row, check: null })
  review.check = await knowledgeApi.checkFaq(row.id)
}
async function renew() {
  if (!review.row) return
  review.busy = true
  try {
    await knowledgeApi.renewFaq(review.row.id)
    message.success(t('kbFaq.renewed'))
    review.open = false
    await load()
  } finally {
    review.busy = false
  }
}
function editFromReview() {
  const row = review.row
  review.open = false
  if (row) edit(row)
}
async function toggle(row: KbFaq) {
  await knowledgeApi.setFaqStatus(row.id, row.status === 'disabled' ? 'active' : 'disabled')
  await load()
}
function remove(row: KbFaq) {
  Modal.confirm({
    title: t('kbFaq.removeConfirm'),
    okType: 'danger',
    onOk: async () => {
      await knowledgeApi.removeFaq(row.id)
      await load()
    },
  })
}
</script>

<template>
  <div class="faq-page" data-test="kb-faq-page">
    <a-alert type="info" show-icon class="mb" :message="$t('kbFaq.hint')" />
    <div class="card">
      <div class="toolbar">
        <a-segmented v-model:value="status" :options="(['all', 'active', 'stale', 'disabled'] as const).map((s) => ({
          value: s, label: s === 'all' ? $t('kbFaq.status.all') : `${$t(`kbFaq.status.${s}`)} ${counts[s] ?? 0}` }))" data-test="kb-faq-status" />
        <a-button v-if="canEdit" type="primary" data-test="kb-faq-add" @click="edit()">{{ $t('kbFaq.add') }}</a-button>
      </div>
      <a-table :columns="columns" :data-source="rows" :loading="loading" row-key="id" :pagination="false" size="middle" data-test="kb-faq-table">
        <template #bodyCell="{ column, record }">
          <template v-if="column.key === 'question'">
            <div class="q">{{ record.question }}</div>
            <div class="text-3 small ellipsis">{{ record.answer }}</div>
          </template>
          <template v-else-if="column.key === 'docs'">
            <a-tag v-for="d in record.docs" :key="d.id" color="blue">{{ d.title }}</a-tag>
          </template>
          <template v-else-if="column.key === 'status'">
            <a-tooltip :title="record.staleReason"><a-tag :color="COLOR[record.status as KbFaqStatus]">{{ $t(`kbFaq.status.${record.status}`) }}</a-tag></a-tooltip>
          </template>
          <template v-else-if="column.key === 'verified'">
            <div class="small">{{ record.verifiedBy }} · {{ fmtDateTime(record.verifiedAt) }}</div>
            <div class="text-3 small">{{ $t('kbFaq.expires') }} {{ fmtDateTime(record.expiresAt) }}</div>
          </template>
          <template v-else-if="column.key === 'ops' && canEdit">
            <a-space>
              <a v-if="record.status === 'stale'" data-test="kb-faq-review" @click="openReview(record as KbFaq)">{{ $t('kbFaq.review') }}</a>
              <a @click="edit(record as KbFaq)">{{ $t('common.edit') }}</a>
              <a v-if="record.status !== 'stale'" @click="toggle(record as KbFaq)">{{ record.status === 'disabled' ? $t('common.enable') : $t('common.disable') }}</a>
              <a class="danger" @click="remove(record as KbFaq)">{{ $t('common.delete') }}</a>
            </a-space>
          </template>
        </template>
        <template #emptyText><a-empty :description="$t('kbFaq.empty')" /></template>
      </a-table>
    </div>

    <a-modal v-model:open="editor.open" :title="editor.id ? $t('kbFaq.edit') : $t('kbFaq.add')" :confirm-loading="editor.busy" :width="680" @ok="submit">
      <a-form layout="vertical" data-test="kb-faq-form">
        <a-form-item :label="$t('kbFaq.field.question')" required><a-input v-model:value="editor.form.question" :maxlength="500" data-test="kb-faq-question" /></a-form-item>
        <a-form-item :label="$t('kbFaq.field.aliases')" :extra="$t('kbFaq.field.aliasesHint')">
          <a-select v-model:value="editor.form.aliases" mode="tags" :token-separators="['\n']" />
        </a-form-item>
        <a-form-item :label="$t('kbFaq.field.answer')" required>
          <a-textarea v-model:value="editor.form.answer" :auto-size="{ minRows: 4, maxRows: 10 }" data-test="kb-faq-answer" />
        </a-form-item>
        <a-form-item :label="$t('kbFaq.field.docs')" :extra="$t('kbFaq.field.docsHint')" required>
          <DocPicker v-model="editor.form.docIds" :labels="editor.labels" />
        </a-form-item>
      </a-form>
    </a-modal>

    <a-modal v-model:open="review.open" :title="$t('kbFaq.reviewTitle')" :footer="null" :width="600">
      <div v-if="review.row" data-test="kb-faq-review-modal">
        <p class="text-3">{{ review.row.staleReason }}</p>
        <div class="answer">{{ review.row.answer }}</div>
        <a-skeleton v-if="!review.check" active :paragraph="{ rows: 2 }" />
        <template v-else>
          <a-alert :type="review.check.supported ? 'success' : 'error'" show-icon :message="$t(review.check.supported ? 'kbFaq.supported' : 'kbFaq.notSupported')" />
          <p v-if="review.check.missingNumbers.length" class="small missing">{{ $t('kbFaq.missingNumbers') }}：{{ review.check.missingNumbers.join('、') }}</p>
          <p class="text-3 small">{{ $t('kbFaq.keptSentences', { kept: review.check.keptSentences, total: review.check.sentences }) }}</p>
          <a-space>
            <a-button type="primary" :loading="review.busy" :disabled="!review.check.supported" data-test="kb-faq-renew" @click="renew">{{ $t('kbFaq.renew') }}</a-button>
            <a-button @click="editFromReview">{{ $t('kbFaq.editAnswer') }}</a-button>
          </a-space>
        </template>
      </div>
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
  gap: var(--space-3);
  flex-wrap: wrap;
  margin-bottom: var(--space-3);
}
.q {
  font-weight: 500;
}
.small {
  font-size: 12px;
}
.ellipsis {
  max-width: 520px;
  overflow: hidden;
  white-space: nowrap;
  text-overflow: ellipsis;
}
.answer {
  white-space: pre-wrap;
  padding: var(--space-3);
  background: var(--color-bg-sunken);
  border-radius: var(--radius-md);
  margin-bottom: var(--space-3);
}
.missing {
  color: var(--color-error);
  margin-top: var(--space-2);
}
.danger {
  color: var(--color-error);
}
</style>
