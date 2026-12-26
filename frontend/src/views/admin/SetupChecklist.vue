<template>
  <div class="setup-page" v-loading="loading">
    <header class="setup-header">
      <div>
        <div class="title-row">
          <h1>开始使用清单</h1>
          <el-tag v-if="status?.all_required_done" type="success" effect="light">已就绪</el-tag>
          <el-tag v-else-if="status" type="warning" effect="light">
            已完成 {{ status.completed_required }} / {{ status.total_required }} 必选步骤
          </el-tag>
        </div>
        <p class="subtitle">
          按顺序完成下方必选步骤即可让全员开始对话。每一步都可直接跳转到对应配置页，无需翻查日志。
        </p>
      </div>
      <div class="header-actions">
        <el-button :icon="Refresh" :loading="loading" @click="load">重新检查</el-button>
        <el-button :icon="Guide" @click="startTour">3 分钟导览</el-button>
        <el-button v-if="status?.all_required_done" type="primary" @click="router.push('/workspace/chat')">
          前往工作台对话
        </el-button>
      </div>
    </header>

    <el-alert v-if="error" :title="error" type="error" :closable="false" show-icon class="gap" />

    <section v-if="status" class="progress-card">
      <div class="progress-meta">
        <strong>部署就绪度</strong>
        <span>{{ progressPercent }}%</span>
      </div>
      <el-progress :percentage="progressPercent" :status="status.all_required_done ? 'success' : undefined" :stroke-width="10" />
      <p v-if="status.all_required_done" class="ready-hint">
        必选配置都已完成，可以开始使用了。以后想调整，从左侧“开始使用”随时回来。
      </p>
    </section>

    <ol v-if="status?.steps?.length" class="step-list">
      <li v-for="(step, idx) in status.steps" :key="step.key" class="step-card" :class="step.status">
        <div class="step-index" :class="step.status">
          <el-icon v-if="step.done"><Check /></el-icon>
          <span v-else>{{ idx + 1 }}</span>
        </div>
        <div class="step-body">
          <div class="step-head">
            <h3>{{ step.title }}</h3>
            <el-tag size="small" :type="stepTagType(step)" effect="plain">{{ stepTagText(step) }}</el-tag>
          </div>
          <p v-if="!step.done" class="step-desc">{{ step.description }}</p>
          <p v-if="step.detail" class="step-detail">{{ step.detail }}</p>
        </div>
        <div class="step-action">
          <el-button
            :type="!step.done && step.required && isFirstPending(step) ? 'primary' : 'default'"
            :plain="step.done"
            @click="goStep(step)"
          >
            {{ step.action_label || '前往处理' }}
          </el-button>
        </div>
      </li>
    </ol>

    <section class="demo-box">
      <div>
        <h3>评估与演示模式</h3>
        <p>
          用于面试演示或快速体验：一键写入带「示例」标记的业务技能（订单排查、退税核验）、模拟连接器及网关模拟流量，随时可一键清理。
        </p>
      </div>
      <div class="demo-actions">
        <el-button :loading="demoBusy" @click="seedDemo">一键填充示例数据</el-button>
        <el-button text type="danger" :loading="demoBusy" @click="clearDemo">清理模拟流量</el-button>
      </div>
    </section>
  </div>
</template>

<script setup>
import { computed, onMounted, ref } from 'vue'
import { useRouter } from 'vue-router'
import { ElMessage } from 'element-plus'
import { Check, Guide, Refresh } from '@element-plus/icons-vue'
import { infraApi } from '@/api/infra'
import { extractStructuredError } from '@/utils/error-toast'
import { trackUxEvent } from '@/utils/ux-telemetry'

const router = useRouter()
const loading = ref(false)
const demoBusy = ref(false)
const error = ref('')
const status = ref(null)

const progressPercent = computed(() => {
  if (!status.value || !status.value.total_required) return 0
  return Math.round((status.value.completed_required / status.value.total_required) * 100)
})

const firstPendingKey = computed(() => (
  (status.value?.steps || []).find(s => s.required && !s.done)?.key || ''
))

const isFirstPending = step => step.key === firstPendingKey.value

const stepTagType = step => {
  if (step.done) return 'success'
  if (step.status === 'blocked') return 'danger'
  if (!step.required) return 'info'
  return 'warning'
}

const stepTagText = step => {
  if (step.done) return '已完成'
  if (step.status === 'blocked') return '存在阻断'
  if (!step.required) return '可选'
  return '待完成'
}

