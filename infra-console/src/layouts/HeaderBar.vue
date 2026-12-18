<script setup lang="ts">
import { computed, ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { useI18n } from 'vue-i18n'
import { useFullscreen } from '@vueuse/core'
import {
  MenuFoldOutlined,
  MenuUnfoldOutlined,
  SearchOutlined,
  TranslationOutlined,
  BulbOutlined,
  FullscreenOutlined,
  FullscreenExitOutlined,
  LogoutOutlined,
  CheckOutlined,
} from '@ant-design/icons-vue'
import { Modal } from 'ant-design-vue'
import { useAppStore, type ThemeMode } from '@/stores/app'
import { useUserStore } from '@/stores/user'
import { routes } from '@/router/routes'
import { LOCALES, type Locale } from '@/locales'
import { useLocaleSetup } from '@/composables/useLocale'
import UserAvatar from '@/components/UserAvatar.vue'
import { runtime, usingDemoData } from '@/utils/runtime'

const route = useRoute()
const router = useRouter()
const { t } = useI18n()
const app = useAppStore()
const user = useUserStore()
const { current: locale, setLocale } = useLocaleSetup()
const { isFullscreen, toggle: toggleFullscreen, isSupported: fsSupported } = useFullscreen()

const crumbs = computed(() =>
  route.matched
    .filter((r) => r.meta.titleKey && r.name !== 'root')
    .map((r) => ({ key: String(r.name), title: t(r.meta.titleKey!), to: r.redirect ? undefined : r.path })),
)

// 全局搜索：可访问的页面
const searchValue = ref<string>()
const pages = computed(() => {
  const out: Array<{ value: string; label: string }> = []
  const walk = (list: typeof routes, parentTitle = '') =>
    list.forEach((r) => {
      const meta = r.meta ?? {}
      if (r.name && meta.titleKey && !meta.hideInMenu && !meta.public && !meta.noTab && !r.children && user.has(meta.permission)) {
        const title = t(meta.titleKey)
        out.push({ value: String(r.name), label: parentTitle && parentTitle !== title ? `${parentTitle} / ${title}` : title })
      }
      // 隐藏页（如某个 Agent 的详情）的子页需要上下文参数，不进搜索
      if (r.children && !meta.hideInMenu) walk(r.children as typeof routes, meta.titleKey ? t(meta.titleKey) : '')
    })
  walk(routes)
  return out
})
function onSearch(name: unknown) {
  router.push({ name: String(name) })
  searchValue.value = undefined
}
function filterPage(input: string, opt: any) {
  return String(opt.label).toLowerCase().includes(input.toLowerCase())
}

const themes: Array<{ value: ThemeMode; key: string }> = [
  { value: 'light', key: 'layout.theme.light' },
  { value: 'dark', key: 'layout.theme.dark' },
  { value: 'system', key: 'layout.theme.system' },
]

function confirmLogout() {
  Modal.confirm({
    title: t('layout.logoutConfirm'),
    okText: t('common.confirm'),
    cancelText: t('common.cancel'),
    onOk: () => user.logout(),
  })
}
const demo = computed(() => usingDemoData(runtime))
const roleLabel = computed(() => (user.user ? t(`role.${user.user.role}`) : ''))
</script>

<template>
  <header class="header" data-test="header">
    <a-button type="text" class="hb-btn" :title="$t('layout.collapse')" @click="app.toggleSidebar()">
      <MenuUnfoldOutlined v-if="app.sidebarCollapsed" /><MenuFoldOutlined v-else />
    </a-button>
    <a-breadcrumb class="crumbs">
      <a-breadcrumb-item v-for="c in crumbs" :key="c.key">{{ c.title }}</a-breadcrumb-item>
    </a-breadcrumb>
    <a-tooltip v-if="demo" :title="runtime.source === 'offline' ? $t('layout.offlineTip') : $t('layout.demoTip')">
      <a-tag :color="runtime.source === 'offline' ? 'red' : 'orange'" class="demo-tag" data-test="demo-tag">
        {{ runtime.source === 'offline' ? $t('layout.demoOffline') : $t('layout.demoAll') }}
      </a-tag>
    </a-tooltip>
    <div class="right">
      <a href="http://localhost:15173" target="_blank" rel="noopener noreferrer">
        <a-button type="link" size="small">返回 Agent 工作台 ↗</a-button>
      </a>
      <a-select
        v-model:value="searchValue"
        show-search
        class="search"
        :placeholder="$t('layout.search')"
        :options="pages"
        :filter-option="filterPage"
        :bordered="false"
        data-test="global-search"
        @select="onSearch"
      >
        <template #suffixIcon><SearchOutlined /></template>
      </a-select>

      <a-dropdown :trigger="['click']">
        <a-button type="text" class="hb-btn" data-test="locale-switch" :title="$t('layout.language')">
          <TranslationOutlined />
          <span class="hb-label">{{ LOCALES.find((l) => l.value === locale)?.short }}</span>
        </a-button>
        <template #overlay>
          <a-menu :selected-keys="[locale]" @click="({ key }: any) => setLocale(key as Locale)">
            <a-menu-item v-for="l in LOCALES" :key="l.value" :data-test="`locale-${l.value}`">{{ l.label }}</a-menu-item>
          </a-menu>
        </template>
      </a-dropdown>

      <a-dropdown :trigger="['click']">
        <a-button type="text" class="hb-btn" data-test="theme-switch" :title="$t('layout.theme.title')"><BulbOutlined /></a-button>
        <template #overlay>
          <a-menu @click="({ key }: any) => app.setTheme(key as ThemeMode)">
            <a-menu-item v-for="th in themes" :key="th.value" :data-test="`theme-${th.value}`">
              <span class="menu-check"><CheckOutlined v-if="app.themeMode === th.value" /></span>{{ $t(th.key) }}
            </a-menu-item>
          </a-menu>
        </template>
      </a-dropdown>

      <a-button v-if="fsSupported" type="text" class="hb-btn" :title="$t('layout.fullscreen')" @click="toggleFullscreen">
        <FullscreenExitOutlined v-if="isFullscreen" /><FullscreenOutlined v-else />
      </a-button>

      <a-dropdown :trigger="['click']" placement="bottomRight">
        <div class="profile" data-test="user-menu">
          <UserAvatar :name="user.user?.name" :size="28" />
          <span class="name">{{ user.user?.name }}</span>
        </div>
        <template #overlay>
          <a-menu>
            <a-menu-item key="info" disabled class="profile-info">
              <div class="pi-name">{{ user.user?.name }}</div>
              <div class="text-3">{{ user.user?.deptName }} · {{ roleLabel }}</div>
            </a-menu-item>
            <a-menu-divider />
            <a-menu-item key="logout" data-test="logout" @click="confirmLogout"><LogoutOutlined /> {{ $t('layout.logout') }}</a-menu-item>
          </a-menu>
        </template>
      </a-dropdown>
    </div>
  </header>
</template>

<style scoped lang="less">
.demo-tag {
  margin-left: var(--space-3);
  cursor: help;
}
.header {
  height: var(--header-height);
  flex-shrink: 0;
  background: var(--color-bg-card);
  border-bottom: 1px solid var(--color-border);
  display: flex;
  align-items: center;
  gap: var(--space-2);
  padding: 0 var(--space-4) 0 var(--space-2);
}
.hb-btn {
  color: var(--color-text-2);
  display: inline-flex;
  align-items: center;
  gap: 4px;
}
.hb-label {
  font-size: 12px;
}
.crumbs {
  margin-left: var(--space-2);
}
.right {
  margin-left: auto;
  display: flex;
  align-items: center;
  gap: 4px;
}
.search {
  width: 200px;
  background: var(--color-bg-sunken);
  border-radius: var(--radius-sm);
  margin-right: var(--space-2);
}
.profile {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 4px 8px;
  border-radius: var(--radius-sm);
  cursor: pointer;
  &:hover {
    background: var(--color-bg-hover);
  }
}
.name {
  max-width: 96px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.menu-check {
  display: inline-block;
  width: 18px;
  color: var(--color-primary);
}
.pi-name {
  color: var(--color-text-1);
  font-weight: 500;
}
@media (max-width: 1100px) {
  .search,
  .name {
    display: none;
  }
}
</style>
