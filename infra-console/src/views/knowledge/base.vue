<script setup lang="ts">
import { computed, onActivated, onMounted, onBeforeUnmount, ref, watch } from 'vue'
import { useRouter } from 'vue-router'
import { message, Modal } from 'ant-design-vue'
import { useI18n } from 'vue-i18n'
import {
  PlusOutlined,
  SyncOutlined,
  AppstoreOutlined,
  UnorderedListOutlined,
  FolderOpenOutlined,
  TeamOutlined,
  CloudUploadOutlined,
  MoreOutlined,
} from '@ant-design/icons-vue'
import { knowledgeApi } from '@/api/knowledge'
import type { KnowledgeBase } from '@/types/models'
import KbFormModal from './KbFormModal.vue'
import StatusTag from '@/components/StatusTag.vue'
import { fmtDateTime, fmtNumber } from '@/utils/format'
import { usePermission } from '@/composables/usePermission'
import { local } from '@/utils/storage'

defineOptions({ name: 'KnowledgeBaseList' })
const { t } = useI18n()
const router = useRouter()
const { has } = usePermission()
const canEdit = computed(() => has('kb:edit'))

const list = ref<KnowledgeBase[]>([])
const loading = ref(false)
const keyword = ref('')
const category = ref<string>()
const view = ref<'card' | 'list'>(local.get('fancyqube-kb-view', 'card') as 'card' | 'list')
watch(view, (v) => local.set('fancyqube-kb-view', v))

async function load(silent = false) {
  if (!silent) loading.value = true
  try {
    list.value = await knowledgeApi.bases({ keyword: keyword.value.trim() || undefined, category: category.value })
  } finally {
    loading.value = false
  }
}
onMounted(() => load())
onActivated(() => load(true))
watch(category, () => load())

// 同步中时轮询刷新
let timer: ReturnType<typeof setInterval> | undefined
watch(
  () => list.value.some((k) => k.syncing),
  (syncing) => {
    clearInterval(timer)
    if (syncing) timer = setInterval(() => document.visibilityState === 'visible' && load(true), 5000)
  },
)
onBeforeUnmount(() => clearInterval(timer))

const formOpen = ref(false)
const editing = ref<KnowledgeBase | null>(null)
function openForm(kb: KnowledgeBase | null) {
  editing.value = kb
  formOpen.value = true
}
function onSaved(kb: KnowledgeBase) {
  if (!editing.value) router.push({ name: 'knowledge-detail', params: { id: kb.id } })
  else load(true)
}
const syncingAll = ref(false)
async function syncAll() {
  syncingAll.value = true
  try {
    const r = await knowledgeApi.syncAll()
    message.success(t('knowledge.base.syncAllOk', { n: r.count }))
    load(true)
  } finally {
    syncingAll.value = false
  }
}
async function sync(kb: KnowledgeBase) {
  await knowledgeApi.sync(kb.id)
  message.success(t('knowledge.base.syncStarted'))
  load(true)
}
async function toggle(kb: KnowledgeBase, v: boolean) {
  await knowledgeApi.setEnabled(kb.id, v)
  kb.enabled = v
  message.success(v ? t('common.enabledOk') : t('common.disabledOk'))
}
function remove(kb: KnowledgeBase) {
  Modal.confirm({
    title: t('knowledge.base.deleteConfirm', { name: kb.name }),
    content: t('knowledge.base.deleteDesc'),
    okType: 'danger',
    okText: t('common.delete'),
    cancelText: t('common.cancel'),
    async onOk() {
      await knowledgeApi.remove(kb.id)
      message.success(t('common.deleted'))
      load(true)
    },
  })
}
function onMenu(key: string, kb: KnowledgeBase) {
  if (key === 'edit') openForm(kb)
  else if (key === 'sync') sync(kb)
  else if (key === 'delete') remove(kb)
}
function open(kb: KnowledgeBase) {
  router.push({ name: 'knowledge-detail', params: { id: kb.id } })
}
const SOURCE_ICON = { drive: FolderOpenOutlined, group: TeamOutlined, groups: TeamOutlined, upload: CloudUploadOutlined }
const CAT_COLOR: Record<string, string> = { policy: 'blue', manual: 'green', sop: 'purple', faq: 'orange', group_file: 'cyan', group_notice: 'gold' }

const columns = computed(() => [
  { title: t('knowledge.form.name'), key: 'name' },
  { title: t('knowledge.form.category'), key: 'category', width: 110 },
  { title: t('knowledge.form.source'), key: 'source' },
  { title: t('knowledge.base.docs'), dataIndex: 'docCount', key: 'docCount', width: 90, align: 'right' as const },
  { title: t('knowledge.base.chunks'), dataIndex: 'chunkCount', key: 'chunkCount', width: 100, align: 'right' as const },
  { title: t('knowledge.base.lastSync'), key: 'lastSyncAt', width: 170 },
  { title: t('common.enable'), key: 'enabled', width: 80 },
  { title: t('common.actions'), key: 'actions', width: 80 },
])
</script>

