<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { message, Modal } from 'ant-design-vue'
import { DeleteOutlined, EyeOutlined, LockOutlined, RollbackOutlined } from '@ant-design/icons-vue'
import { useI18n } from 'vue-i18n'
import { memoryApi, robotApi } from '@/api/robot'
import { BizError } from '@/utils/request'
import type { MemoryConfig, MemoryEntry, MemoryStats, MemoryUserDetail, MemoryUserRow, ModelInfo } from '@/types/models'
import FooterToolbar from '@/components/FooterToolbar.vue'
import MemoryGovernance from './MemoryGovernance.vue'
import UserSelect from '@/components/UserSelect.vue'
import { askReauth } from '@/components/ReauthModal'
import { useDirtyGuard } from '@/composables/useDirtyGuard'
import { usePermission } from '@/composables/usePermission'
import { fmtDateTime, fmtNumber, fmtPercent } from '@/utils/format'

defineOptions({ name: 'RobotMemory' })
const { t, tm } = useI18n()
const { has } = usePermission()
const canEdit = computed(() => has('robot:edit'))

const conf = ref<MemoryConfig | null>(null)
const snapshot = ref('')
const saving = ref(false)
const stats = ref<MemoryStats | null>(null)
const chatModels = ref<ModelInfo[]>([])
const { dirty } = useDirtyGuard(conf, snapshot)

async function loadStats() {
  stats.value = await memoryApi.stats().catch(() => null)
}
onMounted(async () => {
  const c = await memoryApi.config()
  conf.value = c
  snapshot.value = JSON.stringify(c)
  loadStats()
  loadUsers()
  chatModels.value = (await robotApi.models().catch(() => [])).filter((m) => m.kind === 'chat')
})

async function save() {
  if (!conf.value) return
  saving.value = true
  try {
    conf.value = await memoryApi.saveConfig(conf.value)
    snapshot.value = JSON.stringify(conf.value)
    message.success(t('common.saved'))
    governance.value?.load()
  } finally {
    saving.value = false
  }
}
function reset() {
  conf.value = JSON.parse(snapshot.value)
}

type BadgeStatus = 'default' | 'success' | 'error'
const hotState = computed<{ color: BadgeStatus; text: string }>(() => {
  const h = stats.value?.hotStore
  if (!h || h.backend === 'none') return { color: 'default', text: t('robot.memory.hotNone') }
  return h.available ? { color: 'success', text: `${t('robot.memory.hotOk')} · ${h.backend}` } : { color: 'error', text: t('robot.memory.hotDown') }
})
const cacheHit = computed(() => {
  const r = stats.value?.runtime
  return r?.recalls ? fmtPercent((r.cache_hits ?? 0) / r.recalls) : '-'
})
const governance = ref<InstanceType<typeof MemoryGovernance>>()
const MODES = ['normal', 'readonly', 'off'] as const
const commandList = computed(() => (tm('robot.memory.cmdList') as unknown as string[]) ?? [])

// ---------- 员工列表 ----------
const keyword = ref('')
const users = ref<MemoryUserRow[]>([])
const total = ref(0)
const page = ref(1)
const loadingUsers = ref(false)
async function loadUsers() {
  loadingUsers.value = true
  try {
    const res = await memoryApi.users({ keyword: keyword.value.trim(), page: page.value, pageSize: 10 })
    users.value = res.list
    total.value = res.total
  } finally {
    loadingUsers.value = false
  }
}
function onPage(p: number) {
  page.value = p
  loadUsers()
}
function search() {
  page.value = 1
  loadUsers()
}
const userColumns = computed(() => [
  { title: t('common.name'), dataIndex: 'name', key: 'name' },
  { title: t('robot.memory.count'), dataIndex: 'count', key: 'count', width: 90 },
  { title: t('robot.memory.updatedAt'), key: 'updatedAt', width: 170 },
  { title: t('common.actions'), key: 'actions', width: 160 },
])

