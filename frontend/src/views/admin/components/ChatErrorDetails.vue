<template>
  <div class="chat-error-details">
    <div class="error-what">
      <strong>发生了什么：</strong>{{ diagnosis.what }}
    </div>
    <div class="error-why">
      <strong>原因与建议：</strong>{{ diagnosis.hint }}
    </div>
    <div v-if="diagnosis.action && canNavigate" class="error-actions">
      <el-button size="small" type="primary" plain @click="router.push(diagnosis.action.path)">
        {{ diagnosis.action.label }}
      </el-button>
    </div>
    <details>
      <summary>查看技术详情</summary>
      <div>错误来源：{{ details.source || '未确认' }}</div>
      <div>错误码：{{ details.code || 'UNKNOWN' }}</div>
      <pre>{{ details.detail || '无' }}</pre>
    </details>
  </div>
</template>

<script setup>
import { computed } from 'vue'
import { useRouter } from 'vue-router'
import { useAuthStore } from '@/stores/auth'

const props = defineProps({ details: { type: Object, required: true } })
const router = useRouter()
const authStore = useAuthStore()

const canNavigate = computed(() => authStore.user?.is_superuser === true)

const diagnosis = computed(() => {
  // Exact codes first: the text matching below cannot tell the provider's balance
  // from the user's own credits, or a bad key from a bad model name.
  if (props.details?.code === 'model_balance_insufficient') {
    return {
      what: '模型供应商账户没有余额了',
      hint: '这是平台接入的模型账户（不是你的积分）欠费，领取每日积分解决不了。请管理员到供应商后台充值，或换一个模型再试。',
      action: { label: '前往模型管理', path: '/admin/models' },
    }
  }
  if (props.details?.code === 'model_authentication_failed') {
    return {
      what: '模型供应商不认这个 API Key',
      hint: '密钥可能填错、过期或被停用。请管理员在「模型管理」更新密钥并重新测试连接。',
      action: { label: '前往模型管理', path: '/admin/models' },
    }
  }
  const raw = `${props.details?.code || ''} ${props.details?.detail || ''}`.toLowerCase()
  if (raw.includes('upstream_address_rejected') || raw.includes('非公网 ip') || raw.includes('fake-ip')) {
    return {
      what: '模型服务地址被网关安全策略拦截',
      hint: '模型域名解析到了内网或代理 fake-ip 地址。若使用本地代理，请在 .env 的 MODEL_GATEWAY_ALLOWED_UPSTREAM_NETWORKS 中放行对应网段并重启后端。',
      action: { label: '前往模型管理测试连接', path: '/admin/models' },
    }
  }
  if (raw.includes('model') && (raw.includes('not found') || raw.includes('invalid') || raw.includes('400') || raw.includes('404'))) {
    return {
      what: '上游服务不接受当前模型名称或协议',
      hint: '请在「模型管理」点击「测试连接」，核对模型名称与 API 协议是否被提供商接受。',
      action: { label: '前往模型管理', path: '/admin/models' },
    }
  }
  if (raw.includes('redis') || raw.includes('stream')) {
    return {
      what: '流式对话缓存（Redis）暂不可用',
      hint: '请确认 Redis 服务已启动并在 .env 中正确配置 REDIS_HOST。',
      action: { label: '查看健康与安全', path: '/admin/infra/health' },
    }
  }
  if (raw.includes('docker') || raw.includes('sandbox') || raw.includes('claude-runtime') || raw.includes('native')) {
    return {
      what: '智能体执行沙箱启动失败',
      hint: '请检查 Docker Desktop 是否运行、沙箱模式是否与当前操作系统匹配，以及运行时镜像是否已构建。',
      action: { label: '查看启动自检', path: '/admin/infra/health' },
    }
  }
  if (raw.includes('rate_limited') || raw.includes('429')) {
    return {
      what: '模型请求频率已达到限流上限',
      hint: '请稍等片刻后重试，或由管理员在「AI Infra → 模型网关」调高该模型的每分钟请求上限。',
      action: { label: '前往模型网关', path: '/admin/infra/gateway' },
    }
  }
  if (raw.includes('paused') || raw.includes('503')) {
    return {
      what: '所选模型或底层服务暂时不可用',
      hint: '模型可能被暂停或依赖组件暂时离线，请稍后重试或检查组件健康状态。',
      action: { label: '查看健康与安全', path: '/admin/infra/health' },
    }
  }
  if (raw.includes('credit') || raw.includes('budget') || raw.includes('402')) {
    return {
      what: '账户积分额度不足',
      hint: '请先领取每日额度或联系管理员调整积分额度后再继续对话。',
      action: { label: '查看我的用量', path: '/admin/dashboard/personal/credit-usage' },
    }
  }
  return {
    what: '本次对话未能正常完成',
    hint: '可点击重试；若持续失败，请管理员前往「AI Infra → 健康与安全」查看启动自检与调用追踪定位原因。',
    action: { label: '查看启动自检', path: '/admin/infra/health' },
  }
})
</script>

<style scoped>
.chat-error-details {
  font-size: calc(12px + var(--workspace-font-size-offset, 0px));
  line-height: 1.6;
  overflow-wrap: anywhere;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 4px;
}
.error-what { color: #991b1b; }
.error-why { color: #4b5563; }
.error-actions { margin-top: 4px; }
details { margin-top: 4px; color: #6b7280; }
summary { cursor: pointer; width: fit-content; }
pre { white-space: pre-wrap; overflow-wrap: anywhere; max-height: 260px; overflow: auto; margin: 6px 0 0; font: inherit; }
</style>
