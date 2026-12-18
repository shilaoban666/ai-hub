<script setup lang="ts">
/**
 * 线上检索质量（docs/20 §14.9）：本周 vs 上周「找到答案」比例、单条回答赞 / 踩率、整段对话满意度与评价率，本周最差 10 个问题（补文档 / 加同义词 / 加入测评集），
 * 零命中排行（知识缺口，去「驾驶舱 → 知识流通」指派）。
 */
import { computed, onMounted, reactive, ref } from 'vue'
import { message } from 'ant-design-vue'
import { useI18n } from 'vue-i18n'
import { agentsApi } from '@/api/agents'
import { evalApi } from '@/api/eval'
import type { OnlineQuality, SamplingDay, SamplingSettings, WorstQuestion } from '@/types/eval'
import { usePermission } from '@/composables/usePermission'
import { fmtDateTime, fmtPercent } from '@/utils/format'

const AGENT = 'kb-assistant'
/** compact：放在「线上问答质量」看板下面时，只留最差问题 / 零命中 / 线上抽检，比率卡片不重复显示（docs/27 B1） */
const props = defineProps<{ compact?: boolean }>()
const { t } = useI18n()
const { has } = usePermission()
const data = ref<OnlineQuality | null>(null)
const loading = ref(false)

async function load() {
  loading.value = true
  try {
    data.value = await evalApi.online(7, 10)
  } catch {
    data.value = null
  } finally {
    loading.value = false
  }
}
onMounted(load)

// 线上抽检（docs/20 §2.6）：每天抽昨天的有据回答，裁判评忠实度 / 引用，规则算 AI 腔
const sampling = ref<SamplingSettings | null>(null)
onMounted(async () => {
  sampling.value = await evalApi.sampling().catch(() => null)
})
async function toggleSampling(enabled: boolean) {
  sampling.value = await evalApi.saveSampling({ enabled })
}
const pctOrDash = (v: number | null) => (v == null ? '-' : fmtPercent(v))
const judged = (row: SamplingDay, key: unknown) => (key === 'citation' ? row.citation : row.faithfulness)

type RateKey = 'hitRate' | 'upRate' | 'downRate' | 'satisfaction' | 'ratedShare'
/** 与上周相比（百分点）；样本为空时不比较 */
function delta(key: RateKey) {
  const cur = data.value?.current[key]
  const prev = data.value?.previous[key]
  return cur == null || prev == null ? null : Math.round((cur - prev) * 1000) / 10
}
const higher = (d: number) => d >= 0
const lower = (d: number) => d <= 0
/** 单条回答的赞 / 踩（卡片按钮）与整段对话评价（对话结束后推送）分开统计 */
const rates = computed(() => {
  const cur = data.value?.current
  const row = (key: RateKey, good: (d: number) => boolean, hint = '') =>
    ({ key, value: cur?.[key] ?? null, delta: delta(key), good, hint })
  return [
    row('hitRate', higher),
    row('upRate', higher, t('evalPage.online.count2', { n: cur?.ups ?? 0 })),
    row('downRate', lower, t('evalPage.online.count2', { n: cur?.downs ?? 0 })),
    row('satisfaction', higher, t('evalPage.online.sessions', { n: cur?.sessionsRated ?? 0 })),
    row('ratedShare', higher, t('evalPage.online.prompted', { n: cur?.sessionsPrompted ?? 0 })),
  ]
})

async function addToEval(row: WorstQuestion) {
  await evalApi.fromMessage(row.messageId)
  row.inEval = true
  message.success(t('evalPage.added'))
}

const syn = reactive({ open: false, line: '', saving: false })
function openSynonym(row: WorstQuestion) {
  Object.assign(syn, { open: true, line: `${row.question.replace(/[？?。!！]+$/, '')}=` })
}
async function saveSynonym() {
  if (!/^[^=]+=[^=]+$/.test(syn.line.trim())) {
    message.warning(t('evalPage.online.synonymFormat'))
    return
  }
  syn.saving = true
  try {
    await agentsApi.adoptTerms(AGENT, { synonyms: [syn.line.trim()] })
    syn.open = false
    message.success(t('evalPage.online.synonymSaved'))
  } finally {
    syn.saving = false
  }
}
</script>

