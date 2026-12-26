<template>
  <section class="infra">
    <header class="infra-head">
      <div class="infra-title">
        <h2>AI Infra</h2>
        <p>模型网关、Agent 运行时与安全基线的实时状态。数据来自网关逐次记录的调用，策略在网关侧生效。</p>
        <p v-if="!isAdmin" class="read-only"><el-icon><View /></el-icon>只读视图，修改策略和处理告警由管理员操作</p>
      </div>
      <div v-if="windowed" class="infra-controls">
        <el-segmented v-model="state.window" :options="WINDOW_OPTIONS" size="default" aria-label="时间范围" />
        <el-tooltip content="由 seed_infra_traffic.py 生成，用于演示；关闭后只看真实流量" placement="bottom">
          <label class="synthetic-toggle">
            <el-switch v-model="state.includeSynthetic" size="small" />
            <span>含模拟流量</span>
          </label>
        </el-tooltip>
        <el-tooltip content="刷新" placement="bottom">
          <el-button :icon="Refresh" circle aria-label="刷新" @click="state.refreshKey++" />
        </el-tooltip>
      </div>
    </header>

    <nav class="infra-tabs" aria-label="AI Infra 页面">
      <router-link v-for="tab in tabs" :key="tab.to" :to="{ path: tab.to, query: carriedQuery }" class="infra-tab"
        :class="{ active: route.path === tab.to }">
        <el-icon><component :is="tab.icon" /></el-icon>{{ tab.label }}
      </router-link>
    </nav>

    <router-view v-slot="{ Component }">
      <component :is="Component" />
    </router-view>
  </section>
</template>

<script setup>
import { computed, provide, reactive, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { DataLine, FirstAidKit, Guide, Odometer, Refresh, View } from '@element-plus/icons-vue'
import { useAuthStore } from '@/stores/auth'
import { WINDOW_OPTIONS } from '@/utils/infra-format'

const isAdmin = computed(() => useAuthStore().user?.is_superuser === true)
provide('infraIsAdmin', isAdmin)
const route = useRoute()
const router = useRouter()
const tabs = [
  { to: '/admin/infra/overview', label: '总览', icon: Odometer },
  { to: '/admin/infra/gateway', label: '模型网关', icon: Guide },
  { to: '/admin/infra/traces', label: '调用追踪', icon: DataLine },
  { to: '/admin/infra/health', label: '健康与安全', icon: FirstAidKit },
]
const validWindows = WINDOW_OPTIONS.map(o => o.value)
const state = reactive({
  window: validWindows.includes(route.query.window) ? route.query.window : '24h',
  includeSynthetic: route.query.synthetic !== '0',
  refreshKey: 0,
})
provide('infraState', state)

const windowed = computed(() => route.path !== '/admin/infra/health')
const carriedQuery = computed(() => ({
  window: state.window === '24h' ? undefined : state.window,
  synthetic: state.includeSynthetic ? undefined : '0',
}))
watch(carriedQuery, query => {
  router.replace({ query: { ...route.query, ...query } })
})
</script>

<style scoped>
.infra {
  --infra-ink: #1d2127;
  --infra-muted: #6b717c;
  --infra-faint: #9aa0a9;
  --infra-line: #e6e7ea;
  --infra-surface: #ffffff;
  --infra-sunk: #f3f4f6;
  --infra-ok: #1a7f5a;
  --infra-warn: #b26b00;
  --infra-bad: #c03a2b;
  --infra-info: #3a5bd9;
  --infra-series: #3a5bd9;
  --infra-series-2: #0e94a8;
  min-width: 0;
  max-width: 1320px;
  color: var(--infra-ink);
  font-variant-numeric: tabular-nums;
}
.infra-head { display: flex; align-items: flex-start; justify-content: space-between; flex-wrap: wrap; gap: 16px 24px; }
.infra-title h2 { margin: 0; font-size: 24px; line-height: 1.4; font-weight: 650; letter-spacing: 0; }
.infra-title p { max-width: 62ch; margin: 6px 0 0; color: var(--infra-muted); font-size: 13px; line-height: 1.6; }
.infra-title .read-only { display: flex; align-items: center; gap: 6px; color: var(--infra-faint); }
.infra-controls { display: flex; align-items: center; flex-wrap: wrap; gap: 12px; }
.synthetic-toggle { display: inline-flex; align-items: center; gap: 6px; color: var(--infra-muted); font-size: 13px; cursor: pointer; user-select: none; }
.infra-tabs { display: flex; gap: 4px; margin: 22px 0 26px; box-shadow: inset 0 -1px var(--infra-line); overflow: auto hidden; scrollbar-width: none; }
.infra-tabs::-webkit-scrollbar { display: none; }
.infra-tab {
  position: relative; display: inline-flex; align-items: center; gap: 6px; flex-shrink: 0;
  padding: 10px 12px 12px; color: var(--infra-muted); font-size: 14px; text-decoration: none; border-radius: 6px 6px 0 0;
}
.infra-tab:hover { color: var(--infra-ink); background: #f1f2f4; }
.infra-tab:focus-visible { outline: 2px solid var(--infra-series); outline-offset: -2px; }
.infra-tab.active { color: var(--infra-ink); font-weight: 600; }
.infra-tab.active::after { content: ''; position: absolute; left: 10px; right: 10px; bottom: 0; height: 2px; border-radius: 2px; background: var(--infra-ink); }
@media (max-width: 760px) {
  .infra-controls { width: 100%; }
  .infra-controls :deep(.el-segmented) { max-width: 100%; }
}
</style>
