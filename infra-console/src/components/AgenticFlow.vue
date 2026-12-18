<script setup lang="ts">
/**
 * Agentic 流程图（docs/20 §5.3）：缓存 → 感知 → 计划 → 执行 → 验证 → 定稿。
 * 关掉的能力置灰并标「已关闭」；传入试运行的轨迹时高亮实际走过的步骤并显示耗时；点阶段滚动到左侧对应配置组。
 */
import { computed } from 'vue'
import type { AgenticConfig, TraceNode } from '@/types/models'
import type { AgenticGroup } from '@/views/agents/agenticFields'

const props = defineProps<{ cfg: AgenticConfig; trace?: TraceNode[] }>()
const emit = defineEmits<{ select: [group: AgenticGroup] }>()

interface Step {
  key: string
  off?: boolean
  /** 轨迹节点名前缀（命中即视为走过）；hit 为额外判断 */
  nodes?: string[]
  hit?: (n: TraceNode) => boolean
}

const stages = computed<{ key: string; group: AgenticGroup; steps: Step[] }[]>(() => {
  const c = props.cfg
  return [
    { key: 'cache', group: 'resource', steps: [{ key: 'cache', off: !c.answerCache, nodes: ['cache'], hit: (n) => n.summary === '命中' }] },
    {
      key: 'perceive', group: 'perceive',
      steps: [
        { key: 'rules', nodes: ['perceive'] },
        { key: 'llm', hit: (n) => n.node === 'perceive' && /llm|fallback/.test(n.summary) },
        { key: 'speculative', off: !c.speculativeRetrieval },
      ],
    },
    {
      key: 'plan', group: 'plan',
      steps: [
        { key: 'route', nodes: ['plan', 'guard'] },
        { key: 'clarify', off: !c.clarifyEnabled, nodes: ['clarify'] },
      ],
    },
    {
      key: 'execute', group: 'execute',
      steps: [
        { key: 'retrieve', nodes: ['rag.execute', 'directory', 'mixed'] },
        { key: 'rerank', off: c.rerankL2 === 'off', hit: (n) => n.node.startsWith('rag.execute') && /L2/.test(n.summary) },
        { key: 'judge', off: !c.llmJudge, hit: (n) => n.node.startsWith('rag.verify') && n.summary.includes('模型') },
        { key: 'hyde', off: !c.hyde || c.maxRounds < 2, hit: (n) => n.node.startsWith('rag.plan') && n.summary.includes('hyde') },
        { key: 'generate', nodes: ['synthesize', 'direct'] },
        { key: 'race', off: !c.race },
      ],
    },
    {
      key: 'verify', group: 'verify',
      steps: [
        { key: 'rules', off: c.answerVerify === 'off', nodes: ['verify_answer', 'verify_direct'] },
        { key: 'llmCheck', off: c.answerVerify === 'off' || c.answerJudge === 'off', hit: (n) => n.node === 'verify_answer' && n.summary.includes('V6') },
        { key: 'revise', nodes: ['revise'] },
        { key: 'fallback', nodes: ['fallback'] },
      ],
    },
    { key: 'finalize', group: 'resource', steps: [{ key: 'finalize', nodes: ['finalize'] }] },
  ]
})

/** 每个步骤在轨迹里的命中情况：耗时合计（毫秒），未走过为 null */
function visit(step: Step): number | null {
  const hits = (props.trace ?? []).filter((n) => (step.nodes ?? []).some((p) => n.node.startsWith(p)) || step.hit?.(n))
  return hits.length ? hits.reduce((sum, n) => sum + (n.ms || 0), 0) : null
}
const traced = computed(() => !!props.trace?.length)
</script>

<template>
  <div class="flow" data-test="agentic-flow">
    <template v-for="(stage, i) in stages" :key="stage.key">
      <div v-if="i" class="arrow" aria-hidden="true">↓</div>
      <button type="button" class="stage" :class="{ dim: traced && stage.steps.every((s) => visit(s) === null) }" :data-test="`flow-${stage.key}`" @click="emit('select', stage.group)">
        <span class="stage-name">{{ $t(`agentic.flow.stage.${stage.key}`) }}</span>
        <span class="steps">
          <span v-for="step in stage.steps" :key="step.key" class="step" :class="{ off: step.off, hit: traced && visit(step) !== null }" :data-test="`flow-${stage.key}-${step.key}`">
            {{ $t(`agentic.flow.step.${stage.key}.${step.key}`) }}
            <small v-if="step.off">{{ $t('agentic.flow.off') }}</small>
            <small v-else-if="traced && visit(step) !== null" class="mono">{{ visit(step) }} ms</small>
          </span>
        </span>
      </button>
    </template>
    <p class="explain text-3">{{ $t('agentic.flow.explain') }}</p>
  </div>
</template>

<style scoped lang="less">
.flow {
  display: flex;
  flex-direction: column;
  align-items: stretch;
}
.arrow {
  text-align: center;
  color: var(--color-text-3);
  line-height: 18px;
}
.stage {
  display: flex;
  gap: var(--space-3);
  align-items: flex-start;
  width: 100%;
  padding: var(--space-2) var(--space-3);
  border: 1px solid var(--color-border);
  border-radius: var(--radius-md);
  background: var(--color-bg-card);
  color: var(--color-text-1);
  text-align: left;
  cursor: pointer;
  transition: border-color 0.2s, opacity 0.2s;
  &:hover {
    border-color: var(--color-primary);
  }
  &.dim {
    opacity: 0.55;
  }
}
.stage-name {
  flex: 0 0 64px;
  font-weight: 600;
  line-height: 24px;
}
.steps {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}
.step {
  padding: 1px 8px;
  border-radius: 10px;
  background: var(--color-primary-bg);
  color: var(--color-primary);
  font-size: 12px;
  line-height: 20px;
  small {
    margin-left: 4px;
    font-size: 11px;
  }
  &.off {
    background: var(--color-bg-sunken);
    color: var(--color-text-3);
    text-decoration: line-through;
    small {
      text-decoration: none;
      display: inline-block;
    }
  }
  &.hit {
    background: var(--color-success-bg);
    color: var(--color-success);
    font-weight: 600;
  }
}
.explain {
  margin: var(--space-3) 0 0;
  font-size: 12px;
  line-height: 1.7;
}
</style>
