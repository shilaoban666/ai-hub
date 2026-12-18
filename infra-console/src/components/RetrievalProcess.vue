<script setup lang="ts">
/** 一次回答的「检索过程」（docs/20 §14.9）：问题理解与改写 → 每轮召回 → 候选与分数（是否过闸门、是否被引用、没被引用的原因）→ 最终引用。 */
import type { RetrievalProcess } from '@/types/models'

defineProps<{ data: RetrievalProcess }>()
const score = (v: number | null | undefined, digits = 3) => (v == null ? '—' : Number(v).toFixed(digits))
</script>

<template>
  <div class="rp" data-test="retrieval-process">
    <div class="rp-q"><span class="text-3">{{ $t('retrieval.question') }}：</span>{{ data.question }}</div>
    <a-alert v-if="!data.available" type="info" show-icon :message="$t(data.kbCalled ? 'retrieval.noSnapshot' : 'retrieval.noKb')" />
    <template v-else>
      <a-descriptions size="small" :column="2" class="rp-desc">
        <a-descriptions-item :label="$t('retrieval.mode')">{{ data.mode === 'agentic' ? 'Agentic' : $t('retrieval.defaultMode') }}</a-descriptions-item>
        <a-descriptions-item :label="$t('retrieval.result')">
          <a-tag :color="data.hit ? 'success' : 'warning'">{{ data.hit ? $t('retrieval.hit') : $t('retrieval.miss') }}</a-tag>
          <span v-if="data.retrieveMs" class="text-3">{{ data.retrieveMs }} ms</span>
        </a-descriptions-item>
        <a-descriptions-item v-if="data.perception?.intent" :label="$t('retrieval.perception')" :span="2">
          {{ data.perception.intent }} · {{ data.perception.source }}{{ data.perception.rule ? ` · ${data.perception.rule}` : '' }}
          <template v-if="data.perception.confidence != null"> · {{ data.perception.confidence }}</template>
        </a-descriptions-item>
      </a-descriptions>

      <h5>{{ $t('retrieval.queries') }}</h5>
      <div v-if="data.rounds?.length">
        <div v-for="r in data.rounds" :key="r.round" class="rp-round">
          <a-tag color="processing">{{ $t('retrieval.round', { n: r.round }) }}</a-tag>
          <span v-for="q in r.queries" :key="q.kind + q.text" class="rp-query"><span class="text-3">{{ q.kind }}</span> {{ q.text }}</span>
          <span class="text-3">· {{ $t('retrieval.recalled', { n: r.recalled }) }} · {{ r.rerank }}</span>
        </div>
      </div>
      <div v-else class="rp-round"><span v-for="q in data.queries" :key="q" class="rp-query">{{ q }}</span></div>

      <h5>{{ $t('retrieval.candidates') }}</h5>
      <table class="rp-table">
        <tr>
          <th>{{ $t('retrieval.doc') }}</th><th>{{ $t('retrieval.score') }}</th><th>{{ $t('retrieval.vector') }}</th>
          <th>{{ $t('retrieval.bm25') }}</th><th>{{ $t('retrieval.status') }}</th>
        </tr>
        <tr v-for="(c, i) in data.candidates" :key="i" :class="{ cited: c.cited }">
          <td>{{ c.title }}</td>
          <td class="mono">{{ score(c.score, 4) }}</td>
          <td class="mono">{{ score(c.vector) }}</td>
          <td class="mono">{{ score(c.bm25, 2) }}</td>
          <td>
            <a-tag v-if="c.cited" color="success">{{ $t('retrieval.cited') }}</a-tag>
            <span v-else class="text-3 small">{{ c.reason }}</span>
          </td>
        </tr>
      </table>
    </template>
    <h5>{{ $t('retrieval.citations') }}</h5>
    <div v-if="data.citations.length">
      <div v-for="c in data.citations" :key="c.index">[{{ c.index }}] {{ c.title }} <span class="text-3 mono">{{ score(c.score, 4) }}</span></div>
    </div>
    <div v-else class="text-3">{{ $t('retrieval.noCitation') }}</div>
  </div>
</template>

<style scoped lang="less">
.rp-q {
  margin-bottom: var(--space-3);
}
.rp-desc {
  margin-bottom: var(--space-2);
}
h5 {
  margin: var(--space-4) 0 var(--space-2);
}
.rp-round {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--space-2);
  margin-bottom: var(--space-2);
}
.rp-query {
  padding: 0 6px;
  border-radius: 4px;
  background: var(--color-bg-sunken);
}
.rp-table {
  width: 100%;
  font-size: 13px;
  th,
  td {
    padding: 4px 6px;
    border-bottom: 1px solid var(--color-border-light);
    text-align: left;
  }
  tr.cited td:first-child {
    font-weight: 600;
  }
}
.small {
  font-size: 12px;
}
</style>
