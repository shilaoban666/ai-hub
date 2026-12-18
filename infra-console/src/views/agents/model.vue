<script setup lang="ts">
import { computed, inject, onMounted, ref } from 'vue'
import { message, Modal } from 'ant-design-vue'
import { PlusOutlined, ApiOutlined, EditOutlined, DeleteOutlined, BugOutlined, CheckCircleFilled } from '@ant-design/icons-vue'
import { useI18n } from 'vue-i18n'
import { robotApi } from '@/api/robot'
import type { ApiKey, ModelConfig, ModelInfo, ParamKey, Provider } from '@/types/models'
import FooterToolbar from '@/components/FooterToolbar.vue'
import ProviderDrawer from './ProviderDrawer.vue'
import DebugDrawer from './DebugDrawer.vue'
import { useDirtyGuard } from '@/composables/useDirtyGuard'
import { usePermission } from '@/composables/usePermission'
import { fmtNumber } from '@/utils/format'

defineOptions({ name: 'AgentModel' })
const { t } = useI18n()
const { has } = usePermission()
const canEdit = computed(() => has('agent:edit'))
const refreshOverview = inject<() => void>('refreshRobotOverview', () => undefined)

const providers = ref<Provider[]>([])
const models = ref<ModelInfo[]>([])
const keys = ref<ApiKey[]>([])
const config = ref<ModelConfig | null>(null)
const snapshot = ref('')
const loading = ref(true)
const saving = ref(false)
const { dirty } = useDirtyGuard(config, snapshot)

async function loadAll() {
  loading.value = true
  try {
    const [p, m, c, k] = await Promise.all([robotApi.providers(), robotApi.models(), robotApi.modelConfig(), robotApi.keys()])
    providers.value = p
    models.value = m
    keys.value = k
    config.value = c
    snapshot.value = JSON.stringify(c)
  } finally {
    loading.value = false
  }
}
onMounted(loadAll)
async function reloadProviders() {
  const [p, m] = await Promise.all([robotApi.providers(), robotApi.models()])
  providers.value = p
  models.value = m
}

// ---------- 供应商 ----------
const drawerOpen = ref(false)
const editing = ref<Provider | null>(null)
function openProvider(p: Provider | null) {
  editing.value = p
  drawerOpen.value = true
}
const testing = ref<string>()
async function testProvider(p: Provider) {
  testing.value = p.id
  try {
    const r = await robotApi.testProvider(p.id)
    p.latencyMs = r.latencyMs
    message.success(t('robot.provider.testOk', { ms: r.latencyMs }))
  } finally {
    testing.value = undefined
  }
}
async function toggleProvider(p: Provider, enabled: boolean) {
  await robotApi.updateProvider(p.id, { enabled })
  p.enabled = enabled
  message.success(enabled ? t('common.enabledOk') : t('common.disabledOk'))
}
function removeProvider(p: Provider) {
  Modal.confirm({
    title: t('robot.provider.deleteConfirm', { name: p.name }),
    okType: 'danger',
    okText: t('common.delete'),
    cancelText: t('common.cancel'),
    async onOk() {
      await robotApi.deleteProvider(p.id)
      message.success(t('common.deleted'))
      reloadProviders()
    },
  })
}
const keyName = (id: string | null) => keys.value.find((k) => k.id === id)?.name ?? '-'
const providerColumns = computed(() => [
  { title: t('robot.provider.name'), dataIndex: 'name', key: 'name' },
  { title: 'Base URL', dataIndex: 'baseUrl', key: 'baseUrl', ellipsis: true },
  { title: 'API Key', key: 'key', width: 140 },
  { title: t('robot.provider.modelCount'), dataIndex: 'modelCount', key: 'modelCount', width: 90, align: 'right' as const },
  { title: t('robot.provider.latency'), key: 'latency', width: 90, align: 'right' as const },
  { title: t('common.status'), key: 'enabled', width: 90 },
  { title: t('common.actions'), key: 'actions', width: 180 },
])

// ---------- 模型选择 ----------
const providerMap = computed(() => new Map(providers.value.map((p) => [p.id, p])))
const grouped = computed(() =>
  providers.value
    .filter((p) => p.enabled)
    .map((p) => ({ provider: p, models: models.value.filter((m) => m.providerId === p.id && m.kind === 'chat') }))
    .filter((g) => g.models.length),
)
const current = computed(() => models.value.find((m) => m.id === config.value?.modelId))
const supported = computed(() => new Set(providerMap.value.get(current.value?.providerId ?? '')?.supportedParams ?? []))
function pickModel(m: ModelInfo) {
  if (!canEdit.value || !config.value) return
  config.value.modelId = m.id
}

