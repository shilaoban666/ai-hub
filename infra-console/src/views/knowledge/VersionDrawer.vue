<script setup lang="ts">
/** 版本时间线：日期 · 版本号 · 识别依据与置信度 · 大小 · 状态；设为当前、改日期 / 版本号、移到其它文档、下载原文件。 */
import { reactive, ref, watch } from 'vue'
import { message } from 'ant-design-vue'
import { useI18n } from 'vue-i18n'
import { knowledgeApi } from '@/api/knowledge'
import type { KbVersion } from '@/types/models'
import { fmtBytes, fmtDateTime } from '@/utils/format'
import { downloadFile } from '@/utils/request'

const props = defineProps<{ docId: string | null; docName?: string; canEdit: boolean }>()
const emit = defineEmits<{ close: []; changed: [] }>()
const { t } = useI18n()

const versions = ref<KbVersion[]>([])
const loading = ref(false)
const edit = reactive({ open: false, id: '', versionDate: '', versionNo: '' })
const move = reactive({ open: false, id: '', target: '' })

async function load() {
  if (!props.docId) return
  loading.value = true
  try {
    versions.value = await knowledgeApi.versions(props.docId)
  } finally {
    loading.value = false
  }
}
watch(() => props.docId, load, { immediate: true })

async function pin(v: KbVersion | null) {
  await knowledgeApi.pinVersion(props.docId!, v?.id ?? null)
  message.success(t('knowledge.version.pinnedOk'))
  await load()
  emit('changed')
}
function openEdit(v: KbVersion) {
  Object.assign(edit, { open: true, id: v.id, versionDate: v.versionDate ?? '', versionNo: v.versionNo })
}
async function saveEdit() {
  await knowledgeApi.relabelVersion(edit.id, { versionDate: edit.versionDate || null, versionNo: edit.versionNo })
  edit.open = false
  message.success(t('knowledge.version.relabelOk'))
  await load()
  emit('changed')
}
async function saveMove() {
  await knowledgeApi.moveVersion(move.id, move.target.trim() || null)
  move.open = false
  message.success(t('knowledge.version.moveOk'))
  await load()
  emit('changed')
}
async function download(v: KbVersion) {
  const r = await knowledgeApi.downloadVersion(v.id)
  if (r.url) window.open(r.url, '_blank')   // OSS 预签名地址（5 分钟有效）
  else if (r.file) await downloadFile(r.file.replace(/^\/api/, ''), r.name)   // 本机存储：带令牌下载
}
const STATE_COLOR: Record<string, string> = { uploaded: 'blue', local: 'orange', uploading: 'processing', failed: 'red', archived: 'default', none: 'default' }
const color = (v: KbVersion) => (v.current ? 'green' : v.status === 'failed' ? 'red' : v.status === 'ready' ? 'blue' : 'gray')
</script>

<template>
  <a-drawer :open="!!docId" :width="640" :title="$t('knowledge.version.title', { name: docName || '' })" @close="emit('close')">
    <div data-test="version-drawer">
      <div v-if="canEdit && versions.some((v) => v.pinned)" class="vd-tip">
        <a-button size="small" @click="pin(null)">{{ $t('knowledge.version.unpin') }}</a-button>
      </div>
      <a-skeleton v-if="loading && !versions.length" active />
      <a-timeline v-else>
        <a-timeline-item v-for="v in versions" :key="v.id" :color="color(v)">
          <div class="vd-row" data-test="version-item">
            <div class="vd-head">
              <strong>{{ v.label || v.versionDate || fmtDateTime(v.modifiedAt) }}</strong>
              <a-tag v-if="v.current" color="success" data-test="version-current">{{ $t('knowledge.version.current') }}</a-tag>
              <a-tag v-if="v.pinned" color="purple">{{ $t('knowledge.version.pinned') }}</a-tag>
              <a-tag>{{ $t(`knowledge.version.status.${v.status}`) }}</a-tag>
            </div>
            <div class="text-3 small">
              {{ v.name }} · {{ fmtBytes(v.size) }} · {{ $t('knowledge.version.source.' + v.source) }}
              · {{ $t('knowledge.version.confidence') }} {{ Math.round(v.confidence * 100) }}%
              <template v-if="v.chunkCount"> · {{ v.chunkCount }} {{ $t('knowledge.base.chunks') }}</template>
            </div>
            <div v-if="v.ossKey" class="text-3 small vd-oss" data-test="version-oss">
              <a-tag :color="STATE_COLOR[v.ossState || 'none']" class="vd-state">{{ $t(`knowledge.files.state.${v.ossState || 'none'}`) }}</a-tag>
              <span v-if="v.origin">{{ $t(`knowledge.files.origin.${v.origin}`, v.origin) }}</span>
              <span v-if="v.uploader"> · {{ v.uploader }}</span>
              <a-typography-text class="mono vd-key" :content="v.ossKey" copyable />
            </div>
            <div v-if="v.failReason" class="vd-fail">{{ v.failCode }} {{ v.failReason }}</div>
            <a-space :size="2" class="vd-ops">
              <a-button v-if="canEdit && !v.current && v.status === 'ready'" size="small" type="link" data-test="version-pin" @click="pin(v)">
                {{ $t('knowledge.version.setCurrent') }}
              </a-button>
              <a-button v-if="canEdit" size="small" type="link" @click="openEdit(v)">{{ $t('knowledge.version.relabel') }}</a-button>
              <a-button v-if="canEdit" size="small" type="link" @click="Object.assign(move, { open: true, id: v.id, target: '' })">
                {{ $t('knowledge.version.move') }}
              </a-button>
              <a-button size="small" type="link" @click="download(v)">{{ $t('knowledge.version.download') }}</a-button>
            </a-space>
          </div>
        </a-timeline-item>
      </a-timeline>
    </div>
    <a-modal v-model:open="edit.open" :title="$t('knowledge.version.relabel')" @ok="saveEdit">
      <a-form layout="vertical">
        <a-form-item :label="$t('knowledge.version.date')"><a-input v-model:value="edit.versionDate" placeholder="2026-09-01" /></a-form-item>
        <a-form-item :label="$t('knowledge.version.no')"><a-input v-model:value="edit.versionNo" placeholder="1.2" /></a-form-item>
      </a-form>
    </a-modal>
    <a-modal v-model:open="move.open" :title="$t('knowledge.version.move')" @ok="saveMove">
      <a-input v-model:value="move.target" :placeholder="$t('knowledge.version.target')" />
    </a-modal>
  </a-drawer>
</template>

<style scoped>
.vd-tip {
  margin-bottom: var(--space-3);
}
.vd-head {
  display: flex;
  gap: 6px;
  align-items: center;
}
.small {
  font-size: 12px;
}
.vd-fail {
  color: var(--color-error);
  font-size: 12px;
}
.vd-oss {
  display: flex;
  flex-wrap: wrap;
  gap: 4px;
  align-items: center;
}
.vd-key {
  font-size: 12px;
  word-break: break-all;
}
.vd-state {
  margin-inline-end: 0;
}
.vd-ops {
  margin-left: -8px;
}
</style>