<template>
  <div class="card oq" data-test="online-quality">
    <div class="head">
      <strong>{{ props.compact ? $t('evalPage.board.worstTitle') : $t('evalPage.online.title') }}</strong>
      <span v-if="!props.compact" class="text-3 small">{{ $t('evalPage.online.desc', { n: data?.current.answers ?? 0 }) }}</span>
      <a-button size="small" type="link" :loading="loading" @click="load">{{ $t('evalPage.online.refresh') }}</a-button>
    </div>
    <div v-if="!props.compact" class="rates">
      <div v-for="r in rates" :key="r.key" class="rate" :data-test="`online-${r.key}`">
        <div class="big">{{ r.value == null ? '-' : fmtPercent(r.value) }}</div>
        <div class="text-2">{{ $t(`evalPage.online.${r.key}`) }}</div>
        <div v-if="r.hint" class="text-3 small">{{ r.hint }}</div>
        <div v-if="r.delta != null" class="small" :class="r.good(r.delta) ? 'up' : 'down'">
          {{ $t('evalPage.online.vsLastWeek') }} {{ r.delta > 0 ? '+' : '' }}{{ r.delta }}pp
        </div>
      </div>
    </div>

    <h4>{{ $t('evalPage.online.worst') }}</h4>
    <a-table :data-source="data?.worst ?? []" :loading="loading" row-key="messageId" size="small" :pagination="false" data-test="online-worst"
             :columns="[{ title: $t('evalPage.online.question'), key: 'question' }, { title: $t('evalPage.online.count'), key: 'count', width: 150 }, { title: $t('evalPage.online.titles'), key: 'titles', width: 220 }, { title: '', key: 'ops', width: 250 }]">
      <template #bodyCell="{ column, record }">
        <template v-if="column.key === 'question'">
          <div>{{ (record as WorstQuestion).question }}</div>
          <div class="text-3 small">{{ fmtDateTime((record as WorstQuestion).lastAt) }} · {{ $t('evalPage.online.users', { n: (record as WorstQuestion).users }) }}</div>
        </template>
        <template v-else-if="column.key === 'count'">
          <a-tag v-if="(record as WorstQuestion).misses" color="orange">{{ $t('evalPage.online.misses', { n: (record as WorstQuestion).misses }) }}</a-tag>
          <a-tag v-if="(record as WorstQuestion).downs" color="red">👎 {{ (record as WorstQuestion).downs }}</a-tag>
        </template>
        <template v-else-if="column.key === 'titles'">
          <span v-if="!(record as WorstQuestion).titles.length" class="text-3">{{ $t('evalPage.online.noDoc') }}</span>
          <div v-for="title in (record as WorstQuestion).titles" :key="title" class="small">《{{ title }}》</div>
        </template>
        <template v-else-if="column.key === 'ops'">
          <a-space :size="4" wrap>
            <router-link v-if="has('kb:edit')" :to="{ name: 'knowledge-base' }">{{ $t('evalPage.online.addDoc') }}</router-link>
            <a v-if="has('agent:edit')" data-test="online-synonym" @click="openSynonym(record as WorstQuestion)">{{ $t('evalPage.online.addSynonym') }}</a>
            <span v-if="(record as WorstQuestion).inEval" class="text-3">{{ $t('evalPage.online.inEval') }}</span>
            <a v-else-if="has('kb:edit')" data-test="online-add-eval" @click="addToEval(record as WorstQuestion)">{{ $t('evalPage.addToEval') }}</a>
          </a-space>
        </template>
      </template>
    </a-table>

    <template v-if="data?.zeroHit.length">
      <h4>
        {{ $t('evalPage.online.zeroHit') }}
        <router-link v-if="has('analysis:view')" class="small" :to="{ name: 'insight-flow' }">{{ $t('evalPage.online.toGaps') }}</router-link>
      </h4>
      <ol class="zero" data-test="online-zero-hit">
        <li v-for="g in data.zeroHit" :key="g.id">{{ g.title }} <span class="text-3 small">{{ $t('evalPage.online.unresolved', { n: g.unresolved, u: g.users }) }}</span></li>
      </ol>
    </template>

    <h4>
      {{ $t('evalPage.online.sampling') }}
      <a-switch v-if="sampling" size="small" :checked="sampling.enabled" :disabled="!has('kb:edit')" data-test="online-sampling-switch"
                @change="(v: any) => toggleSampling(!!v)" />
      <span class="text-3 small">{{ $t('evalPage.online.samplingDesc', { n: sampling?.samples ?? 50, at: sampling?.at ?? '02:30' }) }}</span>
    </h4>
    <a-table :data-source="data?.sampling ?? []" row-key="day" size="small" :pagination="false" data-test="online-sampling"
             :columns="[{ title: $t('evalPage.online.day'), dataIndex: 'day', key: 'day', width: 120 }, { title: $t('evalPage.online.samples'), dataIndex: 'samples', key: 'samples', width: 80 }, { title: $t('evalPage.online.faithfulness'), key: 'faithfulness' }, { title: $t('evalPage.online.citation'), key: 'citation' }, { title: $t('evalPage.online.aiTone'), key: 'aiTone' }, { title: $t('evalPage.online.drafts'), dataIndex: 'drafts', key: 'drafts', width: 110 }]">
      <template #bodyCell="{ column, record }">
        <template v-if="column.key === 'faithfulness' || column.key === 'citation'">
          <span v-if="judged(record as SamplingDay, column.key) == null" class="text-3">{{ $t('evalPage.online.noJudge') }}</span>
          <span v-else :class="{ down: judged(record as SamplingDay, column.key)! < 0.9 }">{{ pctOrDash(judged(record as SamplingDay, column.key)) }}</span>
        </template>
        <template v-else-if="column.key === 'aiTone'">
          <span :class="{ down: (record as SamplingDay).aiTone > 0.02 }">{{ pctOrDash((record as SamplingDay).aiTone) }}</span>
        </template>
      </template>
    </a-table>

    <a-modal v-model:open="syn.open" :title="$t('evalPage.online.addSynonym')" :confirm-loading="syn.saving" @ok="saveSynonym">
      <p class="text-3 small">{{ $t('evalPage.online.synonymHint') }}</p>
      <a-input v-model:value="syn.line" :placeholder="$t('evalPage.online.synonymPlaceholder')" data-test="online-synonym-input" />
    </a-modal>
  </div>
</template>

<style scoped lang="less">
.oq {
  padding: var(--space-4) var(--space-6);
}
.head {
  display: flex;
  align-items: center;
  gap: var(--space-3);
  flex-wrap: wrap;
}
.rates {
  display: flex;
  gap: var(--space-6);
  margin: var(--space-3) 0;
  flex-wrap: wrap;
}
.big {
  font-size: 26px;
  font-weight: 600;
}
.small {
  font-size: 12px;
}
.up {
  color: var(--color-success);
}
.down {
  color: var(--color-error);
}
h4 {
  margin: var(--space-4) 0 var(--space-2);
}
.zero {
  padding-left: 20px;
  margin: 0;
}
</style>