const load = async () => {
  loading.value = true
  error.value = ''
  try {
    status.value = await infraApi.setupStatus()
  } catch (err) {
    error.value = extractStructuredError(err, '加载开始使用清单失败').message
  } finally {
    loading.value = false
  }
}

const goStep = step => {
  trackUxEvent({ event_type: 'setup_step', page: '/admin/setup', step: step.key })
  if (step.action_path) router.push(step.action_path)
}

const startTour = () => {
  window.dispatchEvent(new CustomEvent('aihub:start-tour'))
}

const seedDemo = async () => {
  demoBusy.value = true
  try {
    const res = await infraApi.seedDemo({ days: 2 })
    ElMessage.success(res?.message || '已填充示例数据')
    await load()
  } catch (err) {
    ElMessage.error(extractStructuredError(err, '填充示例数据失败').message)
  } finally {
    demoBusy.value = false
  }
}

const clearDemo = async () => {
  demoBusy.value = true
  try {
    const res = await infraApi.clearDemo()
    ElMessage.success(res?.message || '已清理模拟流量')
    await load()
  } catch (err) {
    ElMessage.error(extractStructuredError(err, '清理模拟流量失败').message)
  } finally {
    demoBusy.value = false
  }
}

onMounted(load)
</script>

<style scoped>
.setup-page {
  max-width: 960px;
  margin: 0 auto;
  padding: 28px 24px 48px;
}
.setup-header {
  display: flex;
  justify-content: space-between;
  align-items: flex-start;
  gap: 16px;
  flex-wrap: wrap;
  margin-bottom: 20px;
}
.title-row {
  display: flex;
  align-items: center;
  gap: 10px;
}
.title-row h1 {
  margin: 0;
  font-size: 22px;
  font-weight: 700;
  color: #1f2937;
}
.subtitle {
  margin: 6px 0 0;
  color: #667085;
  font-size: 13px;
}
.header-actions {
  display: flex;
  gap: 8px;
  flex-wrap: wrap;
}
.gap {
  margin-bottom: 16px;
}
.progress-card {
  background: #fff;
  border: 1px solid #e5e7eb;
  border-radius: 10px;
  padding: 16px 20px;
  margin-bottom: 18px;
}
.progress-meta {
  display: flex;
  justify-content: space-between;
  margin-bottom: 8px;
  font-size: 14px;
}
.ready-hint {
  margin: 10px 0 0;
  font-size: 13px;
  color: #16a34a;
}
.step-list {
  list-style: none;
  margin: 0;
  padding: 0;
  display: flex;
  flex-direction: column;
  gap: 12px;
}
.step-card {
  display: grid;
  grid-template-columns: 36px minmax(0, 1fr) auto;
  align-items: center;
  gap: 16px;
  padding: 16px 20px;
  background: #fff;
  border: 1px solid #e5e7eb;
  border-radius: 10px;
}
.step-card.blocked {
  border-left: 4px solid #dc2626;
}
.step-card.done {
  border-left: 4px solid #16a34a;
}
.step-index {
  width: 32px;
  height: 32px;
  border-radius: 50%;
  display: flex;
  align-items: center;
  justify-content: center;
  font-weight: 600;
  font-size: 13px;
  background: #f3f4f6;
  color: #374151;
}
.step-index.done {
  background: #dcfce7;
  color: #15803d;
}
.step-index.blocked {
  background: #fee2e2;
  color: #b91c1c;
}
.step-head {
  display: flex;
  align-items: center;
  gap: 8px;
  flex-wrap: wrap;
}
.step-head h3 {
  margin: 0;
  font-size: 15px;
  font-weight: 600;
  color: #111827;
}
.step-desc {
  margin: 4px 0 0;
  color: #4b5563;
  font-size: 13px;
}
.step-detail {
  margin: 4px 0 0;
  color: #6b7280;
  font-size: 12px;
}
.demo-box {
  margin-top: 24px;
  padding: 18px 20px;
  background: #f8fafc;
  border: 1px dashed #cbd5e1;
  border-radius: 10px;
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 16px;
  flex-wrap: wrap;
}
.demo-box h3 {
  margin: 0 0 4px;
  font-size: 15px;
}
.demo-box p {
  margin: 0;
  color: #64748b;
  font-size: 13px;
  max-width: 600px;
}
.demo-actions {
  display: flex;
  gap: 8px;
  align-items: center;
}
</style>
