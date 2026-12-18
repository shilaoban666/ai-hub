<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { message } from 'ant-design-vue'
import { SyncOutlined } from '@ant-design/icons-vue'
import { useI18n } from 'vue-i18n'
import { accessApi } from '@/api/system'
import type { AccessOverview, AccessUser, AuditEntry, RoleCode, RoleGroup } from '@/types/models'
import UserSelect from '@/components/UserSelect.vue'
import { useUserStore } from '@/stores/user'
import { fmtDateTime } from '@/utils/format'

defineOptions({ name: 'SystemAccess' })
const { t } = useI18n()
const me = useUserStore()
const overview = ref<AccessOverview | null>(null)
const groups = ref<RoleGroup[]>([])
const logs = ref<AuditEntry[]>([])
const syncing = ref(false)
const newUser = ref<string[]>([])
const newRole = ref<RoleCode>('auditor')

async function load() {
  const [o, g, l] = await Promise.all([accessApi.users(), accessApi.roleGroups().catch(() => []), accessApi.logs(50).catch(() => [])])
  overview.value = o
  groups.value = g
  logs.value = l
}
onMounted(load)

const roleOptions = computed(() => (overview.value?.roles ?? []).map((r) => ({ label: t(`role.${r.value}`), value: r.value })))
const myId = computed(() => (me.user?.id.startsWith('u:') ? me.user.id.slice(2) : ''))

async function grant(user: AccessUser | string, role: RoleCode | 'none' | 'auto') {
  const id = typeof user === 'string' ? user : user.userId
  await accessApi.grant(id, role)
  message.success(t('common.saved'))
  await load()
}
async function addGrant() {
  for (const id of newUser.value) await accessApi.grant(id, newRole.value)
  newUser.value = []
  message.success(t('common.saved'))
  await load()
}
async function grantRole(roleId: string | number, role: RoleCode | null) {
  await accessApi.grantRole(roleId, role)
  message.success(t('common.saved'))
  await load()
}
async function sync() {
  syncing.value = true
  try {
    const r = await accessApi.syncOrg()
    message.success(t('system.access.synced', { d: r.departments, u: r.users, l: r.left ?? 0 }))
    await load()
  } finally {
    syncing.value = false
  }
}
</script>

<template>
  <div class="access" data-test="system-access">
    <a-alert type="info" show-icon :message="$t('system.access.grantTip')" class="tip" />
    <section class="card">
      <div class="head">
        <h3 class="card-title">{{ $t('system.access.admins') }}</h3>
        <a-button :loading="syncing" data-test="sync-org" @click="sync"><SyncOutlined /> {{ $t('system.access.sync') }}</a-button>
      </div>
      <div class="add">
        <UserSelect v-model="newUser" style="flex: 1" />
        <a-select v-model:value="newRole" :options="roleOptions" style="width: 160px" />
        <a-button type="primary" :disabled="!newUser.length" data-test="grant-add" @click="addGrant">{{ $t('system.access.grant') }}</a-button>
      </div>
      <a-table :data-source="overview?.list ?? []" row-key="userId" :pagination="false" size="middle" :loading="!overview" data-test="access-table">
        <a-table-column key="name" :title="$t('common.name')">
          <template #default="{ record }">
            <strong>{{ record.name }}</strong>
            <a-tag v-if="record.isDingtalkAdmin" color="blue" class="ml">{{ $t('system.access.dingtalkAdmin') }}</a-tag>
            <div class="text-3 small">{{ record.deptName }} {{ record.title }}</div>
          </template>
        </a-table-column>
        <a-table-column key="role" :title="$t('system.access.role')" :width="220">
          <template #default="{ record }">
            <a-select
              :value="record.role ?? undefined"
              :options="roleOptions"
              :placeholder="$t('system.access.noGrant')"
              :disabled="record.userId === myId"
              style="width: 180px"
              @change="(v: any) => grant(record, v)"
            />
          </template>
        </a-table-column>
        <a-table-column key="source" :title="$t('system.access.source')" :width="110">
          <template #default="{ record }">
            <a-tag v-if="record.source" :color="record.source === 'manual' ? 'purple' : 'green'">{{ $t(`system.access.sources.${record.source}`) }}</a-tag>
          </template>
        </a-table-column>
        <a-table-column key="ops" :title="$t('common.actions')" :width="190">
          <template #default="{ record }">
            <template v-if="record.userId !== myId">
              <a-button v-if="record.source === 'manual'" type="link" size="small" @click="grant(record, 'auto')">{{ $t('system.access.restoreAuto') }}</a-button>
              <a-button v-if="record.role" type="link" size="small" danger @click="grant(record, 'none')">{{ $t('system.access.revoke') }}</a-button>
            </template>
            <span v-else class="text-3 small">{{ $t('system.access.self') }}</span>
          </template>
        </a-table-column>
      </a-table>
      <p class="text-3 small rule">{{ $t('system.access.autoRule') }}</p>
      <template v-if="overview?.unbound.length">
        <h4 class="sub">{{ $t('system.access.unbound') }}</h4>
        <a-tag v-for="u in overview.unbound" :key="u.account">{{ u.name || u.account }}（{{ $t(`role.${u.role}`) }}）</a-tag>
      </template>
    </section>

    <section class="card">
      <h3 class="card-title">{{ $t('system.access.roleGroups') }}</h3>
      <a-empty v-if="!groups.length" />
      <div v-for="g in groups" :key="String(g.groupId ?? g.name)" class="group">
        <div class="g-name">{{ g.name }}</div>
        <div class="roles">
          <div v-for="r in g.roles" :key="r.id" class="role" :data-test="`role-group-${r.id}`">
            <span>{{ r.name }}</span>
            <a-select
              :value="r.grant ?? undefined"
              :options="roleOptions"
              allow-clear
              :placeholder="$t('system.access.noGrant')"
              size="small"
              style="width: 150px"
              @change="(v: any) => grantRole(r.id, v ?? null)"
            />
          </div>
        </div>
      </div>
    </section>

    <section class="card">
      <h3 class="card-title">{{ $t('system.access.logs') }}</h3>
      <a-table :data-source="logs" row-key="id" size="small" :pagination="{ pageSize: 10 }">
        <a-table-column key="time" :title="$t('system.access.logCols.time')" :width="170">
          <template #default="{ record }">{{ fmtDateTime(record.createdAt) }}</template>
        </a-table-column>
        <a-table-column key="account" :title="$t('system.access.logCols.account')" data-index="account" :width="140" />
        <a-table-column key="action" :title="$t('system.access.logCols.action')" data-index="action" :width="160" />
        <a-table-column key="target" :title="$t('system.access.logCols.target')" data-index="target" />
      </a-table>
    </section>
  </div>
</template>

<style scoped lang="less">
.tip {
  margin-bottom: var(--space-4);
}
.card + .card {
  margin-top: var(--space-4);
}
.head {
  display: flex;
  justify-content: space-between;
  align-items: center;
}
.add {
  display: flex;
  gap: var(--space-2);
  margin: var(--space-3) 0;
}
.ml {
  margin-left: 6px;
}
.small {
  font-size: 12px;
}
.rule {
  margin-top: var(--space-2);
}
.sub {
  font-size: 13px;
  margin: var(--space-3) 0 var(--space-2);
}
.group {
  padding: var(--space-2) 0;
  border-bottom: 1px dashed var(--color-border);
}
.g-name {
  font-weight: 600;
  margin-bottom: 6px;
}
.roles {
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-3);
}
.role {
  display: flex;
  align-items: center;
  gap: var(--space-2);
}
</style>
