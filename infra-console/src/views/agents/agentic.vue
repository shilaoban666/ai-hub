<script setup lang="ts">
/**
 * Agentic 策略（docs/20 §5）：左侧按流水线顺序配置（总控 → 感知 → 计划 → 执行 → 验证 → 资源与观测，每项 ⓘ 说明作用 / 代价 / 推荐值），
 * 右侧流程图（随配置置灰、随试运行高亮）、保存前快速评测、试运行。指标变差时保存需二次确认。
 */
import { computed, onMounted, ref } from 'vue'
import { Modal, message } from 'ant-design-vue'
import { ExperimentOutlined, InfoCircleOutlined } from '@ant-design/icons-vue'
import { useI18n } from 'vue-i18n'
import { agentsApi } from '@/api/agents'
import { robotApi } from '@/api/robot'
import type { AgenticConfig, AgenticPreset, AgenticQuickEval, AgenticStats, AgenticTermSuggest, AgenticTryResult, ModelInfo } from '@/types/models'
import AgenticFlow from '@/components/AgenticFlow.vue'
import ShadowReportCard from '@/components/ShadowReportCard.vue'
import AgentTraceTree from '@/components/AgentTraceTree.vue'
import DeptTreeSelect from '@/components/DeptTreeSelect.vue'
import FooterToolbar from '@/components/FooterToolbar.vue'
import UserSelect from '@/components/UserSelect.vue'
import { useDirtyGuard } from '@/composables/useDirtyGuard'
import { usePermission } from '@/composables/usePermission'
import { DEFAULT_AGENT } from '@/router/routes'
import { fmtPercent } from '@/utils/format'
import { GROUPS, TRIGGER_KINDS, type AgenticGroup, type ConfigKey, type FieldDef } from './agenticFields'

defineOptions({ name: 'AgentAgentic' })
const { t } = useI18n()
const { has } = usePermission()
const canEdit = computed(() => has('agent:edit'))

const cfg = ref<AgenticConfig | null>(null)
const snapshot = ref('')
const saving = ref(false)
const models = ref<ModelInfo[]>([])
const stats = ref<AgenticStats | null>(null)
const { dirty } = useDirtyGuard(cfg, snapshot)
const NUMBERED: AgenticGroup[] = ['perceive', 'plan', 'execute', 'verify']

async function load() {
  const [c, m, s] = await Promise.all([
    agentsApi.agentic(DEFAULT_AGENT),
    robotApi.models().catch(() => [] as ModelInfo[]),
    agentsApi.agenticStats(7).catch(() => null),
  ])
  accept(c)
  models.value = m.filter((x) => x.kind !== 'embedding')
  stats.value = s
}
onMounted(load)

function accept(c: AgenticConfig) {
  cfg.value = c
  snapshot.value = JSON.stringify(c)
}

// ---------- 表单 ----------
const linesOf = (key: ConfigKey) => ((cfg.value?.[key] as string[] | undefined) ?? []).join('\n')
function setLines(key: ConfigKey, text: string) {
  if (cfg.value) (cfg.value as any)[key] = text.split('\n').map((x) => x.trim()).filter(Boolean)
}
const visible = (f: FieldDef) => !!cfg.value && (!f.show || f.show(cfg.value))
const modelOptions = computed(() => models.value.map((m) => ({ label: m.name, value: m.id })))

/** 预设：只改预设涉及的键；与任一预设都不一致时显示「已自定义」 */
const preset = computed<AgenticPreset | 'custom'>(() => {
  const c = cfg.value
  if (!c?.presets) return 'custom'
  const hit = (Object.keys(c.presets) as AgenticPreset[]).find((name) =>
    Object.entries(c.presets![name]).every(([k, v]) => c[k as keyof AgenticConfig] === v))
  return hit ?? 'custom'
})
// 术语表：从知识库挖掘建议，勾选后并进术语表 / 强信号词（随「保存」写回）
const termsOpen = ref(false)
const termsLoading = ref(false)
const termSuggest = ref<AgenticTermSuggest | null>(null)
const pickedSyn = ref<string[]>([])
const pickedTerms = ref<string[]>([])
async function mineTerms() {
  termsOpen.value = true
  termsLoading.value = true
  try {
    termSuggest.value = await agentsApi.terms(DEFAULT_AGENT)
    pickedSyn.value = termSuggest.value.synonyms.map((s) => s.line)
    pickedTerms.value = []
  } finally {
    termsLoading.value = false
  }
}
function adoptTerms() {
  if (!cfg.value) return
  const n = pickedSyn.value.length + pickedTerms.value.length
  cfg.value.synonyms = [...new Set([...(cfg.value.synonyms ?? []), ...pickedSyn.value])]
  cfg.value.companyTerms = [...new Set([...(cfg.value.companyTerms ?? []), ...pickedTerms.value])]
  termsOpen.value = false
  message.success(t('agentic.terms.adopted', { n }))
}

