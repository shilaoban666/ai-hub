<template>
  <el-dialog
    v-model="visible"
    title="AI Hub · 3 分钟产品导览"
    width="560px"
    append-to-body
    :close-on-click-modal="true"
  >
    <el-steps :active="activeStep" finish-status="success" align-center class="tour-steps">
      <el-step v-for="step in steps" :key="step.key" :title="step.shortTitle" />
    </el-steps>

    <div v-if="currentStep" class="tour-card">
      <div class="tour-tag">
        <el-tag size="small" effect="plain">{{ currentStep.badge }}</el-tag>
        <span>第 {{ activeStep + 1 }} / {{ steps.length }} 步</span>
      </div>
      <h3>{{ currentStep.title }}</h3>
      <p>{{ currentStep.description }}</p>
      <ul class="tour-points">
        <li v-for="(pt, idx) in currentStep.points" :key="idx">{{ pt }}</li>
      </ul>
    </div>

    <template #footer>
      <div class="tour-footer">
        <el-button text @click="closeTour">稍后再看</el-button>
        <div class="tour-nav">
          <el-button v-if="activeStep > 0" @click="activeStep -= 1">上一步</el-button>
          <el-button v-if="currentStep?.path" plain @click="jumpToStep">打开这一页</el-button>
          <el-button v-if="activeStep < steps.length - 1" type="primary" @click="activeStep += 1">下一步</el-button>
          <el-button v-else type="primary" @click="finishTour">完成导览</el-button>
        </div>
      </div>
    </template>
  </el-dialog>
</template>

<script setup>
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { useRouter } from 'vue-router'
import { trackUxEvent } from '@/utils/ux-telemetry'

const router = useRouter()
const visible = ref(false)
const activeStep = ref(0)

const steps = [
  {
    key: 'chat',
    shortTitle: '工作台对话',
    badge: '面向全员',
    title: '对话工作台与人工审批门（HITL）',
    description: '员工打开即可提问；简单问候走轻量模式降低首字延迟，复杂任务自动调用技能和连接器，高危写操作前自动弹窗请人工确认。',
    points: [
      '生成回复期间可继续输入下一条问题，思路不打断',
      '消息下方默认只显示耗时，Token 与缓存细节收纳进「详情」',
      '出错卡片直接说明原因与修复入口，不再只显示 HTTP 状态码',
    ],
    path: '/workspace/chat',
  },
  {
    key: 'assets',
    shortTitle: '技能与连接器',
    badge: 'FDE 业务资产化',
    title: '技能（SKILL.md）与连接器（MCP）',
    description: '把企业订单排查、退税核验等 SOP 封装成标准技能包，把遗留接口封装为带凭证隔离和 SSRF 防护的连接器。',
    points: [
      '技能支持在线文件树编辑、版本发布与 Git 同步',
      '连接器支持请求头 AES-GCM 加密与出口域名白名单',
      '工作台「试试这样问」会自动展示已安装技能的示例问题',
    ],
    path: '/admin/skills',
  },
  {
    key: 'setup',
    shortTitle: '模型与引导',
    badge: '装好就能用',
    title: '模型测试连接与开始使用清单',
    description: '管理员可在「模型管理」用提供商预设一键填入 DeepSeek / Anthropic，保存前先做 1 Token 连通性测试。',
    points: [
      '「开始使用」清单自动串联环境检查、模型测试、默认助手发布与首条对话',
      '支持一键填充带标记的示例技能与模拟流量，便于快速评估演示',
    ],
    path: '/admin/setup',
  },
  {
    key: 'infra',
    shortTitle: 'AI Infra 控制面',
    badge: '可观测与治理',
    title: 'AI Infra 运行总览、网关策略与启动自检',
    description: '实时观测每次模型网关调用的 TTFT、P95 延迟、吞吐、Token 与体验指标，并对每个模型设置暂停或 RPM 限流策略。',
    points: [
      '「运行总览」汇总流量、延迟、错误分布与产品体验指标',
      '「健康与安全」提供 7 项启动自检与逐步修复指南，无需翻后端日志',
    ],
    path: '/admin/infra/overview',
  },
]

const currentStep = computed(() => steps[activeStep.value] || steps[0])

const openTour = () => {
  activeStep.value = 0
  visible.value = true
}

const closeTour = () => {
  visible.value = false
  try {
    localStorage.setItem('aihub_tour_dismissed', 'true')
  } catch { /* ignore */ }
}

const jumpToStep = () => {
  const path = currentStep.value?.path
  visible.value = false
  if (path) router.push(path)
}

const finishTour = () => {
  visible.value = false
  try {
    localStorage.setItem('aihub_tour_dismissed', 'true')
  } catch { /* ignore */ }
  trackUxEvent({ event_type: 'tour_completed', page: window.location.pathname })
}

onMounted(() => {
  window.addEventListener('aihub:start-tour', openTour)
})

onBeforeUnmount(() => {
  window.removeEventListener('aihub:start-tour', openTour)
})
</script>

<style scoped>
.tour-steps {
  margin-bottom: 20px;
}
.tour-card {
  padding: 18px 20px;
  border-radius: 10px;
  background: #f8fafc;
  border: 1px solid #e2e8f0;
}
.tour-tag {
  display: flex;
  align-items: center;
  justify-content: space-between;
  font-size: 12px;
  color: #64748b;
  margin-bottom: 8px;
}
.tour-card h3 {
  margin: 0 0 8px;
  font-size: 16px;
  color: #0f172a;
}
.tour-card p {
  margin: 0 0 12px;
  font-size: 13px;
  line-height: 1.65;
  color: #334155;
}
.tour-points {
  margin: 0;
  padding-left: 18px;
  font-size: 13px;
  line-height: 1.8;
  color: #475569;
}
.tour-footer {
  display: flex;
  align-items: center;
  justify-content: space-between;
  width: 100%;
}
.tour-nav {
  display: flex;
  gap: 8px;
}
</style>
