<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, reactive, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { message, Modal, type UploadProps } from 'ant-design-vue'
import { useDocumentVisibility } from '@vueuse/core'
import { useI18n } from 'vue-i18n'
import {
  ArrowLeftOutlined,
  SyncOutlined,
  EditOutlined,
  InboxOutlined,
  FilePdfOutlined,
  FileWordOutlined,
  FileExcelOutlined,
  FilePptOutlined,
  FileMarkdownOutlined,
  FileImageOutlined,
  FileTextOutlined,
  ReloadOutlined,
  SearchOutlined,
} from '@ant-design/icons-vue'
import { knowledgeApi } from '@/api/knowledge'
import type { DocStatus, HitResult, KbDocument, KnowledgeBase, PendingQuestion } from '@/types/models'
import StatusTag from '@/components/StatusTag.vue'
import KbFormModal from './KbFormModal.vue'
import ChunkDrawer from './ChunkDrawer.vue'
import VersionDrawer from './VersionDrawer.vue'
import KbFileTree from './KbFileTree.vue'
import { useTable } from '@/composables/useTable'
import { usePermission } from '@/composables/usePermission'
import { cancelDirectUpload, directUpload, MAX_FILE_SIZE } from '@/utils/upload'
import { fmtBytes, fmtDateTime, fmtNumber } from '@/utils/format'

defineOptions({ name: 'KnowledgeDetail' })
const { t } = useI18n()
const route = useRoute()
const router = useRouter()
const { has } = usePermission()
const canEdit = computed(() => has('kb:edit'))
const kbId = computed(() => String(route.params.id))

const kb = ref<KnowledgeBase | null>(null)
const notFound = ref(false)
async function loadKb() {
  try {
    kb.value = await knowledgeApi.base(kbId.value)
  } catch {
    notFound.value = true
  }
}

// ---------- 文档列表 ----------
const docFilter = reactive({ keyword: '', status: [] as DocStatus[] })
const table = useTable<KbDocument, any>(
  (q) => knowledgeApi.documents(kbId.value, q),
  () => ({ keyword: docFilter.keyword.trim() || undefined, status: docFilter.status.length ? docFilter.status : undefined }),
  10,
)
const PROCESSING: DocStatus[] = ['queued', 'parsing', 'chunking', 'embedding']
const hasProcessing = computed(() => table.list.value.some((d) => PROCESSING.includes(d.status)))

// 处理中每 5s 轮询；页面不可见时暂停
const visibility = useDocumentVisibility()
let poll: ReturnType<typeof setInterval> | undefined
watch(
  [hasProcessing, visibility],
  ([processing, vis]) => {
    clearInterval(poll)
    if (processing && vis === 'visible') {
      poll = setInterval(() => {
        table.load()
        loadKb()
      }, 5000)
    }
  },
  { immediate: true },
)
onBeforeUnmount(() => clearInterval(poll))

onMounted(async () => {
  await loadKb()
  if (!notFound.value) table.load()
})

const ICON: Record<string, any> = {
  pdf: FilePdfOutlined,
  docx: FileWordOutlined,
  xlsx: FileExcelOutlined,
  pptx: FilePptOutlined,
  md: FileMarkdownOutlined,
  image: FileImageOutlined,
  txt: FileTextOutlined,
}
const ICON_COLOR: Record<string, string> = { pdf: '#ff3141', docx: '#0089ff', xlsx: '#00b578', pptx: '#ff8f1f', md: '#5f6368', image: '#7c5cfc', txt: '#5f6368' }

