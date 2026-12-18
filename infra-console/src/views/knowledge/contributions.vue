<script setup lang="ts">
/** 知识库 → 投稿审核（docs/17 §4.5）：员工在单聊里把文件「提交到知识库」，这里预览解析文本后通过（选目标库与目录）或驳回（填原因）。 */
import { computed, onMounted, ref, watch } from 'vue'
import { message } from 'ant-design-vue'
import { useI18n } from 'vue-i18n'
import { knowledgeApi } from '@/api/knowledge'
import type { KnowledgeBase } from '@/types/models'
import type { Contribution, ContributionStatus } from '@/types/insight'
import { usePermission } from '@/composables/usePermission'
import { BizError } from '@/utils/request'
import { fmtBytes, fmtDateTime } from '@/utils/format'

defineOptions({ name: 'KnowledgeContributions' })
const { t } = useI18n()
const { has } = usePermission()
const canEdit = computed(() => has('kb:edit'))

const status = ref<ContributionStatus | 'all'>('pending')
const rows = ref<Contribution[]>([])
const total = ref(0)
const pending = ref(0)
const page = ref(1)
const loading = ref(false)
const bases = ref<KnowledgeBase[]>([])

async function load() {
  loading.value = true
  try {
    const res = await knowledgeApi.contributions({ status: status.value, page: page.value, pageSize: 20 })
    rows.value = res.list
    total.value = res.total
    pending.value = res.pending
  } finally {
    loading.value = false
  }
}
watch(status, () => {
  page.value = 1
  load()
})
onMounted(async () => {
  await load()
  bases.value = (await knowledgeApi.bases().catch(() => [])).filter((b) => b.sourceType === 'upload')
})

// ---------- 审核 ----------
const current = ref<Contribution | null>(null)
const preview = ref('')
const target = ref<{ kbId?: string; folder: string }>({ folder: '员工投稿' })
const reason = ref('')
const busy = ref(false)
async function open(c: Contribution) {
  current.value = c
  target.value = { kbId: c.kbId || undefined, folder: c.folder || '员工投稿' }
  reason.value = ''
  preview.value = (await knowledgeApi.contributionPreview(c.id).catch(() => ({ text: '' }))).text
}
async function approve() {
  if (!current.value) return
  if (!target.value.kbId) {
    message.warning(t('knowledge.contrib.pickKb'))
    return
  }
  busy.value = true
  try {
    await knowledgeApi.approveContribution(current.value.id, target.value)
    message.success(t('knowledge.contrib.approved'))
    current.value = null
    await load()
  } catch (e) {
    message.error((e as BizError).message)
  } finally {
    busy.value = false
  }
}
async function reject() {
  if (!current.value) return
  if (!reason.value.trim()) {
    message.warning(t('knowledge.contrib.reasonRequired'))
    return
  }
  busy.value = true
  try {
    await knowledgeApi.rejectContribution(current.value.id, reason.value.trim())
    message.success(t('knowledge.contrib.rejected'))
    current.value = null
    await load()
  } finally {
    busy.value = false
  }
}
const columns = computed(() => [
  { title: t('knowledge.contrib.file'), key: 'name' },
  { title: t('knowledge.contrib.user'), key: 'user', width: 160 },
  { title: t('knowledge.contrib.kb'), key: 'kb', width: 160 },
  { title: t('knowledge.contrib.sensitive'), key: 'sensitive', width: 140 },
  { title: t('knowledge.contrib.createdAt'), key: 'createdAt', width: 160 },
  { title: t('common.status'), key: 'status', width: 120 },
  { title: t('common.actions'), key: 'actions', width: 90 },
])
const STATUS_COLOR: Record<ContributionStatus, string> = { pending: 'processing', approved: 'success', rejected: 'error', expired: 'default' }
</script>

