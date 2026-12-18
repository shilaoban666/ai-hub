<script setup lang="ts">
/**
 * 知识库 → 检索质量（docs/20 §2.5、§14.9）：
 * 质量总览（白话结论 + 趋势）、测评集（筛选 / 编辑 / 审核 / 从仓库导入）、评测记录（发起 / 详情 / 对比）。
 */
import { computed, onMounted, reactive, ref, watch } from 'vue'
import { message } from 'ant-design-vue'
import { useI18n } from 'vue-i18n'
import type { EChartsOption } from 'echarts'
import { evalApi } from '@/api/eval'
import { robotApi } from '@/api/robot'
import type { ModelInfo } from '@/types/models'
import type { EvalCaseRow, EvalCaseStatus, EvalCompare, EvalDataset, EvalMode, EvalOverview, EvalRun, EvalRunDetail, EvalVariant } from '@/types/eval'
import BaseChart from '@/components/BaseChart.vue'
import BlindTest from '@/components/BlindTest.vue'
import OnlineQualityCard from '@/components/OnlineQualityCard.vue'
import QualityDashboard from '@/components/QualityDashboard.vue'
import SemanticCacheCard from '@/components/SemanticCacheCard.vue'
import { usePermission } from '@/composables/usePermission'
import { fmtDateTime } from '@/utils/format'

defineOptions({ name: 'KnowledgeEval' })
const { t } = useI18n()
const { has } = usePermission()
const canEdit = computed(() => has('kb:edit'))

const tab = ref<'overview' | 'cases' | 'runs'>('overview')
const dataset = ref('rag_golden.v1')
const datasets = ref<EvalDataset[]>([])
const pct = (v?: number) => (v == null ? '-' : `${Math.round(v * 100)}%`)

// ---------- 质量总览 ----------
const overview = ref<EvalOverview | null>(null)
const latest = computed(() => overview.value?.latest['default:retrieval'] ?? overview.value?.latest['agentic:retrieval'] ?? null)
const plain = computed(() => {
  const m = latest.value?.metrics ?? {}
  return [
    { key: 'found', value: m['recall@20'], text: t('evalPage.plain.found', { n: Math.round((m['recall@20'] ?? 0) * 100) }) },
    { key: 'first', value: m['hit@1'], text: t('evalPage.plain.first', { n: Math.round((m['hit@1'] ?? 0) * 100) }) },
    { key: 'refuse', value: m.refusal_correct, text: t('evalPage.plain.refuse', { n: Math.round((m.refusal_correct ?? 0) * 100) }) },
  ]
})
const trendOption = computed<EChartsOption | null>(() => {
  const trend = overview.value?.trend ?? []
  if (!trend.length) return null
  const series = (['default', 'agentic'] as EvalVariant[]).map((v) => ({
    name: t(`evalPage.variant.${v}`), type: 'line' as const, smooth: true,
    data: trend.map((r) => (r.variant === v ? +(r.metrics['recall@20'] ?? 0).toFixed(3) : null)), connectNulls: true,
  }))
  return {
    tooltip: { trigger: 'axis' }, legend: { top: 0 }, grid: { left: 40, right: 16, top: 32, bottom: 28 },
    xAxis: { type: 'category', data: trend.map((r) => fmtDateTime(r.startedAt).slice(5, 16)) },
    yAxis: { type: 'value', min: 0, max: 1 }, series,
  }
})
async function loadOverview() {
  overview.value = await evalApi.overview(dataset.value).catch(() => null)
}

// ---------- 测评集 ----------
const caseFilter = reactive({ status: undefined as EvalCaseStatus | undefined, keyword: '', tag: '' })
const cases = ref<EvalCaseRow[]>([])
const caseTotal = ref(0)
const casePage = ref(1)
const caseLoading = ref(false)
async function loadCases() {
  caseLoading.value = true
  try {
    const res = await evalApi.cases({ dataset: dataset.value, status: caseFilter.status, keyword: caseFilter.keyword || undefined,
      tag: caseFilter.tag || undefined, page: casePage.value, pageSize: 20 })
    cases.value = res.list
    caseTotal.value = res.total
  } finally {
    caseLoading.value = false
  }
}
const editor = reactive({ open: false, row: null as EvalCaseRow | null, json: '', status: 'draft' as EvalCaseStatus, saving: false })
function openCase(row: EvalCaseRow | null) {
  const payload = row?.payload ?? { id: '', question: '', expect: 'answer', gold: [{ doc: '', spans: [] }], tags: [] }
  Object.assign(editor, { open: true, row, json: JSON.stringify(payload, null, 2), status: row?.status ?? 'draft' })
}
async function saveCase() {
  let payload
  try {
    payload = JSON.parse(editor.json)
  } catch {
    message.error(t('evalPage.case.badJson'))
    return
  }
  editor.saving = true
  try {
    if (editor.row) await evalApi.updateCase(editor.row.id, { payload, status: editor.status })
    else await evalApi.createCase(dataset.value, payload, editor.status)
    message.success(t('evalPage.saved'))
    editor.open = false
    loadCases()
  } finally {
    editor.saving = false
  }
}
async function setStatus(row: EvalCaseRow, status: EvalCaseStatus) {
  await evalApi.updateCase(row.id, { status })
  row.status = status
}
async function importFile() {
  const res = await evalApi.importCases(dataset.value)
  message.success(t('evalPage.case.imported', { n: res.imported }))
  loadCases()
}

