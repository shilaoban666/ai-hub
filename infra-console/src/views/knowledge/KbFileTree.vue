<script setup lang="ts">
/**
 * 文件目录：与 OSS 目录 KB/{分类}/{知识库}/… 一一对应。一层一层浏览（面包屑 + 子目录 + 本目录文件），
 * 每个文件展开是它的全部版本（时间戳、传输状态、对象键）；可直接上传到当前目录（浏览器直传 OSS）。
 */
import { computed, onMounted, reactive, ref, watch } from 'vue'
import { message, type UploadProps } from 'ant-design-vue'
import { useI18n } from 'vue-i18n'
import { CloudOutlined, FolderOutlined, FolderAddOutlined, ReloadOutlined, UploadOutlined } from '@ant-design/icons-vue'
import { knowledgeApi } from '@/api/knowledge'
import type { KbTree, KbTreeVersion } from '@/types/models'
import { cancelDirectUpload, directUpload, MAX_FILE_SIZE } from '@/utils/upload'
import { downloadFile } from '@/utils/request'
import { fmtBytes, fmtDateTime } from '@/utils/format'

const props = defineProps<{ kbId: string; canEdit: boolean }>()
const emit = defineEmits<{ changed: []; versions: [documentId: string, name: string] }>()
const { t } = useI18n()

const path = ref('')
const tree = ref<KbTree | null>(null)
const loading = ref(false)
/** 新建的空文件夹（OSS 没有空目录，上传第一个文件后才真正存在） */
const extraFolders = reactive<Record<string, string[]>>({})

async function load() {
  loading.value = true
  try {
    tree.value = await knowledgeApi.tree(props.kbId, path.value)
  } finally {
    loading.value = false
  }
}
watch(() => [props.kbId, path.value], load, { immediate: true })

const crumbs = computed(() => {
  const parts = path.value ? path.value.split('/') : []
  return [{ name: t('knowledge.files.root'), path: '' }, ...parts.map((p, i) => ({ name: p, path: parts.slice(0, i + 1).join('/') }))]
})
const folders = computed(() => {
  const real = tree.value?.folders ?? []
  const names = new Set(real.map((f) => f.name))
  const extra = (extraFolders[path.value] ?? []).filter((n) => !names.has(n)).map((n) => ({ name: n, path: path.value ? `${path.value}/${n}` : n, files: 0, driveUrl: '' }))
  return [...real, ...extra]
})
const prefixText = computed(() => (tree.value?.prefix ?? '') + (path.value ? `${path.value}/` : ''))

