<script setup lang="ts">
import { computed, reactive, ref, watch } from 'vue'
import { message, type FormInstance } from 'ant-design-vue'
import type { Rule } from 'ant-design-vue/es/form'
import { useI18n } from 'vue-i18n'
import type { ChunkMode, DriveFolder, KbVisibility, KnowledgeBase } from '@/types/models'
import { knowledgeApi } from '@/api/knowledge'
import DeptTreeSelect from '@/components/DeptTreeSelect.vue'
import { useOrgStore } from '@/stores/org'

const props = defineProps<{ open: boolean; kb: KnowledgeBase | null }>()
const emit = defineEmits<{ 'update:open': [v: boolean]; saved: [kb: KnowledgeBase] }>()
const { t } = useI18n()
const org = useOrgStore()

const formRef = ref<FormInstance>()
const saving = ref(false)
const folderTree = ref<any[]>([])
const folderError = ref('')
const form = reactive({
  name: '',
  description: '',
  category: 'policy' as KnowledgeBase['category'],
  sourceType: 'drive' as KnowledgeBase['sourceType'],
  sourceId: null as string | null,
  syncStrategy: 'daily' as KnowledgeBase['syncStrategy'],
  chunkRule: { mode: 'paragraph' as ChunkMode, size: 500, overlap: 50 },
  visibility: { mode: 'all', deptIds: [] } as KbVisibility,
  includeGlob: '',
  excludeGlob: '',
  weight: 1,
  operatorUnionId: '',
  options: { announcement: {} } as Record<string, any>,
})

watch(
  () => props.open,
  async (o) => {
    if (!o) return
    const kb = props.kb
    const legacyDepts = (kb?.visibleDeptIds ?? []).filter((d) => d !== 'd0')
    Object.assign(form, {
      name: kb?.name ?? '',
      description: kb?.description ?? '',
      category: kb?.category ?? 'policy',
      sourceType: kb?.sourceType ?? 'drive',
      sourceId: kb?.sourceId ?? null,
      syncStrategy: kb?.syncStrategy === 'realtime' ? 'adaptive' : (kb?.syncStrategy ?? 'daily'),
      chunkRule: { ...(kb?.chunkRule ?? { mode: 'paragraph', size: 500, overlap: 50 }) },
      // 知识库默认全员可见；旧数据只有 visibleDeptIds 时按「指定部门」处理
      visibility: kb?.visibility ? { ...kb.visibility } : legacyDepts.length ? { mode: 'depts', deptIds: legacyDepts } : { mode: 'all', deptIds: [] },
      includeGlob: kb?.includeGlob ?? '',
      excludeGlob: kb?.excludeGlob ?? '',
      weight: kb?.weight ?? 1,
      operatorUnionId: kb?.operatorUnionId ?? '',
      options: { futureVersions: 'scheduled', keepHistory: false, linkMode: 'drive', ...(kb?.options ?? {}), announcement: { ...(kb?.options?.announcement ?? {}) } },
    })
    formRef.value?.clearValidate()
    if (!folderTree.value.length && form.sourceType === 'drive') loadRoots()
    org.ensure()
  },
)
watch(
  () => form.sourceType,
  (v, old) => {
    if (old && v !== old) form.sourceId = null
    if (v === 'upload') form.syncStrategy = 'manual'
    if (v === 'drive' && !folderTree.value.length) loadRoots()
    if (v !== 'group' && form.visibility.mode === 'group_members') form.visibility.mode = 'all'
  },
)
const ann = computed<Record<string, any>>(() => form.options.announcement)
// 钉盘目录树：先列企业空间，展开时再取下一层（节点 value 就是 sourceId）
const toNode = (f: DriveFolder): any => ({ title: f.title, value: f.id, key: f.id, isLeaf: f.isLeaf ?? false, children: f.children?.map(toNode) })
async function loadRoots() {
  folderError.value = ''
  try {
    folderTree.value = (await knowledgeApi.driveFolders()).map(toNode)
  } catch (e: any) {
    folderError.value = e?.message || String(e)
  }
}
async function loadFolder(node: any) {
  const data = node.dataRef ?? node
  if (data.children) return
  const list = await knowledgeApi.driveFolders(String(data.value)).catch(() => [] as DriveFolder[])
  data.children = list.map(toNode)
  if (!list.length) data.isLeaf = true
  folderTree.value = [...folderTree.value]
}
const rules = computed<Record<string, Rule[]>>(() => ({
  name: [
    { required: true, message: t('common.required') },
    { max: 30, message: t('knowledge.form.nameMax') },
  ],
  sourceId: ['upload', 'announcement'].includes(form.sourceType) ? [] : [{ required: true, message: t('knowledge.form.sourceRequired') }],
}))