const selected = ref<string[]>([])
const failedSelected = computed(() => table.list.value.filter((d) => selected.value.includes(d.id) && d.status === 'failed').map((d) => d.id))
const columns = computed(() => [
  { title: t('knowledge.doc.name'), key: 'name' },
  { title: t('knowledge.doc.size'), key: 'size', width: 100, align: 'right' as const },
  { title: t('knowledge.doc.source'), key: 'source', width: 110 },
  { title: t('common.status'), key: 'status', width: 150 },
  { title: t('knowledge.doc.version'), key: 'version', width: 150 },
  { title: t('knowledge.base.chunks'), dataIndex: 'chunkCount', key: 'chunkCount', width: 80, align: 'right' as const },
  { title: t('knowledge.doc.updatedAt'), key: 'updatedAt', width: 170 },
  { title: t('common.actions'), key: 'actions', width: 280 },
])
// ---------- 版本 ----------
const versionDoc = ref<KbDocument | null>(null)
// ---------- 公告录入 / 规则变更后重处理 ----------
const announce = reactive({ open: false, title: '', content: '', effectiveDate: '', documentId: '', saving: false })
async function saveAnnouncement() {
  if (!announce.title.trim() || !announce.content.trim()) return message.warning(t('common.required'))
  announce.saving = true
  try {
    await knowledgeApi.announce(kbId.value, { title: announce.title, content: announce.content, effectiveDate: announce.effectiveDate || null, documentId: announce.documentId || null })
    message.success(t('knowledge.announce.ok'))
    Object.assign(announce, { open: false, title: '', content: '', effectiveDate: '', documentId: '' })
    table.load()
    loadKb()
  } finally {
    announce.saving = false
  }
}
function onSaved(saved: KnowledgeBase & { reprocess?: number }) {
  loadKb()
  if (!saved.reprocess) return
  Modal.confirm({
    title: t('knowledge.detail.reprocessConfirm', { n: saved.reprocess }),
    async onOk() {
      const r = await knowledgeApi.reprocess(kbId.value)
      message.success(t('knowledge.detail.reprocessStarted', { n: r.count }))
      table.load()
    },
  })
}

async function reparse(d: KbDocument) {
  await knowledgeApi.reparse(d.id)
  message.success(t('knowledge.doc.reparseStarted'))
  table.load()
}
async function retrySelected() {
  const ids = failedSelected.value
  if (!ids.length) return
  await knowledgeApi.retry(ids)
  message.success(t('knowledge.doc.retryStarted', { n: ids.length }))
  selected.value = []
  table.load()
}
async function toggleDoc(d: KbDocument) {
  const enable = d.status === 'disabled'
  await knowledgeApi.setDocEnabled(d.id, enable)
  message.success(enable ? t('common.enabledOk') : t('common.disabledOk'))
  table.load()
}
function removeDoc(d: KbDocument) {
  Modal.confirm({
    title: t('knowledge.doc.deleteConfirm', { name: d.name }),
    okType: 'danger',
    okText: t('common.delete'),
    cancelText: t('common.cancel'),
    async onOk() {
      await knowledgeApi.removeDoc(d.id)
      message.success(t('common.deleted'))
      table.load()
      loadKb()
    },
  })
}

// ---------- 上传 ----------
interface UploadItem {
  uid: string
  name: string
  percent: number
  status: 'uploading' | 'done' | 'error'
  file: File
  controller?: AbortController
  pending?: Promise<unknown>
}
const uploads = ref<UploadItem[]>([])
const maxFileMb = ref(MAX_FILE_SIZE / 1024 / 1024)
onMounted(() => knowledgeApi.syncSettings().then((s) => { maxFileMb.value = s.maxFileMb }).catch(() => undefined))
const ACCEPT = '.pdf,.doc,.docx,.xls,.xlsx,.ppt,.pptx,.csv,.md,.txt,.html,.rtf,.wps,.png,.jpg,.jpeg,.bmp,.webp'
const beforeUpload: UploadProps['beforeUpload'] = (file) => {
  if (file.size > maxFileMb.value * 1024 * 1024) {
    message.error(t('knowledge.upload.tooLarge', { name: file.name, max: maxFileMb.value }))
    return false
  }
  startUpload(file as unknown as File)
  return false // 由自定义分片上传接管
}
async function startUpload(file: File, existing?: UploadItem) {
  const item: UploadItem = existing ?? reactive<UploadItem>({ uid: `${Date.now()}${Math.random()}`, name: file.name, percent: 0, status: 'uploading', file })
  item.status = 'uploading'
  item.controller = new AbortController()
  if (!existing) uploads.value.unshift(item)
  try {
    item.pending = directUpload(kbId.value, file, (p) => (item.percent = p), { signal: item.controller.signal })
    await item.pending
    item.status = 'done'
    table.search()
    loadKb()
    setTimeout(() => (uploads.value = uploads.value.filter((u) => u !== item)), 2500)
  } catch {
    item.status = 'error'
  }
}
async function cancelUpload(item: UploadItem) {
  item.controller?.abort()
  await item.pending?.catch(() => undefined)
  try { await cancelDirectUpload(kbId.value, item.file) }
  finally { uploads.value = uploads.value.filter((u) => u !== item) }
}