// ---------- 参数 ----------
const PARAM_DEFS: Array<{ key: ParamKey; min: number; max: number; step: number }> = [
  { key: 'temperature', min: 0, max: 2, step: 0.1 },
  { key: 'topP', min: 0, max: 1, step: 0.05 },
  { key: 'maxTokens', min: 256, max: 8192, step: 256 },
  { key: 'presencePenalty', min: -2, max: 2, step: 0.1 },
  { key: 'frequencyPenalty', min: -2, max: 2, step: 0.1 },
]

const fallbackOptions = computed(() =>
  models.value
    .filter((m) => m.kind === 'chat' && m.id !== config.value?.modelId && providerMap.value.get(m.providerId)?.enabled)
    .map((m) => ({ label: `${m.name} · ${providerMap.value.get(m.providerId)?.name}`, value: m.id })),
)
const embeddingOptions = computed(() =>
  models.value
    .filter((m) => m.kind === 'embedding')
    .map((m) => ({ label: `${m.name}（${m.dimension} ${t('robot.model.dim')}）`, value: m.id })),
)
function onEmbedding(id: unknown) {
  if (!config.value) return
  const prev = JSON.parse(snapshot.value).embeddingModelId
  if (id === prev) return
  const m = models.value.find((x) => x.id === id)
  Modal.confirm({
    title: t('robot.model.embeddingChangeTitle'),
    content: t('robot.model.embeddingChangeDesc', { dim: m?.dimension }),
    okText: t('common.confirm'),
    cancelText: t('common.cancel'),
    onCancel: () => {
      if (config.value) config.value.embeddingModelId = prev
    },
  })
}

// ---------- 保存 ----------
async function save() {
  if (!config.value) return
  saving.value = true
  try {
    const res = await robotApi.saveModelConfig(config.value)
    config.value = res
    snapshot.value = JSON.stringify(res)
    message.success(t('common.saved'))
    refreshOverview()
  } finally {
    saving.value = false
  }
}
function reset() {
  config.value = JSON.parse(snapshot.value)
}

const debugOpen = ref(false)
const TAGS: Record<string, string> = { recommended: 'blue', fast: 'green', cheap: 'orange' }

// ---------- 统一检索管线（docs/20 §6.2）----------
const PIPELINE_FIELDS = [
  { key: 'recallK', min: 10, max: 300 },
  { key: 'candidates', min: 20, max: 300 },
  { key: 'maxPerDoc', min: 1, max: 10 },
] as const
/** 模型重排：总是 / 按需（分数接近时）/ 只用特征重排；同步旧的 rerank 开关 */
const rerankMode = computed({
  get: () => config.value?.retrieval.rerankMode ?? (config.value?.retrieval.rerank ? 'on' : 'auto'),
  set: (v: 'on' | 'auto' | 'off') => {
    if (!config.value) return
    config.value.retrieval.rerankMode = v
    config.value.retrieval.rerank = v === 'on'
  },
})
</script>