const detail = ref<MemoryUserDetail | null>(null)
const opening = ref<string>()
async function view(row: MemoryUserRow) {
  const proof = await askReauth()
  if (!proof) return
  opening.value = row.userId
  try {
    detail.value = await memoryApi.userItems(row.userId, proof)
  } catch (e) {
    message.error((e as BizError).message)
  } finally {
    opening.value = undefined
  }
}
function clearUser(row: MemoryUserRow) {
  Modal.confirm({
    title: t('robot.memory.clearConfirm', { name: row.name || row.userId }),
    okType: 'danger',
    onOk: async () => {
      const res = await memoryApi.clearUser(row.userId)
      message.success(t('robot.memory.cleared', { n: res.deleted }))
      loadUsers()
      loadStats()
    },
  })
}
function deleteItem(item: MemoryEntry) {
  const d = detail.value
  if (!d) return
  Modal.confirm({
    title: t('robot.memory.deleteConfirm'),
    content: item.content,
    okType: 'danger',
    onOk: async () => {
      await memoryApi.deleteItem(d.userId, item.id)
      d.items = d.items.filter((x) => x.id !== item.id)
      loadUsers()
      loadStats()
    },
  })
}
const KIND_COLOR: Record<string, string> = { preference: 'blue', work: 'green', fact: 'default', avoid: 'orange' }

/** 冷层历史版本 → 恢复为生效记忆（后端重新过守门，同槽位替换当前值） */
const restoring = ref<string>()
async function restore(key: string, item: MemoryEntry) {
  const d = detail.value
  if (!d) return
  restoring.value = item.id
  try {
    const res = await memoryApi.restore(d.userId, key, item.id)
    if (!['added', 'updated'].includes(res.status) || !res.id) {
      message.info(t('robot.memory.restoreExists'))
      return
    }
    message.success(t('robot.memory.restoredOk'))
    // 同槽位（如工作职责）恢复后替换当前值
    const rest = d.items.filter((x) => !(item.slot && x.slot === item.slot))
    d.items = [...rest, { ...item, id: res.id, source: 'admin', updatedAt: new Date().toISOString() }]
    loadUsers()
    loadStats()
  } finally {
    restoring.value = undefined
  }
}
</script>

