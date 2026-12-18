<script setup lang="ts">
/**
 * 同步任务：每个知识库的同步任务（调度 / 立即执行 / 暂停）、文件传输概览（本地暂存 → OSS → 入库事件）、
 * 立即对账与入库事件（未知对象可认领到知识库）、本月钉钉调用量、同步记录与详情（流水线 + 文件明细 + 重试）、
 * 索引发布记录、全局同步设置；顶部是健康体检（缓存 / 向量库 / 原文件 / 到期未同步，docs/17）。
 */
import { computed, onMounted, reactive, ref } from 'vue'
import { message } from 'ant-design-vue'
import { ReloadOutlined, SettingOutlined, SyncOutlined } from '@ant-design/icons-vue'
import { useI18n } from 'vue-i18n'
import { knowledgeApi } from '@/api/knowledge'
import type { IndexRelease, KnowledgeBase, SyncBudget, SyncEvent, SyncItem, SyncJob, SyncOverview, SyncRun, SyncRunDetail, SyncSchedule, SyncSettings } from '@/types/models'
import { useTable } from '@/composables/useTable'
import { usePermission } from '@/composables/usePermission'
import { fmtBytes, fmtDateTime, fmtNumber } from '@/utils/format'
import DoctorCard from './DoctorCard.vue'

defineOptions({ name: 'KnowledgeSync' })
const { t } = useI18n()
const { has } = usePermission()
const canEdit = computed(() => has('kb:edit'))

// ---------- 调用量 ----------
const budget = ref<SyncBudget | null>(null)
const ratio = computed(() => (budget.value ? Math.round(budget.value.ratio * 100) : 0))
/** 预算进度条颜色：> 95% 红、> 80% 橙 */
const barColor = computed(() => (ratio.value > 95 ? 'var(--color-error)' : ratio.value > 80 ? 'var(--color-warning)' : 'var(--color-primary)'))
const maxApi = computed(() => Math.max(1, ...(budget.value?.byApi ?? []).map((a) => a.count)))

// ---------- 记录 ----------
const bases = ref<KnowledgeBase[]>([])
const filter = reactive({ kbId: undefined as string | undefined, status: undefined as string | undefined })
const table = useTable<SyncRun, any>((q) => knowledgeApi.runs(q), () => ({ kbId: filter.kbId, status: filter.status }), 10)
const columns = computed(() => [
  { title: t('knowledge.task.kb'), key: 'kb' },
  { title: t('knowledge.task.trigger'), key: 'trigger', width: 90 },
  { title: t('common.status'), key: 'status', width: 110 },
  { title: t('knowledge.task.counts'), key: 'counts', width: 190 },
  { title: t('knowledge.task.calls'), dataIndex: 'apiCalls', key: 'apiCalls', width: 90, align: 'right' as const },
  { title: t('knowledge.task.duration'), key: 'duration', width: 100, align: 'right' as const },
  { title: t('common.time'), key: 'startedAt', width: 170 },
  { title: t('common.actions'), key: 'actions', width: 120 },
])
const STATUS_COLOR: Record<string, string> = { running: 'processing', success: 'success', partial: 'warning', failed: 'error', cancelled: 'default' }

const releases = ref<IndexRelease[]>([])

// ---------- 同步任务与传输概览 ----------
const jobs = ref<SyncJob[]>([])
const overview = ref<SyncOverview | null>(null)
const jobsLoading = ref(false)
async function loadJobs() {
  jobsLoading.value = true
  try {
    const [j, o] = await Promise.all([knowledgeApi.jobs().catch(() => jobs.value), knowledgeApi.overview().catch(() => null)])
    jobs.value = j
    overview.value = o
  } finally {
    jobsLoading.value = false
  }
}
const jobColumns = computed(() => [
  { title: t('knowledge.task.kb'), key: 'kb' },
  { title: t('knowledge.task.schedule'), key: 'schedule' },
  { title: t('knowledge.task.lastRun'), key: 'lastRun', width: 220 },
  { title: t('knowledge.task.nextRun'), key: 'next', width: 160 },
  { title: t('common.actions'), key: 'actions', width: 230 },
])
async function runNow(j: SyncJob) {
  await knowledgeApi.sync(j.id)
  message.success(t('knowledge.task.runStarted'))
  j.running = true
  setTimeout(() => (loadJobs(), table.load()), 1500)
}
async function togglePause(j: SyncJob) {
  const res = await knowledgeApi.saveSchedule(j.id, { ...j.schedule, paused: !j.schedule.paused })
  Object.assign(j, { schedule: res.schedule, scheduleText: res.scheduleText, nextSyncAt: res.nextSyncAt })
}
const sched = reactive({ open: false, saving: false, job: null as SyncJob | null, form: null as SyncSchedule | null })
const WORK_DEFAULT = { from: '08:30', to: '19:00', intervalMin: 15 }
const workOn = ref(false)
const work = reactive({ ...WORK_DEFAULT })
function openSchedule(j: SyncJob) {
  Object.assign(sched, { open: true, job: j, form: { ...j.schedule, dailyAt: [...j.schedule.dailyAt] } })
  workOn.value = !!j.schedule.workHours
  Object.assign(work, j.schedule.workHours ?? WORK_DEFAULT)
}
async function saveSchedule() {
  if (!sched.job || !sched.form) return
  sched.saving = true
  try {
    const workHours = sched.form.mode === 'interval' && workOn.value ? { ...work } : null
    const res = await knowledgeApi.saveSchedule(sched.job.id, { ...sched.form, dailyAt: sched.form.dailyAt.filter(Boolean), workHours })
    Object.assign(sched.job, { schedule: res.schedule, scheduleText: res.scheduleText, nextSyncAt: res.nextSyncAt })
    message.success(t('knowledge.task.scheduleSaved'))
    sched.open = false
  } finally {
    sched.saving = false
  }
}

