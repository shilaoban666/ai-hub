<script setup lang="ts">
import { ref } from 'vue'
import { EyeOutlined, EyeInvisibleOutlined, CopyOutlined } from '@ant-design/icons-vue'
import { message } from 'ant-design-vue'
import { useI18n } from 'vue-i18n'

const props = defineProps<{
  masked: string
  /** 返回明文；返回 null 表示用户取消或校验失败 */
  reveal: () => Promise<string | null>
  disabled?: boolean
}>()
const { t } = useI18n()
const plain = ref<string | null>(null)
const loading = ref(false)
let hideTimer: ReturnType<typeof setTimeout> | undefined

async function toggle() {
  if (plain.value) {
    plain.value = null
    return
  }
  loading.value = true
  try {
    plain.value = await props.reveal()
    // 明文 60 秒后自动隐藏
    clearTimeout(hideTimer)
    hideTimer = setTimeout(() => (plain.value = null), 60_000)
  } finally {
    loading.value = false
  }
}
async function copy() {
  if (!plain.value) return
  try {
    await navigator.clipboard.writeText(plain.value)
    message.success(t('common.copied'))
  } catch {
    message.error(t('common.copyFailed'))
  }
}
</script>

<template>
  <span class="secret" data-test="secret-text">
    <span class="mono">{{ plain ?? masked }}</span>
    <a-button v-if="!disabled" size="small" type="text" :loading="loading" :title="plain ? $t('common.hide') : $t('common.show')" data-test="reveal" @click="toggle">
      <EyeInvisibleOutlined v-if="plain" /><EyeOutlined v-else />
    </a-button>
    <a-button v-if="plain" size="small" type="text" :title="$t('common.copy')" @click="copy"><CopyOutlined /></a-button>
  </span>
</template>

<style scoped>
.secret {
  display: inline-flex;
  align-items: center;
  gap: 2px;
  max-width: 100%;
}
.secret .mono {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
</style>
