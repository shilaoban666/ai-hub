<script setup lang="ts">
import { computed, reactive, ref, watch } from 'vue'
import type { FormInstance } from 'ant-design-vue'
import type { Rule } from 'ant-design-vue/es/form'
import { message } from 'ant-design-vue'
import { useI18n } from 'vue-i18n'
import type { ApiKey, ParamKey, Provider } from '@/types/models'
import { robotApi } from '@/api/robot'

const props = defineProps<{ open: boolean; provider: Provider | null; keys: ApiKey[] }>()
const emit = defineEmits<{ 'update:open': [v: boolean]; saved: [] }>()
const { t } = useI18n()

const PRESETS: Record<Provider['type'], { name: string; baseUrl: string }> = {
  dashscope: { name: '通义千问（阿里云百炼）', baseUrl: 'https://dashscope.aliyuncs.com/compatible-mode/v1' },
  deepseek: { name: 'DeepSeek', baseUrl: 'https://api.deepseek.com/v1' },
  zhipu: { name: '智谱 AI', baseUrl: 'https://open.bigmodel.cn/api/paas/v4' },
  moonshot: { name: 'Kimi（月之暗面）', baseUrl: 'https://api.moonshot.cn/v1' },
  doubao: { name: '豆包（火山方舟）', baseUrl: 'https://ark.cn-beijing.volces.com/api/v3' },
  openai_compatible: { name: '', baseUrl: 'https://' },
}
const PARAMS: ParamKey[] = ['temperature', 'topP', 'maxTokens', 'presencePenalty', 'frequencyPenalty']

const formRef = ref<FormInstance>()
const saving = ref(false)
const form = reactive({
  name: '',
  type: 'openai_compatible' as Provider['type'],
  baseUrl: '',
  apiKeyId: null as string | null,
  enabled: true,
  supportedParams: ['temperature', 'topP', 'maxTokens'] as ParamKey[],
  models: [] as string[],
})
const isEdit = computed(() => !!props.provider)

watch(
  () => props.open,
  (o) => {
    if (!o) return
    const p = props.provider
    Object.assign(form, {
      name: p?.name ?? '',
      type: p?.type ?? 'openai_compatible',
      baseUrl: p?.baseUrl ?? 'https://',
      apiKeyId: p?.apiKeyId ?? null,
      enabled: p?.enabled ?? true,
      supportedParams: [...(p?.supportedParams ?? ['temperature', 'topP', 'maxTokens'])],
      models: [],
    })
    formRef.value?.clearValidate()
  },
)
function onType(value: unknown) {
  const preset = PRESETS[value as Provider['type']]
  if (!isEdit.value) {
    form.name = preset.name
    form.baseUrl = preset.baseUrl
  }
}
const keyOptions = computed(() => props.keys.map((k) => ({ label: `${k.name}（${k.masked}）`, value: k.id })))
const rules = computed<Record<string, Rule[]>>(() => ({
  name: [{ required: true, message: t('common.required') }],
  baseUrl: [
    { required: true, message: t('common.required') },
    { pattern: /^https?:\/\/[^\s]+$/, message: t('robot.provider.urlInvalid') },
  ],
  models: isEdit.value ? [] : [{ required: form.type === 'openai_compatible', type: 'array', min: 1, message: t('robot.provider.modelsRequired') }],
}))

async function save() {
  try {
    await formRef.value?.validate()
  } catch {
    return
  }
  saving.value = true
  try {
    if (isEdit.value) await robotApi.updateProvider(props.provider!.id, { ...form })
    else await robotApi.createProvider({ ...form })
    message.success(t('common.saved'))
    emit('update:open', false)
    emit('saved')
  } finally {
    saving.value = false
  }
}
</script>

<template>
  <a-drawer
    :open="open"
    :title="isEdit ? $t('robot.provider.edit') : $t('robot.provider.add')"
    :width="520"
    destroy-on-close
   
    @close="emit('update:open', false)"
  >
    <div data-test="provider-drawer" class="drawer-body">
    <a-form ref="formRef" :model="form" :rules="rules" layout="vertical">
      <a-form-item :label="$t('robot.provider.type')" name="type">
        <a-select v-model:value="form.type" :disabled="isEdit" data-test="provider-type" @change="onType">
          <a-select-option v-for="(_, k) in PRESETS" :key="k" :value="k">{{ $t(`robot.provider.types.${k}`) }}</a-select-option>
        </a-select>
      </a-form-item>
      <a-form-item :label="$t('robot.provider.name')" name="name">
        <a-input v-model:value="form.name" :maxlength="40" data-test="provider-name" />
      </a-form-item>
      <a-form-item label="Base URL" name="baseUrl">
        <a-input v-model:value="form.baseUrl" class="mono" data-test="provider-url" />
      </a-form-item>
      <a-form-item :label="$t('robot.provider.apiKey')" name="apiKeyId" :extra="$t('robot.provider.apiKeyExtra')">
        <a-select :value="form.apiKeyId ?? undefined" @update:value="(v: any) => (form.apiKeyId = v ?? null)" :options="keyOptions" allow-clear :placeholder="$t('robot.provider.apiKeyPh')" />
      </a-form-item>
      <a-form-item v-if="!isEdit" :label="$t('robot.provider.models')" name="models" :extra="$t('robot.provider.modelsExtra')">
        <a-select v-model:value="form.models" mode="tags" :placeholder="$t('robot.provider.modelsPh')" data-test="provider-models" />
      </a-form-item>
      <a-form-item :label="$t('robot.provider.supportedParams')">
        <a-checkbox-group v-model:value="form.supportedParams">
          <a-checkbox v-for="p in PARAMS" :key="p" :value="p">{{ $t(`robot.model.params.${p}`) }}</a-checkbox>
        </a-checkbox-group>
      </a-form-item>
      <a-form-item :label="$t('common.enable')">
        <a-switch v-model:checked="form.enabled" />
      </a-form-item>
    </a-form>
    </div>
    <template #footer>
      <div class="flex" style="justify-content: flex-end">
        <a-button @click="emit('update:open', false)">{{ $t('common.cancel') }}</a-button>
        <a-button type="primary" :loading="saving" data-test="provider-save" @click="save">{{ $t('common.save') }}</a-button>
      </div>
    </template>
  </a-drawer>
</template>