// ---------- 对账与入库事件 ----------
const reconciling = ref(false)
async function reconcileNow() {
  reconciling.value = true
  try {
    const r = await knowledgeApi.reconcile()
    message.success(t('knowledge.task.reconcileDone', { routed: r.routed, missing: r.missing, adopted: r.adopted, unknown: r.unknown }))
    loadJobs()
    events.search()
  } finally {
    reconciling.value = false
  }
}
const eventFilter = ref<string | undefined>()
const events = useTable<SyncEvent, any>((q) => knowledgeApi.events(q), () => ({ status: eventFilter.value }), 10)
const EVENT_COLOR: Record<string, string> = { routed: 'success', duplicate: 'default', ignored: 'default', unknown: 'warning', pending: 'processing', bad: 'error' }
const allBases = ref<KnowledgeBase[]>([])
const claim = reactive({ open: false, saving: false, event: null as SyncEvent | null, kbId: undefined as string | undefined, folder: '' })
function openClaim(e: SyncEvent) {
  Object.assign(claim, { open: true, event: e, kbId: undefined, folder: '' })
}
async function saveClaim() {
  if (!claim.event) return
  if (!claim.kbId) {
    message.error(t('knowledge.task.claimKbRequired'))
    return
  }
  claim.saving = true
  try {
    await knowledgeApi.claimEvent(claim.event.id, { kbId: claim.kbId, folder: claim.folder.trim() })
    message.success(t('knowledge.task.claimed'))
    claim.open = false
    events.load()
  } finally {
    claim.saving = false
  }
}

async function loadAll() {
  const [b, kbs, rel] = await Promise.all([
    knowledgeApi.budget().catch(() => null),
    knowledgeApi.bases().catch(() => []),
    knowledgeApi.releases({ pageSize: 10 }).catch(() => ({ list: [] as IndexRelease[] })),
    loadJobs(),
  ])
  budget.value = b
  allBases.value = kbs
  bases.value = kbs.filter((k) => k.sourceType !== 'upload')
  releases.value = rel.list
  table.load()
  events.load()
}
onMounted(loadAll)

// ---------- 详情 ----------
const detail = ref<SyncRunDetail | null>(null)
const detailOpen = ref(false)
const items = ref<SyncItem[]>([])
const itemSummary = ref<Record<string, number>>({})
const itemFilter = ref<string | undefined>()
async function loadItems() {
  if (!detail.value) return
  const res = await knowledgeApi.runItems(detail.value.id, { status: itemFilter.value, pageSize: 200 }).catch(() => null)
  items.value = res?.list ?? []
  itemSummary.value = res?.summary ?? {}
}
async function openDetail(r: SyncRun) {
  detailOpen.value = true
  detail.value = null
  items.value = []
  detail.value = await knowledgeApi.run(r.id)
  loadItems()
}
async function retryItem(i: SyncItem) {
  await knowledgeApi.retryItem(i.id)
  message.success(t('knowledge.task.retried'))
  loadItems()
}
const ITEM_COLOR: Record<string, string> = { pending: 'processing', done: 'success', failed: 'error', skipped: 'default' }
async function cancel(r: SyncRun) {
  const res = await knowledgeApi.cancelRun(r.id)
  message.success(t('knowledge.task.cancelOk', { n: res.cancelled }))
  table.load()
}
const stageRows = computed(() =>
  (['download', 'upload', 'process', 'index'] as const).map((stage) => {
    const s = detail.value?.pipeline.stages[stage] ?? {}
    return { stage, done: s.done ?? 0, running: (s.running ?? 0) + (s.pending ?? 0), dead: s.dead ?? 0 }
  }),
)
const failedTasks = computed(() => (detail.value?.tasks ?? []).filter((x) => x.status === 'dead' || x.error))

