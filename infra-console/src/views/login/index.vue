<script setup lang="ts">
import { onMounted, ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { useI18n } from 'vue-i18n'
import { message } from 'ant-design-vue'
import { TranslationOutlined, BulbOutlined, CheckOutlined } from '@ant-design/icons-vue'
import PasswordLogin from './PasswordLogin.vue'
import type { LoginResult } from '@/types/models'
import { useUserStore } from '@/stores/user'
import { useAppStore, type ThemeMode } from '@/stores/app'
import { firstAccessiblePath } from '@/router/guards'
import { LOCALES, type Locale } from '@/locales'
import { useLocaleSetup } from '@/composables/useLocale'

defineOptions({ name: 'LoginPage' })

const route = useRoute()
const router = useRouter()
const { t } = useI18n()
const user = useUserStore()
const app = useAppStore()
const { current: locale, setLocale } = useLocaleSetup()

const error = ref('')
const shaking = ref(false)
const logo = `${import.meta.env.BASE_URL}favicon.svg`

async function onSuccess(res: LoginResult, back = '') {
  user.applyLogin(res)
  message.success(t('login.welcome', { name: res.user.name }))
  const redirect = back || (typeof route.query.redirect === 'string' ? route.query.redirect : '')
  const target = redirect && redirect.startsWith('/') && !redirect.startsWith('//') ? redirect : firstAccessiblePath()
  await router.replace(target)
}
function onError(msg: string) {
  error.value = msg
  shaking.value = false
  requestAnimationFrame(() => (shaking.value = true))
}

onMounted(() => {
  if (route.query.expired) error.value = t('login.expired')
})

const themes: ThemeMode[] = ['light', 'dark', 'system']
</script>

<template>
  <div class="login" data-test="login-page">
    <section class="brand">
      <div class="brand-inner">
        <div class="brand-logo">
          <img :src="logo" alt="" width="40" height="40" />
          <span>{{ $t('app.title') }}</span>
        </div>
        <h1 class="brand-title">{{ $t('login.slogan') }}</h1>
        <p class="brand-desc">{{ $t('login.sloganDesc') }}</p>
        <svg class="illus" viewBox="0 0 360 240" aria-hidden="true">
          <rect x="40" y="40" width="200" height="130" rx="18" fill="rgba(255,255,255,0.14)" />
          <rect x="60" y="64" width="120" height="12" rx="6" fill="rgba(255,255,255,0.7)" />
          <rect x="60" y="88" width="160" height="10" rx="5" fill="rgba(255,255,255,0.35)" />
          <rect x="60" y="108" width="140" height="10" rx="5" fill="rgba(255,255,255,0.35)" />
          <rect x="60" y="128" width="90" height="10" rx="5" fill="rgba(255,255,255,0.35)" />
          <rect x="150" y="120" width="170" height="92" rx="18" fill="#fff" />
          <rect x="176" y="146" width="80" height="44" rx="14" fill="#0089ff" opacity="0.12" />
          <circle cx="198" cy="168" r="6" fill="#0089ff" />
          <circle cx="234" cy="168" r="6" fill="#0089ff" />
          <rect x="268" y="150" width="34" height="8" rx="4" fill="#0089ff" opacity="0.5" />
          <rect x="268" y="166" width="26" height="8" rx="4" fill="#0089ff" opacity="0.3" />
          <circle cx="300" cy="60" r="26" fill="rgba(255,255,255,0.18)" />
          <circle cx="300" cy="60" r="12" fill="rgba(255,255,255,0.5)" />
        </svg>
      </div>
    </section>

    <section class="panel">
      <div class="toolbar">
        <a-dropdown :trigger="['click']">
          <a-button type="text" size="small" data-test="login-locale">
            <TranslationOutlined /> {{ LOCALES.find((l) => l.value === locale)?.label }}
          </a-button>
          <template #overlay>
            <a-menu :selected-keys="[locale]" @click="({ key }: any) => setLocale(key as Locale)">
              <a-menu-item v-for="l in LOCALES" :key="l.value">{{ l.label }}</a-menu-item>
            </a-menu>
          </template>
        </a-dropdown>
        <a-dropdown :trigger="['click']">
          <a-button type="text" size="small" data-test="login-theme"><BulbOutlined /></a-button>
          <template #overlay>
            <a-menu @click="({ key }: any) => app.setTheme(key as ThemeMode)">
              <a-menu-item v-for="th in themes" :key="th">
                <span class="check"><CheckOutlined v-if="app.themeMode === th" /></span>{{ $t(`layout.theme.${th}`) }}
              </a-menu-item>
            </a-menu>
          </template>
        </a-dropdown>
      </div>

      <div class="card-wrap" :class="{ shake: shaking }" @animationend="shaking = false">
        <div class="login-card">
          <h2 class="card-title">{{ $t('login.title') }}</h2>
          <Transition name="fade">
            <a-alert v-if="error" :message="error" type="error" show-icon class="alert" data-test="login-error" />
          </Transition>
          <PasswordLogin @success="onSuccess" @error="onError" />
        </div>
      </div>
      <p class="copyright text-3">© {{ new Date().getFullYear() }} {{ $t('app.company') }}</p>
    </section>
  </div>
</template>

<style scoped lang="less">
.login {
  min-height: 100vh;
  display: flex;
  background: var(--color-bg-page);
}
.brand {
  flex: 0 0 55%;
  background: linear-gradient(135deg, #0089ff 0%, #1a6dff 55%, #4b5cff 100%);
  color: #fff;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 48px;
  position: relative;
  overflow: hidden;
}
html[data-theme='dark'] .brand {
  background: linear-gradient(135deg, #0a3d73 0%, #0c3a8a 55%, #262f7a 100%);
}
.brand-inner {
  max-width: 480px;
}
.brand-logo {
  display: flex;
  align-items: center;
  gap: 12px;
  font-size: 18px;
  font-weight: 600;
}
.brand-title {
  font-size: 34px;
  line-height: 1.3;
  margin: 40px 0 12px;
  font-weight: 600;
  color: #fff;
}
.brand-desc {
  font-size: 15px;
  opacity: 0.85;
  margin: 0 0 32px;
}
.illus {
  width: 100%;
  max-width: 420px;
}
.panel {
  flex: 1;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  padding: 24px;
  position: relative;
}
.toolbar {
  position: absolute;
  top: 16px;
  right: 16px;
  display: flex;
  gap: 4px;
}
.check {
  display: inline-block;
  width: 18px;
  color: var(--color-primary);
}
.card-wrap {
  width: 100%;
  max-width: 400px;
}
.login-card {
  background: var(--color-bg-card);
  border-radius: var(--radius-lg);
  box-shadow: var(--shadow-float);
  padding: 32px;
}
.card-title {
  font-size: 22px;
  font-weight: 600;
  margin: 0 0 20px;
  color: var(--color-text-1);
}
.mode {
  margin-bottom: 20px;
}
.alert {
  margin-bottom: 16px;
}
.copyright {
  margin-top: 24px;
  font-size: 12px;
}
@media (max-width: 1023px) {
  .brand {
    display: none;
  }
}
</style>