// ---------- 命中测试 ----------
const hit = reactive({ question: '', topK: 5, loading: false, results: [] as HitResult[], done: false })
async function runHitTest() {
  if (!hit.question.trim()) return
  hit.loading = true
  try {
    hit.results = await knowledgeApi.hitTest(kbId.value, hit.question.trim(), hit.topK)
    hit.done = true
  } finally {
    hit.loading = false
  }
}

// ---------- 待补充问题 ----------
const pending = ref<PendingQuestion[]>([])
const pendingLoading = ref(false)
async function loadPending() {
  pendingLoading.value = true
  try {
    pending.value = await knowledgeApi.pending(kbId.value)
  } finally {
    pendingLoading.value = false
  }
}
const answering = ref<PendingQuestion | null>(null)
const answer = ref('')
const answerSaving = ref(false)
async function saveAnswer() {
  if (!answering.value || !answer.value.trim()) {
    message.warning(t('knowledge.pending.answerRequired'))
    return
  }
  answerSaving.value = true
  try {
    await knowledgeApi.resolvePending(answering.value.id, answer.value.trim(), kbId.value)
    message.success(t('knowledge.pending.resolved'))
    answering.value = null
    answer.value = ''
    loadPending()
    table.load()
    loadKb()
  } finally {
    answerSaving.value = false
  }
}

const activeTab = ref(typeof route.query.tab === 'string' ? route.query.tab : 'docs')
watch(activeTab, (v) => {
  if (v === 'pending' && !pending.value.length) loadPending()
  router.replace({ query: { ...route.query, tab: v } })
})
if (activeTab.value === 'pending') loadPending()

// 切片预览：URL 参数 doc（聊天记录的引用来源可直达）
const previewDoc = computed(() => (typeof route.query.doc === 'string' ? route.query.doc : null))
function openPreview(id: string) {
  router.replace({ query: { ...route.query, doc: id } })
}
function closePreview() {
  const { doc: _d, ...rest } = route.query
  void _d
  router.replace({ query: rest })
}

const formOpen = ref(false)
const syncing = ref(false)
async function sync() {
  syncing.value = true
  try {
    kb.value = await knowledgeApi.sync(kbId.value)
    message.success(t('knowledge.base.syncStarted'))
    table.load()
  } finally {
    syncing.value = false
  }
}
</script>