// ---------- 设置 ----------
const settingsOpen = ref(false)
const settings = ref<SyncSettings | null>(null)
const saving = ref(false)
async function openSettings() {
  settings.value = await knowledgeApi.syncSettings()
  settingsOpen.value = true
}
async function saveSettings() {
  if (!settings.value) return
  saving.value = true
  try {
    settings.value = await knowledgeApi.saveSyncSettings(settings.value)
    message.success(t('knowledge.task.saved'))
    settingsOpen.value = false
    budget.value = await knowledgeApi.budget().catch(() => budget.value)
  } finally {
    saving.value = false
  }
}
const NUMBER_FIELDS = [
  'monthlyBudget', 'downloadWorkers', 'processWorkers', 'qpsPerApi', 'maxFileMb', 'keepVersions', 'ocrMonthlyPages', 'ocrMaxPages', 'ocrQps', 'convertTimeoutS',
  'uploadWorkers', 'outboxMaxGb', 'outboxMinFreeGb', 'reconcileIntervalMin', 'signedUrlTtlMin', 'cacheKeepDays',
] as const
</script>

<template>
  <div class="ks" data-test="kb-sync-page">
    <DoctorCard :can-edit="canEdit" />
    <div class="card" data-test="sync-jobs">
      <div class="toolbar">
        <strong>{{ $t('knowledge.task.jobs') }}</strong>
        <span class="spacer" />
        <a-button v-if="canEdit" size="small" :loading="reconciling" data-test="sync-reconcile" @click="reconcileNow"><SyncOutlined /> {{ $t('knowledge.task.reconcile') }}</a-button>
        <a-button size="small" type="text" :loading="jobsLoading" @click="loadJobs"><ReloadOutlined /></a-button>
      </div>
      <a-table :data-source="jobs" :columns="jobColumns" row-key="id" :pagination="false" size="middle" :loading="jobsLoading && !jobs.length">
        <template #bodyCell="{ column, record }">
          <template v-if="column.key === 'kb'">
            <div>{{ record.name }}</div>
            <div class="text-3 small">{{ $t(`knowledge.source.${record.sourceType}`) }} · {{ record.sourceName || '-' }}</div>
          </template>
          <template v-else-if="column.key === 'schedule'">
            <a-tag v-if="record.schedule.paused" color="warning">{{ $t('knowledge.task.paused') }}</a-tag>
            <span>{{ record.scheduleText }}</span>
          </template>
          <template v-else-if="column.key === 'lastRun'">
            <template v-if="record.lastRun">
              <a-tag :color="STATUS_COLOR[record.lastRun.status]">{{ $t(`knowledge.task.statusName.${record.lastRun.status}`) }}</a-tag>
              <span class="text-3 small">{{ fmtDateTime(record.lastRun.startedAt) }}</span>
              <div class="mono small">+{{ record.lastRun.counts.new ?? 0 }} / ~{{ record.lastRun.counts.changed ?? 0 }} / −{{ record.lastRun.counts.deleted ?? 0 }}</div>
            </template>
            <span v-else class="text-3">{{ $t('knowledge.task.never') }}</span>
          </template>
          <template v-else-if="column.key === 'next'">
            <a-tag v-if="record.running" color="processing">{{ $t('knowledge.task.running') }}</a-tag>
            <span v-else>{{ fmtDateTime(record.nextSyncAt) }}</span>
          </template>
          <template v-else-if="column.key === 'actions'">
            <a-space :size="2">
              <a-button v-if="canEdit" size="small" type="link" :disabled="record.running" data-test="job-run" @click="runNow(record as SyncJob)">{{ $t('knowledge.task.runNow') }}</a-button>
              <a-button v-if="canEdit" size="small" type="link" data-test="job-schedule" @click="openSchedule(record as SyncJob)">{{ $t('knowledge.task.editSchedule') }}</a-button>
              <a-button v-if="canEdit && record.schedule.mode !== 'manual'" size="small" type="link" @click="togglePause(record as SyncJob)">
                {{ record.schedule.paused ? $t('knowledge.task.resume') : $t('knowledge.task.pause') }}
              </a-button>
              <a-button size="small" type="link" @click="(filter.kbId = record.id), table.search()">{{ $t('knowledge.task.runs') }}</a-button>
            </a-space>
          </template>
        </template>
      </a-table>
    </div>

    <div v-if="overview" class="card transfer" data-test="sync-transfer">
      <div class="tr-item">
        <div class="text-3 small">{{ $t('knowledge.task.store') }}</div>
        <a-tag :color="overview.store.available ? 'success' : 'error'">{{ overview.store.backend.toUpperCase() }} · {{ overview.store.available ? $t('knowledge.task.available') : $t('knowledge.task.unavailable') }}</a-tag>
        <div class="text-3 small ellipsis" :title="overview.store.location">{{ overview.store.location }}</div>
        <div v-if="overview.store.lastError" class="err small">{{ overview.store.lastError }}</div>
      </div>
      <div class="tr-item">
        <div class="text-3 small">{{ $t('knowledge.task.outbox') }}</div>
        <strong>{{ overview.outbox.files }}</strong> <span class="text-3 small">/ {{ fmtBytes(overview.outbox.bytes) }}</span>
        <div class="small">
          <span>{{ $t('knowledge.task.waiting', { n: overview.outbox.local + overview.outbox.uploading }) }}</span>
          <span v-if="overview.outbox.failed" class="err"> · {{ $t('knowledge.task.failedUp', { n: overview.outbox.failed }) }}</span>
        </div>
        <div v-if="overview.outbox.paused" class="err small">{{ $t('knowledge.task.downloadPaused') }}：{{ overview.outbox.paused }}</div>
      </div>
      <div class="tr-item">
        <div class="text-3 small">{{ $t('knowledge.task.events') }}</div>
        <a-tag :color="overview.events.mode === 'mns' ? (overview.events.running ? 'success' : 'error') : 'blue'">{{ $t(`knowledge.task.mode.${overview.events.mode}`) }}</a-tag>
        <div v-if="overview.events.mode === 'mns'" class="small">
          <span class="mono">{{ overview.events.queue }}</span>
          <span v-if="overview.events.backlog.ActiveMessages != null"> · {{ $t('knowledge.task.queueBacklog') }} {{ overview.events.backlog.ActiveMessages }}</span>
          <div v-if="!overview.events.running" class="err">{{ $t('knowledge.task.consumerDown') }} {{ overview.events.lastError }}</div>
        </div>
        <div class="text-3 small">
          {{ $t('knowledge.task.last24h') }}：<span v-for="(n, k) in overview.events.last24h" :key="k">{{ k }} {{ n }} </span>
          <template v-if="overview.events.avgLatencyS != null"> · {{ $t('knowledge.task.latency') }} {{ overview.events.avgLatencyS }}s</template>
        </div>
      </div>
    </div>

    <div class="ks-top">
      <div class="card budget" data-test="sync-budget">
        <div class="b-head">
          <strong>{{ $t('knowledge.task.budget') }}</strong>
          <a-tag v-if="budget?.banned" color="error">{{ $t('knowledge.task.banned') }}</a-tag>
          <span class="spacer" />
          <a-button size="small" type="text" @click="loadAll"><ReloadOutlined /></a-button>
          <a-button v-if="canEdit" size="small" data-test="sync-settings" @click="openSettings"><SettingOutlined /> {{ $t('knowledge.task.settings') }}</a-button>
        </div>
        <template v-if="budget">
          <a-progress :percent="ratio" :stroke-color="barColor" :format="() => `${fmtNumber(budget!.used)} / ${fmtNumber(budget!.budget)}`" />
          <div class="b-meta text-3">
            <span>{{ $t('knowledge.task.projected') }} {{ fmtNumber(budget.projected) }}</span>
            <span>{{ $t('knowledge.task.quota') }} {{ fmtNumber(budget.quota) }}</span>
            <span>{{ $t('knowledge.task.ocr') }} {{ fmtNumber(budget.ocr.used) }} / {{ fmtNumber(budget.ocr.limit) }}</span>
          </div>
          <div v-if="budget.byApi.length" class="b-apis">
            <div class="text-3 small">{{ $t('knowledge.task.byApi') }}</div>
            <div v-for="a in budget.byApi.slice(0, 6)" :key="a.api" class="api-row">
              <span class="mono small api-name">{{ a.api }}</span>
              <span class="api-bar"><i :style="{ width: `${(a.count / maxApi) * 100}%` }" /></span>
              <span class="mono small">{{ a.count }}</span>
            </div>
          </div>
        </template>
        <a-skeleton v-else active :paragraph="{ rows: 2 }" />
      </div>
      <div class="card next">
        <strong>{{ $t('knowledge.task.nextSync') }}</strong>
        <div v-for="b in budget?.bases ?? []" :key="b.id" class="next-row">
          <span class="ellipsis">{{ b.name }}</span>
          <a-tag :color="STATUS_COLOR[b.lastStatus] ?? 'default'">{{ $t(`knowledge.task.statusName.${b.lastStatus}`, b.lastStatus) }}</a-tag>
          <span class="text-3 small">{{ fmtDateTime(b.nextSyncAt) }}</span>
        </div>
        <a-empty v-if="!(budget?.bases ?? []).length" :image="undefined" :description="$t('common.noData')" />
      </div>
    </div>

    <div class="card">
      <div class="toolbar">
        <strong>{{ $t('knowledge.task.runs') }}</strong>
        <span class="spacer" />
        <a-select v-model:value="filter.kbId" allow-clear :placeholder="$t('knowledge.task.kb')" style="width: 200px" :options="bases.map((b) => ({ label: b.name, value: b.id }))" @change="table.search()" />
        <a-select v-model:value="filter.status" allow-clear :placeholder="$t('common.status')" style="width: 140px" @change="table.search()">
          <a-select-option v-for="s in ['running', 'success', 'partial', 'failed', 'cancelled']" :key="s" :value="s">{{ $t(`knowledge.task.statusName.${s}`) }}</a-select-option>
        </a-select>
      </div>
      <a-table :data-source="table.list.value" :columns="columns" row-key="id" :loading="table.loading.value" :pagination="table.pagination.value" size="middle" data-test="sync-runs" @change="table.onChange">
        <template #bodyCell="{ column, record }">
          <template v-if="column.key === 'kb'">{{ record.kbName || record.kbId || '-' }}</template>
          <template v-else-if="column.key === 'trigger'">{{ $t(`knowledge.task.triggers.${record.trigger}`, record.trigger) }}</template>
          <template v-else-if="column.key === 'status'">
            <a-tooltip :title="record.error || undefined"><a-tag :color="STATUS_COLOR[record.status]">{{ $t(`knowledge.task.statusName.${record.status}`) }}</a-tag></a-tooltip>
          </template>
          <template v-else-if="column.key === 'counts'">
            <span class="mono small">+{{ record.counts.new ?? 0 }} / ~{{ record.counts.changed ?? 0 }} / −{{ record.counts.deleted ?? 0 }} / ={{ record.counts.unchanged ?? 0 }}</span>
          </template>
          <template v-else-if="column.key === 'duration'">{{ record.durationMs != null ? `${(record.durationMs / 1000).toFixed(1)}s` : '-' }}</template>
          <template v-else-if="column.key === 'startedAt'">{{ fmtDateTime(record.startedAt) }}</template>
          <template v-else-if="column.key === 'actions'">
            <a-button size="small" type="link" data-test="sync-run-detail" @click="openDetail(record as SyncRun)">{{ $t('common.detail') }}</a-button>
            <a-button v-if="canEdit && record.status === 'running'" size="small" type="link" danger @click="cancel(record as SyncRun)">{{ $t('knowledge.task.cancel') }}</a-button>
          </template>
        </template>
      </a-table>
    </div>

    <div class="card" data-test="sync-events">
      <div class="toolbar">
        <strong>{{ $t('knowledge.task.eventList') }}</strong>
        <span class="spacer" />
        <a-select v-model:value="eventFilter" allow-clear :placeholder="$t('common.status')" style="width: 140px" @change="events.search()">
          <a-select-option v-for="s in ['routed', 'duplicate', 'ignored', 'unknown', 'pending', 'bad']" :key="s" :value="s">{{ $t(`knowledge.task.eventStatus.${s}`) }}</a-select-option>
        </a-select>
      </div>
      <a-table :data-source="events.list.value" row-key="id" :loading="events.loading.value" :pagination="events.pagination.value" size="small" @change="events.onChange">
        <a-table-column key="key" :title="$t('knowledge.task.objectKey')">
          <template #default="{ record }">
            <div class="mono small ellipsis" :title="record.key">{{ record.key }}</div>
            <div v-if="record.detail" class="text-3 small">{{ record.detail }}</div>
          </template>
        </a-table-column>
        <a-table-column key="event" :title="$t('knowledge.task.eventName')" :width="200">
          <template #default="{ record }"><span class="small">{{ record.event }}</span></template>
        </a-table-column>
        <a-table-column key="status" :title="$t('common.status')" :width="100">
          <template #default="{ record }"><a-tag :color="EVENT_COLOR[record.status] ?? 'default'">{{ $t(`knowledge.task.eventStatus.${record.status}`, record.status) }}</a-tag></template>
        </a-table-column>
        <a-table-column key="size" :title="$t('knowledge.doc.size')" :width="90" align="right">
          <template #default="{ record }">{{ fmtBytes(record.size) }}</template>
        </a-table-column>
        <a-table-column key="at" :title="$t('common.time')" :width="170">
          <template #default="{ record }">{{ fmtDateTime(record.receivedAt) }}</template>
        </a-table-column>
        <a-table-column key="ops" :width="70">
          <template #default="{ record }">
            <a-button v-if="canEdit && record.status === 'unknown'" size="small" type="link" data-test="event-claim" @click="openClaim(record as SyncEvent)">{{ $t('knowledge.task.claim') }}</a-button>
          </template>
        </a-table-column>
      </a-table>
    </div>

    <div class="card">
      <strong>{{ $t('knowledge.task.releases') }}</strong>
      <a-table :data-source="releases" row-key="id" :pagination="false" size="small" class="rel" data-test="index-releases">
        <a-table-column key="id" title="#" data-index="id" :width="70" />
        <a-table-column key="kind" :title="$t('common.type')" data-index="kind" :width="100" />
        <a-table-column key="docs" :title="$t('knowledge.base.docs')" data-index="docs" :width="90" align="right" />
        <a-table-column key="chunks" :title="$t('knowledge.base.chunks')" data-index="chunks" :width="90" align="right" />
        <a-table-column key="buildMs" :title="$t('knowledge.task.duration')" :width="100" align="right">
          <template #default="{ record }">{{ record.buildMs }} ms</template>
        </a-table-column>
        <a-table-column key="at" :title="$t('common.time')">
          <template #default="{ record }">{{ fmtDateTime(record.createdAt) }}</template>
        </a-table-column>
      </a-table>
    </div>

    <a-drawer v-model:open="detailOpen" :width="720" :title="$t('knowledge.task.detail')">
      <a-skeleton v-if="!detail" active />
      <div v-else data-test="sync-run-drawer">
        <a-descriptions size="small" :column="3">
          <a-descriptions-item :label="$t('knowledge.task.kb')">{{ detail.kbName }}</a-descriptions-item>
          <a-descriptions-item :label="$t('common.status')"><a-tag :color="STATUS_COLOR[detail.status]">{{ $t(`knowledge.task.statusName.${detail.status}`) }}</a-tag></a-descriptions-item>
          <a-descriptions-item :label="$t('knowledge.task.calls')">{{ detail.apiCalls }}</a-descriptions-item>
        </a-descriptions>
        <a-alert v-if="detail.error" type="error" :message="detail.error" show-icon class="mb" />
        <h4>{{ $t('knowledge.task.pipeline') }}</h4>
        <div class="pipe" data-test="sync-pipeline">
          <div class="pipe-node">
            <div class="text-3 small">{{ $t('knowledge.task.listed') }}</div>
            <strong>{{ detail.pipeline.listed }}</strong>
            <div class="text-3 small">{{ $t('knowledge.task.unchanged') }} {{ detail.pipeline.unchanged }}</div>
          </div>
          <div v-for="s in stageRows" :key="s.stage" class="pipe-node" :class="{ bad: s.dead }" data-test="pipeline-node">
            <div class="text-3 small">{{ $t(`knowledge.task.stage.${s.stage}`) }}</div>
            <strong>{{ s.done }}</strong>
            <div class="small"><span v-if="s.running" class="text-3">… {{ s.running }}</span> <span v-if="s.dead" class="err">✕ {{ s.dead }}</span></div>
          </div>
        </div>
        <template v-if="failedTasks.length">
          <h4>{{ $t('knowledge.task.tasks') }}</h4>
          <a-table :data-source="failedTasks" row-key="id" :pagination="false" size="small">
            <a-table-column key="name" :title="$t('knowledge.doc.name')" data-index="name" />
            <a-table-column key="stage" :title="$t('common.type')" :width="100">
              <template #default="{ record }">{{ $t(`knowledge.task.stage.${record.stage}`) }}</template>
            </a-table-column>
            <a-table-column key="attempts" :title="$t('knowledge.task.attempts')" data-index="attempts" :width="70" />
            <a-table-column key="error" :title="$t('knowledge.task.error')" data-index="error" />
          </a-table>
        </template>
        <h4>{{ $t('knowledge.task.items') }}</h4>
        <div class="toolbar">
          <a-radio-group v-model:value="itemFilter" size="small" @change="loadItems">
            <a-radio-button :value="undefined">{{ $t('common.all') }}</a-radio-button>
            <a-radio-button v-for="s in ['pending', 'failed', 'done', 'skipped']" :key="s" :value="s">{{ $t(`knowledge.task.itemStatus.${s}`) }} {{ itemSummary[s] ?? 0 }}</a-radio-button>
          </a-radio-group>
        </div>
        <a-table :data-source="items" row-key="id" :pagination="items.length > 20 ? { pageSize: 20, size: 'small' } : false" size="small" data-test="sync-items">
          <a-table-column key="name" :title="$t('knowledge.doc.name')">
            <template #default="{ record }">
              <div class="ellipsis" :title="`${record.path}/${record.name}`">{{ record.path ? `${record.path}/` : '' }}{{ record.name }}</div>
              <div v-if="record.ossKey" class="mono small text-3 ellipsis" :title="record.ossKey">{{ record.ossKey }}</div>
            </template>
          </a-table-column>
          <a-table-column key="action" :title="$t('common.type')" :width="70">
            <template #default="{ record }">{{ $t(`knowledge.task.action.${record.action}`) }}</template>
          </a-table-column>
          <a-table-column key="stage" :title="$t('knowledge.task.pipeline')" :width="150">
            <template #default="{ record }">
              <a-tag :color="ITEM_COLOR[record.status]">{{ $t(`knowledge.task.itemStage.${record.stage}`) }} · {{ $t(`knowledge.task.itemStatus.${record.status}`) }}</a-tag>
              <div v-if="record.uploadAttempts" class="small err">{{ $t('knowledge.task.attempts') }} {{ record.uploadAttempts }}</div>
            </template>
          </a-table-column>
          <a-table-column key="error" :title="$t('knowledge.task.error')">
            <template #default="{ record }"><span class="small">{{ record.error }}</span></template>
          </a-table-column>
          <a-table-column key="ops" :width="70">
            <template #default="{ record }">
              <a-button v-if="canEdit && (record.status === 'failed' || record.ossState === 'failed')" size="small" type="link" data-test="item-retry" @click="retryItem(record as SyncItem)">{{ $t('knowledge.task.retry') }}</a-button>
            </template>
          </a-table-column>
        </a-table>
        <template v-if="detail.plan?.length">
          <h4>{{ $t('knowledge.task.plan') }}</h4>
          <div v-for="p in detail.plan" :key="p.remoteId + p.action" class="small">{{ p.action }} · {{ p.path ? `${p.path}/` : '' }}{{ p.name }}</div>
        </template>
      </div>
    </a-drawer>

    <a-modal v-model:open="sched.open" :title="$t('knowledge.task.scheduleForm.title', { name: sched.job?.name ?? '' })" :confirm-loading="sched.saving" data-test="schedule-modal" @ok="saveSchedule">
      <a-form v-if="sched.form" layout="vertical">
        <a-form-item :label="$t('knowledge.task.scheduleForm.mode')">
          <a-radio-group v-model:value="sched.form.mode">
            <a-radio-button v-for="m in ['interval', 'daily', 'manual']" :key="m" :value="m">{{ $t(`knowledge.task.scheduleForm.modes.${m}`) }}</a-radio-button>
          </a-radio-group>
        </a-form-item>
        <template v-if="sched.form.mode === 'interval'">
          <div class="grid grid-2">
            <a-form-item :label="$t('knowledge.task.scheduleForm.interval')"><a-input-number v-model:value="sched.form.intervalMin" :min="5" :max="10080" style="width: 100%" /></a-form-item>
            <a-form-item v-if="sched.form.adaptive" :label="$t('knowledge.task.scheduleForm.maxInterval')"><a-input-number v-model:value="sched.form.maxIntervalMin" :min="sched.form.intervalMin" :max="10080" style="width: 100%" /></a-form-item>
          </div>
          <a-checkbox v-model:checked="sched.form.adaptive">{{ $t('knowledge.task.scheduleForm.adaptive') }}</a-checkbox>
          <a-checkbox v-model:checked="workOn" class="hint" data-test="schedule-work-hours">{{ $t('knowledge.task.scheduleForm.workHours') }}</a-checkbox>
          <div v-if="workOn" class="grid grid-3 hint">
            <a-form-item :label="$t('knowledge.task.scheduleForm.workFrom')"><a-time-picker v-model:value="work.from" format="HH:mm" value-format="HH:mm" :minute-step="5" style="width: 100%" /></a-form-item>
            <a-form-item :label="$t('knowledge.task.scheduleForm.workTo')"><a-time-picker v-model:value="work.to" format="HH:mm" value-format="HH:mm" :minute-step="5" style="width: 100%" /></a-form-item>
            <a-form-item :label="$t('knowledge.task.scheduleForm.workInterval')"><a-input-number v-model:value="work.intervalMin" :min="5" :max="1440" style="width: 100%" /></a-form-item>
          </div>
          <div v-if="workOn" class="text-3 small">{{ $t('knowledge.task.scheduleForm.workHint') }}</div>
          <div class="text-3 small hint">{{ $t('knowledge.task.scheduleForm.quietHint') }}</div>
        </template>
        <a-form-item v-else-if="sched.form.mode === 'daily'" :label="$t('knowledge.task.scheduleForm.dailyAt')">
          <a-space wrap>
            <a-time-picker v-for="(_, i) in sched.form.dailyAt" :key="i" v-model:value="sched.form.dailyAt[i]" format="HH:mm" value-format="HH:mm" :minute-step="5" />
            <a-button size="small" @click="sched.form.dailyAt.push('09:00')">{{ $t('knowledge.task.scheduleForm.addTime') }}</a-button>
          </a-space>
        </a-form-item>
        <a-checkbox v-if="sched.form.mode !== 'manual'" v-model:checked="sched.form.paused" class="hint">{{ $t('knowledge.task.scheduleForm.paused') }}</a-checkbox>
      </a-form>
    </a-modal>

    <a-modal v-model:open="claim.open" :title="$t('knowledge.task.claimTitle')" :confirm-loading="claim.saving" data-test="claim-modal" @ok="saveClaim">
      <div v-if="claim.event" class="mono small claim-key">{{ claim.event.key }}</div>
      <a-form layout="vertical">
        <a-form-item :label="$t('knowledge.task.claimKb')" required>
          <a-select v-model:value="claim.kbId" show-search option-filter-prop="label" :options="allBases.map((b) => ({ label: b.name, value: b.id }))" />
        </a-form-item>
        <a-form-item :label="$t('knowledge.task.claimFolder')"><a-input v-model:value="claim.folder" placeholder="制度/补录" /></a-form-item>
      </a-form>
      <div class="text-3 small">{{ $t('knowledge.task.claimHint') }}</div>
    </a-modal>

    <a-modal v-model:open="settingsOpen" :title="$t('knowledge.task.settings')" :width="640" :confirm-loading="saving" data-test="sync-settings-modal" @ok="saveSettings">
      <a-form v-if="settings" layout="vertical">
        <div class="grid grid-2">
          <a-form-item v-for="f in NUMBER_FIELDS" :key="f" :label="$t(`knowledge.task.field.${f}`)">
            <a-input-number v-model:value="(settings as any)[f]" :min="0" style="width: 100%" />
          </a-form-item>
          <a-form-item :label="$t('knowledge.task.field.quietHours')"><a-input v-model:value="settings.quietHours" placeholder="21:00-07:00" /></a-form-item>
          <a-form-item :label="$t('knowledge.task.field.ocrModel')"><a-input v-model:value="settings.ocrModel" /></a-form-item>
          <a-form-item :label="$t('knowledge.task.field.visionModel')" :extra="$t('knowledge.task.visionHint')">
            <a-input v-model:value="settings.visionModel" placeholder="qwen-vl-plus" allow-clear data-test="sync-vision-model" />
          </a-form-item>
          <a-form-item :label="$t('knowledge.task.field.operatorUnionId')"><a-input v-model:value="settings.operatorUnionId" /></a-form-item>
        </div>
        <a-checkbox v-model:checked="settings.ocrEnabled">{{ $t('knowledge.task.field.ocrEnabled') }}</a-checkbox>
        <div class="contextual">
          <a-checkbox v-model:checked="settings.contextualChunks" data-test="sync-contextual">{{ $t('knowledge.task.field.contextualChunks') }}</a-checkbox>
          <div class="text-3 small">{{ $t('knowledge.task.contextualHint') }}</div>
        </div>
        <div class="contextual">
          <a-checkbox v-model:checked="settings.imageText" :disabled="!settings.ocrEnabled" data-test="sync-image-text">{{ $t('knowledge.task.field.imageText') }}</a-checkbox>
          <div class="text-3 small">{{ $t('knowledge.task.imageTextHint') }}</div>
        </div>
        <div class="contextual">
          <a-checkbox v-model:checked="settings.fileSummary" data-test="sync-file-summary">{{ $t('knowledge.task.field.fileSummary') }}</a-checkbox>
          <div class="text-3 small">{{ $t('knowledge.task.fileSummaryHint') }}</div>
        </div>
      </a-form>
    </a-modal>
  </div>
