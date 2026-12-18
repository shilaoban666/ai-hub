<script setup lang="ts">
/** 组织与员工 → 员工：左侧部门树（在职 / 近 30 天活跃人数），右侧员工表；详情抽屉里改岗位族、分析豁免。
 *  档案字段来自钉钉通讯录（只读，每天对账）；投入度相关只给汇总口径，不展示提问原文。 */
import { computed, onDeactivated, onMounted, ref, watch } from 'vue'
import { message } from 'ant-design-vue'
import { useI18n } from 'vue-i18n'
import { SearchOutlined, SyncOutlined } from '@ant-design/icons-vue'
import { orgApi } from '@/api/org'
import type { DeptNode } from '@/types/models'
import type { DeptStats, EmployeeDetail, EmployeeProfile, JobFamily } from '@/types/insight'
import { usePermission } from '@/composables/usePermission'
import { useOrgStore } from '@/stores/org'
import DeptAliasModal from './components/DeptAliasModal.vue'
import { BizError } from '@/utils/request'
import { fmtDate, fmtDateTime, fmtPercent } from '@/utils/format'

defineOptions({ name: 'OrgEmployees' })
const { t } = useI18n()
const { has } = usePermission()
const canEdit = computed(() => has('system:edit'))
const org = useOrgStore()

const stats = ref<DeptStats>({})
const families = ref<JobFamily[]>([])
const deptId = ref<string>('')
const keyword = ref('')
const familyId = ref<string>('')
const excludedOnly = ref(false)
const aliasOpen = ref(false)
const rows = ref<EmployeeProfile[]>([])
const total = ref(0)
const page = ref(1)
const loading = ref(false)

async function load() {
  loading.value = true
  try {
    const res = await orgApi.employees({ keyword: keyword.value.trim() || undefined, deptId: deptId.value || undefined,
      jobFamilyId: familyId.value || undefined, excluded: excludedOnly.value ? 'true' : undefined, page: page.value, pageSize: 20 })
    rows.value = res.list
    total.value = res.total
  } finally {
    loading.value = false
  }
}
function search() {
  page.value = 1
  load()
}
watch([deptId, familyId, excludedOnly], search)

// 部门职责（docs/25 §5）：选中部门时可编辑，机器人回答「某部门管什么」「某领导负责什么」时引用
const duties = ref<Record<string, string>>({})
const duty = ref('')
const dutySaving = ref(false)
watch(deptId, (id) => (duty.value = duties.value[id] ?? ''))
async function saveDuty() {
  dutySaving.value = true
  try {
    duties.value = await orgApi.saveDuty(deptId.value, duty.value.trim())
    message.success(t('org.dutySaved'))
  } finally {
    dutySaving.value = false
  }
}
onMounted(async () => {
  orgApi.duties().then((d) => (duties.value = d)).catch(() => undefined)
  org.ensure()
  ;[stats.value, families.value] = await Promise.all([orgApi.deptStats().catch(() => ({})), orgApi.families().then((r) => r.list).catch(() => [])])
  await load()
})

/** 部门树：本部门 + 下级累加的人数 */
const tree = computed(() => {
  const walk = (list: DeptNode[]): any[] => list.map((d) => {
    const children = d.children ? walk(d.children) : []
    const own = stats.value[d.id] ?? { members: 0, active30d: 0 }
    const members = own.members + children.reduce((s: number, c: any) => s + c.members, 0)
    const active = own.active30d + children.reduce((s: number, c: any) => s + c.active, 0)
    return { key: d.id, title: d.name, members, active, children: children.length ? children : undefined }
  })
  return walk(org.depts)
})

const columns = computed(() => [
  { title: t('common.name'), key: 'name', width: 160 },
  { title: t('org.dept'), dataIndex: 'deptName', key: 'dept' },
  { title: t('org.title'), dataIndex: 'title', key: 'title', width: 120 },
  { title: t('org.family'), key: 'family', width: 120 },
  { title: t('org.hiredAt'), key: 'hiredAt', width: 110 },
  { title: t('org.lastActive'), key: 'lastActiveAt', width: 160 },
  { title: t('org.questions'), dataIndex: 'questionCount', key: 'questions', width: 90 },
  { title: t('common.status'), key: 'status', width: 110 },
])

// ---------- 详情 ----------
const detail = ref<EmployeeDetail | null>(null)
// 本页被 KeepAlive 缓存：切到其它页签时关掉详情抽屉，否则抽屉（挂在 body 上）会盖住新页面
onDeactivated(() => { detail.value = null })
const saving = ref(false)
async function open(row: EmployeeProfile) {
  detail.value = await orgApi.employee(row.id)
}
async function save(body: { jobFamilyId?: string; analyticsExcluded?: boolean }) {
  if (!detail.value) return
  saving.value = true
  try {
    const updated = await orgApi.updateEmployee(detail.value.id, body)
    Object.assign(detail.value, updated)
    const i = rows.value.findIndex((r) => r.id === updated.id)
    if (i >= 0) rows.value[i] = updated
    message.success(t('common.saved'))
  } catch (e) {
    message.error((e as BizError).message)
  } finally {
    saving.value = false
  }
}
const USAGE = ['activeDays', 'bizShare', 'specificity', 'breadth', 'roleCoverage'] as const
</script>