<template>
  <div data-test="kb-list">
    <div class="toolbar">
      <a-input-search v-model:value="keyword" :placeholder="$t('knowledge.base.searchPh')" allow-clear style="width: 260px" data-test="kb-search" @search="load()" />
      <a-select v-model:value="category" allow-clear :placeholder="$t('knowledge.base.allCategories')" style="width: 160px" data-test="kb-category">
        <a-select-option v-for="c in ['policy', 'manual', 'sop', 'faq', 'group_file', 'group_notice']" :key="c" :value="c">{{ $t(`knowledge.category.${c}`) }}</a-select-option>
      </a-select>
      <a-segmented
        v-model:value="view"
        :options="[
          { value: 'card', payload: 'card' },
          { value: 'list', payload: 'list' },
        ]"
        data-test="kb-view"
      >
        <template #label="{ value }">
          <AppstoreOutlined v-if="value === 'card'" :title="$t('knowledge.base.cardView')" />
          <UnorderedListOutlined v-else :title="$t('knowledge.base.listView')" />
        </template>
      </a-segmented>
      <div class="spacer" />
      <a-button v-if="canEdit" :loading="syncingAll" data-test="kb-sync-all" @click="syncAll"><SyncOutlined /> {{ $t('knowledge.base.syncAll') }}</a-button>
      <a-button v-if="canEdit" type="primary" data-test="kb-create" @click="openForm(null)"><PlusOutlined /> {{ $t('knowledge.base.create') }}</a-button>
    </div>

    <a-skeleton v-if="loading && !list.length" active :paragraph="{ rows: 8 }" class="card" />
    <a-empty v-else-if="!list.length" class="card" :description="$t('knowledge.base.empty')" />

    <TransitionGroup v-else-if="view === 'card'" name="list" tag="div" class="kb-grid">
      <div v-for="kb in list" :key="kb.id" class="kb-card card" :class="{ off: !kb.enabled }" data-test="kb-card" @click="open(kb)">
        <div class="kb-head">
          <span class="kb-icon" :class="kb.category"><component :is="SOURCE_ICON[kb.sourceType]" /></span>
          <div class="kb-title">
            <div class="kb-name ellipsis">{{ kb.name }}</div>
            <a-tag :color="CAT_COLOR[kb.category]" class="cat">{{ $t(`knowledge.category.${kb.category}`) }}</a-tag>
            <a-tooltip v-if="kb.restored" :title="$t('knowledge.base.restoredTip')">
              <a-tag color="warning" class="cat" data-test="kb-restored" @click.stop="canEdit && openForm(kb)">{{ $t('knowledge.base.restored') }}</a-tag>
            </a-tooltip>
          </div>
          <div class="kb-ops" @click.stop>
            <a-switch size="small" :checked="kb.enabled" :disabled="!canEdit" @change="(v: any) => toggle(kb, !!v)" />
            <a-dropdown v-if="canEdit" :trigger="['click']">
              <a-button type="text" size="small"><MoreOutlined /></a-button>
              <template #overlay>
                <a-menu @click="({ key }: any) => onMenu(String(key), kb)">
                  <a-menu-item key="edit">{{ $t('common.edit') }}</a-menu-item>
                  <a-menu-item key="sync" :disabled="kb.sourceType === 'upload'">{{ $t('knowledge.base.sync') }}</a-menu-item>
                  <a-menu-item key="delete" danger>{{ $t('common.delete') }}</a-menu-item>
                </a-menu>
              </template>
            </a-dropdown>
          </div>
        </div>
        <p class="kb-desc text-2">{{ kb.description || '-' }}</p>
        <div class="kb-stats">
          <div><strong>{{ fmtNumber(kb.docCount) }}</strong><span class="text-3">{{ $t('knowledge.base.docs') }}</span></div>
          <div><strong>{{ fmtNumber(kb.chunkCount) }}</strong><span class="text-3">{{ $t('knowledge.base.chunks') }}</span></div>
        </div>
        <div class="kb-foot text-3">
          <span class="ellipsis"><component :is="SOURCE_ICON[kb.sourceType]" /> {{ kb.sourceName }}</span>
          <StatusTag v-if="kb.syncing" status="syncing" />
          <span v-else>{{ kb.lastSyncAt ? fmtDateTime(kb.lastSyncAt) : $t('knowledge.base.neverSync') }}</span>
        </div>
      </div>
    </TransitionGroup>

    <div v-else class="card table-card">
      <a-table :data-source="list" :columns="columns" row-key="id" :loading="loading" :pagination="false" size="middle" :custom-row="(r: KnowledgeBase) => ({ onClick: () => open(r), style: 'cursor:pointer' })">
        <template #bodyCell="{ column, record }">
          <template v-if="column.key === 'name'">
            <div class="kb-name">{{ record.name }} <a-tag v-if="record.restored" color="warning">{{ $t('knowledge.base.restored') }}</a-tag></div>
            <div class="text-3 small ellipsis">{{ record.description }}</div>
          </template>
          <template v-else-if="column.key === 'category'"><a-tag :color="CAT_COLOR[record.category]">{{ $t(`knowledge.category.${record.category}`) }}</a-tag></template>
          <template v-else-if="column.key === 'source'">
            <span class="flex"><component :is="SOURCE_ICON[record.sourceType]" /> {{ record.sourceName }}</span>
          </template>
          <template v-else-if="column.key === 'lastSyncAt'">
            <StatusTag v-if="record.syncing" status="syncing" />
            <span v-else>{{ fmtDateTime(record.lastSyncAt) }}</span>
          </template>
          <template v-else-if="column.key === 'enabled'">
            <span @click.stop><a-switch size="small" :checked="record.enabled" :disabled="!canEdit" @change="(v: any) => toggle(record as KnowledgeBase, !!v)" /></span>
          </template>
          <template v-else-if="column.key === 'actions'">
            <span @click.stop>
              <a-dropdown v-if="canEdit" :trigger="['click']">
                <a-button type="text" size="small"><MoreOutlined /></a-button>
                <template #overlay>
                  <a-menu @click="({ key }: any) => onMenu(String(key), record as KnowledgeBase)">
                    <a-menu-item key="edit">{{ $t('common.edit') }}</a-menu-item>
                    <a-menu-item key="sync" :disabled="record.sourceType === 'upload'">{{ $t('knowledge.base.sync') }}</a-menu-item>
                    <a-menu-item key="delete" danger>{{ $t('common.delete') }}</a-menu-item>
                  </a-menu>
                </template>
              </a-dropdown>
            </span>
          </template>
        </template>
      </a-table>
    </div>
    <KbFormModal v-model:open="formOpen" :kb="editing" @saved="onSaved" />
  </div>
