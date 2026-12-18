<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue'
import { message } from 'ant-design-vue'
import { PlusOutlined, DeleteOutlined } from '@ant-design/icons-vue'
import { useI18n } from 'vue-i18n'
import { safetyApi } from '@/api/system'
import type { SafetyConfig, SafetyPreview, SafetyRule, SafetyStats } from '@/types/models'
import FooterToolbar from '@/components/FooterToolbar.vue'
import { useDirtyGuard } from '@/composables/useDirtyGuard'
import { usePermission } from '@/composables/usePermission'

defineOptions({ name: 'DialogSafety' })
const { t } = useI18n()
const { has } = usePermission()
const canEdit = computed(() => has('dialog:edit'))

const conf = ref<SafetyConfig | null>(null)
const snapshot = ref('')
const saving = ref(false)
const stats = ref<SafetyStats | null>(null)
const { dirty } = useDirtyGuard(conf, snapshot)

const ACTIONS = ['restore', 'mask', 'refuse'] as const
const SCOPES = ['both', 'input', 'output'] as const

onMounted(async () => {
  const c = await safetyApi.get()
  conf.value = c
  snapshot.value = JSON.stringify(c)
  stats.value = await safetyApi.stats().catch(() => null)
})

function addRule() {
  conf.value?.rules.push({
    id: `r${Date.now().toString(36)}`, name: '', type: 'keyword', pattern: '', action: 'restore', scope: 'both', enabled: true,
  })
}
function removeRule(rule: SafetyRule) {
  if (conf.value) conf.value.rules = conf.value.rules.filter((r) => r !== rule)
}

async function save() {
  if (!conf.value) return
  saving.value = true
  try {
    const res = await safetyApi.save(conf.value)
    conf.value = { ...conf.value, ...res }
    snapshot.value = JSON.stringify(conf.value)
    message.success(t('common.saved'))
  } finally {
    saving.value = false
  }
}
function reset() {
  conf.value = JSON.parse(snapshot.value)
}

// 测试框：用页面上（未保存）的规则实时预览
const sample = ref('张三的手机 13812345678，邮箱 zhangsan@example.com，帮我查下他的报销进度')
const preview = ref<SafetyPreview | null>(null)
let timer: ReturnType<typeof setTimeout> | undefined
watch(
  [sample, () => JSON.stringify(conf.value)],
  () => {
    clearTimeout(timer)
    timer = setTimeout(async () => {
      if (!conf.value || !sample.value.trim()) return (preview.value = null)
      preview.value = await safetyApi.preview(sample.value, conf.value).catch(() => null)
    }, 300)
  },
  { immediate: true },
)
const hitText = computed(() =>
  Object.entries(preview.value?.hits ?? {})
    .map(([k, v]) => `${k} × ${v}`)
    .join('、'),
)
</script>