// ---------- 评测记录 ----------
const runs = ref<EvalRun[]>([])
const runLoading = ref(false)
async function loadRuns() {
  runLoading.value = true
  try {
    runs.value = (await evalApi.runs({ dataset: dataset.value, pageSize: 50 })).list
  } finally {
    runLoading.value = false
  }
}
const starter = reactive({ open: false, mode: 'retrieval' as EvalMode, variant: 'default' as EvalVariant, limit: 0, busy: false, modelId: '', race: false })
const models = ref<ModelInfo[]>([])
async function openStarter() {
  starter.open = true
  if (!models.value.length) models.value = (await robotApi.models().catch(() => [] as ModelInfo[])).filter((m) => m.kind !== 'embedding')
}
async function startRun() {
  starter.busy = true
  try {
    // 完整模式可指定生成模型（竞速池准入：备用模型单独跑一次并过门）或开启竞速（G2 竞速变体）
    const overrides = starter.mode === 'full' ? { modelId: starter.modelId || undefined, race: starter.race || undefined } : undefined
    const res = await evalApi.startRun({ dataset: dataset.value, mode: starter.mode, variant: starter.variant, limit: starter.limit || undefined, overrides })
    message.success(t('evalPage.run.started', { n: res.caseCount }))
    starter.open = false
    setTimeout(loadRuns, 800)
  } finally {
    starter.busy = false
  }
}
const detail = ref<EvalRunDetail | null>(null)
const detailOpen = ref(false)
const failedOnly = ref(true)
async function openRun(run: EvalRun) {
  detailOpen.value = true
  detail.value = await evalApi.run(run.id, failedOnly.value)
}
watch(failedOnly, () => detail.value && openRun(detail.value))
const picked = ref<string[]>([])
const comparison = ref<EvalCompare | null>(null)
const blindOpen = ref(false)
async function compare() {
  const [a, b] = [...picked.value].sort((x, y) => (runs.value.findIndex((r) => r.id === y) - runs.value.findIndex((r) => r.id === x)))
  comparison.value = await evalApi.compare(a, b)
}

const METRICS = ['recall@20', 'hit@1', 'mrr', 'refusal_correct', 'faithfulness'] as const
const runColumns = computed(() => [
  { title: t('common.time'), key: 'startedAt', width: 150 },
  { title: t('evalPage.run.variant'), key: 'variant', width: 120 },
  { title: t('common.status'), key: 'status', width: 90 },
  ...METRICS.map((m) => ({ title: t(`evalPage.metric.${m}`), key: m, width: 100, align: 'right' as const })),
  { title: t('evalPage.run.gate'), key: 'gate', width: 90 },
  { title: t('common.actions'), key: 'actions', width: 80 },
])
const caseColumns = computed(() => [
  { title: 'ID', dataIndex: 'caseId', key: 'caseId', width: 110 },
  { title: t('evalPage.case.question'), dataIndex: 'question', key: 'question' },
  { title: t('evalPage.case.expect'), key: 'expect', width: 90 },
  { title: t('evalPage.case.tags'), key: 'tags', width: 200 },
  { title: t('common.status'), key: 'status', width: 90 },
  { title: t('common.actions'), key: 'actions', width: 170 },
])
const STATUS_COLOR: Record<string, string> = { draft: 'default', approved: 'success', stale: 'warning', retired: 'default', running: 'processing', done: 'success', failed: 'error' }

async function reload() {
  if (tab.value === 'overview') await loadOverview()
  if (tab.value === 'cases') await loadCases()
  if (tab.value === 'runs') await loadRuns()
}
watch([tab, dataset], () => {
  casePage.value = 1
  reload()
})
onMounted(async () => {
  datasets.value = await evalApi.datasets().catch(() => [])
  reload()
})
</script>

