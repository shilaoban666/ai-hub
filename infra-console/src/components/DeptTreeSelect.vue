<script setup lang="ts">
import { computed, onMounted } from 'vue'
import { useOrgStore } from '@/stores/org'
import type { DeptNode } from '@/types/models'

withDefaults(defineProps<{ multiple?: boolean; placeholder?: string }>(), { multiple: true })
const model = defineModel<string[] | string | undefined>()
const org = useOrgStore()
onMounted(() => org.ensure())

const treeData = computed(() => {
  const map = (list: DeptNode[]): any[] =>
    list.map((d) => ({ title: `${d.name}（${d.memberCount}）`, label: d.name, value: d.id, key: d.id, children: d.children ? map(d.children) : undefined }))
  return map(org.depts)
})
</script>

<template>
  <a-tree-select
    v-model:value="model"
    :tree-data="treeData"
    :multiple="multiple"
    tree-default-expand-all
    allow-clear
    show-search
    tree-node-filter-prop="label"
    tree-node-label-prop="label"
    :max-tag-count="2"
    :placeholder="placeholder ?? $t('common.selectDept')"
    :loading="!org.depts.length"
    style="width: 100%"
    data-test="dept-select"
  />
</template>
