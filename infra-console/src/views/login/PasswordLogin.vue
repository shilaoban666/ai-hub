<script setup lang="ts">
import { computed, onBeforeUnmount, reactive, ref } from 'vue'
import type { FormInstance } from 'ant-design-vue'
import type { Rule } from 'ant-design-vue/es/form'
import { UserOutlined, LockOutlined, SafetyOutlined } from '@ant-design/icons-vue'
import { useI18n } from 'vue-i18n'
import { authApi } from '@/api/auth'
import { rsaEncrypt } from '@/utils/crypto'
import { BizError } from '@/utils/request'
import type { LoginErrorData, LoginResult } from '@/types/models'
import { authRealm, runtime } from '@/utils/runtime'

const emit = defineEmits<{ success: [res: LoginResult]; error: [msg: string] }>()
const { t } = useI18n()
// 演示账号只在没有后端时使用；连着后端时即使是演示数据模式也走真实登录
const USE_MOCK = computed(() => authRealm(runtime) === 'demo')

const formRef = ref<FormInstance>()
const form = reactive({ account: '', password: '', captcha: '', remember: true })
const loading = ref(false)
const needCaptcha = ref(false)
const captcha = ref<{ captchaId: string; image: string; answer?: string } | null>(null)
const lockedUntil = ref(0)
const now = ref(Date.now())
const timer = setInterval(() => (now.value = Date.now()), 1000)
onBeforeUnmount(() => clearInterval(timer))

const lockRemain = computed(() => Math.max(0, Math.ceil((lockedUntil.value - now.value) / 1000)))
const lockText = computed(() => {
  const m = Math.floor(lockRemain.value / 60)
  const s = String(lockRemain.value % 60).padStart(2, '0')
  return `${m}:${s}`
})

const rules = computed<Record<string, Rule[]>>(() => ({
  account: [{ required: true, message: t('login.accountRequired'), trigger: 'blur' }],
  password: [{ required: true, message: t('login.passwordRequired'), trigger: 'blur' }],
  captcha: needCaptcha.value ? [{ required: true, message: t('login.captchaRequired'), trigger: 'blur' }] : [],
}))

async function loadCaptcha() {
  captcha.value = await authApi.captcha()
  form.captcha = ''
}

let submitting = false
async function submit() {
  if (submitting || loading.value || lockRemain.value > 0) return
  submitting = true
  try {
    await doSubmit()
  } finally {
    submitting = false
  }
}
async function doSubmit() {
  try {
    await formRef.value?.validate()
  } catch {
    return
  }
  loading.value = true
  try {
    const { publicKey } = await authApi.publicKey()
    const password = await rsaEncrypt(form.password, publicKey)
    const res = await authApi.login({
      account: form.account.trim(),
      password,
      captcha: needCaptcha.value ? form.captcha : undefined,
      captchaId: needCaptcha.value ? captcha.value?.captchaId : undefined,
      remember: form.remember,
    })
    emit('success', res)
  } catch (e) {
    const err = e as BizError
    const data = (err.data ?? {}) as LoginErrorData
    if (err.code === 1003 && data.lockedUntil) {
      lockedUntil.value = data.lockedUntil
      emit('error', t('login.locked'))
    } else {
      emit('error', err.message || t('errors.unknown'))
    }
    if (data.needCaptcha) {
      needCaptcha.value = true
      await loadCaptcha().catch(() => undefined)
    }
    form.password = ''
  } finally {
    loading.value = false
  }
}
defineExpose({ form })
</script>

<template>
  <a-form ref="formRef" :model="form" :rules="rules" layout="vertical" class="pwd-form" data-test="password-form" @submit.prevent>
    <a-form-item name="account">
      <a-input v-model:value="form.account" size="large" :placeholder="$t('login.account')" autocomplete="username" data-test="login-account" @press-enter="submit">
        <template #prefix><UserOutlined class="text-3" /></template>
      </a-input>
    </a-form-item>
    <a-form-item name="password">
      <a-input-password v-model:value="form.password" size="large" :placeholder="$t('login.password')" autocomplete="current-password" data-test="login-password" @press-enter="submit">
        <template #prefix><LockOutlined class="text-3" /></template>
      </a-input-password>
    </a-form-item>
    <Transition name="fade">
      <a-form-item v-if="needCaptcha" name="captcha">
        <div class="captcha-row">
          <a-input v-model:value="form.captcha" size="large" :maxlength="4" :placeholder="$t('login.captcha')" data-test="login-captcha" @press-enter="submit">
            <template #prefix><SafetyOutlined class="text-3" /></template>
          </a-input>
          <img
            v-if="captcha"
            :src="captcha.image"
            class="captcha-img"
            :alt="$t('login.captcha')"
            :title="$t('login.captchaRefresh')"
            :data-answer="USE_MOCK ? captcha.answer : undefined"
            data-test="captcha-img"
            @click="loadCaptcha"
          />
        </div>
      </a-form-item>
    </Transition>
    <div class="row-between">
      <a-checkbox v-model:checked="form.remember" data-test="login-remember">{{ $t('login.remember') }}</a-checkbox>
    </div>
    <a-button
      type="primary"
      size="large"
      block
      html-type="button"
      :loading="loading"
      :disabled="lockRemain > 0"
      class="submit"
      data-test="login-submit"
      @click="submit"
    >
      {{ lockRemain > 0 ? $t('login.lockedRemain', { t: lockText }) : $t('login.submit') }}
    </a-button>
    <p v-if="USE_MOCK" class="demo-tip text-3" data-test="demo-accounts">{{ $t('login.demoAccounts') }}</p>
  </a-form>
</template>

<style scoped lang="less">
.captcha-row {
  display: flex;
  gap: var(--space-2);
}
.captcha-img {
  width: 100px;
  height: 40px;
  border: 1px solid var(--color-border);
  border-radius: var(--radius-sm);
  cursor: pointer;
  background: #fff;
  flex-shrink: 0;
}
.row-between {
  display: flex;
  justify-content: space-between;
  margin-bottom: var(--space-4);
}
.submit {
  height: 44px;
}
.demo-tip {
  margin: var(--space-3) 0 0;
  font-size: 12px;
  text-align: center;
}
</style>