</template>

<style scoped lang="less">
.toolbar {
  display: flex;
  gap: var(--space-2);
  align-items: center;
  margin-bottom: var(--space-4);
  flex-wrap: wrap;
}
.spacer {
  flex: 1;
}
.kb-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(280px, 1fr));
  gap: var(--space-4);
}
.kb-card {
  padding: 20px;
  cursor: pointer;
  margin: 0 !important;
  display: flex;
  flex-direction: column;
  border: 1px solid transparent;
  transition:
    box-shadow var(--dur-fast) ease-out,
    transform var(--dur-fast) ease-out,
    border-color var(--dur-fast) ease-out;
  &:hover {
    box-shadow: var(--shadow-float);
    transform: translateY(-2px);
    border-color: var(--color-border);
  }
  &.off {
    opacity: 0.6;
  }
}
.kb-head {
  display: flex;
  gap: var(--space-3);
  align-items: flex-start;
}
.kb-icon {
  width: 40px;
  height: 40px;
  border-radius: 10px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  font-size: 18px;
  flex-shrink: 0;
  background: var(--color-primary-bg);
  color: var(--color-primary);
  &.manual {
    background: var(--color-success-bg);
    color: var(--color-success);
  }
  &.faq {
    background: var(--color-warning-bg);
    color: var(--color-warning);
  }
}
.kb-title {
  flex: 1;
  min-width: 0;
}
.kb-name {
  font-weight: 600;
  font-size: 15px;
  color: var(--color-text-1);
}
.cat {
  margin-top: 4px;
}
.kb-ops {
  display: flex;
  align-items: center;
  gap: 2px;
}
.kb-desc {
  margin: 12px 0;
  font-size: 13px;
  min-height: 40px;
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow: hidden;
}
.kb-stats {
  display: flex;
  gap: var(--space-6);
  div {
    display: flex;
    flex-direction: column;
  }
  strong {
    font-size: 18px;
  }
  span {
    font-size: 12px;
  }
}
.kb-foot {
  margin-top: var(--space-4);
  padding-top: var(--space-3);
  border-top: 1px solid var(--color-border-light);
  display: flex;
  justify-content: space-between;
  gap: var(--space-2);
  font-size: 12px;
}
.table-card {
  padding: var(--space-4) var(--space-6);
}
.small {
  font-size: 12px;
  max-width: 320px;
}
</style>
