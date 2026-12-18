<template>
  <IdentityShell>
    <div class="login-heading">
      <span class="login-icon" aria-hidden="true">
        <Lock />
      </span>
      <h1>登录 AI Hub</h1>
      <p>用管理员分配给你的账号登录</p>
    </div>

    <el-form
      hide-required-asterisk
      ref="formRef"
      :model="form"
      :rules="rules"
      label-position="top"
      class="login-form"
      @submit.prevent="handleLogin"
    >
      <el-form-item label="用户名" prop="username">
        <el-input
          v-model="form.username"
          size="large"
          placeholder="请输入用户名"
          autocomplete="username"
          @keyup.enter="handleLogin"
        />
      </el-form-item>
      <el-form-item label="密码" prop="password">
        <el-input
          v-model="form.password"
          type="password"
          size="large"
          show-password
          placeholder="请输入密码"
          autocomplete="current-password"
          @keyup.enter="handleLogin"
        />
      </el-form-item>

      <el-alert
        v-if="errorMessage"
        :title="errorMessage"
        type="error"
        :closable="false"
        show-icon
        class="login-error"
      />

      <el-button
        class="login-button"
        type="primary"
        size="large"
        native-type="submit"
        :loading="isLoggingIn"
      >
        <template v-if="!isLoggingIn">
          <span>登录</span>
        </template>
        <span v-else>正在登录...</span>
      </el-button>
    </el-form>

    <router-link class="back-link" to="/workspace/chat">返回工作台</router-link>

    <div v-if="loginHints.show_default_admin_hint" class="secure-note">
      <el-icon><CircleCheck /></el-icon>
      <span>本机首次启动初始账号：{{ loginHints.default_username }} / {{ loginHints.default_password }}（登录后需修改密码）</span>
    </div>

    <el-dialog
      v-model="changePwdVisible"
      title="首次登录请修改初始密码"
      width="420px"
      :close-on-click-modal="false"
      :close-on-press-escape="false"
      :show-close="false"
      append-to-body
    >
      <el-alert
        type="warning"
        :closable="false"
        show-icon
        title="检测到你仍在使用初始管理员密码，请立即设置新密码（至少 8 位）后再继续。"
        style="margin-bottom: 16px"
      />
      <el-form label-position="top" @submit.prevent="submitChangePassword">
        <el-form-item label="新密码" required>
          <el-input v-model="pwdForm.newPassword" type="password" show-password placeholder="至少 8 位，不能与初始密码相同" />
        </el-form-item>
        <el-form-item label="确认新密码" required>
          <el-input v-model="pwdForm.confirmPassword" type="password" show-password placeholder="请再次输入新密码" @keyup.enter="submitChangePassword" />
        </el-form-item>
        <el-alert v-if="pwdError" :title="pwdError" type="error" :closable="false" show-icon />
      </el-form>
      <template #footer>
        <el-button type="primary" :loading="pwdSubmitting" @click="submitChangePassword">保存新密码并继续</el-button>
      </template>
    </el-dialog>
  </IdentityShell>
</template>

<script setup>
import { onMounted, reactive, ref } from 'vue'
import { useRouter } from 'vue-router'
import { ElMessage } from 'element-plus'
import { CircleCheck, Lock } from '@element-plus/icons-vue'
import IdentityShell from '@/components/auth/IdentityShell.vue'
import { useAuthStore } from '@/stores/auth'
import { infraApi } from '@/api/infra'
import { extractStructuredError } from '@/utils/error-toast'

const router = useRouter()
const authStore = useAuthStore()
const formRef = ref(null)
const isLoggingIn = ref(false)
const errorMessage = ref('')
const loginHints = reactive({ show_default_admin_hint: false, default_username: '', default_password: '' })
const changePwdVisible = ref(false)
const pwdSubmitting = ref(false)
const pwdError = ref('')
const pwdForm = reactive({ newPassword: '', confirmPassword: '' })
let pendingOldPassword = ''

