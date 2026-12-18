<script setup lang="ts">
import { computed, onActivated, onMounted, reactive, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { notification } from 'ant-design-vue'
import { DownloadOutlined, EyeOutlined, LikeOutlined, DislikeOutlined } from '@ant-design/icons-vue'
import { useI18n } from 'vue-i18n'
import type { Dayjs } from 'dayjs'
import PageContainer from '@/components/PageContainer.vue'
import SearchForm from '@/components/SearchForm.vue'
import DeptTreeSelect from '@/components/DeptTreeSelect.vue'
import UserSelect from '@/components/UserSelect.vue'
import UserAvatar from '@/components/UserAvatar.vue'
import SessionDrawer from './SessionDrawer.vue'
import { chatApi } from '@/api/chat'
import type { ChatQuery, ChatSession, ChatSource, ChatStats, Rating } from '@/types/models'
import { useTable } from '@/composables/useTable'
import { defaultRange, fromQueryRange, rangePresets, toIsoRange } from '@/composables/useRangeQuery'
import { downloadText, fmtCompact, fmtDateTime, fmtNumber, fmtPercent, highlight, toCsv } from '@/utils/format'
import { useUserStore } from '@/stores/user'

defineOptions({ name: 'ChatRecords' })
const { t } = useI18n()
const route = useRoute()
const router = useRouter()
const user = useUserStore()

interface Filters {
  range: [Dayjs, Dayjs]
  deptIds: string[]
  userIds: string[]
  keyword: string
  hit: 'hit' | 'miss' | undefined
  ratings: Rating[]
  sources: ChatSource[]
}
const arr = (v: unknown) => (v == null || v === '' ? [] : String(v).split(',').filter(Boolean))
function fromUrl(): Filters {
  const q = route.query
  return {
    range: fromQueryRange(q.start, q.end) ?? defaultRange(7),
    deptIds: arr(q.deptIds),
    userIds: arr(q.userIds),
    keyword: typeof q.keyword === 'string' ? q.keyword : '',
    hit: q.hit === 'hit' || q.hit === 'miss' ? q.hit : undefined,
    ratings: arr(q.ratings) as Rating[],
    sources: arr(q.sources) as ChatSource[],
  }
}
const filters = reactive<Filters>(fromUrl())
const applied = ref<Filters>({ ...fromUrl() })

function toQuery(f: Filters): ChatQuery {
  return {
    ...toIsoRange(f.range),
    deptIds: f.deptIds.length ? f.deptIds : undefined,
    userIds: f.userIds.length ? f.userIds : undefined,
    keyword: f.keyword.trim() || undefined,
    hit: f.hit,
    ratings: f.ratings.length ? f.ratings : undefined,
    sources: f.sources.length ? f.sources : undefined,
  }
}
const table = useTable<ChatSession, ChatQuery>((q) => chatApi.sessions(q), () => toQuery(applied.value))

// 顶部统计（含知识库命中率），随筛选条件刷新
const stats = ref<ChatStats | null>(null)
const statsLoading = ref(false)
async function loadStats() {
  statsLoading.value = true
  try {
    stats.value = await chatApi.stats(toQuery(applied.value))
  } catch {
    stats.value = null
  } finally {
    statsLoading.value = false
  }
}

/** 筛选条件写入 URL，刷新/分享可还原 */
function syncUrl() {
  const q = toQuery(applied.value)
  const query: Record<string, string> = {}
  if (applied.value.range) {
    query.start = applied.value.range[0].format('YYYY-MM-DD')
    query.end = applied.value.range[1].format('YYYY-MM-DD')
  }
  if (q.deptIds) query.deptIds = q.deptIds.join(',')
  if (q.userIds) query.userIds = q.userIds.join(',')
  if (q.keyword) query.keyword = q.keyword
  if (q.hit) query.hit = q.hit
  if (q.ratings) query.ratings = q.ratings.join(',')
  if (q.sources) query.sources = q.sources.join(',')
  if (route.query.session) query.session = String(route.query.session)
  router.replace({ query })
}
function search() {
  applied.value = { ...filters, deptIds: [...filters.deptIds], userIds: [...filters.userIds], ratings: [...filters.ratings], sources: [...filters.sources] }
  syncUrl()
  table.search()
  loadStats()
}
function reset() {
  Object.assign(filters, { range: defaultRange(7), deptIds: [], userIds: [], keyword: '', hit: undefined, ratings: [], sources: [] })
  search()
}
onMounted(() => {
  table.load()
  loadStats()
})
// KeepAlive 返回时若 URL 被外部修改（如从分析页跳转），重新应用
let lastQuery = JSON.stringify(route.query)
onActivated(() => {
  const now = JSON.stringify(route.query)
  if (now !== lastQuery) {
    Object.assign(filters, fromUrl())
    applied.value = fromUrl()
    table.search()
    loadStats()
  }
})
watch(
  () => route.query,
  (q) => {
    if (route.name === 'chat-records') lastQuery = JSON.stringify(q)
  },
)

// 会话详情：URL 参数 session
const sessionId = computed(() => (route.name === 'chat-records' && typeof route.query.session === 'string' ? route.query.session : null))
function openSession(id: string) {
  router.replace({ query: { ...route.query, session: id } })
}
function closeSession() {
  const { session: _s, ...rest } = route.query
  void _s
  router.replace({ query: rest })
}

const columns = computed(() => [
  { title: t('chat.col.user'), key: 'user', width: 170, fixed: 'left' as const },
  { title: t('chat.col.dept'), dataIndex: 'deptName', key: 'deptName', width: 120 },
  { title: t('chat.col.question'), key: 'question', ellipsis: true },
  { title: t('chat.col.messages'), dataIndex: 'messageCount', key: 'messageCount', width: 90, align: 'right' as const, sorter: true },
  { title: t('chat.col.hits'), dataIndex: 'hitCount', key: 'hitCount', width: 100, align: 'right' as const },
  { title: t('chat.col.rating'), key: 'rating', width: 80, align: 'center' as const },
  { title: t('chat.col.source'), key: 'source', width: 80 },
  { title: t('chat.col.startedAt'), key: 'startedAt', width: 170, sorter: true, defaultSortOrder: 'descend' as const },
  { title: t('common.actions'), key: 'actions', width: 80, fixed: 'right' as const },
])

// 导出（异步任务，完成后通知下载）
const exporting = ref(false)
async function exportCsv() {
  exporting.value = true
  const key = `export-${Date.now()}`
  notification.info({ key, message: t('chat.export.started'), description: t('chat.export.startedDesc'), duration: 0 })
  try {
    const { rows } = await chatApi.exportRows(toQuery(applied.value))
    const csv = toCsv(
      rows.map((r) => ({ ...r, startedAt: fmtDateTime(r.startedAt), rating: t(`chat.rating.${r.rating}`), source: t(`chat.source.${r.source}`) })) as any,
      [
        { key: 'id', title: t('chat.detail.sessionId') },
        { key: 'userName', title: t('chat.col.user') },
        { key: 'deptName', title: t('chat.col.dept') },
        { key: 'firstQuestion', title: t('chat.col.question') },
        { key: 'messageCount', title: t('chat.col.messages') },
        { key: 'hitCount', title: t('chat.col.hits') },
        { key: 'rating', title: t('chat.col.rating') },
        { key: 'source', title: t('chat.col.source') },
        { key: 'startedAt', title: t('chat.col.startedAt') },
      ],
    )
    const name = `chat-records-${Date.now()}.csv`
    notification.success({
      key,
      message: t('chat.export.done', { n: rows.length }),
      description: t('chat.export.clickDownload'),
      duration: 0,
      onClick: () => {
        downloadText(name, csv)
        notification.close(key)
      },
      style: { cursor: 'pointer' },
    })
  } catch {
    notification.error({ key, message: t('chat.export.failed') })
  } finally {
    exporting.value = false
  }
}
const presets = computed(() => rangePresets())
const watermark = computed(() => (user.user ? [`${user.user.name} ${user.user.account}`, t('chat.watermark')] : ''))
</script>

<template>
  <a-watermark :content="watermark" :font="{ color: 'rgba(128,128,128,0.08)', fontSize: 14 }" :gap="[160, 160]">
    <PageContainer :title="$t('menu.chat')" :description="$t('chat.desc')">
      <template #extra>
        <a-button :loading="exporting" data-test="export-btn" @click="exportCsv"><DownloadOutlined /> {{ $t('common.export') }}</a-button>
      </template>
      <a-alert type="warning" show-icon :message="$t('chat.auditTip')" class="audit-tip" banner />
      <SearchForm :loading="table.loading.value" advanced @search="search" @reset="reset">
        <a-form-item :label="$t('chat.filter.date')">
          <a-range-picker v-model:value="filters.range" :presets="presets" :allow-clear="false" style="width: 100%" data-test="filter-date" />
        </a-form-item>
        <a-form-item :label="$t('chat.filter.dept')">
          <DeptTreeSelect v-model="filters.deptIds" />
        </a-form-item>
        <a-form-item :label="$t('chat.filter.user')">
          <UserSelect v-model="filters.userIds" />
        </a-form-item>
        <a-form-item :label="$t('chat.filter.keyword')">
          <a-input-search v-model:value="filters.keyword" :placeholder="$t('chat.filter.keywordPh')" allow-clear data-test="filter-keyword" @search="search" />
        </a-form-item>
        <template #advanced>
          <a-form-item :label="$t('chat.filter.hit')">
            <a-select v-model:value="filters.hit" allow-clear :placeholder="$t('common.all')" data-test="filter-hit">
              <a-select-option value="hit">{{ $t('chat.filter.hitYes') }}</a-select-option>
              <a-select-option value="miss">{{ $t('chat.filter.hitNo') }}</a-select-option>
            </a-select>
          </a-form-item>
          <a-form-item :label="$t('chat.filter.rating')">
            <a-select v-model:value="filters.ratings" mode="multiple" allow-clear :placeholder="$t('common.all')" data-test="filter-rating">
              <a-select-option value="up">{{ $t('chat.rating.up') }}</a-select-option>
              <a-select-option value="down">{{ $t('chat.rating.down') }}</a-select-option>
              <a-select-option value="none">{{ $t('chat.rating.none') }}</a-select-option>
            </a-select>
          </a-form-item>
          <a-form-item :label="$t('chat.filter.source')">
            <a-checkbox-group v-model:value="filters.sources">
              <a-checkbox value="single">{{ $t('chat.source.single') }}</a-checkbox>
              <a-checkbox value="group">{{ $t('chat.source.group') }}</a-checkbox>
            </a-checkbox-group>
          </a-form-item>
        </template>
      </SearchForm>

      <div class="card stats-bar" data-test="chat-stats">
        <a-spin :spinning="statsLoading">
          <div class="stats-items">
            <div class="stat">
              <span class="text-3">{{ $t('chat.stats.sessions') }}</span>
              <strong>{{ fmtNumber(stats?.sessions ?? 0) }}</strong>
            </div>
            <div class="stat">
              <span class="text-3">{{ $t('chat.stats.questions') }}</span>
              <strong>{{ fmtNumber(stats?.questions ?? 0) }}</strong>
            </div>
            <div class="stat">
              <span class="text-3">{{ $t('chat.stats.kbQuestions') }}</span>
              <strong>{{ fmtNumber(stats?.kbQuestions ?? 0) }}</strong>
            </div>
            <div class="stat highlight" data-test="chat-hit-rate">
              <a-tooltip :title="$t('chat.stats.hitRateHint')">
                <span class="text-3">{{ $t('chat.stats.hitRate') }}</span>
              </a-tooltip>
              <strong>{{ stats?.kbQuestions ? fmtPercent(stats.hitRate) : '-' }}</strong>
              <span class="text-3 small">{{ $t('chat.stats.hits', { h: stats?.hits ?? 0, n: stats?.kbQuestions ?? 0 }) }}</span>
            </div>
            <div class="stat">
              <span class="text-3">{{ $t('chat.stats.satisfaction') }}</span>
              <strong>{{ stats && stats.up + stats.down ? fmtPercent(stats.satisfaction) : '-' }}</strong>
              <span class="text-3 small">{{ $t('chat.stats.votes', { up: stats?.up ?? 0, down: stats?.down ?? 0 }) }}</span>
            </div>
            <div class="stat">
              <span class="text-3">{{ $t('chat.stats.tokens') }}</span>
              <strong>{{ fmtCompact(stats?.tokens ?? 0) }}</strong>
            </div>
          </div>
        </a-spin>
      </div>
      <div class="card table-card">
        <a-table
          :data-source="table.list.value"
          :columns="columns"
          :loading="table.loading.value"
          :pagination="table.pagination.value"
          row-key="id"
          :scroll="{ x: 1100 }"
          size="middle"
          data-test="chat-table"
          @change="table.onChange"
        >
          <template #emptyText>
            <a-empty :description="table.error.value ? $t('common.loadFailed') : $t('chat.empty')">
              <a-button v-if="table.error.value" type="primary" @click="table.load()">{{ $t('common.retry') }}</a-button>
            </a-empty>
          </template>
          <template #bodyCell="{ column, record }">
            <template v-if="column.key === 'user'">
              <div class="flex">
                <UserAvatar :name="record.userName" :color="record.avatarColor" :size="24" />
                <span>{{ record.userName }}</span>
              </div>
            </template>
            <template v-else-if="column.key === 'question'">
              <span v-html="highlight(record.firstQuestion, applied.keyword)" />
            </template>
            <template v-else-if="column.key === 'hitCount'">
              <span v-if="record.kbCount === 0" class="text-3" :title="$t('chat.stats.noKb')">-</span>
              <a-tag v-else-if="record.hitCount === 0" color="warning">{{ $t('chat.detail.miss') }}</a-tag>
              <span v-else-if="record.kbCount != null">{{ record.hitCount }} / {{ record.kbCount }}</span>
              <span v-else>{{ record.hitCount }}</span>
            </template>
            <template v-else-if="column.key === 'rating'">
              <LikeOutlined v-if="record.rating === 'up'" class="up" />
              <DislikeOutlined v-else-if="record.rating === 'down'" class="down" />
              <span v-else class="text-3">-</span>
            </template>
            <template v-else-if="column.key === 'source'">{{ $t(`chat.source.${record.source}`) }}</template>
            <template v-else-if="column.key === 'startedAt'">{{ fmtDateTime(record.startedAt) }}</template>
            <template v-else-if="column.key === 'actions'">
              <a-button type="link" size="small" data-test="view-session" @click="openSession(record.id)"><EyeOutlined /> {{ $t('common.view') }}</a-button>
            </template>
          </template>
        </a-table>
      </div>
      <SessionDrawer :session-id="sessionId" :keyword="applied.keyword" @close="closeSession" />
    </PageContainer>
  </a-watermark>
</template>

<style scoped>
.audit-tip {
  margin-bottom: var(--space-4);
  border-radius: var(--radius-md);
}
.table-card {
  padding: var(--space-4) var(--space-6);
}
.stats-bar {
  padding: var(--space-4) var(--space-6);
  margin-bottom: var(--space-4);
}
.stats-items {
  display: flex;
  flex-wrap: wrap;
  gap: 40px;
}
.stat {
  display: flex;
  flex-direction: column;
  gap: 2px;
}
.stat strong {
  font-size: var(--fs-md);
  color: var(--color-text-1);
}
.stat .small {
  font-size: 12px;
}
.stat.highlight strong {
  color: var(--color-primary);
}
.up {
  color: var(--color-success);
}
.down {
  color: var(--color-error);
}
</style>
