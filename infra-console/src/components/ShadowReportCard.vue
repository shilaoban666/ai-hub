<script setup lang="ts">
/**
 * 影子对比报告（docs/20 §3.3）：模式为「影子」时 Agentic 在后台陪跑，这里看两条链路的命中率、耗时、回退率，
 * 并对配对答案做人工盲判（A / B 随机，不显示哪条是哪条）。上线检查全部通过再把模式改为「开启」。
 */
import { computed, onMounted, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { agentsApi } from '@/api/agents'
import type { ShadowCheck, ShadowPair, ShadowPick, ShadowReport } from '@/types/models'
import { usePermission } from '@/composables/usePermission'
import { fmtDateTime, fmtPercent } from '@/utils/format'

const { t } = useI18n()
const { has } = usePermission()
const data = ref<ShadowReport | null>(null)
const loading = ref(false)
const index = ref(0)

async function load() {
  loading.value = true
  try {
    data.value = await agentsApi.shadowReport(3)
    const first = data.value.pairs.findIndex((p) => !p.judge)
    index.value = first < 0 ? 0 : first
  } catch {
    data.value = null
  } finally {
    loading.value = false
  }
}
onMounted(load)

const pair = computed<ShadowPair | null>(() => data.value?.pairs[index.value] ?? null)
const allOk = computed(() => !!data.value?.checks.length && data.value.checks.every((c) => c.ok))
const ms = (v: number | null) => (v == null ? '-' : `${(v / 1000).toFixed(1)}s`)
const pct = (v: number | null) => (v == null ? '-' : fmtPercent(v))

function checkValue(c: ShadowCheck) {
  if (c.key === 'days') return t('agentic.shadow.daysValue', { n: c.value ?? 0, target: c.target })
  if (c.key === 'latency') return t('agentic.shadow.latencyValue', { v: ms(c.value), target: ms(c.target) })
  if (c.key === 'judged') return t('agentic.shadow.judgedValue', { n: c.count ?? 0, v: pct(c.value), target: pct(c.target) })
  if (c.key === 'hit') return c.value == null ? '-' : `${c.value >= 0 ? '+' : ''}${(c.value * 100).toFixed(1)}pp`
  return `${pct(c.value)} / ≤ ${pct(c.target)}`
}

/** 盲判：A / B / 差不多 → 换算成 agentic / default / tie */
async function pick(choice: 'a' | 'b' | 'tie') {
  const p = pair.value
  if (!p) return
  const other = p.aIs === 'agentic' ? 'default' : 'agentic'
  const value: ShadowPick = choice === 'tie' ? 'tie' : choice === 'a' ? p.aIs : other
  await agentsApi.shadowJudge(p.traceId, value)
  p.judge = value
  const s = data.value!.summary.judged
  s[value]++
  s.total++
  const next = data.value!.pairs.findIndex((x, i) => i > index.value && !x.judge)
  if (next >= 0) index.value = next
}
</script>

<template>
  <div class="card shadow-card" data-test="agentic-shadow">
    <h4>
      {{ $t('agentic.shadow.title') }}
      <a-tag v-if="data && data.summary.traces" :color="allOk ? 'success' : 'warning'" data-test="agentic-shadow-ready">
        {{ $t(allOk ? 'agentic.shadow.ready' : 'agentic.shadow.notReady') }}
      </a-tag>
      <a-button size="small" type="link" :loading="loading" @click="load">{{ $t('agentic.shadow.refresh') }}</a-button>
    </h4>
    <p class="text-3 small">{{ $t('agentic.shadow.desc') }}</p>
    <a-empty v-if="!loading && !data?.summary.traces" :description="$t('agentic.shadow.empty')" />
    <template v-else-if="data">
      <div class="metrics">
        <div><span class="text-3">{{ $t('agentic.shadow.pairs') }}</span> {{ data.summary.matched }} / {{ data.summary.traces }}</div>
        <div><span class="text-3">{{ $t('agentic.shadow.hit') }}</span> {{ pct(data.summary.hit.agentic) }} vs {{ pct(data.summary.hit.default) }}</div>
        <div><span class="text-3">{{ $t('agentic.shadow.p95') }}</span> {{ ms(data.summary.latency.agentic.p95) }} vs {{ ms(data.summary.latency.default.p95) }}</div>
        <div><span class="text-3">{{ $t('agentic.shadow.sameDoc') }}</span> {{ pct(data.summary.sameDocRate) }}</div>
        <div><span class="text-3">{{ $t('agentic.shadow.insufficient') }}</span> {{ pct(data.summary.insufficientRate) }}</div>
      </div>
      <ul class="checks" data-test="agentic-shadow-checks">
        <li v-for="c in data.checks" :key="c.key" :class="c.ok ? 'ok' : 'no'">
          {{ c.ok ? '✓' : '✗' }} {{ $t(`agentic.shadow.check.${c.key}`) }}：{{ checkValue(c) }}
        </li>
      </ul>

      <div v-if="pair" class="judge" data-test="agentic-shadow-judge">
        <div class="judge-head">
          <strong>{{ pair.question }}</strong>
          <span class="text-3 small">{{ fmtDateTime(pair.at) }} · {{ index + 1 }} / {{ data.pairs.length }}</span>
        </div>
        <div class="ab">
          <div v-for="side in (['a', 'b'] as const)" :key="side" class="answer">
            <div class="label">{{ side.toUpperCase() }}</div>
            <div class="md">{{ pair[side].answer || '-' }}</div>
            <div v-if="pair[side].titles.length" class="text-3 small">{{ pair[side].titles.map((x) => `《${x}》`).join(' ') }}</div>
          </div>
        </div>
        <a-space v-if="has('agent:edit')">
          <a-button data-test="agentic-shadow-a" @click="pick('a')">{{ $t('agentic.shadow.aBetter') }}</a-button>
          <a-button data-test="agentic-shadow-b" @click="pick('b')">{{ $t('agentic.shadow.bBetter') }}</a-button>
          <a-button data-test="agentic-shadow-tie" @click="pick('tie')">{{ $t('agentic.shadow.tie') }}</a-button>
          <span v-if="pair.judge" class="text-3 small">{{ $t('agentic.shadow.judgedAlready') }}</span>
        </a-space>
        <div class="text-3 small">{{ $t('agentic.shadow.tally', data.summary.judged) }}</div>
      </div>
    </template>
  </div>
</template>

<style scoped lang="less">
.shadow-card {
  margin-top: var(--space-4);
}
.metrics {
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-6);
  margin: var(--space-2) 0;
}
.checks {
  padding-left: 0;
  list-style: none;
  .ok {
    color: var(--color-success);
  }
  .no {
    color: var(--color-error);
  }
}
.judge-head {
  display: flex;
  justify-content: space-between;
  gap: var(--space-3);
  margin-bottom: var(--space-2);
}
.ab {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: var(--space-3);
  margin-bottom: var(--space-3);
}
.answer {
  border: 1px solid var(--color-border-light);
  border-radius: 6px;
  padding: var(--space-3);
  white-space: pre-wrap;
}
.label {
  font-weight: 600;
  margin-bottom: var(--space-1);
}
.small {
  font-size: 12px;
}
</style>
