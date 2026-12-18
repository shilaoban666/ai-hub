<script setup lang="ts">
/** 部门别名（docs/28 T1）：员工常说的简称 → 通讯录里的部门名；自动认出的简称只读展示。 */
import { computed, ref, watch } from 'vue'
import { message } from 'ant-design-vue'
import { useI18n } from 'vue-i18n'
import { DeleteOutlined, PlusOutlined } from '@ant-design/icons-vue'
import { orgApi, type DeptAlias } from '@/api/org'
import { BizError } from '@/utils/request'

const props = defineProps<{ open: boolean; canEdit: boolean }>()
const emit = defineEmits<{ (e: 'update:open', v: boolean): void }>()
const { t } = useI18n()

const rows = ref<DeptAlias[]>([])
const auto = ref<DeptAlias[]>([])
const builtin = ref<DeptAlias[]>([])
const loading = ref(false)
const saving = ref(false)
const autoText = computed(() => auto.value.map((a) => `${a.alias} → ${a.name}`).join('；'))

watch(() => props.open, async (v) => {
  if (!v) return
  loading.value = true
  try {
    const res = await orgApi.deptAliases()
    rows.value = res.aliases.map((a) => ({ ...a }))
    auto.value = res.auto
    builtin.value = res.builtin
  } finally {
    loading.value = false
  }
}, { immediate: true })

function add() {
  rows.value.push({ alias: '', name: '' })
}
async function save() {
  saving.value = true
  try {
    const res = await orgApi.saveDeptAliases(rows.value.filter((r) => r.alias.trim() || r.name.trim()))
    rows.value = res.aliases
    message.success(t('org.aliasSaved'))
    emit('update:open', false)
  } catch (e) {
    message.error((e as BizError).message)
  } finally {
    saving.value = false
  }
}
</script>

<template>
  <a-modal
    :open="open"
    :title="$t('org.aliasesTitle')"
    :width="640"
    :confirm-loading="saving"
    :ok-button-props="{ disabled: !canEdit }"
    data-test="org-alias-modal"
    @ok="save"
    @cancel="emit('update:open', false)"
  >
    <a-spin :spinning="loading">
      <p class="text-3 small">{{ $t('org.aliasHint') }}</p>
      <div v-for="(row, i) in rows" :key="i" class="alias-row">
        <a-input v-model:value="row.alias" :placeholder="$t('org.aliasPh')" :maxlength="20" :disabled="!canEdit" data-test="org-alias-from" />
        <span class="text-3">→</span>
        <a-input v-model:value="row.name" :placeholder="$t('org.aliasTarget')" :disabled="!canEdit" data-test="org-alias-to" />
        <a-button v-if="canEdit" type="text" danger @click="rows.splice(i, 1)"><DeleteOutlined /></a-button>
      </div>
      <a-button v-if="canEdit" type="dashed" block data-test="org-alias-add" @click="add"><PlusOutlined /> {{ $t('org.aliasAdd') }}</a-button>
      <template v-if="builtin.length">
        <h4 class="sub">{{ $t('org.aliasBuiltin') }}</h4>
        <p class="text-2 small">{{ builtin.map((a) => `${a.alias} → ${a.name}`).join('；') }}</p>
      </template>
      <template v-if="auto.length">
        <h4 class="sub">{{ $t('org.aliasAuto') }}</h4>
        <p class="text-2 small auto">{{ autoText }}</p>
      </template>
    </a-spin>
  </a-modal>
</template>

<style scoped lang="less">
.alias-row {
  display: flex;
  align-items: center;
  gap: var(--space-2);
  margin-bottom: var(--space-2);
}
.sub {
  margin: var(--space-3) 0 4px;
}
.auto {
  max-height: 160px;
  overflow: auto;
}
</style>
