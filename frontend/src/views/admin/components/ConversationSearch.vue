<template>
  <el-dialog v-model="visible" class="conversation-search" width="min(620px, calc(100vw - 24px))"
    :show-close="false" append-to-body aria-label="搜索对话" @open="open" @opened="inputRef?.focus()">
    <template #header>
      <el-input ref="inputRef" v-model="keyword" :prefix-icon="Search" size="large" maxlength="100" clearable
        placeholder="输入标题里的词" aria-label="搜索对话" aria-controls="conversation-results"
        @input="scheduleSearch" @keydown="handleKeydown" />
    </template>
    <div id="conversation-results" ref="listRef" class="search-results" role="listbox" aria-label="搜索结果" :aria-busy="loading">
      <template v-if="results.length">
        <section v-for="group in groups" :key="group.key">
          <h3>{{ group.label }}</h3>
          <button v-for="session in group.items" :key="session.id" type="button" role="option" class="search-result"
            :class="{ active: session.id === activeId }" :aria-selected="session.id === activeId"
            @mousemove="activeId = session.id" @click="choose(session)">
            <el-icon><ChatDotRound /></el-icon>
            <span class="search-result__title">{{ session.title || '新对话' }}</span>
            <time>{{ formatWhen(session) }}</time>
          </button>
        </section>
        <p v-if="total > results.length" class="search-more">还有 {{ total - results.length }} 条，输入更多字可以缩小范围</p>
      </template>
      <p v-else-if="failed" class="search-state">没能加载对话。<button type="button" @click="search">重试</button></p>
      <p v-else-if="loading" class="search-state" role="status">正在搜索…</p>
      <p v-else class="search-state">{{ keyword.trim() ? `没有标题包含“${keyword.trim()}”的对话` : '还没有对话，发出第一条消息后会出现在这里' }}</p>
    </div>
  </el-dialog>
</template>

<script setup>
import { computed, nextTick, onBeforeUnmount, ref } from 'vue'
import { ChatDotRound, Search } from '@element-plus/icons-vue'
import api from '@/api/request'
import { getBeijingDateTimeParts } from '@/utils/date-time'
import { groupSessionsByDay } from '@/utils/session-groups'

const props = defineProps({ agentId: { type: Number, default: null } })
const emit = defineEmits(['select'])
const visible = defineModel({ type: Boolean, default: false })

const inputRef = ref(null)
const listRef = ref(null)
const keyword = ref('')
const results = ref([])
const total = ref(0)
const loading = ref(false)
const failed = ref(false)
const activeId = ref(null)
const groups = computed(() => groupSessionsByDay(results.value))
let timer
let requestId = 0

const search = async () => {
  window.clearTimeout(timer)
  const current = ++requestId
  loading.value = true
  failed.value = false
  try {
    const response = await api.get(`/agents/${props.agentId}/sessions`, {
      params: { limit: 30, q: keyword.value.trim() || undefined },
    })
    if (current !== requestId) return
    results.value = response.items || []
    total.value = response.total || 0
    activeId.value = results.value[0]?.id ?? null
  } catch {
    if (current !== requestId) return
    results.value = []
    failed.value = true
  } finally {
    if (current === requestId) loading.value = false
  }
}
const scheduleSearch = () => {
  window.clearTimeout(timer)
  timer = window.setTimeout(search, 200)
}
const open = () => {
  keyword.value = ''
  results.value = []
  search()
}
const choose = session => {
  visible.value = false
  emit('select', session)
}
const handleKeydown = event => {
  if (event.isComposing) return
  const index = results.value.findIndex(item => item.id === activeId.value)
  if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
    event.preventDefault()
    if (!results.value.length) return
    const step = event.key === 'ArrowDown' ? 1 : -1
    activeId.value = results.value[(index + step + results.value.length) % results.value.length].id
    nextTick(() => listRef.value?.querySelector('.active')?.scrollIntoView({ block: 'nearest' }))
  } else if (event.key === 'Enter' && index >= 0) {
    event.preventDefault()
    choose(results.value[index])
  }
}
const formatWhen = session => {
  const date = getBeijingDateTimeParts(session.last_message_at || session.created_at)
  if (!date) return ''
  const today = getBeijingDateTimeParts(new Date())
  if (date.year !== today.year) return `${date.year}-${date.month}-${date.day}`
  if (date.month === today.month && date.day === today.day) return `${date.hour}:${date.minute}`
  return `${Number(date.month)}月${Number(date.day)}日`
}
onBeforeUnmount(() => window.clearTimeout(timer))
</script>

<style>
.el-dialog.conversation-search { padding: 0; border-radius: 14px; overflow: hidden; }
.conversation-search .el-dialog__header { padding: 8px 10px; border-bottom: 1px solid #eceef1; }
.conversation-search .el-dialog__header .el-input__wrapper { box-shadow: none; }
.conversation-search .el-dialog__body { padding: 0; }
</style>
<style scoped>
.search-results { height: min(420px, 60dvh); overflow-y: auto; padding: 6px 8px 10px; box-sizing: border-box; }
.search-results h3 { margin: 0; padding: 10px 10px 4px; color: #8b9098; font-size: 12px; font-weight: 500; }
.search-result { display: flex; align-items: center; gap: 10px; width: 100%; min-height: 40px; padding: 0 10px; border: 0; border-radius: 8px; color: #202329; background: transparent; font: inherit; font-size: 14px; text-align: left; cursor: pointer; }
.search-result.active { background: #f1f2f4; }
.search-result .el-icon { flex-shrink: 0; color: #8b9098; font-size: 16px; }
.search-result__title { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.search-result time { flex-shrink: 0; color: #8b9098; font-size: 12px; }
.search-state { margin: 0; padding: 72px 20px; color: #6b7079; font-size: 14px; text-align: center; }
.search-state button { padding: 0; border: 0; color: #409eff; background: none; font: inherit; cursor: pointer; }
.search-more { margin: 8px 0 0; color: #8b9098; font-size: 12px; text-align: center; }
</style>
