<script setup lang="ts">
import { computed, onMounted, reactive, ref, watch } from 'vue'
import { useRouter } from 'vue-router'
import { message, Modal, type FormInstance } from 'ant-design-vue'
import type { Rule } from 'ant-design-vue/es/form'
import { PlusOutlined, ApiOutlined, DeleteOutlined, EditOutlined } from '@ant-design/icons-vue'
import { useI18n } from 'vue-i18n'
import type { EChartsOption } from 'echarts'
import { robotApi } from '@/api/robot'
import type { ApiKey, Provider, QuotaConfig, RankItem, TokenSummary, TokenTrendPoint } from '@/types/models'
import StatCard from '@/components/StatCard.vue'
import BaseChart from '@/components/BaseChart.vue'
import SecretText from '@/components/SecretText.vue'
import UserSelect from '@/components/UserSelect.vue'
import { askReauth } from '@/components/ReauthModal'
import { usePermission } from '@/composables/usePermission'
import { BizError } from '@/utils/request'
import { fmtCompact, fmtDateTime, fmtNumber } from '@/utils/format'

defineOptions({ name: 'RobotToken' })
const { t } = useI18n()
const router = useRouter()
const { has } = usePermission()
const canEdit = computed(() => has('robot:edit'))

const summary = ref<TokenSummary | null>(null)
const trend = ref<TokenTrendPoint[]>([])
const trendLoading = ref(false)
const providerFilter = ref<string>()
const providers = ref<Provider[]>([])
const keys = ref<ApiKey[]>([])
const keysLoading = ref(false)
const quota = ref<QuotaConfig | null>(null)
const ranking = ref<{ depts: RankItem[]; users: RankItem[] }>({ depts: [], users: [] })

async function loadTrend() {
  trendLoading.value = true
  try {
    trend.value = await robotApi.tokenTrend(providerFilter.value)
  } finally {
    trendLoading.value = false
  }
}
async function loadKeys() {
  keysLoading.value = true
  try {
    keys.value = await robotApi.keys()
  } finally {
    keysLoading.value = false
  }
}
onMounted(async () => {
  const [s, p, q, r] = await Promise.all([robotApi.tokenSummary(), robotApi.providers(), robotApi.quota(), robotApi.ranking()])
  summary.value = s
  providers.value = p
  quota.value = q
  ranking.value = r
})
onMounted(loadTrend)
onMounted(loadKeys)
watch(providerFilter, loadTrend)

const usedPct = computed(() => (summary.value ? Math.min(1, summary.value.month / summary.value.monthBudget) : 0))
const trendOption = computed<EChartsOption>(() => ({
  tooltip: { trigger: 'axis', valueFormatter: (v: any) => fmtNumber(Number(v)) },
  legend: { data: [t('robot.token.input'), t('robot.token.output')] },
  xAxis: { type: 'category', data: trend.value.map((p) => p.date.slice(5)), boundaryGap: false },
  yAxis: { type: 'value', axisLabel: { formatter: (v: number) => fmtCompact(v) } },
  series: [
    { name: t('robot.token.input'), type: 'line', smooth: true, showSymbol: false, areaStyle: { opacity: 0.12 }, data: trend.value.map((p) => p.input) },
    { name: t('robot.token.output'), type: 'line', smooth: true, showSymbol: false, areaStyle: { opacity: 0.12 }, data: trend.value.map((p) => p.output) },
  ],
}))

