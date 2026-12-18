<script setup lang="ts">
/** 记忆系统 → 待审核（docs/17 §6.5）：中置信度的自动整理结果与历史回填，通过后才生效；顶部是自动记忆质量。 */
import { computed, onMounted, ref } from 'vue'
import { message } from 'ant-design-vue'
import { CheckOutlined, CloseOutlined, LockOutlined } from '@ant-design/icons-vue'
import { useI18n } from 'vue-i18n'
import { memoryApi } from '@/api/robot'
import { BizError } from '@/utils/request'
import type { MemoryQuality, MemoryReviewRow } from '@/types/models'
import { askReauth, type ReauthProof } from '@/components/ReauthModal'
import { usePermission } from '@/composables/usePermission'
import { fmtDateTime, fmtPercent } from '@/utils/format'

defineOptions({ name: 'MemoryReview' })
const { t } = useI18n()
const { has } = usePermission()
const canEdit = computed(() => has('memory:edit'))
/** 「7 天内被员工删除」超过这个比例提示调高直接生效的置信度（docs/17 §6.5） */
const DELETE_ALERT = 0.1

const quality = ref<MemoryQuality | null>(null)
const rows = ref<MemoryReviewRow[]>([])
const total = ref(0)
const page = ref(1)
const keyword = ref('')
const loading = ref(false)
const busy = ref(false)
const selected = ref<string[]>([])
/** 二次确认的凭证：本页翻页 / 刷新复用，离开页面即丢弃 */
let proof: ReauthProof | null = null
const unlocked = ref(false)

async function loadQuality() {
  quality.value = (await memoryApi.stats().catch(() => null))?.quality ?? null
}
async function load() {
  if (!proof) return
  loading.value = true
  try {
    const res = await memoryApi.reviewList({ ...proof, keyword: keyword.value.trim(), page: page.value, pageSize: 20 })
    rows.value = res.list
    total.value = res.total
    unlocked.value = true
    selected.value = selected.value.filter((id) => res.list.some((r) => r.id === id))
  } catch (e) {
    proof = null
    unlocked.value = false
    message.error((e as BizError).message)
  } finally {
    loading.value = false
  }
}
async function unlock() {
  proof = await askReauth()
  if (proof) await load()
}
function search() {
  page.value = 1
  load()
}
async function decide(ids: string[], action: 'approve' | 'reject') {
  if (!ids.length) return
  busy.value = true
  try {
    const res = await memoryApi.review(ids, action)
    message.success(t('robot.memory.review.done', { ...res }))
    if (res.kept) message.info(t('robot.memory.review.kept', { n: res.kept }))
    selected.value = selected.value.filter((id) => !ids.includes(id))
    if (rows.value.length === ids.length && page.value > 1) page.value -= 1
    await Promise.all([load(), loadQuality()])
  } finally {
    busy.value = false
  }
}
const slotLabel = (slot: string | null) => t(`robot.memory.slots.${slot ? slot.replace('.', '_') : 'none'}`, slot ?? '')
const columns = computed(() => [
  { title: t('robot.memory.review.employee'), key: 'name', width: 150 },
  { title: t('robot.memory.review.slot'), key: 'slot', width: 110 },
  { title: t('robot.memory.content'), dataIndex: 'content', key: 'content' },
  { title: t('robot.memory.review.evidence'), key: 'evidence' },
  { title: t('robot.memory.review.confidence'), key: 'confidence', width: 90 },
  { title: t('robot.memory.source'), key: 'source', width: 100 },
  { title: t('common.createdAt'), key: 'createdAt', width: 160 },
  ...(canEdit.value ? [{ title: t('common.actions'), key: 'actions', width: 130 }] : []),
])
onMounted(loadQuality)
</script>