<template>
  <div class="ev" data-test="kb-eval-page">
    <div class="card bar">
      <a-segmented v-model:value="tab" :options="(['overview', 'cases', 'runs'] as const).map((k) => ({ label: $t(`evalPage.tab.${k}`), value: k }))" data-test="eval-tabs" />
      <span class="spacer" />
      <span class="text-3 small">{{ $t('evalPage.dataset') }}</span>
      <a-select v-model:value="dataset" style="width: 200px" :options="datasets.map((d) => ({ label: `${d.name}（${d.dbCases || d.fileCases}）`, value: d.name }))" />
    </div>

    <!-- 质量总览 -->
    <template v-if="tab === 'overview'">
      <QualityDashboard />
      <OnlineQualityCard compact class="online-under-board" />
      <h3 class="offline-title">{{ $t('evalPage.board.offline') }}</h3>
      <div class="plain" data-test="eval-plain">
        <div v-for="p in plain" :key="p.key" class="card plain-item">
          <div class="big">{{ pct(p.value) }}</div>
          <div class="text-2">{{ p.text }}</div>
        </div>
      </div>
      <div class="card">
        <div class="head">
          <strong>{{ $t('evalPage.trend') }}</strong>
          <span v-if="latest" class="text-3 small">{{ $t('evalPage.lastRun') }} {{ fmtDateTime(latest.startedAt) }} · {{ $t(`evalPage.variant.${latest.variant}`) }}</span>
        </div>
        <BaseChart v-if="trendOption" :option="trendOption" :height="260" export-name="eval-trend" />
        <a-empty v-else :description="$t('evalPage.noRun')" />
      </div>
      <SemanticCacheCard />
    </template>

    <!-- 测评集 -->
    <div v-else-if="tab === 'cases'" class="card">
      <div class="head">
        <a-select v-model:value="caseFilter.status" allow-clear :placeholder="$t('common.status')" style="width: 120px" @change="loadCases">
          <a-select-option v-for="s in ['draft', 'approved', 'stale', 'retired']" :key="s" :value="s">{{ $t(`evalPage.status.${s}`) }}</a-select-option>
        </a-select>
        <a-input-search v-model:value="caseFilter.keyword" allow-clear :placeholder="$t('evalPage.case.search')" style="width: 220px" @search="loadCases" />
        <a-input v-model:value="caseFilter.tag" allow-clear :placeholder="$t('evalPage.case.tags')" style="width: 120px" @press-enter="loadCases" />
        <span class="spacer" />
        <a-button v-if="canEdit" @click="importFile">{{ $t('evalPage.case.import') }}</a-button>
        <a-button v-if="canEdit" type="primary" data-test="eval-case-new" @click="openCase(null)">{{ $t('evalPage.case.new') }}</a-button>
      </div>
      <a-table :data-source="cases" :columns="caseColumns" row-key="id" size="middle" :loading="caseLoading"
               :pagination="{ current: casePage, total: caseTotal, pageSize: 20, onChange: (p: number) => ((casePage = p), loadCases()) }" data-test="eval-cases">
        <template #bodyCell="{ column, record }">
          <template v-if="column.key === 'expect'">{{ $t(`evalPage.expect.${record.expect}`) }}</template>
          <template v-else-if="column.key === 'tags'"><a-tag v-for="tag in record.tags" :key="tag">{{ tag }}</a-tag></template>
          <template v-else-if="column.key === 'status'"><a-tag :color="STATUS_COLOR[record.status]">{{ $t(`evalPage.status.${record.status}`) }}</a-tag></template>
          <template v-else-if="column.key === 'actions'">
            <a-button size="small" type="link" @click="openCase(record as EvalCaseRow)">{{ $t('common.edit') }}</a-button>
            <a-button v-if="canEdit && record.status !== 'approved'" size="small" type="link" @click="setStatus(record as EvalCaseRow, 'approved')">{{ $t('evalPage.case.approve') }}</a-button>
            <a-button v-if="canEdit && record.status !== 'retired'" size="small" type="link" danger @click="setStatus(record as EvalCaseRow, 'retired')">{{ $t('evalPage.case.retire') }}</a-button>
          </template>
        </template>
      </a-table>
    </div>

    <!-- 评测记录 -->
    <div v-else class="card">
      <div class="head">
        <span class="text-3 small">{{ $t('evalPage.run.hint') }}</span>
        <span class="spacer" />
        <a-button :disabled="picked.length !== 2" data-test="eval-run-compare" @click="compare">{{ $t('evalPage.run.compare') }}</a-button>
        <a-button v-if="canEdit" type="primary" data-test="eval-run-start" @click="openStarter">{{ $t('evalPage.run.start') }}</a-button>
      </div>
      <a-table :data-source="runs" :columns="runColumns" row-key="id" size="middle" :loading="runLoading" :pagination="false"
               :row-selection="{ selectedRowKeys: picked, onChange: (k: any) => (picked = k.slice(-2)) }" data-test="eval-runs">
        <template #bodyCell="{ column, record }">
          <template v-if="column.key === 'startedAt'">{{ fmtDateTime(record.startedAt) }}</template>
          <template v-else-if="column.key === 'variant'">{{ $t(`evalPage.variant.${record.variant}`) }} · {{ $t(`evalPage.mode.${record.mode}`) }}</template>
          <template v-else-if="column.key === 'status'"><a-tag :color="STATUS_COLOR[record.status]">{{ $t(`evalPage.status.${record.status}`) }}</a-tag></template>
          <template v-else-if="(METRICS as readonly string[]).includes(String(column.key))">{{ pct(record.metrics[String(column.key)]) }}</template>
          <template v-else-if="column.key === 'gate'">
            <a-tooltip :title="(record.gateDetail || []).map((v: any) => `${v.metric} ${v.value} / ${v.baseline}`).join('；') || undefined">
              <a-tag v-if="record.gate" :color="record.gate === 'pass' ? 'success' : 'error'">{{ $t(`evalPage.gate.${record.gate}`) }}</a-tag>
              <span v-else class="text-3">-</span>
            </a-tooltip>
          </template>
          <template v-else-if="column.key === 'actions'">
            <a-button size="small" type="link" :disabled="record.status === 'running'" @click="openRun(record as EvalRun)">{{ $t('common.detail') }}</a-button>
          </template>
        </template>
      </a-table>
      <div v-if="comparison" class="compare" data-test="eval-compare">
        <strong>{{ $t('evalPage.run.diff', { better: comparison.better, worse: comparison.worse }) }}</strong>
        <a-button v-if="comparison.a.mode === 'full' && comparison.b.mode === 'full'" size="small" class="blind-btn" data-test="eval-blind-open" @click="blindOpen = true">{{ $t('evalPage.blind.open') }}</a-button>
        <BlindTest v-model:open="blindOpen" :old="comparison.a.id" :newer="comparison.b.id" />
        <div v-for="d in comparison.diff" :key="d.caseId" class="diff-row">
          <a-tag :color="d.after ? 'success' : 'error'">{{ d.after ? $t('evalPage.run.better') : $t('evalPage.run.worse') }}</a-tag>
          <span>{{ d.question }}</span>
          <span class="text-3 small">{{ d.beforeTop.join('、') || '-' }} → {{ d.afterTop.join('、') || '-' }}</span>
        </div>
      </div>
    </div>

    <a-modal v-model:open="editor.open" :title="editor.row ? editor.row.caseId : $t('evalPage.case.new')" :width="720" :confirm-loading="editor.saving"
             :ok-button-props="{ disabled: !canEdit }" @ok="saveCase">
      <div class="text-3 small mb">{{ $t('evalPage.case.formatHint') }}</div>
      <a-textarea v-model:value="editor.json" :auto-size="{ minRows: 12, maxRows: 24 }" class="mono" />
      <a-radio-group v-model:value="editor.status" class="mt">
        <a-radio v-for="s in ['draft', 'approved', 'stale', 'retired']" :key="s" :value="s">{{ $t(`evalPage.status.${s}`) }}</a-radio>
      </a-radio-group>
    </a-modal>

    <a-modal v-model:open="starter.open" :title="$t('evalPage.run.start')" :confirm-loading="starter.busy" @ok="startRun">
      <a-form layout="vertical">
        <a-form-item :label="$t('evalPage.run.variant')">
          <a-radio-group v-model:value="starter.variant"><a-radio-button v-for="v in ['default', 'agentic']" :key="v" :value="v">{{ $t(`evalPage.variant.${v}`) }}</a-radio-button></a-radio-group>
        </a-form-item>
        <a-form-item :label="$t('evalPage.run.mode')">
          <a-radio-group v-model:value="starter.mode"><a-radio-button v-for="m in ['retrieval', 'full']" :key="m" :value="m">{{ $t(`evalPage.mode.${m}`) }}</a-radio-button></a-radio-group>
          <div class="text-3 small">{{ $t(`evalPage.modeHint.${starter.mode}`) }}</div>
        </a-form-item>
        <template v-if="starter.mode === 'full'">
          <a-form-item :label="$t('evalPage.run.genModel')" :extra="$t('evalPage.run.genModelHint')">
            <a-select v-model:value="starter.modelId" allow-clear :options="models.map((m) => ({ label: m.name, value: m.id }))" data-test="eval-gen-model" />
          </a-form-item>
          <a-form-item><a-checkbox v-model:checked="starter.race">{{ $t('evalPage.run.race') }}</a-checkbox></a-form-item>
        </template>
        <a-form-item :label="$t('evalPage.run.limit')"><a-input-number v-model:value="starter.limit" :min="0" style="width: 100%" /></a-form-item>
      </a-form>
    </a-modal>

    <a-drawer v-model:open="detailOpen" :width="820" :title="$t('evalPage.run.detail')">
      <a-skeleton v-if="!detail" active />
      <template v-else>
        <a-descriptions size="small" :column="3">
          <a-descriptions-item :label="$t('evalPage.run.variant')">{{ $t(`evalPage.variant.${detail.variant}`) }} · {{ $t(`evalPage.mode.${detail.mode}`) }}</a-descriptions-item>
          <a-descriptions-item v-if="detail.overrides?.modelId || detail.overrides?.race" :label="$t('evalPage.run.overrides')">
            {{ detail.overrides.modelId || '' }}{{ detail.overrides.race ? ` · ${$t('evalPage.run.race')}` : '' }}
          </a-descriptions-item>
          <a-descriptions-item :label="$t('evalPage.run.cases')">{{ detail.passed }} / {{ detail.caseCount }}</a-descriptions-item>
          <a-descriptions-item :label="$t('evalPage.run.gate')">{{ detail.gate ? $t(`evalPage.gate.${detail.gate}`) : '-' }}</a-descriptions-item>
        </a-descriptions>
        <div class="metrics">
          <span v-for="(v, k) in detail.summary.metrics || {}" :key="k" class="metric"><span class="text-3 small">{{ $t(`evalPage.metric.${k}`, String(k)) }}</span><strong>{{ typeof v === 'number' && v <= 1 ? pct(v) : v }}</strong></span>
        </div>
        <a-checkbox v-model:checked="failedOnly" class="mb">{{ $t('evalPage.run.failedOnly') }}</a-checkbox>
        <div v-for="r in detail.results" :key="r.caseId" class="result" data-test="eval-result">
          <div class="flex"><a-tag :color="r.passed ? 'success' : 'error'">{{ r.passed ? $t('evalPage.run.pass') : $t('evalPage.run.fail') }}</a-tag><strong>{{ r.question }}</strong><span class="text-3 small">{{ r.caseId }}</span></div>
          <div class="text-3 small">{{ $t('evalPage.run.top') }}：{{ r.retrieved.slice(0, 5).map((x) => x.title).join('、') || '-' }}</div>
          <div v-if="r.answer" class="answer">{{ r.answer }}</div>
          <div v-if="r.judge?.issues?.length" class="err small">{{ r.judge.issues.join('；') }}</div>
        </div>
      </template>
    </a-drawer>
  </div>