function applyPreset(name: AgenticPreset) {
  if (cfg.value?.presets) Object.assign(cfg.value, cfg.value.presets[name])
}

const groupRefs = ref<Record<string, HTMLElement | null>>({})
function scrollTo(group: AgenticGroup) {
  groupRefs.value[group]?.scrollIntoView({ behavior: 'smooth', block: 'start' })
}

// ---------- 保存前快速评测 ----------
const evaluating = ref(false)
const quick = ref<AgenticQuickEval | null>(null)
const QUICK_KEYS = ['recall@20', 'recall@8', 'hit@1', 'mrr', 'refusal_correct']

async function runQuickEval(): Promise<AgenticQuickEval | null> {
  if (!cfg.value) return null
  evaluating.value = true
  try {
    quick.value = await agentsApi.quickEval(DEFAULT_AGENT, cfg.value)
    return quick.value
  } catch {
    quick.value = null
    return null
  } finally {
    evaluating.value = false
  }
}

async function persist() {
  if (!cfg.value) return
  saving.value = true
  try {
    accept(await agentsApi.saveAgentic(DEFAULT_AGENT, cfg.value))
    message.success(t('agentic.saved'))
  } finally {
    saving.value = false
  }
}

async function save() {
  const result = await runQuickEval()
  if (!result) {
    message.info(t('agentic.quick.skipped'))
    return persist()
  }
  if (!result.worse.length) return persist()
  Modal.confirm({
    title: t('agentic.quick.worseTitle'),
    content: result.worse.map((k) => `${k}：${fmt(result.current[k])} → ${fmt(result.candidate[k])}`).join('；'),
    okText: t('agentic.quick.saveAnyway'),
    okType: 'danger',
    onOk: persist,
  })
}
function reset() {
  cfg.value = JSON.parse(snapshot.value)
}
const fmt = (v?: number) => (v == null ? '—' : v.toFixed(3))

// ---------- 试运行 ----------
const question = ref('')
const asUser = ref('')
const running = ref(false)
const result = ref<AgenticTryResult | null>(null)
async function tryRun() {
  if (!question.value.trim()) return
  running.value = true
  try {
    result.value = await agentsApi.tryAgentic(DEFAULT_AGENT, question.value.trim(), asUser.value.trim() || undefined)
  } finally {
    running.value = false
  }
}
const lastTtft = computed(() => stats.value?.ttftP95.at(-1)?.p95 ?? 0)
const limits = computed(() => cfg.value?.limits)
</script>

