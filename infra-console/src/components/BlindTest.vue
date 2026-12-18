<script setup lang="ts">
/**
 * 人工盲测（docs/20 §7.5 / E3-5）：两次完整模式评测（改表达层前 / 后）的同题回答随机标成 A / B，
 * 评审员只看答案选更好的一个；新版胜率 ≥ 60% 才默认开启这次改动。
 */
import { computed, ref, watch } from 'vue'
import { evalApi } from '@/api/eval'
import type { BlindPairs, BlindPick } from '@/types/eval'
import { fmtPercent } from '@/utils/format'

const props = defineProps<{ old: string; newer: string }>()
const open = defineModel<boolean>('open', { default: false })
const data = ref<BlindPairs | null>(null)
const index = ref(0)
const loading = ref(false)

watch(open, async (v) => {
  if (!v) return
  loading.value = true
  try {
    data.value = await evalApi.blind(props.old, props.newer)
    const first = data.value.pairs.findIndex((p) => !p.mine)
    index.value = first < 0 ? 0 : first
  } finally {
    loading.value = false
  }
})
const pair = computed(() => data.value?.pairs[index.value] ?? null)

async function pick(choice: 'a' | 'b' | 'tie') {
  const p = pair.value
  if (!p || !data.value) return
  const value: BlindPick = choice === 'tie' ? 'tie' : choice === 'a' ? p.aIs : p.aIs === 'old' ? 'new' : 'old'
  data.value.result = await evalApi.blindVote(props.old, props.newer, p.caseId, value)
  p.mine = value
  const next = data.value.pairs.findIndex((x, i) => i > index.value && !x.mine)
  if (next >= 0) index.value = next
}
</script>

<template>
  <a-modal v-model:open="open" :title="$t('evalPage.blind.title')" :width="860" :footer="null" data-test="eval-blind">
    <a-spin :spinning="loading">
      <p class="text-3 small">{{ $t('evalPage.blind.desc') }}</p>
      <template v-if="data && pair">
        <div class="head">
          <strong>{{ pair.question }}</strong>
          <span class="text-3 small">{{ index + 1 }} / {{ data.pairs.length }}</span>
        </div>
        <div class="ab">
          <div v-for="side in (['a', 'b'] as const)" :key="side" class="answer" :class="{ chosen: pair.mine && (pair.mine === 'tie' ? false : (pair.aIs === pair.mine) === (side === 'a')) }">
            <div class="label">{{ side.toUpperCase() }}</div>
            <div>{{ pair[side] }}</div>
          </div>
        </div>
        <a-space>
          <a-button data-test="eval-blind-a" @click="pick('a')">{{ $t('evalPage.blind.a') }}</a-button>
          <a-button data-test="eval-blind-b" @click="pick('b')">{{ $t('evalPage.blind.b') }}</a-button>
          <a-button data-test="eval-blind-tie" @click="pick('tie')">{{ $t('evalPage.blind.tie') }}</a-button>
          <a-button type="link" :disabled="index === 0" @click="index--">{{ $t('evalPage.blind.prev') }}</a-button>
          <a-button type="link" :disabled="index >= data.pairs.length - 1" @click="index++">{{ $t('evalPage.blind.next') }}</a-button>
        </a-space>
        <div class="result" data-test="eval-blind-result">
          {{ $t('evalPage.blind.result', { total: data.result.total, raters: data.result.raters, rate: data.result.newWinRate == null ? '-' : fmtPercent(data.result.newWinRate), target: fmtPercent(data.target, 0) }) }}
          <a-tag v-if="data.result.total" :color="data.result.passed ? 'success' : 'warning'">{{ $t(data.result.passed ? 'evalPage.blind.passed' : 'evalPage.blind.notPassed') }}</a-tag>
        </div>
      </template>
      <a-empty v-else-if="!loading" />
    </a-spin>
  </a-modal>
</template>

<style scoped lang="less">
.head {
  display: flex;
  justify-content: space-between;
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
  &.chosen {
    border-color: var(--color-success);
  }
}
.label {
  font-weight: 600;
  margin-bottom: var(--space-1);
}
.result {
  margin-top: var(--space-3);
}
.small {
  font-size: 12px;
}
</style>