<template>
  <div class="model-page" data-test="robot-model">
    <a-skeleton v-if="loading" active :paragraph="{ rows: 10 }" class="card" />
    <template v-else-if="config">
      <!-- 供应商 -->
      <section class="card">
        <h3 class="card-title">
          {{ $t('robot.provider.title') }}
          <span class="extra">
            <a-button v-if="canEdit" type="primary" size="small" data-test="add-provider" @click="openProvider(null)"><PlusOutlined /> {{ $t('robot.provider.add') }}</a-button>
          </span>
        </h3>
        <a-table :data-source="providers" :columns="providerColumns" row-key="id" :pagination="false" size="middle" data-test="provider-table">
          <template #bodyCell="{ column, record }">
            <template v-if="column.key === 'baseUrl'"><span class="mono text-2">{{ record.baseUrl }}</span></template>
            <template v-else-if="column.key === 'key'">{{ keyName(record.apiKeyId) }}</template>
            <template v-else-if="column.key === 'latency'">{{ record.latencyMs ? `${record.latencyMs} ms` : '-' }}</template>
            <template v-else-if="column.key === 'enabled'">
              <a-switch size="small" :checked="record.enabled" :disabled="!canEdit" @change="(v: any) => toggleProvider(record as Provider, !!v)" />
            </template>
            <template v-else-if="column.key === 'actions'">
              <a-space :size="4">
                <a-button size="small" type="link" :loading="testing === record.id" @click="testProvider(record as Provider)"><ApiOutlined /> {{ $t('robot.provider.test') }}</a-button>
                <a-button v-if="canEdit" size="small" type="link" @click="openProvider(record as Provider)"><EditOutlined /></a-button>
                <a-button v-if="canEdit" size="small" type="link" danger @click="removeProvider(record as Provider)"><DeleteOutlined /></a-button>
              </a-space>
            </template>
          </template>
        </a-table>
      </section>

      <!-- 模型选择 -->
      <section class="card">
        <h3 class="card-title">
          {{ $t('robot.model.select') }}
          <span class="extra">
            <a-button size="small" data-test="open-debug" @click="debugOpen = true"><BugOutlined /> {{ $t('robot.debug.open') }}</a-button>
          </span>
        </h3>
        <div v-for="g in grouped" :key="g.provider.id" class="group">
          <div class="group-name text-2">{{ g.provider.name }}</div>
          <div class="model-grid">
            <div
              v-for="m in g.models"
              :key="m.id"
              class="model-card"
              :class="{ active: config.modelId === m.id, disabled: !canEdit }"
              role="radio"
              :aria-checked="config.modelId === m.id"
              tabindex="0"
              :data-test="`model-${m.id}`"
              @click="pickModel(m)"
              @keydown.enter="pickModel(m)"
            >
              <CheckCircleFilled v-if="config.modelId === m.id" class="mc-check" />
              <div class="mc-name mono">{{ m.name }}</div>
              <div class="mc-meta text-3">
                {{ $t('robot.model.context') }} {{ m.contextLength >= 1000 ? `${Math.round(m.contextLength / 1024)}K` : m.contextLength }}
              </div>
              <div class="mc-meta text-3">
                {{ $t('robot.model.price', { i: m.inputPrice, o: m.outputPrice }) }}
              </div>
              <div class="mc-tags">
                <a-tag v-for="tag in m.tags" :key="tag" :color="TAGS[tag]">{{ $t(`robot.model.tags.${tag}`) }}</a-tag>
              </div>
            </div>
          </div>
        </div>
      </section>

      <div class="grid grid-2 mt-16">
        <!-- 生成参数 -->
        <section class="card">
          <h3 class="card-title">{{ $t('robot.model.genParams') }}</h3>
          <div v-for="p in PARAM_DEFS" :key="p.key" class="param" :class="{ off: !supported.has(p.key) }">
            <div class="param-label">
              <a-tooltip :title="$t(`robot.model.paramTips.${p.key}`)">
                <span class="dotted">{{ $t(`robot.model.params.${p.key}`) }}</span>
              </a-tooltip>
              <a-tag v-if="!supported.has(p.key)" class="unsupported">{{ $t('robot.model.unsupported') }}</a-tag>
            </div>
            <div class="param-ctrl">
              <a-slider v-model:value="config.params[p.key]" :min="p.min" :max="p.max" :step="p.step" :disabled="!canEdit || !supported.has(p.key)" class="slider" />
              <a-input-number v-model:value="config.params[p.key]" :min="p.min" :max="p.max" :step="p.step" :disabled="!canEdit || !supported.has(p.key)" size="small" class="num" :data-test="`param-${p.key}`" />
            </div>
          </div>
        </section>

        <div>
          <!-- 检索参数 -->
          <section class="card">
            <h3 class="card-title">{{ $t('robot.model.retrieval') }}</h3>
            <div class="param">
              <div class="param-label">TopK</div>
              <div class="param-ctrl">
                <a-slider v-model:value="config.retrieval.topK" :min="1" :max="20" :disabled="!canEdit" class="slider" />
                <a-input-number v-model:value="config.retrieval.topK" :min="1" :max="20" size="small" class="num" :disabled="!canEdit" />
              </div>
            </div>
            <div class="param">
              <div class="param-label">
                <a-tooltip :title="$t('robot.model.thresholdTip')"><span class="dotted">{{ $t('robot.model.threshold') }}</span></a-tooltip>
              </div>
              <div class="param-ctrl">
                <a-slider v-model:value="config.retrieval.threshold" :min="0" :max="1" :step="0.05" :disabled="!canEdit" class="slider" />
                <a-input-number v-model:value="config.retrieval.threshold" :min="0" :max="1" :step="0.05" size="small" class="num" :disabled="!canEdit" />
              </div>
            </div>
            <div class="param row">
              <a-tooltip :title="$t('robot.model.rerankModeTip')"><span class="dotted">{{ $t('robot.model.rerankMode') }}</span></a-tooltip>
              <a-select v-model:value="rerankMode" :disabled="!canEdit" size="small" style="width: 140px" data-test="rerank-mode">
                <a-select-option v-for="m in ['on', 'auto', 'off']" :key="m" :value="m">{{ $t(`robot.model.rerankModes.${m}`) }}</a-select-option>
              </a-select>
            </div>
            <div class="param row">
              <a-tooltip :title="$t('robot.model.unifiedTip')"><span class="dotted">{{ $t('robot.model.unified') }}</span></a-tooltip>
              <a-switch :checked="config.retrieval.unified !== false" :disabled="!canEdit" @change="(v: any) => (config!.retrieval.unified = !!v)" />
            </div>
            <div class="param row">
              <a-tooltip :title="$t('robot.model.deptBoostTip')"><span class="dotted">{{ $t('robot.model.deptBoost') }}</span></a-tooltip>
              <a-switch :checked="config.retrieval.deptBoost !== false" :disabled="!canEdit" data-test="dept-boost" @change="(v: any) => (config!.retrieval.deptBoost = !!v)" />
            </div>
            <div v-if="config.retrieval.unified !== false" class="pipeline">
              <div v-for="f in PIPELINE_FIELDS" :key="f.key" class="param row">
                <a-tooltip :title="$t(`robot.model.pipeline.${f.key}Tip`)"><span class="dotted">{{ $t(`robot.model.pipeline.${f.key}`) }}</span></a-tooltip>
                <a-input-number v-model:value="config.retrieval[f.key]" :min="f.min" :max="f.max" size="small" class="num" :disabled="!canEdit" />
              </div>
            </div>
          </section>
          <!-- 备用 & Embedding -->
          <section class="card">
            <h3 class="card-title">{{ $t('robot.model.fallback') }}</h3>
            <div class="param row">
              <span>{{ $t('robot.model.fallbackEnable') }}</span>
              <a-switch v-model:checked="config.fallback.enabled" :disabled="!canEdit" data-test="fallback-switch" />
            </div>
            <a-select
              :value="config.fallback.modelId ?? undefined"
              @update:value="(v: any) => (config!.fallback.modelId = v ?? null)"
              :options="fallbackOptions"
              :disabled="!canEdit || !config.fallback.enabled"
              style="width: 100%"
              :placeholder="$t('robot.model.fallbackPh')"
            />
            <p class="text-3 hint">{{ $t('robot.model.fallbackTip') }}</p>
            <h3 class="card-title" style="margin-top: 20px">{{ $t('robot.model.embedding') }}</h3>
            <a-select v-model:value="config.embeddingModelId" :options="embeddingOptions" :disabled="!canEdit" style="width: 100%" data-test="embedding-select" @change="onEmbedding" />
            <p class="text-3 hint">{{ $t('robot.model.embeddingTip') }}</p>
          </section>
        </div>
      </div>
      <p class="text-3 footnote">{{ $t('robot.model.totalModels', { n: fmtNumber(models.length) }) }}</p>
    </template>

    <ProviderDrawer v-model:open="drawerOpen" :provider="editing" :keys="keys" @saved="reloadProviders" />
    <DebugDrawer v-if="config" v-model:open="debugOpen" :config="config" :models="models" />
    <FooterToolbar :visible="dirty && canEdit" :saving="saving" @save="save" @reset="reset" />
  </div>