<template>
  <div class="memory-page" data-test="robot-memory">
    <a-skeleton v-if="!conf" active :paragraph="{ rows: 10 }" class="card" />
    <div v-else class="layout">
      <div class="main">
        <a-form layout="vertical" class="form" :disabled="!canEdit">
          <section class="card">
            <div class="head">
              <div>
                <h3 class="card-title">{{ $t('robot.memory.title') }}</h3>
                <p class="text-3 desc">{{ $t('robot.memory.desc') }}</p>
              </div>
              <label class="flex"><a-switch v-model:checked="conf.enabled" data-test="memory-enabled" /> {{ $t('robot.memory.enabled') }}</label>
            </div>
            <div class="switches">
              <label class="flex">
                <a-switch v-model:checked="conf.groupChats" size="small" data-test="memory-group" />
                <span>{{ $t('robot.memory.groupChats') }}</span>
                <span class="text-3 small">{{ $t('robot.memory.groupChatsHint') }}</span>
              </label>
              <label class="flex">
                <a-switch v-model:checked="conf.autoExtract" size="small" data-test="memory-auto" />
                <span>{{ $t('robot.memory.autoExtract') }}</span>
                <span class="text-3 small">{{ $t('robot.memory.autoExtractHint') }}</span>
              </label>
            </div>
            <div v-if="conf.autoExtract" class="grid2 mt">
              <a-form-item :label="$t('robot.memory.pilotUsers')" :extra="$t('robot.memory.pilotHint')">
                <UserSelect v-model="conf.pilotUsers" />
              </a-form-item>
              <a-form-item :label="$t('robot.memory.extractModel')">
                <a-select v-model:value="conf.extractModelId" data-test="memory-model">
                  <a-select-option value="">{{ $t('robot.memory.followPrimary') }}</a-select-option>
                  <a-select-option v-for="m in chatModels" :key="m.id" :value="m.id">{{ m.name }}</a-select-option>
                </a-select>
              </a-form-item>
            </div>
          </section>

          <section class="card">
            <h3 class="card-title">{{ $t('robot.memory.limits') }}</h3>
            <div class="grid3">
              <a-form-item :label="$t('robot.memory.maxItems')">
                <a-input-number v-model:value="conf.maxItems" :min="1" :max="200" class="w-full" data-test="memory-max" />
              </a-form-item>
              <a-form-item :label="$t('robot.memory.budgetTokens')">
                <a-input-number v-model:value="conf.budgetTokens" :min="0" :max="2000" :step="50" class="w-full" />
              </a-form-item>
              <a-form-item :label="$t('robot.memory.ttlDays')" :extra="$t('robot.memory.ttlHint')">
                <a-input-number v-model:value="conf.ttlDays" :min="0" :max="3650" class="w-full" />
              </a-form-item>
            </div>
            <a-form-item :label="$t('robot.memory.optOutUsers')">
              <UserSelect v-model="conf.optOutUsers" />
            </a-form-item>
            <a-form-item :label="$t('robot.memory.blockedWords')" :extra="$t('robot.memory.blockedHint')">
              <a-select v-model:value="conf.blockedWords" mode="tags" :token-separators="[',', '，', '、']" data-test="memory-blocked" />
            </a-form-item>
          </section>

          <section class="card">
            <h3 class="card-title">{{ $t('robot.memory.lifecycle') }}</h3>
            <div class="switches">
              <label class="flex">
                <a-switch v-model:checked="conf.reflect" size="small" data-test="memory-reflect" />
                <span>{{ $t('robot.memory.reflect') }}</span>
                <span class="text-3 small">{{ $t('robot.memory.reflectHint') }}</span>
              </label>
              <label class="flex">
                <a-switch v-model:checked="conf.reflectLLM" size="small" :disabled="!conf.reflect" />
                <span>{{ $t('robot.memory.reflectLLM') }}</span>
                <span class="text-3 small">{{ $t('robot.memory.reflectLLMHint') }}</span>
              </label>
            </div>
            <div v-if="conf.reflect && conf.reflectLLM" class="grid2 mt">
              <a-form-item :label="$t('robot.memory.reflectMinFacts')">
                <a-input-number v-model:value="conf.reflectMinFacts" :min="2" :max="200" class="w-full" />
              </a-form-item>
              <a-form-item :label="$t('robot.memory.reflectModel')">
                <a-select v-model:value="conf.reflectModelId">
                  <a-select-option value="">{{ $t('robot.memory.followPrimary') }}</a-select-option>
                  <a-select-option v-for="m in chatModels" :key="m.id" :value="m.id">{{ m.name }}</a-select-option>
                </a-select>
              </a-form-item>
            </div>
            <div class="grid3 mt">
              <a-form-item :label="$t('robot.memory.decayDays')" :extra="$t('robot.memory.decayHint')">
                <a-input-number v-model:value="conf.decayDays" :min="0" :max="3650" class="w-full" />
              </a-form-item>
              <a-form-item :label="$t('robot.memory.archiveAfterDays')" :extra="$t('robot.memory.archiveHint')">
                <a-input-number v-model:value="conf.archiveAfterDays" :min="1" :max="3650" class="w-full" />
              </a-form-item>
              <a-form-item :label="$t('robot.memory.chatArchiveDays')" :extra="$t('robot.memory.chatArchiveHint')">
                <a-input-number v-model:value="conf.chatArchiveDays" :min="0" :max="3650" class="w-full" data-test="memory-chat-archive" />
              </a-form-item>
            </div>
          </section>

          <section class="card">
            <h3 class="card-title">{{ $t('robot.memory.governance') }}</h3>
            <a-form-item :label="$t('robot.memory.mode')" :extra="$t('robot.memory.modeHint')">
              <a-radio-group v-model:value="conf.mode" button-style="solid" data-test="memory-mode">
                <a-radio-button v-for="m in MODES" :key="m" :value="m">{{ $t(`robot.memory.modes.${m}`) }}</a-radio-button>
              </a-radio-group>
            </a-form-item>
            <div class="grid3">
              <a-form-item :label="$t('robot.memory.writesPerHour')" :extra="$t('robot.memory.zeroUnlimited')">
                <a-input-number v-model:value="conf.writesPerHour" :min="0" :max="1000" class="w-full" />
              </a-form-item>
              <a-form-item :label="$t('robot.memory.llmDailyTokens')" :extra="$t('robot.memory.zeroUnlimited')">
                <a-input-number v-model:value="conf.llmDailyTokens" :min="0" :max="100000000" :step="10000" class="w-full" />
              </a-form-item>
              <a-form-item :label="$t('robot.memory.alertRecallP95Ms')">
                <a-input-number v-model:value="conf.alertRecallP95Ms" :min="5" :max="10000" class="w-full" addon-after="ms" />
              </a-form-item>
            </div>
            <a-form-item :label="$t('robot.memory.alertUserIds')" :extra="$t('robot.memory.alertHint')">
              <UserSelect v-model="conf.alertUserIds" />
            </a-form-item>
          </section>
        </a-form>

        <section class="card" data-test="memory-users">
          <div class="head">
            <h3 class="card-title">{{ $t('robot.memory.usersTitle') }}</h3>
            <a-input-search v-model:value="keyword" :placeholder="$t('robot.memory.searchPh')" allow-clear class="search" @search="search" />
          </div>
          <p class="text-3 small"><LockOutlined /> {{ $t('robot.memory.privacyHint') }}</p>
          <a-table
            :columns="userColumns"
            :data-source="users"
            row-key="userId"
            size="small"
            :loading="loadingUsers"
            :pagination="{ current: page, pageSize: 10, total, showSizeChanger: false, onChange: onPage }"
          >
            <template #bodyCell="{ column, record }">
              <template v-if="column.key === 'name'">
                {{ record.name || record.userId }} <span class="text-3 small">{{ record.deptName }}</span>
              </template>
              <template v-else-if="column.key === 'updatedAt'">{{ fmtDateTime(record.updatedAt) }}</template>
              <template v-else-if="column.key === 'actions'">
                <template v-if="canEdit">
                  <a-button type="link" size="small" :loading="opening === record.userId" data-test="memory-view" @click="view(record as MemoryUserRow)">
                    <EyeOutlined /> {{ $t('robot.memory.view') }}
                  </a-button>
                  <a-button type="link" size="small" danger @click="clearUser(record as MemoryUserRow)">{{ $t('robot.memory.clear') }}</a-button>
                </template>
                <span v-else class="text-3">-</span>
              </template>
            </template>
          </a-table>
        </section>

        <MemoryGovernance ref="governance" :can-edit="canEdit" class="gov" />
      </div>

      <aside class="side">
        <section class="card" data-test="memory-stats">
          <h3 class="card-title">{{ $t('robot.memory.stats') }}</h3>
          <a-skeleton v-if="!stats" active :paragraph="{ rows: 4 }" />
          <template v-else>
            <div class="nums">
              <div><span class="text-3">{{ $t('robot.memory.total') }}</span><strong data-test="memory-total">{{ fmtNumber(stats.total) }}</strong></div>
              <div><span class="text-3">{{ $t('robot.memory.users') }}</span><strong>{{ fmtNumber(stats.users) }}</strong></div>
              <div><span class="text-3">{{ $t('robot.memory.used') }}</span><strong>{{ fmtNumber(stats.used) }}</strong></div>
              <div><span class="text-3">{{ $t('robot.memory.optOut') }}</span><strong>{{ fmtNumber(stats.optOut) }}</strong></div>
            </div>
            <ul class="stat-list">
              <li v-for="(n, k) in stats.byKind" :key="k"><span>{{ $t(`robot.memory.kinds.${k}`) }}</span><strong>{{ n }}</strong></li>
              <li v-for="(n, k) in stats.bySource" :key="`s-${k}`"><span>{{ $t(`robot.memory.sources.${k}`) }}</span><strong>{{ n }}</strong></li>
              <li><span>{{ $t('robot.memory.hot') }}</span><a-badge :status="hotState.color" :text="hotState.text" /></li>
              <li><span>{{ $t('robot.memory.cacheHit') }}</span><strong>{{ cacheHit }}</strong></li>
              <li><span>{{ $t('robot.memory.lastCleanup') }}</span><span>{{ stats.lastCleanup ? fmtDateTime(stats.lastCleanup) : '-' }}</span></li>
            </ul>
          </template>
        </section>
        <section class="card">
          <h3 class="card-title">{{ $t('robot.memory.commands') }}</h3>
          <ul class="cmds">
            <li v-for="c in commandList" :key="c"><code>{{ c }}</code></li>
          </ul>
        </section>
      </aside>
    </div>

    <a-drawer
      :open="!!detail"
      :title="detail ? $t('robot.memory.detailTitle', { name: detail.name || detail.userId }) : ''"
      :width="640"
      data-test="memory-detail"
      @close="detail = null"
    >
      <template v-if="detail">
        <a-alert v-if="detail.optOut" type="info" show-icon :message="$t('robot.memory.optedOut')" class="mb" />
        <a-empty v-if="!detail.items.length" />
        <div v-for="item in detail.items" :key="item.id" class="item" data-test="memory-item">
          <div class="item-head">
            <a-tag :color="KIND_COLOR[item.kind]">{{ $t(`robot.memory.kinds.${item.kind}`) }}</a-tag>
            <span class="text-3 small">{{ $t(`robot.memory.sources.${item.source}`) }}</span>
            <a-button v-if="canEdit" type="text" danger size="small" class="del" @click="deleteItem(item)"><DeleteOutlined /></a-button>
          </div>
          <div class="item-content">{{ item.content }}</div>
          <div class="text-3 small meta">
            {{ $t('robot.memory.useCount') }} {{ item.useCount }} ·
            {{ $t('robot.memory.lastUsed') }} {{ item.lastUsedAt ? fmtDateTime(item.lastUsedAt) : '-' }} ·
            {{ $t('robot.memory.expiresAt') }} {{ item.expiresAt ? fmtDateTime(item.expiresAt) : $t('robot.memory.never') }}
          </div>
        </div>
        <p v-if="detail.recalls?.length" class="text-3 small mt">{{ $t('robot.memory.recalls', { n: detail.recalls.length, at: fmtDateTime(detail.recalls[0].at) }) }}</p>
        <template v-if="detail.archived?.length">
          <h4 class="sub">{{ $t('robot.memory.archived') }}</h4>
          <p class="text-3 small">{{ $t('robot.memory.archivedHint') }}</p>
          <template v-for="pack in detail.archived" :key="pack.key">
            <div v-for="item in pack.items" :key="item.id" class="item archived" data-test="memory-archived">
              <div class="item-head">
                <a-tag :color="KIND_COLOR[item.kind]">{{ $t(`robot.memory.kinds.${item.kind}`) }}</a-tag>
                <span class="text-3 small">{{ $t(`robot.memory.statuses.${item.status}`, item.status) }} · {{ fmtDateTime(item.updatedAt) }}</span>
                <a-button v-if="canEdit" type="link" size="small" class="del" :loading="restoring === item.id" @click="restore(pack.key, item)">
                  <RollbackOutlined /> {{ $t('robot.memory.restore') }}
                </a-button>
              </div>
              <div class="item-content">{{ item.content }}</div>
            </div>
          </template>
        </template>
      </template>
    </a-drawer>
    <FooterToolbar :visible="dirty && canEdit" :saving="saving" @save="save" @reset="reset" />
  </div>