<template>
  <div class="page" data-test="kb-detail">
    <a-result v-if="notFound" status="404" :title="$t('knowledge.detail.notFound')">
      <template #extra><a-button type="primary" @click="router.push({ name: 'knowledge-base' })">{{ $t('common.back') }}</a-button></template>
    </a-result>
    <template v-else>
      <div class="head card">
        <a-button type="text" class="back" data-test="kb-back" @click="router.push({ name: 'knowledge-base' })"><ArrowLeftOutlined /></a-button>
        <a-skeleton v-if="!kb" active :paragraph="{ rows: 1 }" />
        <template v-else>
          <div class="head-main">
            <div class="flex">
              <h1 class="title">{{ kb.name }}</h1>
              <a-tag color="blue">{{ $t(`knowledge.category.${kb.category}`) }}</a-tag>
              <StatusTag :status="kb.syncing ? 'syncing' : kb.enabled ? 'enabled' : 'disabled'" />
            </div>
            <p class="text-2 desc">{{ kb.description }}</p>
            <div class="meta text-3">
              <span>{{ $t(`knowledge.source.${kb.sourceType}`) }}：{{ kb.sourceName }}</span>
              <span>{{ $t('knowledge.form.sync') }}：{{ kb.sourceType !== 'upload' && kb.scheduleText ? kb.scheduleText : $t(`knowledge.sync.${kb.syncStrategy}`) }}</span>
              <span>{{ $t('knowledge.base.docs') }} {{ fmtNumber(kb.docCount) }} · {{ $t('knowledge.base.chunks') }} {{ fmtNumber(kb.chunkCount) }}</span>
              <span>{{ $t('knowledge.base.lastSync') }}：{{ fmtDateTime(kb.lastSyncAt) }}</span>
            </div>
          </div>
          <div v-if="canEdit" class="head-ops">
            <a-button v-if="kb.sourceType !== 'upload'" :loading="syncing || kb.syncing" data-test="kb-sync" @click="sync"><SyncOutlined /> {{ $t('knowledge.base.sync') }}</a-button>
            <a-button v-if="kb.sourceType === 'announcement' || kb.sourceType === 'upload'" data-test="kb-announce" @click="announce.open = true">{{ $t('knowledge.detail.announce') }}</a-button>
            <a-button v-if="!kb.options?.readonly" @click="formOpen = true"><EditOutlined /> {{ $t('common.edit') }}</a-button>
          </div>
        </template>
      </div>

      <a-tabs v-model:active-key="activeTab" class="tabs">
        <a-tab-pane key="docs" :tab="$t('knowledge.detail.docs')">
          <div class="card">
            <a-upload-dragger
              v-if="canEdit"
              :before-upload="beforeUpload"
              :show-upload-list="false"
              :accept="ACCEPT"
              multiple
              class="dragger"
              data-test="uploader"
            >
              <p class="ant-upload-drag-icon"><InboxOutlined /></p>
              <p class="ant-upload-text">{{ $t('knowledge.upload.title') }}</p>
              <p class="ant-upload-hint">{{ $t('knowledge.upload.hint', { max: maxFileMb }) }}</p>
              <p class="ant-upload-hint">{{ $t('knowledge.upload.resumeHint') }}</p>
            </a-upload-dragger>
            <TransitionGroup name="list" tag="div" class="uploads">
              <div v-for="u in uploads" :key="u.uid" class="upload-item" data-test="upload-item">
                <span class="ellipsis name">{{ u.name }}</span>
                <a-progress :percent="u.percent" size="small" :status="u.status === 'error' ? 'exception' : u.status === 'done' ? 'success' : 'active'" class="bar" />
                <a-button v-if="u.status === 'error'" size="small" type="link" @click="startUpload(u.file, u)"><ReloadOutlined /> {{ $t('knowledge.upload.resume') }}</a-button>
                <a-button v-if="u.status !== 'done'" size="small" type="link" data-test="upload-cancel" @click="cancelUpload(u)">{{ $t('common.cancel') }}</a-button>
              </div>
            </TransitionGroup>

            <div class="doc-toolbar">
              <a-input-search v-model:value="docFilter.keyword" :placeholder="$t('knowledge.doc.searchPh')" allow-clear style="width: 240px" data-test="doc-search" @search="table.search()" />
              <a-select v-model:value="docFilter.status" mode="multiple" allow-clear :placeholder="$t('knowledge.doc.statusFilter')" style="min-width: 200px" :max-tag-count="2" @change="table.search()">
                <a-select-option v-for="s in ['ready', 'queued', 'parsing', 'chunking', 'embedding', 'failed', 'disabled']" :key="s" :value="s">{{ $t(`status.${s}`) }}</a-select-option>
              </a-select>
              <div class="spacer" />
              <a-button v-if="canEdit" :disabled="!failedSelected.length" data-test="retry-failed" @click="retrySelected">
                <ReloadOutlined /> {{ $t('knowledge.doc.retryFailed', { n: failedSelected.length }) }}
              </a-button>
            </div>
            <a-table
              :data-source="table.list.value"
              :columns="columns"
              row-key="id"
              :loading="table.loading.value && !table.list.value.length"
              :pagination="table.pagination.value"
              :row-selection="canEdit ? { selectedRowKeys: selected, onChange: (k: any) => (selected = k) } : undefined"
              size="middle"
              :scroll="{ x: 1000 }"
              data-test="doc-table"
              @change="table.onChange"
            >
              <template #bodyCell="{ column, record }">
                <template v-if="column.key === 'name'">
                  <span class="doc-name">
                    <component :is="ICON[record.type]" :style="{ color: ICON_COLOR[record.type] }" class="doc-icon" />
                    <a class="ellipsis" :title="record.name" @click="openPreview(record.id)">{{ record.name }}</a>
                  </span>
                </template>
                <template v-else-if="column.key === 'size'">{{ fmtBytes(record.size) }}</template>
                <template v-else-if="column.key === 'source'">{{ $t(`knowledge.source.${record.source}`) }}</template>
                <template v-else-if="column.key === 'status'">
                  <StatusTag :status="record.status" :progress="record.progress" :reason="record.failReason" />
                </template>
                <template v-else-if="column.key === 'version'">
                  <span class="mono small">{{ record.versionLabel || '-' }}</span>
                  <a-tag v-if="(record.versionCount ?? 0) > 1" class="vtag">{{ record.versionCount }}</a-tag>
                  <a-tooltip v-if="record.review === 'pending'" :title="$t('knowledge.doc.reviewHint')">
                    <a-tag color="warning" data-test="doc-review">{{ $t('knowledge.doc.review') }}</a-tag>
                  </a-tooltip>
                </template>
                <template v-else-if="column.key === 'updatedAt'">{{ fmtDateTime(record.updatedAt) }}</template>
                <template v-else-if="column.key === 'actions'">
                  <a-space :size="2">
                    <a-button size="small" type="link" data-test="doc-preview" @click="openPreview(record.id)">{{ $t('knowledge.doc.preview') }}</a-button>
                    <a-button v-if="kbId !== 'local'" size="small" type="link" data-test="doc-versions" @click="versionDoc = record as KbDocument">{{ $t('knowledge.doc.versions') }}</a-button>
                    <template v-if="canEdit">
                      <a-button size="small" type="link" :disabled="PROCESSING.includes(record.status)" @click="reparse(record as KbDocument)">{{ $t('knowledge.doc.reparse') }}</a-button>
                      <a-button size="small" type="link" :disabled="PROCESSING.includes(record.status) || record.status === 'failed'" @click="toggleDoc(record as KbDocument)">
                        {{ record.status === 'disabled' ? $t('common.enable') : $t('common.disable') }}
                      </a-button>
                      <a-button v-permission="'kb:doc:delete'" size="small" type="link" danger @click="removeDoc(record as KbDocument)">{{ $t('common.delete') }}</a-button>
                    </template>
                  </a-space>
                </template>
              </template>
            </a-table>
          </div>
        </a-tab-pane>

        <a-tab-pane v-if="kbId !== 'local'" key="files" :tab="$t('knowledge.files.tab')">
          <div class="card">
            <KbFileTree
              :kb-id="kbId"
              :can-edit="canEdit"
              @changed="table.search(); loadKb()"
              @versions="(id: string, name: string) => (versionDoc = { id, name } as KbDocument)"
            />
          </div>
        </a-tab-pane>

        <a-tab-pane key="hit" :tab="$t('knowledge.detail.hitTest')">
          <div class="card">
            <div class="hit-form">
              <a-input v-model:value="hit.question" size="large" :placeholder="$t('knowledge.hit.placeholder')" data-test="hit-question" @press-enter="runHitTest" />
              <a-input-number v-model:value="hit.topK" :min="1" :max="20" size="large" addon-before="TopK" style="width: 150px" />
              <a-button type="primary" size="large" :loading="hit.loading" data-test="hit-run" @click="runHitTest"><SearchOutlined /> {{ $t('knowledge.hit.run') }}</a-button>
            </div>
            <a-empty v-if="hit.done && !hit.results.length" :description="$t('knowledge.hit.empty')" />
            <TransitionGroup name="list" tag="div" class="hits">
              <div v-for="(r, i) in hit.results" :key="r.chunk.id" class="hit" data-test="hit-item">
                <div class="hit-head">
                  <span class="hit-idx">{{ i + 1 }}</span>
                  <span class="ellipsis">{{ r.docName }} · #{{ r.chunk.index + 1 }}</span>
                  <a-progress :percent="Math.round(r.score * 100)" size="small" :stroke-color="r.score >= 0.7 ? 'var(--color-success)' : r.score >= 0.5 ? 'var(--color-primary)' : 'var(--color-warning)'" style="width: 160px; margin: 0" :format="() => r.score.toFixed(3)" />
                </div>
                <div class="hit-text">{{ r.chunk.content }}</div>
              </div>
            </TransitionGroup>
          </div>
        </a-tab-pane>

        <a-tab-pane key="pending" :tab="$t('knowledge.detail.pending')">
          <div class="card">
            <a-table :data-source="pending" row-key="id" :loading="pendingLoading" :pagination="false" size="middle" data-test="pending-table">
              <a-table-column key="question" :title="$t('knowledge.pending.question')" data-index="question" />
              <a-table-column key="askedCount" :title="$t('knowledge.pending.asked')" data-index="askedCount" :width="100" align="right" />
              <a-table-column key="from" :title="$t('knowledge.pending.from')" :width="120">
                <template #default="{ record }">{{ $t(`knowledge.pending.fromType.${record.from}`) }}</template>
              </a-table-column>
              <a-table-column key="last" :title="$t('knowledge.pending.last')" :width="170">
                <template #default="{ record }">{{ fmtDateTime(record.lastAskedAt) }}</template>
              </a-table-column>
              <a-table-column key="op" :title="$t('common.actions')" :width="120">
                <template #default="{ record }">
                  <a-button v-if="canEdit" type="link" size="small" data-test="pending-answer" @click="(answering = record), (answer = '')">{{ $t('knowledge.pending.answer') }}</a-button>
                </template>
              </a-table-column>
            </a-table>
          </div>
        </a-tab-pane>
      </a-tabs>
      <KbFormModal v-model:open="formOpen" :kb="kb" @saved="onSaved" />
      <VersionDrawer :doc-id="versionDoc?.id ?? null" :doc-name="versionDoc?.name" :can-edit="canEdit" @close="versionDoc = null" @changed="table.load()" />
      <a-modal v-model:open="announce.open" :title="$t('knowledge.announce.title')" :confirm-loading="announce.saving" data-test="announce-modal" @ok="saveAnnouncement">
        <a-form layout="vertical">
          <a-form-item :label="$t('knowledge.announce.name')"><a-input v-model:value="announce.title" :maxlength="80" /></a-form-item>
          <a-form-item :label="$t('knowledge.announce.content')"><a-textarea v-model:value="announce.content" :auto-size="{ minRows: 6, maxRows: 14 }" /></a-form-item>
          <div class="grid grid-2">
            <a-form-item :label="$t('knowledge.announce.date')"><a-input v-model:value="announce.effectiveDate" placeholder="2026-09-01" /></a-form-item>
            <a-form-item :label="$t('knowledge.announce.doc')"><a-input v-model:value="announce.documentId" /></a-form-item>
          </div>
        </a-form>
      </a-modal>
      <ChunkDrawer :doc-id="previewDoc" @close="closePreview" />
      <a-modal :open="!!answering" :title="$t('knowledge.pending.writeFaq')" :confirm-loading="answerSaving" @ok="saveAnswer" @cancel="answering = null">
        <p class="q-title">{{ answering?.question }}</p>
        <a-textarea v-model:value="answer" :rows="6" :placeholder="$t('knowledge.pending.answerPh')" data-test="pending-answer-text" />
      </a-modal>
    </template>
  </div>