<template>
  <div class="agentic" data-test="agentic-page">
    <a-alert v-if="cfg && !cfg.enabled" type="info" show-icon :message="$t('agentic.disabledHint')" class="mb" data-test="agentic-disabled" />
    <div v-if="stats" class="card stats" data-test="agentic-stats">
      <span class="text-3">{{ $t('agentic.stats.title') }}</span>
      <span>{{ $t('agentic.stats.total') }} <strong>{{ stats.total }}</strong></span>
      <span v-for="r in stats.routes" :key="r.route">{{ $t(`trace.route.${r.route}`, r.route) }} <strong>{{ r.count }}</strong></span>
      <span>{{ $t('agentic.stats.fallback') }} <strong>{{ fmtPercent(stats.fallbackRate) }}</strong></span>
      <span>{{ $t('agentic.stats.insufficient') }} <strong>{{ fmtPercent(stats.insufficientRate) }}</strong></span>
      <span>{{ $t('agentic.stats.llm') }} <strong>{{ stats.avgLlmCalls }}</strong></span>
      <span>{{ $t('agentic.stats.ttft') }} <strong>{{ lastTtft }} ms</strong></span>
    </div>
    <a-skeleton v-if="!cfg" active :paragraph="{ rows: 10 }" />
    <div v-else class="layout">
      <a-form layout="vertical" class="form" :disabled="!canEdit">
        <div v-for="g in GROUPS" :key="g.key" :ref="(el) => (groupRefs[g.key] = el as HTMLElement)" class="card" :data-test="`agentic-group-${g.key}`">
          <h4>
            <span v-if="NUMBERED.includes(g.key)" class="no">{{ NUMBERED.indexOf(g.key) + 1 }}</span>
            {{ $t(`agentic.group.${g.key}`) }}
            <a-tag v-if="g.key === 'control'" class="engine">{{ cfg.langgraph ? $t('agentic.engine.langgraph') : $t('agentic.engine.builtin') }}</a-tag>
          </h4>
          <p class="group-desc text-3">{{ $t(`agentic.groupDesc.${g.key}`) }}</p>

          <template v-if="g.key === 'control'">
            <div class="preset" data-test="agentic-preset">
              <span>{{ $t('agentic.preset.label') }}</span>
              <a-radio-group :value="preset" button-style="solid" size="small" @update:value="applyPreset">
                <a-radio-button v-for="p in ['accuracy', 'balanced', 'fast']" :key="p" :value="p">{{ $t(`agentic.preset.${p}`) }}</a-radio-button>
              </a-radio-group>
              <a-tag v-if="preset === 'custom'" color="orange">{{ $t('agentic.preset.custom') }}</a-tag>
            </div>
            <a-alert class="mode-hint" type="info" show-icon :message="$t(`agentic.modeHint.${cfg.mode}`)" />
          </template>

          <div class="fields">
            <template v-for="f in g.fields" :key="f.key">
              <a-form-item v-if="visible(f)" :class="{ wide: ['lines', 'users', 'depts'].includes(f.kind), check: f.kind === 'bool' }" :data-test="`agentic-field-${f.key}`">
                <template #label>
                  {{ $t(`agentic.field.${f.key}`) }}
                  <a-tooltip :title="$t(`agentic.help.${f.key}`)"><InfoCircleOutlined class="help" /></a-tooltip>
                </template>
                <a-switch v-if="f.kind === 'bool'" v-model:checked="(cfg as any)[f.key]" />
                <a-input-number v-else-if="f.kind === 'number'" v-model:value="(cfg as any)[f.key]" :min="f.min" :max="f.max" :step="f.step" style="width: 100%" />
                <a-select v-else-if="f.kind === 'select'" v-model:value="(cfg as any)[f.key]" :data-test="`agentic-${f.key}`">
                  <a-select-option v-for="o in f.options" :key="o" :value="o">{{ $t(`agentic.${f.prefix}.${o}`) }}</a-select-option>
                </a-select>
                <a-select v-else-if="f.kind === 'model'" v-model:value="(cfg as any)[f.key]" allow-clear :options="modelOptions" />
                <a-input v-else-if="f.kind === 'text'" v-model:value="(cfg as any)[f.key]" placeholder="gte-rerank-v2" />
                <a-textarea v-else-if="f.kind === 'lines'" :value="linesOf(f.key)" :data-test="`agentic-${f.key}`" :auto-size="{ minRows: 3, maxRows: 8 }" :placeholder="$t('agentic.termsPh')" @update:value="setLines(f.key, $event)" />
                <a-button v-if="f.key === 'synonyms'" type="link" size="small" class="mine" data-test="agentic-mine-terms" @click="mineTerms">{{ $t('agentic.terms.mine') }}</a-button>
                <UserSelect v-else-if="f.kind === 'users'" v-model="(cfg as any)[f.key]" />
                <DeptTreeSelect v-else-if="f.kind === 'depts'" v-model="(cfg as any)[f.key]" />
              </a-form-item>
            </template>
          </div>

          <div v-if="g.key === 'resource' && limits" class="limits" data-test="agentic-limits">
            <div class="limits-head text-3">{{ $t('agentic.limits.title') }}</div>
            <div class="limits-grid">
              <span v-for="k in TRIGGER_KINDS" :key="k" :class="{ warn: (limits.triggers[k] ?? 0) > 0 && !['race', 'race_won_backup'].includes(k) }">
                {{ $t(`agentic.limits.kind.${k}`) }} <strong>{{ limits.triggers[k] ?? 0 }}</strong>
              </span>
            </div>
            <div class="text-3 small">
              {{ $t('agentic.limits.active', { n: limits.active, max: cfg.maxConcurrent }) }}
              <template v-if="Object.keys(limits.breakers).length"> · {{ $t('agentic.limits.breakers') }}：{{ Object.keys(limits.breakers).join('、') }}</template>
            </div>
            <a-alert v-if="cfg.race && !limits.backup.admitted" type="warning" show-icon class="race-hint" :message="$t(limits.backup.modelId ? 'agentic.limits.raceNotAdmitted' : 'agentic.limits.raceNoBackup', { model: limits.backup.modelId })" />
          </div>
        </div>
      </a-form>

      <div class="side">
        <div class="card" data-test="agentic-flow-card">
          <h4>{{ $t('agentic.flow.title') }}</h4>
          <AgenticFlow :cfg="cfg" :trace="result?.trace.nodes" @select="scrollTo" />
        </div>

        <div class="card" data-test="agentic-quick">
          <h4>
            {{ $t('agentic.quick.title') }}
            <a-button size="small" class="quick-btn" :loading="evaluating" :disabled="!canEdit" data-test="agentic-quick-run" @click="runQuickEval">{{ $t('agentic.quick.run') }}</a-button>
          </h4>
          <p class="text-3 small">{{ $t('agentic.quick.desc') }}</p>
          <table v-if="quick" class="quick-table">
            <tr><th /><th>{{ $t('agentic.quick.current') }}</th><th>{{ $t('agentic.quick.candidate') }}</th></tr>
            <tr v-for="k in QUICK_KEYS.filter((x) => x in quick!.current)" :key="k" :class="{ worse: quick.worse.includes(k), better: (quick.diff[k] ?? 0) > 0.01 }">
              <td>{{ $t(`evalPage.metric.${k}`, k) }}</td>
              <td class="mono">{{ fmt(quick.current[k]) }}</td>
              <td class="mono">{{ fmt(quick.candidate[k]) }}</td>
            </tr>
          </table>
          <div v-if="quick" class="text-3 small">{{ $t('agentic.quick.sample', { n: quick.n, dataset: quick.dataset }) }}</div>
        </div>

        <div class="card try" data-test="agentic-try">
          <h4><ExperimentOutlined /> {{ $t('agentic.try') }}</h4>
          <a-textarea v-model:value="question" :placeholder="$t('agentic.tryPh')" :auto-size="{ minRows: 2, maxRows: 5 }" data-test="agentic-question" />
          <div class="try-ops">
            <a-input v-model:value="asUser" :placeholder="$t('agentic.asUser')" style="flex: 1" />
            <a-button type="primary" :loading="running" :disabled="!canEdit" data-test="agentic-run" @click="tryRun">{{ $t('agentic.run') }}</a-button>
          </div>
          <template v-if="result">
            <div class="try-meta">
              <a-tag color="processing">{{ $t('agentic.route') }}：{{ $t(`trace.route.${result.route || 'rag'}`, result.route) }}</a-tag>
              <a-tag>{{ $t('agentic.verdict') }}：{{ $t(`trace.verdict.${result.verdict || 'pass'}`, result.verdict) }}</a-tag>
            </div>
            <div class="answer md" data-test="agentic-answer">{{ result.answer }}</div>
            <AgentTraceTree :trace="result.trace" />
          </template>
        </div>
      </div>
    </div>
    <ShadowReportCard v-if="cfg" />
    <FooterToolbar :visible="dirty && canEdit" :saving="saving || evaluating" @save="save" @reset="reset" />

    <a-modal v-model:open="termsOpen" :title="$t('agentic.terms.title')" :ok-text="$t('agentic.terms.adopt')" :ok-button-props="{ disabled: !pickedSyn.length && !pickedTerms.length }" @ok="adoptTerms">
      <a-spin :spinning="termsLoading">
        <div data-test="agentic-terms-modal">
          <p class="text-3 small">{{ $t('agentic.terms.hint') }}</p>
          <h4>{{ $t('agentic.terms.synonyms') }}</h4>
          <div v-if="!termSuggest?.synonyms.length" class="text-3 small">{{ $t('agentic.terms.none') }}</div>
          <a-checkbox-group v-else v-model:value="pickedSyn" class="term-list">
            <a-checkbox v-for="s in termSuggest.synonyms" :key="s.line" :value="s.line">{{ s.line }} <span class="text-3 small">×{{ s.count }}<template v-if="s.example"> · {{ s.example }}</template></span></a-checkbox>
          </a-checkbox-group>
          <h4>{{ $t('agentic.terms.terms') }}</h4>
          <div v-if="!termSuggest?.terms.length" class="text-3 small">{{ $t('agentic.terms.none') }}</div>
          <a-checkbox-group v-else v-model:value="pickedTerms" class="term-list">
            <a-checkbox v-for="w in termSuggest.terms" :key="w.term" :value="w.term">{{ w.term }} <span class="text-3 small">×{{ w.count }}<template v-if="w.example"> · {{ w.example }}</template></span></a-checkbox>
          </a-checkbox-group>
        </div>
      </a-spin>
    </a-modal>
  </div>