<template>
  <div class="org-employees" data-test="org-employees">
    <aside class="card tree">
      <div class="tree-head">
        <strong>{{ $t('org.depts') }}</strong>
        <a-button v-if="deptId" type="link" size="small" @click="deptId = ''">{{ $t('common.all') }}</a-button>
      </div>
      <a-tree
        :tree-data="tree"
        :selected-keys="deptId ? [deptId] : []"
        block-node
        default-expand-all
        data-test="org-tree"
        @select="(keys: (string | number)[]) => (deptId = String(keys[0] ?? ''))"
      >
        <template #title="{ title, members, active }">
          <span>{{ title }}</span>
          <span class="text-3 small"> {{ members }} · {{ $t('org.activeN', { n: active }) }}</span>
        </template>
      </a-tree>
    </aside>
    <section class="card main">
      <div v-if="deptId" class="duty" data-test="org-duty">
        <div class="text-2 small">{{ $t('org.duty') }} <span class="text-3">{{ $t('org.dutyHint') }}</span></div>
        <div class="duty-row">
          <a-textarea v-model:value="duty" :auto-size="{ minRows: 1, maxRows: 4 }" :maxlength="300" :disabled="!canEdit" :placeholder="$t('org.dutyPh')" data-test="org-duty-text" />
          <a-button v-if="canEdit" :loading="dutySaving" :disabled="duty.trim() === (duties[deptId] ?? '')" data-test="org-duty-save" @click="saveDuty">{{ $t('common.save') }}</a-button>
        </div>
      </div>
      <div class="toolbar">
        <a-input v-model:value="keyword" allow-clear :placeholder="$t('org.searchPh')" style="width: 220px" @press-enter="search">
          <template #prefix><SearchOutlined /></template>
        </a-input>
        <a-select v-model:value="familyId" style="width: 160px" :options="[{ value: '', label: $t('org.allFamilies') }, { value: 'none', label: $t('org.noFamily') }, ...families.map((f) => ({ value: f.id, label: f.name }))]" />
        <a-checkbox v-model:checked="excludedOnly">{{ $t('org.excludedOnly') }}</a-checkbox>
        <span class="spacer" />
        <a-button size="small" data-test="org-alias-open" @click="aliasOpen = true">{{ $t('org.aliases') }}</a-button>
        <span class="text-3 small"><SyncOutlined /> {{ $t('org.syncHint') }}</span>
      </div>
      <a-table
        :columns="columns"
        :data-source="rows"
        row-key="id"
        size="small"
        :loading="loading"
        :custom-row="(r: EmployeeProfile) => ({ onClick: () => open(r), style: 'cursor: pointer' })"
        :pagination="{ current: page, pageSize: 20, total, showSizeChanger: false, onChange: (p: number) => { page = p; load() } }"
      >
        <template #bodyCell="{ column, record }">
          <template v-if="column.key === 'name'">
            <span class="avatar" :style="{ background: record.avatarColor }">{{ record.name.slice(-2) }}</span> {{ record.name }}
          </template>
          <template v-else-if="column.key === 'family'">
            {{ record.jobFamily || '-' }} <span v-if="record.jobFamily && !record.jobFamilyManual" class="text-3 small">{{ $t('org.auto') }}</span>
          </template>
          <template v-else-if="column.key === 'hiredAt'">{{ record.hiredAt ? fmtDate(record.hiredAt) : '-' }}</template>
          <template v-else-if="column.key === 'lastActiveAt'">{{ record.lastActiveAt ? fmtDateTime(record.lastActiveAt) : $t('org.never') }}</template>
          <template v-else-if="column.key === 'status'">
            <a-tag v-if="record.analyticsExcluded">{{ $t('org.excluded') }}</a-tag>
            <a-tag v-else-if="!record.active" color="default">{{ $t('org.left') }}</a-tag>
            <span v-else class="text-3">-</span>
          </template>
        </template>
      </a-table>
    </section>

    <DeptAliasModal v-model:open="aliasOpen" :can-edit="canEdit" />
    <a-drawer :open="!!detail" :title="detail?.name" :width="560" data-test="org-detail" @close="detail = null">
      <template v-if="detail">
        <a-descriptions :column="2" size="small" bordered>
          <a-descriptions-item :label="$t('org.dept')" :span="2">{{ detail.deptPath || detail.deptName }}</a-descriptions-item>
          <a-descriptions-item :label="$t('org.title')">{{ detail.title || '-' }}</a-descriptions-item>
          <a-descriptions-item :label="$t('org.jobNo')">{{ detail.jobNo || '-' }}</a-descriptions-item>
          <a-descriptions-item :label="$t('org.hiredAt')">{{ detail.hiredAt ? fmtDate(detail.hiredAt) : '-' }}</a-descriptions-item>
          <a-descriptions-item :label="$t('org.lastActive')">{{ detail.lastActiveAt ? fmtDateTime(detail.lastActiveAt) : $t('org.never') }}</a-descriptions-item>
          <a-descriptions-item :label="$t('org.memories')">
            <router-link :to="{ name: 'memory-items', query: { keyword: detail.name } }">{{ detail.memoryCount }}</router-link>
          </a-descriptions-item>
          <a-descriptions-item :label="$t('org.syncedAt')">{{ detail.syncedAt ? fmtDateTime(detail.syncedAt) : '-' }}</a-descriptions-item>
        </a-descriptions>
        <h4 class="sub">{{ $t('org.settings') }}</h4>
        <a-form layout="vertical">
          <a-form-item :label="$t('org.family')" :extra="$t('org.familyHint')">
            <a-select :value="detail.jobFamilyManual ? detail.jobFamilyId : ''" :disabled="!canEdit || saving" data-test="org-family"
                      :options="[{ value: '', label: $t('org.familyAuto', { name: detail.jobFamilyManual ? '' : detail.jobFamily || $t('org.noFamily') }) }, ...families.map((f) => ({ value: f.id, label: f.name }))]"
                      @change="(v: any) => save({ jobFamilyId: String(v ?? '') })" />
          </a-form-item>
          <a-form-item :extra="$t('org.excludeHint')">
            <a-switch :checked="detail.analyticsExcluded" :disabled="!canEdit" :loading="saving" size="small" data-test="org-exclude"
                      @change="(v: any) => save({ analyticsExcluded: !!v })" />
            <span class="ml">{{ $t('org.exclude') }}</span>
          </a-form-item>
        </a-form>
        <h4 class="sub">{{ $t('org.usage') }}</h4>
        <a-empty v-if="!detail.usage" :description="detail.analyticsExcluded ? $t('org.usageExcluded') : $t('common.noData')" />
        <template v-else>
          <div class="usage">
            <div><span class="text-3">{{ $t('org.bizQuestions') }}</span><strong>{{ detail.usage.bizQuestions }}</strong></div>
            <div><span class="text-3">{{ $t('org.effective') }}</span><strong>{{ detail.usage.effective }}</strong></div>
            <div><span class="text-3">{{ $t('insight.engage.index') }}</span><strong>{{ detail.usage.index ?? '-' }}</strong></div>
          </div>
          <ul class="raw">
            <li v-for="k in USAGE" :key="k"><span>{{ $t(`insight.weight.${k}`) }}</span><strong>{{ fmtPercent(detail.usage.raw[k]) }}</strong></li>
          </ul>
          <router-link :to="{ name: 'analysis-user-profile', params: { userId: detail.id } }">{{ $t('org.toProfile') }} →</router-link>
        </template>
      </template>
    </a-drawer>
  </div>
