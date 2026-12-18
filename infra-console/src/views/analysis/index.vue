<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import dayjs, { type Dayjs } from 'dayjs'
import PageContainer from '@/components/PageContainer.vue'
import DeptTreeSelect from '@/components/DeptTreeSelect.vue'
import { menuOf } from '@/router/routes'
import { defaultRange, rangePresets } from '@/composables/useRangeQuery'

defineOptions({ name: 'AnalysisIndex' })
const route = useRoute()
const router = useRouter()
const tabs = menuOf('analysis').tabs

const range = ref<[Dayjs, Dayjs]>(defaultRange(30))
const deptIds = ref<string[]>([])
watch(
  () => route.query,
  (q) => {
    if (typeof q.start === 'string' && typeof q.end === 'string') range.value = [dayjs(q.start), dayjs(q.end)]
    deptIds.value = typeof q.deptIds === 'string' && q.deptIds ? q.deptIds.split(',') : []
  },
  { immediate: true },
)
function apply() {
  const query: Record<string, string> = { ...(route.query as Record<string, string>) }
  query.start = range.value[0].format('YYYY-MM-DD')
  query.end = range.value[1].format('YYYY-MM-DD')
  if (deptIds.value.length) query.deptIds = deptIds.value.join(',')
  else delete query.deptIds
  router.replace({ query })
}
const presets = computed(() => rangePresets())
</script>

<template>
  <PageContainer :title="$t('menu.analysis')" :description="$t('analysis.desc')" :tabs="tabs">
    <template v-if="!route.meta.ownFilters" #extra>
      <div class="filters" data-test="analysis-filters">
        <a-range-picker v-model:value="range" :presets="presets" :allow-clear="false" data-test="analysis-range" @change="apply" />
        <div class="dept"><DeptTreeSelect v-model="deptIds" @change="apply" /></div>
      </div>
    </template>
    <router-view v-slot="{ Component }">
      <Transition name="fade" mode="out-in">
        <!-- 聊天记录查询切换 tab 时保留筛选与滚动位置 -->
        <KeepAlive :include="['ChatRecords']">
          <component :is="Component" />
        </KeepAlive>
      </Transition>
    </router-view>
  </PageContainer>
</template>

<style scoped>
.filters {
  display: flex;
  gap: var(--space-2);
}
.dept {
  width: 260px;
}
</style>
