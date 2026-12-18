<script setup lang="ts">
import { onMounted, ref, watch } from 'vue'
import { useDebounceFn } from '@vueuse/core'
import { orgApi } from '@/api/org'
import type { Employee } from '@/types/models'

const props = withDefaults(defineProps<{ multiple?: boolean; placeholder?: string }>(), { multiple: true })
const model = defineModel<string[] | string | undefined>()
const options = ref<Array<{ label: string; value: string; dept: string }>>([])
const loading = ref(false)
const known = new Map<string, Employee>()

function toOptions(list: Employee[]) {
  list.forEach((e) => known.set(e.id, e))
  const ids = new Set(list.map((e) => e.id))
  // 保留已选项，避免选中后标签变成 id
  const selected = ([] as string[]).concat(model.value ?? []).filter((id) => !ids.has(id) && known.has(id))
  return [...selected.map((id) => known.get(id)!), ...list].map((e) => ({ label: e.name, value: e.id, dept: e.deptName }))
}

const search = useDebounceFn(async (kw: string) => {
  loading.value = true
  try {
    options.value = toOptions(await orgApi.users({ keyword: kw, limit: 20 }))
  } finally {
    loading.value = false
  }
}, 300)

async function preload() {
  const ids = ([] as string[]).concat(model.value ?? []).filter((id) => !known.has(id))
  if (ids.length) (await orgApi.users({ ids })).forEach((e) => known.set(e.id, e))
  options.value = toOptions(await orgApi.users({ limit: 20 }))
}
onMounted(preload)
watch(model, (v) => {
  if (([] as string[]).concat(v ?? []).some((id) => !known.has(id))) preload()
})
</script>

<template>
  <a-select
    v-model:value="model"
    :mode="props.multiple ? 'multiple' : undefined"
    show-search
    allow-clear
    :filter-option="false"
    :options="options"
    :loading="loading"
    :max-tag-count="3"
    :placeholder="placeholder ?? $t('common.selectUser')"
    :not-found-content="loading ? undefined : $t('common.noData')"
    style="width: 100%"
    data-test="user-select"
    @search="search"
  >
    <template #option="{ label, dept }">
      <span>{{ label }}</span>
      <span class="text-3" style="margin-left: 6px; font-size: 12px">{{ dept }}</span>
    </template>
  </a-select>
</template>