</template>

<style scoped lang="less">
.page {
  padding: var(--space-6);
}
.head {
  display: flex;
  align-items: flex-start;
  gap: var(--space-3);
  margin-bottom: var(--space-2);
}
.back {
  margin-top: 2px;
}
.head-main {
  flex: 1;
  min-width: 0;
}
.title {
  font-size: var(--fs-lg);
  font-weight: 600;
  margin: 0;
}
.desc {
  margin: 6px 0;
}
.meta {
  display: flex;
  flex-wrap: wrap;
  gap: 6px 24px;
  font-size: 13px;
}
.head-ops {
  display: flex;
  gap: var(--space-2);
}
.tabs :deep(.ant-tabs-nav) {
  margin-bottom: var(--space-3);
}
.dragger {
  display: block;
  margin-bottom: var(--space-3);
}
.uploads {
  display: flex;
  flex-direction: column;
  gap: 6px;
  margin-bottom: var(--space-3);
}
.upload-item {
  display: grid;
  grid-template-columns: 240px 1fr auto;
  align-items: center;
  gap: var(--space-3);
  .bar {
    margin: 0;
  }
}
.doc-toolbar {
  display: flex;
  gap: var(--space-2);
  align-items: center;
  margin-bottom: var(--space-3);
  flex-wrap: wrap;
}
.spacer {
  flex: 1;
}
.doc-name {
  display: flex;
  align-items: center;
  gap: 8px;
  min-width: 0;
  max-width: 360px;
}
.doc-icon {
  font-size: 16px;
  flex-shrink: 0;
}
.hit-form {
  display: flex;
  gap: var(--space-2);
  margin-bottom: var(--space-4);
}
.hits {
  display: flex;
  flex-direction: column;
  gap: var(--space-3);
}
.hit {
  border: 1px solid var(--color-border);
  border-radius: var(--radius-md);
  padding: var(--space-3) var(--space-4);
}
.hit-head {
  display: flex;
  align-items: center;
  gap: var(--space-2);
  margin-bottom: 6px;
  .ellipsis {
    flex: 1;
    font-weight: 500;
  }
}
.hit-idx {
  width: 22px;
  height: 22px;
  border-radius: 50%;
  background: var(--color-primary);
  color: #fff;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  font-size: 12px;
}
.hit-text {
  white-space: pre-wrap;
  color: var(--color-text-2);
  font-size: 13px;
}
.q-title {
  font-weight: 600;
}
.vtag {
  margin-left: 4px;
}
.small {
  font-size: 12px;
}
</style>
