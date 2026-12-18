<script setup lang="ts">
/** 知识库健康体检卡片（docs/17 §3.4）：最近一次结果、四项计数与修复数、立即体检。 */
import { computed, onMounted, onUnmounted, ref } from 'vue'
import { message } from 'ant-design-vue'
import { useI18n } from 'vue-i18n'
import { MedicineBoxOutlined, ReloadOutlined } from '@ant-design/icons-vue'
import type { DoctorCheck, DoctorStatus } from '@/types/models'
import { knowledgeApi } from '@/api/knowledge'
import { fmtDateTime } from '@/utils/format'

defineProps<{ canEdit: boolean }>()
const { t } = useI18n()
const CHECKS: DoctorCheck[] = ['cache', 'milvus', 'objects', 'overdue']
const status = ref<DoctorStatus | null>(null)
const busy = ref(false)
let timer: ReturnType<typeof setTimeout> | undefined

const latest = computed(() => status.value?.latest ?? null)
const running = computed(() => busy.value || !!status.value?.running)

async function load() {
  status.value = await knowledgeApi.doctor().catch(() => status.value)
  clearTimeout(timer)
  if (status.value?.running) timer = setTimeout(load, 3000) // 后台体检中：轮询到结束
}
async function run(repair: boolean) {
  busy.value = true
  try {
    await knowledgeApi.runDoctor(repair)
    message.success(t('knowledge.task.doctor.started'))
    await load()
  } finally {
    busy.value = false
  }
}
onMounted(load)
onUnmounted(() => clearTimeout(timer))
</script>

<template>
  <div class="card doctor" data-test="kb-doctor">
    <div class="toolbar">
      <MedicineBoxOutlined />
      <strong>{{ $t('knowledge.task.doctor.title') }}</strong>
      <a-tag v-if="running" color="processing">{{ $t('knowledge.task.doctor.running') }}</a-tag>
      <a-tag v-else-if="latest" :color="latest.healthy ? 'success' : 'warning'">
        {{ latest.healthy ? $t('knowledge.task.doctor.healthy') : $t('knowledge.task.doctor.issues') }}
      </a-tag>
      <span v-if="latest" class="text-3 small">
        {{ $t('knowledge.task.doctor.last', { time: fmtDateTime(latest.startedAt), trigger: $t(`knowledge.task.doctor.trigger.${latest.trigger}`) }) }}
      </span>
      <span v-else class="text-3 small">{{ $t('knowledge.task.doctor.never') }}</span>
      <span class="spacer" />
      <template v-if="canEdit">
        <a-button size="small" :disabled="running" data-test="doctor-check" @click="run(false)">{{ $t('knowledge.task.doctor.check') }}</a-button>
        <a-button size="small" type="primary" :loading="running" data-test="doctor-run" @click="run(true)">{{ $t('knowledge.task.doctor.run') }}</a-button>
      </template>
      <a-button size="small" type="text" @click="load"><ReloadOutlined /></a-button>
    </div>
    <div class="checks">
      <div v-for="c in CHECKS" :key="c" class="check" :data-test="`doctor-${c}`">
        <div class="text-3 small">{{ $t(`knowledge.task.doctor.check_.${c}`) }}</div>
        <strong :class="{ warn: (latest?.counts[c] ?? 0) > 0 }">{{ latest?.counts[c] ?? '-' }}</strong>
        <span v-if="latest?.repaired[c]" class="text-3 small"> · {{ $t('knowledge.task.doctor.repaired') }} {{ latest.repaired[c] }}</span>
      </div>
    </div>
    <div v-if="latest?.error" class="err small">{{ latest.error }}</div>
    <div class="text-3 small">{{ $t('knowledge.task.doctor.hint') }}</div>
  </div>
</template>

<style scoped lang="less">
.doctor {
  padding: var(--space-4) var(--space-6);
}
.toolbar {
  display: flex;
  align-items: center;
  gap: var(--space-2);
  margin-bottom: var(--space-3);
  flex-wrap: wrap;
}
.spacer {
  flex: 1;
}
.checks {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: var(--space-3);
  margin-bottom: var(--space-2);
}
.check strong {
  font-size: 20px;
}
.warn {
  color: var(--color-warning);
}
.err {
  color: var(--color-error);
}
@media (max-width: 720px) {
  .checks {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}
</style>