// ---------- API Key ----------
const keyColumns = computed(() => [
  { title: t('common.name'), dataIndex: 'name', key: 'name' },
  { title: t('robot.token.provider'), dataIndex: 'providerName', key: 'providerName' },
  { title: 'Key', key: 'secret', width: 300 },
  { title: t('common.status'), key: 'enabled', width: 90 },
  { title: t('common.createdAt'), key: 'createdAt', width: 160 },
  { title: t('robot.token.lastUsed'), key: 'lastUsedAt', width: 160 },
  { title: t('common.actions'), key: 'actions', width: 150 },
])
async function reveal(k: ApiKey) {
  const proof = await askReauth()
  if (!proof) return null
  try {
    return (await robotApi.revealKey(k.id, proof)).secret
  } catch (e) {
    message.error((e as BizError).message)
    return null
  }
}
async function toggleKey(k: ApiKey, v: boolean) {
  await robotApi.updateKey(k.id, { enabled: v })
  k.enabled = v
}
const testingKey = ref<string>()
async function testKey(k: ApiKey) {
  testingKey.value = k.id
  try {
    const r = await robotApi.testKey(k.id)
    message.success(t('robot.provider.testOk', { ms: r.latencyMs }))
  } finally {
    testingKey.value = undefined
  }
}
function removeKey(k: ApiKey) {
  Modal.confirm({
    title: t('robot.token.deleteConfirm', { name: k.name }),
    okType: 'danger',
    okText: t('common.delete'),
    cancelText: t('common.cancel'),
    async onOk() {
      await robotApi.deleteKey(k.id)
      message.success(t('common.deleted'))
      loadKeys()
    },
  })
}
const keyModal = ref(false)
const keyEditing = ref<ApiKey | null>(null)
const keyForm = reactive({ name: '', providerId: undefined as string | undefined, secret: '' })
const keyFormRef = ref<FormInstance>()
const keySaving = ref(false)
function openKey(k: ApiKey | null) {
  keyEditing.value = k
  Object.assign(keyForm, { name: k?.name ?? '', providerId: k?.providerId, secret: '' })
  keyModal.value = true
}
async function saveKey() {
  try {
    await keyFormRef.value?.validate()
  } catch {
    return
  }
  keySaving.value = true
  try {
    if (keyEditing.value) await robotApi.updateKey(keyEditing.value.id, { name: keyForm.name, ...(keyForm.secret ? { secret: keyForm.secret } : {}) })
    else await robotApi.createKey({ name: keyForm.name, providerId: keyForm.providerId!, secret: keyForm.secret })
    message.success(t('common.saved'))
    keyModal.value = false
    loadKeys()
  } finally {
    keySaving.value = false
  }
}
const keyRules = computed<Record<string, Rule[]>>(() => ({
  name: [{ required: true, message: t('common.required') }],
  providerId: keyEditing.value ? [] : [{ required: true, message: t('common.required') }],
  secret: keyEditing.value ? [] : [{ required: true, min: 8, message: t('robot.token.secretRule') }],
}))

// ---------- 额度 ----------
const quotaSaving = ref(false)
async function saveQuota() {
  if (!quota.value) return
  quotaSaving.value = true
  try {
    quota.value = await robotApi.saveQuota(quota.value)
    message.success(t('common.saved'))
    summary.value = await robotApi.tokenSummary()
  } finally {
    quotaSaving.value = false
  }
}

function goDept(id: string) {
  router.push({ name: 'analysis-dept', query: { deptIds: id } })
}
function goUser(id: string) {
  router.push({ name: 'analysis-user-profile', params: { userId: id } })
}
const maxRank = (list: RankItem[]) => Math.max(1, ...list.map((x) => x.value))
</script>