<template>
  <div class="memory-review" data-test="memory-review">
    <section class="card quality" data-test="memory-quality">
      <h3 class="card-title">{{ $t('robot.memory.quality.title') }}</h3>
      <a-skeleton v-if="!quality" active :paragraph="{ rows: 1 }" />
      <template v-else>
        <div class="nums">
          <div><span class="text-3">{{ $t('robot.memory.quality.pending') }}</span><strong data-test="quality-pending">{{ quality.pending }}</strong></div>
          <div><span class="text-3">{{ $t('robot.memory.quality.accuracy') }}</span><strong>{{ quality.accuracy == null ? '-' : fmtPercent(quality.accuracy) }}</strong></div>
          <div>
            <span class="text-3">{{ $t('robot.memory.quality.deleteRate') }}</span>
            <strong :class="{ warn: (quality.deleteRate ?? 0) > DELETE_ALERT }">{{ quality.deleteRate == null ? '-' : fmtPercent(quality.deleteRate) }}</strong>
          </div>
          <div><span class="text-3">{{ $t('robot.memory.quality.reviewed') }}</span><strong>{{ quality.reviewed }}</strong></div>
        </div>
        <a-alert v-if="(quality.deleteRate ?? 0) > DELETE_ALERT" type="warning" show-icon :message="$t('robot.memory.quality.deleteAlert')" class="mt" />
      </template>
    </section>

    <section class="card">
      <div class="toolbar">
        <h3 class="card-title">{{ $t('robot.memory.review.title') }}</h3>
        <span class="spacer" />
        <template v-if="unlocked">
          <a-input-search v-model:value="keyword" :placeholder="$t('robot.memory.searchPh')" style="width: 200px" allow-clear @search="search" />
          <template v-if="canEdit">
            <a-button :disabled="!selected.length" :loading="busy" data-test="review-approve-sel" @click="decide(selected, 'approve')">
              <CheckOutlined /> {{ $t('robot.memory.review.approveSel') }}
            </a-button>
            <a-button danger :disabled="!selected.length" :loading="busy" @click="decide(selected, 'reject')">
              <CloseOutlined /> {{ $t('robot.memory.review.rejectSel') }}
            </a-button>
          </template>
        </template>
      </div>
      <p class="text-3 small">{{ $t('robot.memory.review.hint') }}</p>
      <div v-if="!unlocked" class="locked">
        <LockOutlined />
        <span class="text-3">{{ $t('robot.memory.review.locked') }}</span>
        <a-button type="primary" :loading="loading" data-test="review-unlock" @click="unlock">{{ $t('robot.memory.review.unlock') }}</a-button>
      </div>
      <a-table
        v-else
        :columns="columns"
        :data-source="rows"
        row-key="id"
        size="small"
        :loading="loading"
        :row-selection="canEdit ? { selectedRowKeys: selected, onChange: (keys: (string | number)[]) => (selected = keys.map(String)) } : undefined"
        :pagination="{ current: page, pageSize: 20, total, showSizeChanger: false, onChange: (p: number) => { page = p; load() } }"
      >
        <template #emptyText><a-empty :description="$t('robot.memory.review.empty')" /></template>
        <template #bodyCell="{ column, record }">
          <template v-if="column.key === 'name'">
            {{ record.name || record.userId }} <div class="text-3 small">{{ record.deptName }}</div>
          </template>
          <template v-else-if="column.key === 'slot'">{{ slotLabel(record.slot) }}</template>
          <template v-else-if="column.key === 'evidence'">
            <div v-for="(line, i) in record.evidence" :key="i" class="evidence small">“{{ line }}”</div>
          </template>
          <template v-else-if="column.key === 'confidence'">{{ fmtPercent(record.confidence, 0) }}</template>
          <template v-else-if="column.key === 'source'">{{ $t(`robot.memory.sources.${record.source}`) }}</template>
          <template v-else-if="column.key === 'createdAt'">{{ fmtDateTime(record.createdAt) }}</template>
          <template v-else-if="column.key === 'actions'">
            <a-button type="link" size="small" :disabled="busy" data-test="review-approve" @click="decide([record.id], 'approve')">{{ $t('robot.memory.review.approve') }}</a-button>
            <a-button type="link" size="small" danger :disabled="busy" @click="decide([record.id], 'reject')">{{ $t('robot.memory.review.reject') }}</a-button>
          </template>
        </template>
      </a-table>
    </section>
  </div>
</template>

<style scoped lang="less">
.card + .card {
  margin-top: var(--space-4);
}
.nums {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: var(--space-3);
  div {
    display: flex;
    flex-direction: column;
  }
  strong {
    font-size: 20px;
  }
}
.warn {
  color: var(--color-warning);
}
.toolbar {
  display: flex;
  align-items: center;
  gap: var(--space-2);
  flex-wrap: wrap;
}
.spacer {
  flex: 1;
}
.locked {
  display: flex;
  align-items: center;
  gap: var(--space-3);
  padding: var(--space-6) 0;
  justify-content: center;
}
.evidence {
  color: var(--color-text-2);
}
.mt {
  margin-top: var(--space-3);
}
@media (max-width: 720px) {
  .nums {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}
</style>
