<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { ReloadOutlined, CheckCircleFilled } from '@ant-design/icons-vue'
import { useI18n } from 'vue-i18n'
import { useRoute } from 'vue-router'
import { authApi } from '@/api/auth'
import type { LoginResult } from '@/types/models'
import { authRealm, runtime } from '@/utils/runtime'
import { DD_QR_SIZE, mountDingtalkQr, startDingtalkLogin } from '@/utils/dingtalk'
import FakeQrCode from './FakeQrCode.vue'

const emit = defineEmits<{ success: [res: LoginResult]; error: [msg: string] }>()
const { t } = useI18n()
const route = useRoute()
// 演示账号只在没有后端时使用；连着后端时即使是演示数据模式也走真实登录
const USE_MOCK = computed(() => authRealm(runtime) === 'demo')

const EXPIRE = 120
const state = ref<'loading' | 'waiting' | 'scanned' | 'expired' | 'error'>('loading')
const qrId = ref('')
const content = ref('')
const remain = ref(EXPIRE)
let countdown: ReturnType<typeof setInterval> | undefined
let poll: ReturnType<typeof setTimeout> | undefined
let disposed = false

function clearTimers() {
  clearInterval(countdown)
  clearTimeout(poll)
}

async function pollStatus() {
  if (disposed || state.value === 'expired') return
  try {
    const r = await authApi.qrcodeStatus(qrId.value)
    if (r.status === 'confirmed' && r.result) {
      clearTimers()
      emit('success', r.result)
      return
    }
    if (r.status === 'expired') {
      expire()
      return
    }
    if (r.status === 'scanned') state.value = 'scanned'
  } catch {
    /* 网络抖动继续轮询 */
  }
  poll = setTimeout(pollStatus, 1500)
}

function expire() {
  clearTimers()
  state.value = 'expired'
}

function startCountdown() {
  remain.value = EXPIRE
  countdown = setInterval(() => {
    remain.value--
    if (remain.value <= 0) expire()
  }, 1000)
}

// ---- 真实环境：嵌入钉钉官方扫码组件 ----
async function initRealQr() {
  state.value = 'waiting'
  const mounted = await mountDingtalkQr(
    'dd-qr',
    async (code) => {
      try {
        emit('success', await authApi.dingtalk(code))
      } catch (e: any) {
        emit('error', e?.message || t('login.qr.failed'))
      }
    },
    (err) => emit('error', err),
    DD_QR_SIZE,
  )
  if (!mounted) {
    state.value = 'error'
    emit('error', t('login.qr.notConfigured'))
    return
  }
  startCountdown()
}

async function refresh() {
  clearTimers()
  state.value = 'loading'
  try {
    if (!USE_MOCK.value) return await initRealQr()
    const r = await authApi.qrcode()
    qrId.value = r.qrId
    content.value = r.content
    state.value = 'waiting'
    startCountdown()
    poll = setTimeout(pollStatus, 1500)
  } catch {
    state.value = 'error'
  }
}

/** 跳转钉钉官方登录页（支持扫码，以及电脑上开着钉钉时点头像授权） */
function goDingtalk() {
  const redirect = typeof route.query.redirect === 'string' ? route.query.redirect : ''
  if (!startDingtalkLogin(redirect)) emit('error', t('login.qr.notConfigured'))
}

async function mockScan() {
  await authApi.mockScan(qrId.value)
  state.value = 'scanned'
  clearTimeout(poll)
  pollStatus()
}

onMounted(refresh)
onBeforeUnmount(() => {
  disposed = true
  clearTimers()
})
defineExpose({ refresh })
</script>

<template>
  <div class="qr-login" data-test="qr-login">
    <div class="qr-box" :class="{ real: !USE_MOCK }">
      <div v-if="!USE_MOCK" id="dd-qr" class="dd-frame" />
      <template v-else>
        <a-skeleton-image v-if="state === 'loading'" class="qr-skeleton" />
        <FakeQrCode v-else-if="content" :content="content" :size="180" :class="{ dim: state !== 'waiting' }" />
      </template>
      <Transition name="fade">
        <div v-if="state === 'expired' || state === 'error'" class="qr-mask" data-test="qr-expired" @click="refresh">
          <ReloadOutlined class="mask-icon" />
          <span>{{ state === 'expired' ? $t('login.qr.expired') : $t('login.qr.loadFailed') }}</span>
          <a>{{ $t('login.qr.refresh') }}</a>
        </div>
        <div v-else-if="state === 'scanned'" class="qr-mask ok">
          <CheckCircleFilled class="mask-icon ok" />
          <span>{{ $t('login.qr.scanned') }}</span>
        </div>
      </Transition>
    </div>
    <p class="qr-tip">{{ $t('login.qr.tip') }}</p>
    <p v-if="state === 'waiting'" class="qr-remain text-3">{{ $t('login.qr.remain', { s: remain }) }}</p>
    <a-button v-if="!USE_MOCK && state !== 'error'" type="primary" block class="dd-btn" data-test="dd-redirect" @click="goDingtalk">
      {{ $t('login.qr.redirect') }}
    </a-button>
    <p v-if="!USE_MOCK && state !== 'error'" class="qr-remain text-3">{{ $t('login.qr.redirectTip') }}</p>
    <a-button v-if="USE_MOCK && state === 'waiting'" size="small" type="dashed" data-test="mock-scan" @click="mockScan">
      {{ $t('login.qr.mockScan') }}
    </a-button>
  </div>
</template>

<style scoped lang="less">
.qr-login {
  display: flex;
  flex-direction: column;
  align-items: center;
  padding-top: var(--space-2);
}
.qr-box {
  position: relative;
  width: 204px;
  height: 204px;
  padding: 12px;
  border: 1px solid var(--color-border);
  border-radius: var(--radius-lg);
  background: #fff;
  display: flex;
  align-items: center;
  justify-content: center;
}
.qr-box.real {
  /* 钉钉扫码框自带卡片边框和留白，外层不再加框，尺寸跟随 iframe（300×300） */
  width: auto;
  height: auto;
  padding: 0;
  border: none;
}
.dd-frame {
  overflow: hidden;
}
.qr-skeleton {
  width: 180px !important;
  height: 180px !important;
}
.dim {
  opacity: 0.15;
  transition: opacity var(--dur-base);
}
.qr-mask {
  position: absolute;
  inset: 0;
  border-radius: var(--radius-lg);
  background: rgba(255, 255, 255, 0.92);
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 6px;
  color: #171a1d;
  cursor: pointer;
  &.ok {
    cursor: default;
  }
}
.mask-icon {
  font-size: 28px;
  color: #0089ff;
  &.ok {
    color: #00b578;
  }
}
.qr-tip {
  margin: var(--space-4) 0 4px;
  color: var(--color-text-2);
}
.dd-btn {
  max-width: 260px;
  margin-top: var(--space-2);
}
.qr-remain {
  margin: 0 0 var(--space-2);
  font-size: 12px;
}
</style>
