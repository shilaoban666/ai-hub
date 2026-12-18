<script setup lang="ts">
import { computed } from 'vue'
import type { HotWord } from '@/types/models'
import { chartPalette } from '@/composables/useTheme'
import { useAppStore } from '@/stores/app'

const props = defineProps<{ words: HotWord[] }>()
const emit = defineEmits<{ select: [word: string] }>()
const app = useAppStore()
const items = computed(() => {
  const max = Math.max(1, ...props.words.map((w) => w.weight))
  const colors = chartPalette(app.isDark)
  // 按权重交错排列，让大词分散
  const sorted = [...props.words].sort((a, b) => b.weight - a.weight)
  const out: typeof sorted = []
  sorted.forEach((w, i) => (i % 2 ? out.push(w) : out.unshift(w)))
  return out.map((w, i) => ({
    ...w,
    size: 12 + Math.round((w.weight / max) * 16),
    color: colors[i % colors.length],
    opacity: 0.55 + (w.weight / max) * 0.45,
  }))
})
</script>

<template>
  <div class="cloud" data-test="tag-cloud">
    <a-empty v-if="!words.length" />
    <a-tooltip v-for="w in items" :key="w.word" :title="`${w.word}：${w.weight}`">
      <span class="word" :style="{ fontSize: `${w.size}px`, color: w.color, opacity: w.opacity }" @click="emit('select', w.word)">{{ w.word }}</span>
    </a-tooltip>
  </div>
</template>

<style scoped>
.cloud {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: center;
  gap: 6px 14px;
  min-height: 220px;
  padding: var(--space-2);
}
.word {
  cursor: pointer;
  line-height: 1.4;
  transition: transform var(--dur-fast) ease-out;
  font-weight: 500;
}
.word:hover {
  transform: scale(1.08);
}
</style>