</template>

<style scoped lang="less">
.model-page {
  padding-bottom: 72px;
}
.group + .group {
  margin-top: var(--space-4);
}
.group-name {
  margin-bottom: var(--space-2);
  font-size: 13px;
}
.model-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(200px, 1fr));
  gap: var(--space-3);
}
.model-card {
  position: relative;
  border: 1px solid var(--color-border);
  border-radius: var(--radius-md);
  padding: 14px 16px;
  cursor: pointer;
  background: var(--color-bg-card);
  transition:
    border-color var(--dur-fast) ease-out,
    box-shadow var(--dur-fast) ease-out,
    transform var(--dur-fast) ease-out;
  &:hover {
    border-color: var(--color-primary-hover);
    box-shadow: var(--shadow-float);
  }
  &:focus-visible {
    outline: 2px solid var(--color-primary);
  }
  &.active {
    border: 2px solid var(--color-primary);
    padding: 13px 15px;
    background: var(--color-primary-bg);
  }
  &.disabled {
    cursor: default;
  }
}
.mc-check {
  position: absolute;
  right: 10px;
  top: 10px;
  color: var(--color-primary);
}
.mc-name {
  font-weight: 600;
  margin-bottom: 4px;
}
.mc-meta {
  font-size: 12px;
}
.mc-tags {
  margin-top: 6px;
  min-height: 22px;
}
.param {
  margin-bottom: var(--space-3);
  &.off .param-label {
    color: var(--color-text-3);
  }
  &.row {
    display: flex;
    justify-content: space-between;
    align-items: center;
  }
}
.param-label {
  display: flex;
  align-items: center;
  gap: 6px;
}
.dotted {
  border-bottom: 1px dashed var(--color-text-3);
  cursor: help;
}
.unsupported {
  font-size: 11px;
  line-height: 18px;
}
.param-ctrl {
  display: flex;
  align-items: center;
  gap: var(--space-3);
}
.slider {
  flex: 1;
}
.num {
  width: 92px;
}
.hint {
  font-size: 12px;
  margin: 6px 0 0;
}
.footnote {
  margin-top: var(--space-3);
  font-size: 12px;
}
</style>