</template>

<style scoped lang="less">
.duty {
  margin-bottom: var(--space-3);
}
.duty-row {
  display: flex;
  gap: var(--space-2);
  margin-top: 4px;
}
.org-employees {
  display: grid;
  grid-template-columns: 280px minmax(0, 1fr);
  gap: var(--space-4);
  align-items: start;
}
@media (max-width: 1000px) {
  .org-employees {
    grid-template-columns: 1fr;
  }
}
.tree {
  max-height: calc(100vh - 220px);
  overflow: auto;
}
.tree-head {
  display: flex;
  justify-content: space-between;
  align-items: center;
  margin-bottom: var(--space-2);
}
.toolbar {
  display: flex;
  align-items: center;
  gap: var(--space-2);
  flex-wrap: wrap;
  margin-bottom: var(--space-3);
}
.spacer {
  flex: 1;
}
.avatar {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 24px;
  height: 24px;
  border-radius: 50%;
  color: #fff;
  font-size: 11px;
}
.sub {
  margin: var(--space-5, 20px) 0 var(--space-2);
}
.ml {
  margin-left: 8px;
}
.usage {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: var(--space-3);
  div {
    display: flex;
    flex-direction: column;
  }
  strong {
    font-size: 20px;
  }
}
.raw {
  list-style: none;
  padding: 0;
  li {
    display: flex;
    justify-content: space-between;
    padding: 4px 0;
    border-bottom: 1px dashed var(--color-border, #eee);
  }
}
</style>