</template>

<style scoped lang="less">
.agentic {
  padding-bottom: 72px;
}
.mine {
  padding-left: 0;
}
.term-list {
  display: flex;
  flex-direction: column;
  gap: 6px;
  margin-bottom: 12px;
}
.mb {
  margin-bottom: var(--space-4);
}
.stats {
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-4);
  padding: var(--space-3) var(--space-6);
  margin-bottom: var(--space-4);
}
.layout {
  display: grid;
  grid-template-columns: minmax(0, 3fr) minmax(360px, 2fr);
  gap: var(--space-4);
  align-items: start;
}
.form,
.side {
  display: flex;
  flex-direction: column;
  gap: var(--space-4);
}
.side {
  position: sticky;
  top: var(--space-4);
}
.card {
  padding: var(--space-4) var(--space-6);
  scroll-margin-top: var(--space-4);
}
h4 {
  display: flex;
  align-items: center;
  gap: var(--space-2);
}
.no {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 20px;
  height: 20px;
  border-radius: 50%;
  background: var(--color-primary);
  color: #fff;
  font-size: 12px;
}
.group-desc {
  margin: 0 0 var(--space-3);
  font-size: 12px;
}
.engine {
  font-weight: normal;
}
.preset {
  display: flex;
  align-items: center;
  gap: var(--space-2);
  flex-wrap: wrap;
  margin-bottom: var(--space-3);
}
.mode-hint {
  margin-bottom: var(--space-3);
}
.fields {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  column-gap: var(--space-4);
  .wide {
    grid-column: span 3;
  }
}
.help {
  margin-left: 4px;
  color: var(--color-text-3);
  cursor: help;
}
.limits {
  margin-top: var(--space-2);
  padding-top: var(--space-3);
  border-top: 1px dashed var(--color-border);
}
.limits-head {
  margin-bottom: var(--space-2);
}
.limits-grid {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 4px var(--space-3);
  margin-bottom: var(--space-2);
  font-size: 12px;
  .warn strong {
    color: var(--color-warning);
  }
}
.race-hint {
  margin-top: var(--space-2);
}
.quick-btn {
  margin-left: auto;
}
.quick-table {
  width: 100%;
  margin-bottom: var(--space-2);
  font-size: 13px;
  th,
  td {
    padding: 2px 4px;
    text-align: right;
  }
  th:first-child,
  td:first-child {
    text-align: left;
  }
  .worse td {
    color: var(--color-error);
  }
  .better td:last-child {
    color: var(--color-success);
  }
}
.small {
  font-size: 12px;
}
.try-ops {
  display: flex;
  gap: var(--space-2);
  margin: var(--space-2) 0;
}
.try-meta {
  margin: var(--space-2) 0;
}
.answer {
  white-space: pre-wrap;
  padding: var(--space-3);
  background: var(--color-bg-sunken);
  border-radius: var(--radius-md);
  margin-bottom: var(--space-3);
}
@media (max-width: 1200px) {
  .layout {
    grid-template-columns: 1fr;
  }
  .side {
    position: static;
  }
}
@media (max-width: 768px) {
  .fields {
    grid-template-columns: 1fr;
    .wide {
      grid-column: span 1;
    }
  }
  .limits-grid {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}
</style>
