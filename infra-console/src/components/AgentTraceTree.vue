<script setup lang="ts">
/** 推理轨迹：感知 → 计划 → 执行（RAG 子图逐轮展开）→ 验证，每个节点带状态、摘要与耗时瀑布条。 */
import { computed } from 'vue'
import type { AgentTrace } from '@/types/models'
import { traceTree, type TraceItem } from '@/utils/trace'

const props = defineProps<{ trace: AgentTrace }>()
const items = computed(() => traceTree(props.trace.nodes || []))
const perception = computed(() => (props.trace.rag || {}).perception || {})
const rounds = computed<any[]>(() => (props.trace.rag || {}).rounds || [])
const COLOR: Record<TraceItem['health'], string> = { healthy: 'green', degraded: 'orange', progressing: 'blue', missing: 'red' }
</script>

<template>
  <div class="att" data-test="agent-trace-tree">
    <div class="att-head">
      <a-tag color="processing">{{ $t(`trace.route.${trace.route || 'rag'}`) }}</a-tag>
      <a-tag v-if="trace.verdict" :color="['pass', 'revised', 'cached'].includes(trace.verdict) ? 'success' : 'warning'">
        {{ $t(`trace.verdict.${trace.verdict}`) }}
      </a-tag>
      <a-tag v-if="trace.cached" color="purple">{{ $t('trace.cached') }}</a-tag>
      <span class="text-3">{{ $t('trace.total') }} {{ trace.latencyMs }} ms</span>
      <span v-if="trace.ttftMs" class="text-3">· {{ $t('trace.ttft') }} {{ trace.ttftMs }} ms</span>
      <span class="text-3">· {{ $t('trace.llmCalls') }} {{ trace.llmCalls }}</span>
      <span class="text-3">· {{ $t('trace.tokens') }} {{ trace.tokens }}</span>
      <span v-if="trace.kbRelease" class="text-3">· {{ $t('trace.release') }} #{{ trace.kbRelease }}</span>
    </div>
    <div v-if="trace.question" class="att-q"><span class="text-3">{{ $t('trace.question') }}：</span>{{ trace.question }}</div>
    <div v-if="perception.intent" class="att-p text-3">
      {{ $t('trace.perception') }}：{{ perception.intent }} · {{ perception.source }}{{ perception.rule ? ` · ${perception.rule}` : '' }}
      <template v-if="perception.confidence != null"> · {{ perception.confidence }}</template>
      <template v-if="perception.lexicon?.length"> · {{ perception.lexicon.join('、') }}</template>
    </div>
    <a-timeline class="att-tl">
      <a-timeline-item v-for="it in items" :key="it.key" :color="COLOR[it.health]">
        <div class="att-node" data-test="agent-trace">
          <span class="att-name">{{ $t(`trace.node.${it.type}`) }}<template v-if="it.round"> #{{ it.round }}</template></span>
          <span class="att-sum">{{ it.node.summary }}</span>
          <span class="att-ms mono">{{ it.node.ms }} ms</span>
        </div>
        <div class="att-bar"><i :style="{ left: `${it.offset}%`, width: `${it.width}%` }" :class="it.health" /></div>
        <div v-if="it.children.length" class="att-children">
          <div v-for="c in it.children" :key="c.key" class="att-node child" data-test="agent-trace">
            <a-badge :color="COLOR[c.health]" />
            <span class="att-name">{{ $t(`trace.node.${c.type}`) }}<template v-if="c.round"> #{{ c.round }}</template></span>
            <span class="att-sum">{{ c.node.summary }}</span>
            <span class="att-ms mono">{{ c.node.ms }} ms</span>
          </div>
        </div>
      </a-timeline-item>
    </a-timeline>
    <div v-if="rounds.length" class="att-rounds">
      <div v-for="r in rounds" :key="r.round" class="att-round">
        <div class="text-3">#{{ r.round }} · {{ $t('trace.queries') }}</div>
        <a-tag v-for="q in r.queries" :key="q.kind + q.text" class="att-q-tag">{{ q.kind }} · {{ q.text }}</a-tag>
      </div>
    </div>
  </div>
</template>

<style scoped lang="less">
.att-head {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  align-items: center;
  margin-bottom: var(--space-2);
}
.att-q,
.att-p {
  margin-bottom: var(--space-2);
}
.att-tl {
  margin-top: var(--space-3);
}
.att-node {
  display: flex;
  gap: var(--space-2);
  align-items: baseline;
  &.child {
    margin: 4px 0 0 var(--space-4);
    font-size: 12px;
  }
}
.att-name {
  font-weight: 600;
  white-space: nowrap;
}
.att-sum {
  flex: 1;
  color: var(--color-text-2);
  word-break: break-all;
}
.att-ms {
  color: var(--color-text-3);
  white-space: nowrap;
}
.att-bar {
  position: relative;
  height: 4px;
  margin-top: 4px;
  background: var(--color-bg-sunken);
  border-radius: 2px;
  i {
    position: absolute;
    top: 0;
    height: 4px;
    border-radius: 2px;
    background: var(--color-success);
    &.degraded {
      background: var(--color-warning);
    }
    &.progressing {
      background: var(--color-primary);
    }
    &.missing {
      background: var(--color-error);
    }
  }
}
.att-rounds {
  display: flex;
  flex-direction: column;
  gap: var(--space-2);
}
.att-q-tag {
  margin-top: 4px;
}
</style>