onMounted(async () => {
  try {
    const hints = await authStore.getLoginHints()
    Object.assign(loginHints, hints || {})
  } catch {
    // Best-effort only.
  }
})

const navigateAfterLogin = async user => {
  const redirect = sessionStorage.getItem('auth_redirect')
  sessionStorage.removeItem('auth_redirect')
  if (redirect && redirect !== '/login') {
    await router.replace(redirect)
    return
  }
  if (user?.is_superuser) {
    try {
      const setup = await infraApi.setupStatus()
      if (setup && setup.all_required_done === false) {
        await router.replace('/admin/setup')
        return
      }
    } catch {
      // Fallback to workspace if setup check fails.
    }
  }
  await router.replace('/workspace/chat')
}

const submitChangePassword = async () => {
  pwdError.value = ''
  if (pwdForm.newPassword.length < 8) {
    pwdError.value = '新密码长度至少为 8 位'
    return
  }
  if (pwdForm.newPassword !== pwdForm.confirmPassword) {
    pwdError.value = '两次输入的新密码不一致'
    return
  }
  pwdSubmitting.value = true
  try {
    const res = await authStore.changePassword(pendingOldPassword, pwdForm.newPassword)
    changePwdVisible.value = false
    ElMessage.success('密码修改成功')
    await navigateAfterLogin(res?.user || authStore.user)
  } catch (error) {
    pwdError.value = extractStructuredError(error, '修改密码失败').message
  } finally {
    pwdSubmitting.value = false
  }
}

const form = reactive({
  username: '',
  password: '',
})

const rules = {
  username: [{ required: true, message: '请输入用户名', trigger: 'blur' }],
  password: [{ required: true, message: '请输入密码', trigger: 'blur' }],
}

const handleLogin = async () => {
  if (isLoggingIn.value) return
  errorMessage.value = ''
  const valid = await formRef.value?.validate().catch(() => false)
  if (!valid) return

  isLoggingIn.value = true
  try {
    const user = await authStore.login(form.username.trim(), form.password)
    if (user?.must_change_password) {
      pendingOldPassword = form.password
      pwdForm.newPassword = ''
      pwdForm.confirmPassword = ''
      pwdError.value = ''
      changePwdVisible.value = true
      return
    }
    await navigateAfterLogin(user)
  } catch (error) {
    errorMessage.value = extractStructuredError(error, '用户名或密码错误').message
  } finally {
    isLoggingIn.value = false
  }
}
</script>

<style scoped>
.login-heading {
  text-align: center;
}

.login-icon {
  width: 44px;
  height: 44px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  margin-bottom: 16px;
  color: #315efb;
  background: #edf2ff;
  border-radius: 8px;
}

.login-icon :deep(svg) {
  width: 22px;
  height: 22px;
}

h1 {
  margin: 0;
  color: #1f2937;
  font-size: 24px;
  font-weight: 700;
  line-height: 1.35;
}

.login-heading p {
  margin: 8px 0 24px;
  color: #667085;
  font-size: 14px;
  line-height: 1.6;
}

.login-form :deep(.el-form-item) {
  margin-bottom: 16px;
}

.login-error {
  margin-bottom: 16px;
}

.login-button.el-button {
  width: 100%;
  height: 44px;
  gap: 6px;
  margin-top: 4px;
  color: #fff;
  background: #315efb;
  border-color: #315efb;
  border-radius: 6px;
  font-size: 15px;
  font-weight: 600;
}

.login-button.el-button:hover,
.login-button.el-button:focus-visible {
  background: #2447cc;
  border-color: #2447cc;
}

.back-link {
  width: 100%;
  height: 40px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  margin-top: 10px;
  color: #667085;
  font-size: 13px;
  text-decoration: none;
}

.back-link:hover {
  color: #1f2937;
}

.secure-note {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
  margin-top: 14px;
  color: #667085;
  font-size: 12px;
}
</style>