</template>

<style scoped lang="less">
.online-under-board {
  margin-top: var(--space-4);
}
.offline-title {
  margin: var(--space-4) 0 0;
  font-size: 15px;
}
.blind-btn {
  margin-left: var(--space-3);
}
.ev {
  display: flex;
  flex-direction: column;
  gap: var(--space-4);
}
.card {
  padding: var(--space-4) var(--space-6);
}
.bar,
.head {
  display: flex;
  align-items: center;
  gap: var(--space-2);
  flex-wrap: wrap;
}
.head {
  margin-bottom: var(--space-3);
}
.spacer {
  flex: 1;
}
.small {
  font-size: 12px;
}
.plain {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: var(--space-4);
}
.plain-item .big {
  font-size: 28px;
  font-weight: 600;
}
.metrics {
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-3);
  margin: var(--space-3) 0;
}
.metric {
  display: flex;
  flex-direction: column;
  min-width: 90px;
}
.result {
  padding: var(--space-2) 0;
  border-bottom: 1px dashed var(--color-border);
}
.flex {
  display: flex;
  gap: var(--space-2);
  align-items: center;
}
.answer {
  white-space: pre-wrap;
  font-size: 13px;
  margin-top: 4px;
}
.err {
  color: var(--color-error);
}
.mb {
  margin-bottom: var(--space-2);
}
.mt {
  margin-top: var(--space-3);
}
.compare {
  margin-top: var(--space-4);
}
.diff-row {
  display: flex;
  gap: var(--space-2);
  align-items: center;
  padding: 4px 0;
}
@media (max-width: 900px) {
  .plain {
    grid-template-columns: 1fr;
  }
}
</style>