<template>
  <section class="card" data-test="kb-contributions">
    <div class="toolbar">
      <a-radio-group v-model:value="status" size="small" button-style="solid">
        <a-radio-button value="pending">{{ $t('knowledge.contrib.status.pending') }} {{ pending || '' }}</a-radio-button>
        <a-radio-button value="approved">{{ $t('knowledge.contrib.status.approved') }}</a-radio-button>
        <a-radio-button value="rejected">{{ $t('knowledge.contrib.status.rejected') }}</a-radio-button>
        <a-radio-button value="expired">{{ $t('knowledge.contrib.status.expired') }}</a-radio-button>
        <a-radio-button value="all">{{ $t('common.all') }}</a-radio-button>
      </a-radio-group>
      <span class="text-3 small">{{ $t('knowledge.contrib.hint') }}</span>
    </div>
    <a-table
      :columns="columns"
      :data-source="rows"
      row-key="id"
      size="small"
      :loading="loading"
      :pagination="{ current: page, pageSize: 20, total, showSizeChanger: false, onChange: (p: number) => { page = p; load() } }"
    >
      <template #emptyText><a-empty :description="$t('knowledge.contrib.empty')" /></template>
      <template #bodyCell="{ column, record }">
        <template v-if="column.key === 'name'">{{ record.name }} <span class="text-3 small">{{ fmtBytes(record.size) }}</span></template>
        <template v-else-if="column.key === 'user'">{{ record.userName }} <div class="text-3 small">{{ record.deptName }}</div></template>
        <template v-else-if="column.key === 'kb'">{{ record.kbName || $t('knowledge.contrib.noKb') }} <div class="text-3 small">{{ record.folder }}</div></template>
        <template v-else-if="column.key === 'sensitive'">
          <a-tag v-for="s in record.sensitive" :key="s" color="red">{{ s }}</a-tag>
          <span v-if="!record.sensitive.length" class="text-3">-</span>
        </template>
        <template v-else-if="column.key === 'createdAt'">{{ fmtDateTime(record.createdAt) }}</template>
        <template v-else-if="column.key === 'status'">
          <a-badge :status="STATUS_COLOR[record.status as ContributionStatus] as any" :text="$t(`knowledge.contrib.status.${record.status}`)" />
          <div v-if="record.reason" class="text-3 small">{{ record.reason }}</div>
        </template>
        <template v-else-if="column.key === 'actions'">
          <a-button type="link" size="small" data-test="contrib-open" @click="open(record as Contribution)">
            {{ record.status === 'pending' && canEdit ? $t('knowledge.contrib.review') : $t('common.view') }}
          </a-button>
        </template>
      </template>
    </a-table>

    <a-drawer :open="!!current" :title="current?.name" :width="620" data-test="contrib-drawer" @close="current = null">
      <template v-if="current">
        <a-alert v-if="!current.available && current.status === 'pending'" type="warning" show-icon :message="$t('knowledge.contrib.gone')" class="mb" />
        <h4>{{ $t('knowledge.contrib.preview') }}</h4>
        <pre class="preview">{{ preview || $t('common.noData') }}</pre>
        <template v-if="current.status === 'pending' && canEdit">
          <a-form layout="vertical">
            <a-form-item :label="$t('knowledge.contrib.kb')" required>
              <a-select v-model:value="target.kbId" :options="bases.map((b) => ({ value: b.id, label: b.name }))" data-test="contrib-kb" />
            </a-form-item>
            <a-form-item :label="$t('knowledge.contrib.folder')">
              <a-input v-model:value="target.folder" />
            </a-form-item>
            <a-form-item :label="$t('knowledge.contrib.reason')">
              <a-textarea v-model:value="reason" :rows="2" :maxlength="300" :placeholder="$t('knowledge.contrib.reasonPh')" />
            </a-form-item>
          </a-form>
        </template>
      </template>
      <template v-if="current?.status === 'pending' && canEdit" #footer>
        <a-space>
          <a-button type="primary" :loading="busy" :disabled="!current.available" data-test="contrib-approve" @click="approve">{{ $t('knowledge.contrib.approve') }}</a-button>
          <a-button danger :loading="busy" data-test="contrib-reject" @click="reject">{{ $t('knowledge.contrib.reject') }}</a-button>
        </a-space>
      </template>
    </a-drawer>
  </section>
</template>

<style scoped>
.toolbar {
  display: flex;
  align-items: center;
  gap: var(--space-3);
  flex-wrap: wrap;
  margin-bottom: var(--space-3);
}
.preview {
  white-space: pre-wrap;
  max-height: 360px;
  overflow: auto;
  background: var(--color-fill-2, rgba(0, 0, 0, 0.03));
  padding: 12px;
  border-radius: 6px;
  font-size: 12px;
}
.mb {
  margin-bottom: 12px;
}
</style>