// ---------- 新建文件夹 ----------
const folderForm = reactive({ open: false, name: '' })
function addFolder() {
  const name = folderForm.name.trim()
  if (!name || /[\\/:*?"<>|]/.test(name)) {
    message.error(t('knowledge.files.folderInvalid'))
    return
  }
  ;(extraFolders[path.value] ??= []).push(name)
  folderForm.open = false
  folderForm.name = ''
  path.value = path.value ? `${path.value}/${name}` : name
}

// ---------- 上传到当前目录 ----------
interface Item { uid: string; name: string; percent: number; status: 'uploading' | 'done' | 'error'; file: File; folder: string; versionDate?: string; controller?: AbortController; pending?: Promise<unknown> }
const items = ref<Item[]>([])
const versionDate = ref<string>()
const maxFileMb = ref(MAX_FILE_SIZE / 1024 / 1024)
onMounted(() => knowledgeApi.syncSettings().then((s) => { maxFileMb.value = s.maxFileMb }).catch(() => undefined))
const beforeUpload: UploadProps['beforeUpload'] = (file) => {
  if (file.size > maxFileMb.value * 1024 * 1024) {
    message.error(t('knowledge.upload.tooLarge', { name: file.name, max: maxFileMb.value }))
    return false
  }
  start(file as unknown as File)
  return false
}
async function start(file: File, existing?: Item) {
  const item = existing ?? reactive<Item>({ uid: `${Date.now()}${Math.random()}`, name: file.name, percent: 0, status: 'uploading', file, folder: path.value, versionDate: versionDate.value })
  item.status = 'uploading'
  item.controller = new AbortController()
  if (!existing) items.value.unshift(item)
  try {
    item.pending = directUpload(props.kbId, file, (p) => (item.percent = p), { folder: item.folder, versionDate: item.versionDate, signal: item.controller.signal })
    await item.pending
    item.status = 'done'
    if (item.folder === path.value) load()
    emit('changed')
    setTimeout(() => (items.value = items.value.filter((u) => u !== item)), 2500)
  } catch {
    item.status = 'error'
  }
}
async function cancel(item: Item) {
  item.controller?.abort()
  await item.pending?.catch(() => undefined)
  try { await cancelDirectUpload(props.kbId, item.file, { folder: item.folder, versionDate: item.versionDate }) }
  finally { items.value = items.value.filter((u) => u !== item) }
}

// ---------- 版本 ----------
const STATE_COLOR: Record<string, string> = { uploaded: 'blue', local: 'orange', uploading: 'processing', failed: 'red', archived: 'default', none: 'default' }
const STATUS_COLOR: Record<string, string> = { ready: 'success', failed: 'error', processing: 'processing', stored: 'processing', discovered: 'default' }
async function download(v: KbTreeVersion) {
  const r = await knowledgeApi.downloadVersion(v.id)
  if (r.url) window.open(r.url, '_blank')
  else if (r.file) await downloadFile(r.file.replace(/^\/api/, ''), r.name)
}
</script>

<template>
  <div class="ft" data-test="kb-file-tree">
    <div class="ft-bar">
      <a-breadcrumb class="ft-crumbs">
        <a-breadcrumb-item v-for="c in crumbs" :key="c.path">
          <a v-if="c.path !== path" @click="path = c.path">{{ c.name }}</a>
          <span v-else>{{ c.name }}</span>
        </a-breadcrumb-item>
      </a-breadcrumb>
      <span class="spacer" />
      <a-button size="small" type="text" :loading="loading" @click="load"><ReloadOutlined /></a-button>
      <template v-if="canEdit">
        <a-button size="small" data-test="ft-new-folder" @click="folderForm.open = true"><FolderAddOutlined /> {{ $t('knowledge.files.newFolder') }}</a-button>
        <a-date-picker v-model:value="versionDate" value-format="YYYY-MM-DD" size="small" :placeholder="$t('knowledge.files.versionDate')" style="width: 150px" />
        <a-upload :before-upload="beforeUpload" :show-upload-list="false" multiple data-test="ft-upload">
          <a-button size="small" type="primary"><UploadOutlined /> {{ $t('knowledge.files.upload') }}</a-button>
        </a-upload>
      </template>
    </div>
    <div class="text-3 small ft-prefix">
      {{ $t('knowledge.files.prefix') }}：<span class="mono">{{ prefixText || '-' }}</span>
      <div v-if="tree?.drive" class="ft-drive" data-test="ft-drive">
        <CloudOutlined /> {{ $t('knowledge.files.driveSource') }}：
        <a v-if="tree.drive.url" :href="tree.drive.url" target="_blank" rel="noopener">{{ tree.drive.path }}</a>
        <span v-else>{{ tree.drive.path }}</span>
      </div>
    </div>
    <div v-if="canEdit" class="text-3 small">{{ $t('knowledge.upload.resumeHint') }}</div>

    <div v-for="u in items" :key="u.uid" class="ft-up" data-test="ft-upload-item">
      <span class="ellipsis">{{ u.folder ? `${u.folder}/` : '' }}{{ u.name }}</span>
      <a-progress :percent="u.percent" size="small" :status="u.status === 'error' ? 'exception' : u.status === 'done' ? 'success' : 'active'" />
      <a-button v-if="u.status === 'error'" size="small" type="link" @click="start(u.file, u)">{{ $t('knowledge.upload.resume') }}</a-button>
      <a-button v-if="u.status !== 'done'" size="small" type="link" data-test="ft-upload-cancel" @click="cancel(u)">{{ $t('common.cancel') }}</a-button>
    </div>

    <a-spin :spinning="loading">
      <div v-if="folders.length" class="ft-folders">
        <div v-for="f in folders" :key="f.path" class="ft-folder" data-test="ft-folder" @click="path = f.path">
          <FolderOutlined class="ft-ficon" />
          <span class="ellipsis">{{ f.name }}</span>
          <span class="text-3 small">{{ $t('knowledge.files.files', { n: f.files }) }}</span>
          <a v-if="f.driveUrl" :href="f.driveUrl" target="_blank" rel="noopener" class="ft-dlink" :title="$t('knowledge.files.openDrive')" @click.stop><CloudOutlined /></a>
        </div>
      </div>
      <a-empty v-if="!loading && !folders.length && !(tree?.files ?? []).length" :description="$t('knowledge.files.empty')" />
      <a-collapse v-else-if="(tree?.files ?? []).length" ghost class="ft-files">
        <a-collapse-panel v-for="f in tree!.files" :key="f.documentId + f.name" data-test="ft-file">
          <template #header>
            <span class="ft-fname">
              <strong class="ellipsis">{{ f.name }}</strong>
              <a-tag>{{ $t('knowledge.files.versions', { n: f.versions.length }) }}</a-tag>
              <a-tag :color="STATUS_COLOR[f.versions[0]?.status] ?? 'default'">{{ $t(`knowledge.version.status.${f.versions[0]?.status}`, f.versions[0]?.status ?? '') }}</a-tag>
            </span>
          </template>
          <template #extra>
            <a-button size="small" type="link" @click.stop="emit('versions', f.documentId, f.title || f.name)">{{ $t('knowledge.doc.versions') }}</a-button>
          </template>
          <div v-for="v in f.versions" :key="v.id" class="ft-ver" data-test="ft-version">
            <span class="mono">{{ v.stamp || fmtDateTime(v.createdAt) }}</span>
            <a-tag v-if="v.current" color="success">{{ $t('knowledge.version.current') }}</a-tag>
            <a-tag :color="STATE_COLOR[v.ossState || 'none']">{{ $t(`knowledge.files.state.${v.ossState || 'none'}`) }}</a-tag>
            <a-tag :color="STATUS_COLOR[v.status] ?? 'default'">{{ $t(`knowledge.version.status.${v.status}`, v.status) }}</a-tag>
            <span class="text-3 small">{{ fmtBytes(v.size) }} · {{ $t(`knowledge.files.origin.${v.origin || 'dingtalk'}`, v.origin) }}<template v-if="v.uploader"> · {{ v.uploader }}</template><template v-if="v.modifiedAt"> · {{ $t('knowledge.files.modified') }} {{ fmtDateTime(v.modifiedAt) }}</template></span>
            <a v-if="v.driveUrl" :href="v.driveUrl" target="_blank" rel="noopener" class="small" data-test="ft-drive-link"><CloudOutlined /> {{ $t('knowledge.files.openDrive') }}</a>
            <a-typography-text v-if="v.key" class="mono ft-key" :content="v.key" copyable />
            <span v-if="v.failReason" class="ft-err small">{{ v.failReason }}</span>
            <span class="spacer" />
            <a-button size="small" type="link" @click="download(v)">{{ $t('knowledge.files.download') }}</a-button>
          </div>
        </a-collapse-panel>
      </a-collapse>
    </a-spin>

    <a-modal v-model:open="folderForm.open" :title="$t('knowledge.files.newFolder')" @ok="addFolder">
      <a-input v-model:value="folderForm.name" :placeholder="$t('knowledge.files.folderName')" @press-enter="addFolder" />
      <div class="text-3 small ft-hint">{{ $t('knowledge.files.folderHint') }}</div>
    </a-modal>
  </div>
</template>

<style scoped lang="less">
.ft-bar {
  display: flex;
  align-items: center;
  gap: var(--space-2);
  flex-wrap: wrap;
}
.spacer {
  flex: 1;
}
.small {
  font-size: 12px;
}
.ft-prefix {
  margin: var(--space-2) 0 var(--space-3);
  word-break: break-all;
}
.ft-up {
  display: grid;
  grid-template-columns: minmax(120px, 280px) 1fr auto;
  gap: var(--space-2);
  align-items: center;
}
.ft-folders {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(220px, 1fr));
  gap: var(--space-2);
  margin-bottom: var(--space-3);
}
.ft-folder {
  display: flex;
  gap: var(--space-2);
  align-items: center;
  padding: var(--space-2) var(--space-3);
  border: 1px solid var(--color-border);
  border-radius: var(--radius-md);
  cursor: pointer;
  &:hover {
    border-color: var(--color-primary);
  }
}
.ft-drive {
  margin-top: 4px;
}
.ft-dlink {
  margin-left: auto;
}
.ft-ficon {
  color: var(--color-warning);
}
.ft-fname {
  display: inline-flex;
  gap: var(--space-2);
  align-items: center;
  max-width: 100%;
}
.ft-ver {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  align-items: center;
  padding: 4px 0;
  border-bottom: 1px dashed var(--color-border);
}
.ft-key {
  font-size: 12px;
  word-break: break-all;
}
.ft-err {
  color: var(--color-error);
}
.ft-hint {
  margin-top: var(--space-2);
}
</style>
