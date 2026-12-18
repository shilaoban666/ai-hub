<script setup lang="ts">
import { computed, reactive, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { useI18n } from 'vue-i18n'
import { notification } from 'ant-design-vue'
import { DownloadOutlined } from '@ant-design/icons-vue'
import { analysisApi } from '@/api/analysis'
import type { UserStatRow, UserStatus, UserTableQuery } from '@/types/models'
import UserAvatar from '@/components/UserAvatar.vue'
import { useAnalysisQuery } from './useAnalysisQuery'
import { useTable } from '@/composables/useTable'
import { downloadText, fmtCompact, fmtDateTime, fmtPercent, toCsv } from '@/utils/format'

/** 员工详细分析：按员工查询明细（部门、职位、工号、使用情况），点「详情」进入员工画像 */
defineOptions({ name: 'AnalysisUserDetail' })
const { t } = useI18n()
const route = useRoute()
const router = useRouter()
const query = useAnalysisQuery()

const form = reactive({ keyword: '', title: '', status: 'active' as UserStatus })
const applied = ref({ ...form })
function filters(): Omit<UserTableQuery, 'start' | 'end'> {
  const f = applied.value
  return { keyword: f.keyword.trim() || undefined, title: f.title.trim() || undefined, status: f.status }
}
const table = useTable<UserStatRow, UserTableQuery>((q) => analysisApi.userTable(q), () => ({ ...query.value, ...filters() }), 20)
table.state.sortField = 'questions'
table.state.sortOrder = 'descend'

function search() {
  applied.value = { ...form }
  table.search()
}
function reset() {
  Object.assign(form, { keyword: '', title: '', status: 'active' })
  search()
}
watch(query, () => table.search(), { immediate: true, deep: true })

const sortOrder = (key: string) => (table.state.sortField === key ? (table.state.sortOrder as 'ascend' | 'descend' | null) : null)
const columns = computed(() => [
  { title: t('analysis.col.user'), key: 'user', fixed: 'left' as const, width: 180 },
  { title: t('analysis.col.dept'), dataIndex: 'deptName', key: 'deptName', ellipsis: true, width: 200 },
  { title: t('analysis.col.title'), dataIndex: 'title', key: 'title', ellipsis: true, width: 120 },
  { title: t('analysis.col.questions'), dataIndex: 'questions', key: 'questions', align: 'right' as const, sorter: true, sortOrder: sortOrder('questions'), width: 90 },
  { title: t('analysis.col.sessions'), dataIndex: 'sessions', key: 'sessions', align: 'right' as const, sorter: true, sortOrder: sortOrder('sessions'), width: 90 },
  { title: t('analysis.col.hitRate'), dataIndex: 'hitRate', key: 'hitRate', align: 'right' as const, sorter: true, sortOrder: sortOrder('hitRate'), width: 90 },
  { title: t('analysis.col.satisfaction'), dataIndex: 'satisfaction', key: 'satisfaction', align: 'right' as const, sorter: true, sortOrder: sortOrder('satisfaction'), width: 90 },
  { title: t('analysis.col.tokens'), dataIndex: 'tokens', key: 'tokens', align: 'right' as const, sorter: true, sortOrder: sortOrder('tokens'), width: 100 },
  { title: t('analysis.col.lastActive'), dataIndex: 'lastActiveAt', key: 'lastActiveAt', sorter: true, sortOrder: sortOrder('lastActiveAt'), width: 160 },
  { title: t('analysis.col.firstSeen'), dataIndex: 'firstSeenAt', key: 'firstSeenAt', sorter: true, sortOrder: sortOrder('firstSeenAt'), width: 160 },
  { title: t('common.actions'), key: 'action', fixed: 'right' as const, width: 80 },
])

function openProfile(userId: string) {
  router.push({ name: 'analysis-user-profile', params: { userId }, query: { start: route.query.start, end: route.query.end } })
}

const exporting = ref(false)
async function exportCsv() {
  exporting.value = true
  try {
    const { rows, total } = await analysisApi.userExport({
      ...query.value,
      ...filters(),
      sortField: table.state.sortField,
      sortOrder: table.state.sortOrder,
    })
    const csv = toCsv(
      rows.map((r) => ({
        ...r,
        hitRate: r.hitRate != null ? fmtPercent(r.hitRate) : '',
        satisfaction: fmtPercent(r.satisfaction),
        lastActiveAt: r.lastActiveAt ? fmtDateTime(r.lastActiveAt) : '',
        firstSeenAt: r.firstSeenAt ? fmtDateTime(r.firstSeenAt) : '',
      })) as any,
      [
        { key: 'userName', title: t('analysis.col.user') },
        { key: 'jobNo', title: t('analysis.col.jobNo') },
        { key: 'deptName', title: t('analysis.col.dept') },
        { key: 'title', title: t('analysis.col.title') },
        { key: 'email', title: t('analysis.col.email') },
        { key: 'questions', title: t('analysis.col.questions') },
        { key: 'sessions', title: t('analysis.col.sessions') },
        { key: 'hitRate', title: t('analysis.col.hitRate') },
        { key: 'satisfaction', title: t('analysis.col.satisfaction') },
        { key: 'tokens', title: t('analysis.col.tokens') },
        { key: 'lastActiveAt', title: t('analysis.col.lastActive') },
        { key: 'firstSeenAt', title: t('analysis.col.firstSeen') },
      ],
    )
    downloadText(`employees-${Date.now()}.csv`, csv)
    notification.success({
      message: t('analysis.user.exported', { n: rows.length }),
      description: total > rows.length ? t('analysis.user.exportLimit', { n: rows.length, total }) : undefined,
    })
  } catch {
    notification.error({ message: t('analysis.user.exportFailed') })
  } finally {
    exporting.value = false
  }
}
</script>

<template>
  <div data-test="analysis-user-detail">
    <section class="card">
      <div class="filters">
        <a-input v-model:value="form.keyword" allow-clear :placeholder="$t('analysis.user.searchPh')" class="kw" data-test="detail-keyword" @press-enter="search" />
        <a-input v-model:value="form.title" allow-clear :placeholder="$t('analysis.user.titlePh')" class="title" data-test="detail-title" @press-enter="search" />
        <a-select v-model:value="form.status" class="status" data-test="detail-status" @change="search">
          <a-select-option value="active">{{ $t('analysis.user.status.active') }}</a-select-option>
          <a-select-option value="inactive">{{ $t('analysis.user.status.inactive') }}</a-select-option>
          <a-select-option value="all">{{ $t('analysis.user.status.all') }}</a-select-option>
        </a-select>
        <a-button type="primary" data-test="detail-search" @click="search">{{ $t('common.search') }}</a-button>
        <a-button @click="reset">{{ $t('common.reset') }}</a-button>
        <span class="spacer" />
        <a-button :loading="exporting" data-test="detail-export" @click="exportCsv"><DownloadOutlined /> {{ $t('common.export') }}</a-button>
      </div>
      <p v-if="applied.status !== 'active'" class="text-3 tip">{{ $t('analysis.user.inactiveHint') }}</p>
      <a-table
        :data-source="table.list.value"
        :columns="columns"
        row-key="userId"
        :loading="table.loading.value"
        :pagination="table.pagination.value"
        size="middle"
        :scroll="{ x: 1400 }"
        data-test="user-table"
        @change="table.onChange"
      >
        <template #bodyCell="{ column, record }">
          <template v-if="column.key === 'user'">
            <a class="flex" data-test="open-profile" @click="openProfile(record.userId)">
              <UserAvatar :name="record.userName" :color="record.avatarColor" :size="24" />
              <span class="name">
                {{ record.userName }}
                <small v-if="record.jobNo" class="text-3">{{ record.jobNo }}</small>
              </span>
            </a>
          </template>
          <template v-else-if="column.key === 'deptName'">{{ record.deptName || '-' }}</template>
          <template v-else-if="column.key === 'title'">{{ record.title || '-' }}</template>
          <template v-else-if="column.key === 'lastActiveAt'">{{ record.lastActiveAt ? fmtDateTime(record.lastActiveAt) : '-' }}</template>
          <template v-else-if="column.key === 'firstSeenAt'">{{ record.firstSeenAt ? fmtDateTime(record.firstSeenAt) : '-' }}</template>
          <template v-else-if="column.key === 'hitRate'">{{ record.sessions && record.hitRate != null ? fmtPercent(record.hitRate) : '-' }}</template>
          <template v-else-if="column.key === 'satisfaction'">{{ record.sessions ? fmtPercent(record.satisfaction) : '-' }}</template>
          <template v-else-if="column.key === 'tokens'">{{ fmtCompact(record.tokens) }}</template>
          <template v-else-if="column.key === 'action'">
            <a-button type="link" size="small" data-test="profile-btn" @click="openProfile(record.userId)">{{ $t('analysis.user.detailBtn') }}</a-button>
          </template>
        </template>
      </a-table>
    </section>
  </div>
</template>

<style scoped lang="less">
.filters {
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-2);
  margin-bottom: var(--space-3);
}
.kw {
  width: 240px;
}
.title {
  width: 160px;
}
.status {
  width: 140px;
}
.spacer {
  flex: 1;
}
.tip {
  margin: 0 0 var(--space-2);
}
.name {
  display: inline-flex;
  flex-direction: column;
  line-height: 1.2;
  small {
    font-size: 12px;
  }
}
</style>