<template>
  <div class="safety-page" data-test="robot-safety">
    <a-skeleton v-if="!conf" active :paragraph="{ rows: 10 }" class="card" />
    <div v-else class="layout">
      <a-form layout="vertical" class="form" :disabled="!canEdit">
        <section class="card">
          <div class="head">
            <div>
              <h3 class="card-title">{{ $t('robot.safety.title') }}</h3>
              <p class="text-3 desc">{{ $t('robot.safety.desc') }}</p>
            </div>
            <label class="flex"><a-switch v-model:checked="conf.enabled" data-test="safety-enabled" /> {{ $t('robot.safety.enabled') }}</label>
          </div>
          <a-alert type="info" show-icon :message="$t('robot.safety.actionHint')" class="hint" />
          <h4 class="sub">{{ $t('robot.safety.builtins') }}</h4>
          <div class="builtins">
            <div v-for="(b, key) in conf.builtins" :key="key" class="builtin" :data-test="`builtin-${key}`">
              <a-switch v-model:checked="b.enabled" size="small" />
              <span class="b-name">{{ conf.builtinNames?.[key] ?? key }}</span>
              <a-select v-model:value="b.action" size="small" class="b-sel" :disabled="!b.enabled">
                <a-select-option v-for="a in ACTIONS.filter((x) => x !== 'refuse')" :key="a" :value="a">{{ $t(`robot.safety.actions.${a}`) }}</a-select-option>
              </a-select>
            </div>
          </div>
        </section>

        <section class="card">
          <div class="head">
            <h3 class="card-title">{{ $t('robot.safety.rules') }}</h3>
            <a-button v-if="canEdit" size="small" data-test="safety-add" @click="addRule"><PlusOutlined /> {{ $t('robot.safety.addRule') }}</a-button>
          </div>
          <a-table :data-source="conf.rules" row-key="id" :pagination="false" size="small" data-test="safety-rules">
            <a-table-column key="enabled" :title="$t('robot.safety.enabledCol')" :width="60">
              <template #default="{ record }"><a-switch v-model:checked="record.enabled" size="small" /></template>
            </a-table-column>
            <a-table-column key="name" :title="$t('robot.safety.name')" :width="130">
              <template #default="{ record }"><a-input v-model:value="record.name" :maxlength="12" size="small" data-test="rule-name" /></template>
            </a-table-column>
            <a-table-column key="type" :title="$t('robot.safety.type')" :width="96">
              <template #default="{ record }">
                <a-select v-model:value="record.type" size="small" style="width: 84px">
                  <a-select-option value="keyword">{{ $t('robot.safety.types.keyword') }}</a-select-option>
                  <a-select-option value="regex">{{ $t('robot.safety.types.regex') }}</a-select-option>
                </a-select>
              </template>
            </a-table-column>
            <a-table-column key="pattern" :title="$t('robot.safety.pattern')">
              <template #default="{ record }">
                <a-input v-model:value="record.pattern" size="small" :placeholder="$t('robot.safety.patternPh')" :class="{ mono: record.type === 'regex' }" data-test="rule-pattern" />
              </template>
            </a-table-column>
            <a-table-column key="action" :title="$t('robot.safety.action')" :width="120">
              <template #default="{ record }">
                <a-select v-model:value="record.action" size="small" style="width: 108px">
                  <a-select-option v-for="a in ACTIONS" :key="a" :value="a">{{ $t(`robot.safety.actions.${a}`) }}</a-select-option>
                </a-select>
              </template>
            </a-table-column>
            <a-table-column key="scope" :title="$t('robot.safety.scope')" :width="120">
              <template #default="{ record }">
                <a-select v-model:value="record.scope" size="small" style="width: 108px">
                  <a-select-option v-for="s in SCOPES" :key="s" :value="s">{{ $t(`robot.safety.scopes.${s}`) }}</a-select-option>
                </a-select>
              </template>
            </a-table-column>
            <a-table-column v-if="canEdit" key="op" :width="48">
              <template #default="{ record }"><a-button type="text" danger size="small" @click="removeRule(record)"><DeleteOutlined /></a-button></template>
            </a-table-column>
          </a-table>
          <a-form-item :label="$t('robot.safety.refuseText')" class="mt">
            <a-input v-model:value="conf.refuseText" :maxlength="200" />
          </a-form-item>
          <label class="flex"><a-switch v-model:checked="conf.storeMasked" size="small" /> {{ $t('robot.safety.storeMasked') }}</label>
          <p v-if="conf.sensitiveWords?.length" class="text-3 words">
            {{ $t('robot.safety.words') }}：{{ conf.sensitiveWords.join('、') }}
          </p>
        </section>
      </a-form>

      <aside class="side">
        <section class="card" data-test="safety-test">
          <h3 class="card-title">{{ $t('robot.safety.test') }}</h3>
          <a-textarea v-model:value="sample" :auto-size="{ minRows: 3, maxRows: 6 }" :placeholder="$t('robot.safety.testPh')" data-test="safety-sample" />
          <template v-if="preview">
            <a-alert v-if="preview.refused" type="warning" show-icon class="mt" :message="$t('robot.safety.refused', { rule: preview.refused })" />
            <div class="pv"><span class="text-3">{{ $t('robot.safety.toModel') }}</span><div class="pv-box mono" data-test="safety-to-model">{{ preview.toModel }}</div></div>
            <div class="pv"><span class="text-3">{{ $t('robot.safety.toUser') }}</span><div class="pv-box">{{ preview.toUser }}</div></div>
            <div v-if="conf.storeMasked" class="pv"><span class="text-3">{{ $t('robot.safety.stored') }}</span><div class="pv-box">{{ preview.stored }}</div></div>
            <p v-if="hitText" class="text-3 small">{{ $t('robot.safety.hits') }}：{{ hitText }}</p>
          </template>
        </section>
        <section class="card">
          <h3 class="card-title">{{ $t('robot.safety.stats') }}</h3>
          <a-empty v-if="!stats?.byRule.length" :description="$t('robot.safety.noHits')" />
          <ul v-else class="stat-list">
            <li v-for="s in stats.byRule" :key="s.rule"><span>{{ s.rule }}</span><strong>{{ s.count }}</strong></li>
          </ul>
        </section>
      </aside>
    </div>
    <FooterToolbar :visible="dirty && canEdit" :saving="saving" @save="save" @reset="reset" />
  </div>
</template>

<style scoped lang="less">
.safety-page {
  padding-bottom: 72px;
}
.layout {
  display: grid;
  grid-template-columns: minmax(0, 1fr) 360px;
  gap: var(--space-4);
  align-items: start;
}
@media (max-width: 1200px) {
  .layout {
    grid-template-columns: 1fr;
  }
}
.form .card + .card,
.side .card + .card {
  margin-top: var(--space-4);
}
.head {
  display: flex;
  justify-content: space-between;
  align-items: flex-start;
  gap: var(--space-4);
}
.desc {
  margin: 4px 0 0;
}
.hint {
  margin: var(--space-3) 0;
}
.sub {
  font-size: 13px;
  margin: var(--space-3) 0 var(--space-2);
}
.builtins {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(260px, 1fr));
  gap: var(--space-2);
}
.builtin {
  display: flex;
  align-items: center;
  gap: var(--space-2);
  padding: 6px 10px;
  border: 1px solid var(--color-border);
  border-radius: var(--radius-sm);
}
.b-name {
  flex: 1;
}
.b-sel {
  width: 120px;
}
.mt {
  margin-top: var(--space-3);
}
.words {
  margin-top: var(--space-3);
}
.pv {
  margin-top: var(--space-3);
}
.pv-box {
  margin-top: 4px;
  padding: 8px 10px;
  border-radius: var(--radius-sm);
  background: var(--color-bg-sunken);
  white-space: pre-wrap;
  word-break: break-all;
  font-size: 13px;
}
.small {
  font-size: 12px;
  margin-top: var(--space-2);
}
.stat-list {
  list-style: none;
  padding: 0;
  margin: 0;
  li {
    display: flex;
    justify-content: space-between;
    padding: 6px 0;
    border-bottom: 1px dashed var(--color-border);
  }
}
</style>