<template>
  <div class="token-page" data-test="robot-token">
    <div class="grid grid-4">
      <StatCard :title="$t('robot.token.today')" :value="summary?.today" format="compact" :mom="summary?.todayMoM" :mom-label="$t('common.dod')" :loading="!summary" />
      <StatCard :title="$t('robot.token.month')" :value="summary?.month" format="compact" :mom="summary?.monthMoM" :loading="!summary" />
      <StatCard :title="$t('robot.token.budget')" :value="summary?.monthBudget" format="compact" :loading="!summary">
        <a-progress :percent="Math.round(usedPct * 100)" size="small" :status="usedPct >= 1 ? 'exception' : usedPct >= 0.8 ? 'active' : 'normal'" :stroke-color="usedPct >= 0.8 ? 'var(--color-warning)' : undefined" />
      </StatCard>
      <StatCard :title="$t('robot.token.remaining')" :value="summary?.remaining" format="compact" :loading="!summary" />
    </div>

    <section class="card mt-16">
      <h3 class="card-title">
        {{ $t('robot.token.trend') }}
        <span class="extra">
          <a-select v-model:value="providerFilter" allow-clear size="small" style="width: 200px" :placeholder="$t('robot.token.allProviders')" data-test="trend-provider">
            <a-select-option v-for="p in providers" :key="p.id" :value="p.id">{{ p.name }}</a-select-option>
          </a-select>
        </span>
      </h3>
      <BaseChart :option="trendOption" :loading="trendLoading" :height="280" export-name="token-trend" />
    </section>

    <section class="card">
      <h3 class="card-title">
        {{ $t('robot.token.keys') }}
        <span class="extra">
          <a-button v-if="canEdit" type="primary" size="small" data-test="add-key" @click="openKey(null)"><PlusOutlined /> {{ $t('robot.token.addKey') }}</a-button>
        </span>
      </h3>
      <a-table :data-source="keys" :columns="keyColumns" row-key="id" :loading="keysLoading" :pagination="false" size="middle" data-test="key-table">
        <template #bodyCell="{ column, record }">
          <template v-if="column.key === 'secret'">
            <SecretText :masked="record.masked" :reveal="() => reveal(record as ApiKey)" :disabled="!has('token:secret')" />
          </template>
          <template v-else-if="column.key === 'enabled'">
            <a-switch size="small" :checked="record.enabled" :disabled="!canEdit" @change="(v: any) => toggleKey(record as ApiKey, !!v)" />
          </template>
          <template v-else-if="column.key === 'createdAt'">{{ fmtDateTime(record.createdAt) }}</template>
          <template v-else-if="column.key === 'lastUsedAt'">{{ fmtDateTime(record.lastUsedAt) }}</template>
          <template v-else-if="column.key === 'actions'">
            <a-space :size="4">
              <a-tooltip :title="$t('robot.provider.test')">
                <a-button size="small" type="link" :loading="testingKey === record.id" @click="testKey(record as ApiKey)"><ApiOutlined /></a-button>
              </a-tooltip>
              <a-button v-if="canEdit" size="small" type="link" @click="openKey(record as ApiKey)"><EditOutlined /></a-button>
              <a-button v-if="canEdit" size="small" type="link" danger @click="removeKey(record as ApiKey)"><DeleteOutlined /></a-button>
            </a-space>
          </template>
        </template>
      </a-table>
    </section>

    <div class="grid grid-2 mt-16">
      <section class="card">
        <h3 class="card-title">{{ $t('robot.token.quota') }}</h3>
        <a-form v-if="quota" layout="vertical" :disabled="!canEdit">
          <a-form-item :label="$t('robot.token.monthlyBudget')">
            <a-input-number v-model:value="quota.monthlyBudget" :min="0" :step="100000" style="width: 100%" addon-after="tokens" data-test="quota-budget" />
          </a-form-item>
          <div class="grid grid-2">
            <a-form-item :label="$t('robot.token.perUserDaily')">
              <a-input-number v-model:value="quota.perUserDaily" :min="0" :step="10000" style="width: 100%" />
            </a-form-item>
            <a-form-item :label="$t('robot.token.perDialog')">
              <a-input-number v-model:value="quota.perDialog" :min="0" :step="1000" style="width: 100%" />
            </a-form-item>
          </div>
          <a-form-item :label="$t('robot.token.alerts')">
            <a-checkbox v-model:checked="quota.alertAt80">{{ $t('robot.token.alert80') }}</a-checkbox>
            <a-checkbox v-model:checked="quota.alertAt100">{{ $t('robot.token.alert100') }}</a-checkbox>
          </a-form-item>
          <a-form-item :label="$t('robot.token.notify')">
            <UserSelect v-model="quota.notifyUserIds" />
          </a-form-item>
          <a-button v-if="canEdit" type="primary" :loading="quotaSaving" data-test="quota-save" @click="saveQuota">{{ $t('common.save') }}</a-button>
        </a-form>
        <a-skeleton v-else active />
      </section>
      <section class="card">
        <h3 class="card-title">{{ $t('robot.token.ranking') }}</h3>
        <a-tabs size="small">
          <a-tab-pane key="dept" :tab="$t('robot.token.byDept')">
            <ul class="rank">
              <li v-for="(r, i) in ranking.depts" :key="r.id" @click="goDept(r.id)">
                <span class="idx" :class="{ top: i < 3 }">{{ i + 1 }}</span>
                <span class="nm">{{ r.name }}</span>
                <span class="bar"><i :style="{ width: `${(r.value / maxRank(ranking.depts)) * 100}%` }" /></span>
                <span class="val">{{ fmtCompact(r.value) }}</span>
              </li>
            </ul>
          </a-tab-pane>
          <a-tab-pane key="user" :tab="$t('robot.token.byUser')">
            <ul class="rank">
              <li v-for="(r, i) in ranking.users" :key="r.id" @click="goUser(r.id)">
                <span class="idx" :class="{ top: i < 3 }">{{ i + 1 }}</span>
                <span class="nm">{{ r.name }} <span class="text-3">{{ r.extra }}</span></span>
                <span class="bar"><i :style="{ width: `${(r.value / maxRank(ranking.users)) * 100}%` }" /></span>
                <span class="val">{{ fmtCompact(r.value) }}</span>
              </li>
            </ul>
          </a-tab-pane>
        </a-tabs>
      </section>
    </div>

    <a-modal v-model:open="keyModal" :title="keyEditing ? $t('robot.token.editKey') : $t('robot.token.addKey')" :confirm-loading="keySaving" destroy-on-close @ok="saveKey">
      <a-form ref="keyFormRef" :model="keyForm" :rules="keyRules" layout="vertical">
        <a-form-item :label="$t('common.name')" name="name"><a-input v-model:value="keyForm.name" data-test="key-name" /></a-form-item>
        <a-form-item :label="$t('robot.token.provider')" name="providerId">
          <a-select v-model:value="keyForm.providerId" :disabled="!!keyEditing" data-test="key-provider">
            <a-select-option v-for="p in providers" :key="p.id" :value="p.id">{{ p.name }}</a-select-option>
          </a-select>
        </a-form-item>
        <a-form-item :label="keyEditing ? $t('robot.token.newSecret') : 'API Key'" name="secret">
          <a-input-password v-model:value="keyForm.secret" autocomplete="off" data-test="key-secret" />
        </a-form-item>
      </a-form>
    </a-modal>
  </div>
</template>

<style scoped lang="less">
.rank {
  list-style: none;
  margin: 0;
  padding: 0;
  li {
    display: grid;
    grid-template-columns: 24px minmax(120px, 1.2fr) 2fr 64px;
    align-items: center;
    gap: var(--space-2);
    padding: 7px 6px;
    border-radius: var(--radius-sm);
    cursor: pointer;
    &:hover {
      background: var(--color-bg-hover);
    }
  }
}
.idx {
  width: 20px;
  height: 20px;
  border-radius: 50%;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  font-size: 12px;
  background: var(--color-bg-hover);
  color: var(--color-text-2);
  &.top {
    background: var(--color-primary);
    color: #fff;
  }
}
.nm {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.bar {
  height: 6px;
  background: var(--color-bg-hover);
  border-radius: 3px;
  overflow: hidden;
  i {
    display: block;
    height: 100%;
    background: var(--color-primary);
    border-radius: 3px;
    transition: width 600ms var(--ease);
  }
}
.val {
  text-align: right;
  font-variant-numeric: tabular-nums;
  color: var(--color-text-2);
}
</style>