</template>

<style scoped lang="less">
.memory-page {
  padding-bottom: 72px;
}
.layout {
  display: grid;
  grid-template-columns: minmax(0, 1fr) 340px;
  gap: var(--space-4);
  align-items: start;
}
@media (max-width: 1200px) {
  .layout {
    grid-template-columns: 1fr;
  }
}
.main .card + .card,
.form .card + .card,
.side .card + .card {
  margin-top: var(--space-4);
}
.form + .card,
.gov {
  margin-top: var(--space-4);
}
.sub {
  margin: var(--space-4) 0 var(--space-1);
}
.archived .item-content {
  color: var(--color-text-3);
}
.head {
  display: flex;
  justify-content: space-between;
  align-items: flex-start;
  gap: var(--space-4);
}
.desc {
  margin: 4px 0 0;
}
.switches {
  display: flex;
  flex-direction: column;
  gap: var(--space-2);
  margin-top: var(--space-3);
  .flex {
    gap: var(--space-2);
    flex-wrap: wrap;
  }
}
.grid2 {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 0 var(--space-4);
}
.grid3 {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 0 var(--space-4);
}
@media (max-width: 760px) {
  .grid2,
  .grid3 {
    grid-template-columns: 1fr;
  }
}
.w-full {
  width: 100%;
}
.mt {
  margin-top: var(--space-3);
}
.mb {
  margin-bottom: var(--space-3);
}
.small {
  font-size: 12px;
}
.search {
  width: 220px;
}
.nums {
  display: grid;
  grid-template-columns: repeat(2, 1fr);
  gap: var(--space-3);
  margin-bottom: var(--space-3);
  div {
    display: flex;
    flex-direction: column;
  }
  strong {
    font-size: var(--fs-md);
  }
}
.stat-list {
  list-style: none;
  padding: 0;
  margin: 0;
  li {
    display: flex;
    justify-content: space-between;
    padding: 6px 0;
    border-bottom: 1px dashed var(--color-border);
  }
}
.cmds {
  margin: 0;
  padding-left: 18px;
  li + li {
    margin-top: 6px;
  }
}
.item {
  padding: var(--space-3) 0;
  border-bottom: 1px solid var(--color-border);
}
.item-head {
  display: flex;
  align-items: center;
  gap: var(--space-2);
  .del {
    margin-left: auto;
  }
}
.item-content {
  margin: 6px 0 4px;
  white-space: pre-wrap;
  word-break: break-all;
}
</style>