async function save() {
  try {
    await formRef.value?.validate()
  } catch {
    return
  }
  saving.value = true
  try {
    if (form.visibility.mode === 'depts' && !form.visibility.deptIds.length) {
      message.warning(t('knowledge.form.visibleRequired'))
      return
    }
    const payload = {
      ...form,
      chunkRule: { ...form.chunkRule },
      visibility: { ...form.visibility },
      visibleDeptIds: form.visibility.mode === 'depts' ? [...form.visibility.deptIds] : [],
      options: JSON.parse(JSON.stringify(form.options)),
    }
    const kb = props.kb ? await knowledgeApi.update(props.kb.id, payload) : await knowledgeApi.create(payload)
    message.success(t('common.saved'))
    emit('update:open', false)
    emit('saved', kb)
  } finally {
    saving.value = false
  }
}
</script>

<template>
  <a-modal
    :open="open"
    :title="kb ? $t('knowledge.form.edit') : $t('knowledge.form.create')"
    :width="640"
    :confirm-loading="saving"
    destroy-on-close
    data-test="kb-form"
    @ok="save"
    @cancel="emit('update:open', false)"
  >
    <a-form ref="formRef" :model="form" :rules="rules" layout="vertical">
      <div class="grid grid-2">
        <a-form-item :label="$t('knowledge.form.name')" name="name">
          <a-input v-model:value="form.name" data-test="kb-name" />
        </a-form-item>
        <a-form-item :label="$t('knowledge.form.category')" name="category">
          <a-select v-model:value="form.category">
            <a-select-option v-for="c in ['policy', 'manual', 'sop', 'faq', 'group_file', 'group_notice']" :key="c" :value="c">{{ $t(`knowledge.category.${c}`) }}</a-select-option>
          </a-select>
        </a-form-item>
      </div>
      <a-form-item :label="$t('knowledge.form.desc')" name="description">
        <a-textarea v-model:value="form.description" :auto-size="{ minRows: 2, maxRows: 4 }" :maxlength="200" show-count />
      </a-form-item>
      <a-form-item :label="$t('knowledge.form.source')">
        <a-radio-group v-model:value="form.sourceType" button-style="solid" data-test="kb-source-type">
          <a-radio-button value="drive">{{ $t('knowledge.source.drive') }}</a-radio-button>
          <a-radio-button value="group">{{ $t('knowledge.source.group') }}</a-radio-button>
          <a-radio-button value="announcement">{{ $t('knowledge.source.announcement') }}</a-radio-button>
          <a-radio-button value="upload">{{ $t('knowledge.source.upload') }}</a-radio-button>
        </a-radio-group>
      </a-form-item>
      <a-form-item v-if="form.sourceType === 'drive'" :label="$t('knowledge.form.folder')" name="sourceId">
        <a-tree-select :value="form.sourceId ?? undefined" @update:value="(v: any) => (form.sourceId = v ?? null)" :tree-data="folderTree" :load-data="loadFolder" :placeholder="$t('knowledge.form.folderPh')" :not-found-content="folderError || undefined" data-test="kb-folder" />
      </a-form-item>
      <a-form-item v-else-if="form.sourceType === 'group'" :label="$t('knowledge.form.group')" name="sourceId">
        <a-select :value="form.sourceId ?? undefined" @update:value="(v: any) => (form.sourceId = v ?? null)" :options="org.groups.map((g) => ({ label: g.name, value: g.id }))" :placeholder="$t('knowledge.form.groupPh')" data-test="kb-group" />
      </a-form-item>
      <a-form-item v-if="form.sourceType === 'drive' || form.sourceType === 'group'" :label="$t('knowledge.form.operator')">
        <a-input v-model:value="form.operatorUnionId" :placeholder="$t('knowledge.form.operatorPh')" />
      </a-form-item>
      <template v-if="form.sourceType === 'announcement'">
        <a-form-item :label="$t('knowledge.form.announcement')">
          <a-space wrap>
            <a-checkbox v-model:checked="ann.manualOnly">{{ $t('knowledge.form.annManual') }}</a-checkbox>
            <a-checkbox v-model:checked="ann.includePrivate">{{ $t('knowledge.form.annPrivate') }}</a-checkbox>
          </a-space>
        </a-form-item>
        <div class="grid grid-2">
          <a-form-item :label="$t('knowledge.form.annOperator')"><a-input v-model:value="ann.operatorUserId" /></a-form-item>
          <a-form-item :label="$t('knowledge.form.annSenders')">
            <a-select v-model:value="ann.senders" mode="tags" :token-separators="[',', '，']" />
          </a-form-item>
        </div>
      </template>
      <a-form-item :label="$t('knowledge.form.sync')" :extra="form.syncStrategy === 'adaptive' ? $t('knowledge.sync.pollHint') : undefined">
        <a-radio-group v-model:value="form.syncStrategy" :disabled="form.sourceType === 'upload'">
          <a-radio value="manual">{{ $t('knowledge.sync.manual') }}</a-radio>
          <a-radio value="daily">{{ $t('knowledge.sync.daily') }}</a-radio>
          <a-radio value="adaptive">{{ $t('knowledge.sync.adaptive') }}</a-radio>
        </a-radio-group>
      </a-form-item>
      <a-form-item :label="$t('knowledge.form.chunk')">
        <div class="chunk-rule">
          <a-select v-model:value="form.chunkRule.mode" style="width: 160px" data-test="kb-chunk-mode">
            <a-select-option v-for="m in ['paragraph', 'parent_child', 'fixed', 'faq']" :key="m" :value="m">{{ $t(`knowledge.chunk.${m}`) }}</a-select-option>
          </a-select>
          <template v-if="form.chunkRule.mode === 'fixed' || form.chunkRule.mode === 'parent_child'">
            <a-input-number v-model:value="form.chunkRule.size" :min="100" :max="4000" :step="50" :addon-before="$t('knowledge.chunk.size')" />
            <a-input-number v-model:value="form.chunkRule.overlap" :min="0" :max="500" :step="10" :addon-before="$t('knowledge.chunk.overlap')" />
          </template>
        </div>
      </a-form-item>
      <a-form-item :label="$t('knowledge.form.visible')" :extra="form.visibility.mode === 'depts' ? $t('knowledge.form.visibleExtra') : undefined">
        <a-radio-group v-model:value="form.visibility.mode" data-test="kb-visibility">
          <a-radio value="all">{{ $t('knowledge.form.visibleMode.all') }}</a-radio>
          <a-radio value="depts">{{ $t('knowledge.form.visibleMode.depts') }}</a-radio>
          <a-tooltip :title="form.sourceType === 'group' ? undefined : $t('knowledge.form.groupOnlyHint')">
            <a-radio value="group_members" :disabled="form.sourceType !== 'group'">{{ $t('knowledge.form.visibleMode.group_members') }}</a-radio>
          </a-tooltip>
        </a-radio-group>
        <DeptTreeSelect v-if="form.visibility.mode === 'depts'" v-model="form.visibility.deptIds" class="vis-depts" />
      </a-form-item>
      <a-collapse ghost>
        <a-collapse-panel key="adv" :header="$t('knowledge.form.advanced')">
          <div class="grid grid-2">
            <a-form-item :label="$t('knowledge.form.include')"><a-input v-model:value="form.includeGlob" :placeholder="$t('knowledge.form.globPh')" /></a-form-item>
            <a-form-item :label="$t('knowledge.form.exclude')"><a-input v-model:value="form.excludeGlob" :placeholder="$t('knowledge.form.globPh')" /></a-form-item>
            <a-form-item :label="$t('knowledge.form.weight')"><a-input-number v-model:value="form.weight" :min="0.1" :max="5" :step="0.1" style="width: 100%" /></a-form-item>
            <a-form-item :label="$t('knowledge.form.futureVersions')">
              <a-select v-model:value="form.options.futureVersions">
                <a-select-option value="scheduled">{{ $t('knowledge.form.futureScheduled') }}</a-select-option>
                <a-select-option value="immediate">{{ $t('knowledge.form.futureImmediate') }}</a-select-option>
              </a-select>
            </a-form-item>
            <a-form-item :label="$t('knowledge.form.linkMode')" :extra="$t(`knowledge.form.linkModeHint.${form.options.linkMode}`)" data-test="kb-link-mode">
              <a-select v-model:value="form.options.linkMode">
                <a-select-option v-for="m in ['drive', 'signed', 'none']" :key="m" :value="m">{{ $t(`knowledge.form.linkModes.${m}`) }}</a-select-option>
              </a-select>
            </a-form-item>
          </div>
          <a-checkbox v-model:checked="form.options.keepHistory">{{ $t('knowledge.form.keepHistory') }}</a-checkbox>
          <div v-if="form.sourceType === 'drive'" class="online-docs">
            <a-checkbox v-model:checked="form.options.onlineDocs" data-test="kb-online-docs">{{ $t('knowledge.form.onlineDocs') }}</a-checkbox>
            <div class="text-3 small">{{ $t('knowledge.form.onlineDocsHint') }}</div>
          </div>
        </a-collapse-panel>
      </a-collapse>
    </a-form>
  </a-modal>
</template>

<style scoped>
.online-docs {
  margin-top: var(--space-2);
}
.vis-depts {
  margin-top: var(--space-2);
}
.chunk-rule {
  display: flex;
  gap: var(--space-2);
  flex-wrap: wrap;
}
</style>