</template>

<style scoped lang="less">
.contextual {
  margin-top: var(--space-3);
}
.ks {
  display: flex;
  flex-direction: column;
  gap: var(--space-4);
}
.ks-top {
  display: grid;
  grid-template-columns: 2fr 1fr;
  gap: var(--space-4);
}
.card {
  padding: var(--space-4) var(--space-6);
}
.b-head,
.toolbar {
  display: flex;
  align-items: center;
  gap: var(--space-2);
  margin-bottom: var(--space-3);
}
.spacer {
  flex: 1;
}
.b-meta {
  display: flex;
  gap: var(--space-4);
  font-size: 12px;
}
.b-apis {
  margin-top: var(--space-3);
}
.api-row {
  display: grid;
  grid-template-columns: 180px 1fr 60px;
  gap: var(--space-2);
  align-items: center;
}
.api-bar {
  height: 6px;
  background: var(--color-bg-sunken);
  border-radius: 3px;
  i {
    display: block;
    height: 6px;
    border-radius: 3px;
    background: var(--color-primary);
  }
}
.next-row {
  display: grid;
  grid-template-columns: 1fr auto auto;
  gap: var(--space-2);
  align-items: center;
  margin-top: var(--space-2);
}
.small {
  font-size: 12px;
}
.rel {
  margin-top: var(--space-2);
}
.mb {
  margin-bottom: var(--space-3);
}
.pipe {
  display: flex;
  gap: var(--space-3);
  margin-bottom: var(--space-4);
}
.pipe-node {
  flex: 1;
  padding: var(--space-3);
  border: 1px solid var(--color-border);
  border-radius: var(--radius-md);
  text-align: center;
  &.bad {
    border-color: var(--color-error);
  }
  strong {
    font-size: var(--fs-md);
  }
}
.err {
  color: var(--color-error);
}
.transfer {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: var(--space-4);
}
.tr-item {
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 4px;
  align-items: flex-start;
}
.hint {
  display: block;
  margin-top: var(--space-2);
}
.claim-key {
  margin-bottom: var(--space-3);
  word-break: break-all;
}
@media (max-width: 900px) {
  .transfer {
    grid-template-columns: 1fr;
  }
}
@media (max-width: 1100px) {
  .ks-top {
    grid-template-columns: 1fr;
  }
}
</style>
