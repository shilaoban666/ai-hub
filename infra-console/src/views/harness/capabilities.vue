<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { message } from 'ant-design-vue'
import { ToolOutlined, ThunderboltOutlined, ApiOutlined } from '@ant-design/icons-vue'
import { useI18n } from 'vue-i18n'
import { capabilityApi } from '@/api/system'
import type { Capabilities, Capability, OfficeKind, OfficeScope } from '@/types/models'
import { usePermission } from '@/composables/usePermission'

defineOptions({ name: 'HarnessCapabilities' })
const { t } = useI18n()
const { has } = usePermission()
const canEdit = computed(() => has('harness:edit'))
const caps = ref<Capabilities | null>(null)
const busy = ref('')

onMounted(async () => {
  caps.value = await capabilityApi.list()
  blockText.value = (caps.value.web?.blockDomains ?? []).join('\n')
})

const groups = computed(() =>
  caps.value
    ? [
        { key: 'tools', icon: ToolOutlined, items: caps.value.tools, editable: true },
        { key: 'skills', icon: ThunderboltOutlined, items: caps.value.skills, editable: true },
        { key: 'mcp', icon: ApiOutlined, items: caps.value.mcp, editable: false },
      ]
    : [],
)

const OFFICE_KINDS: OfficeKind[] = ['phone', 'attendance', 'calendar', 'rooms']
const scopeOptions = computed(() => (['all', 'self', 'off'] as OfficeScope[]).map((v) => ({ value: v, label: t(`robot.cap.scope.${v}`) })))
async function setScope(kind: OfficeKind, scope: OfficeScope) {
  busy.value = `office.${kind}`
  try {
    caps.value = await capabilityApi.save({ office: { [kind]: scope } })
    message.success(t('common.saved'))
  } finally {
    busy.value = ''
  }
}

// 联网（docs/28 T4）
const blockText = ref('')
const webBusy = ref(false)
async function saveWeb(patch: { monthlyLimit?: number; searchOnMiss?: boolean; blockDomains?: string[] }) {
  webBusy.value = true
  try {
    caps.value = await capabilityApi.save({ web: patch })
    blockText.value = (caps.value.web?.blockDomains ?? []).join('\n')
    message.success(t('common.saved'))
  } finally {
    webBusy.value = false
  }
}
function saveBlock() {
  saveWeb({ blockDomains: blockText.value.split(/[\s,，]+/).map((d) => d.trim()).filter(Boolean) })
}

async function toggle(item: Capability, enabled: boolean) {
  busy.value = item.name
  try {
    caps.value = await capabilityApi.save(item.kind === 'tool' ? { tools: { [item.name]: enabled } } : { skills: { [item.name]: enabled } })
    message.success(t(enabled ? 'common.enabledOk' : 'common.disabledOk'))
  } finally {
    busy.value = ''
  }
}
</script>

<template>
  <div class="cap-page" data-test="robot-capabilities">
    <a-skeleton v-if="!caps" active :paragraph="{ rows: 6 }" class="card" />
    <template v-else>
      <p class="text-3 desc">{{ $t('robot.cap.desc') }}</p>
      <section v-for="g in groups" :key="g.key" class="card group">
        <h3 class="card-title"><component :is="g.icon" /> {{ $t(`robot.cap.${g.key}`) }}</h3>
        <a-empty v-if="!g.items.length" :description="$t('robot.cap.none')" />
        <div v-else class="items">
          <div v-for="item in g.items" :key="item.name" class="item" :data-test="`cap-${item.name}`">
            <div class="main">
              <div class="title">
                <strong>{{ item.title }}</strong>
                <span class="mono text-3">{{ item.name }}</span>
              </div>
              <p class="text-3">{{ item.description }}</p>
            </div>
            <div class="meta">
              <a-tooltip :title="$t('robot.cap.calls')"><a-tag>{{ item.calls }}</a-tag></a-tooltip>
              <a-switch
                :checked="item.enabled"
                :loading="busy === item.name"
                :disabled="!canEdit || !g.editable"
                size="small"
                @change="(v: any) => toggle(item, !!v)"
              />
            </div>
          </div>
        </div>
      </section>
      <section v-if="caps.web" class="card group" data-test="cap-web">
        <h3 class="card-title">{{ $t('robot.cap.web') }}</h3>
        <p class="text-3 desc">{{ $t('robot.cap.webDesc') }}</p>
        <a-alert v-if="!caps.web.keyConfigured" type="info" show-icon :message="$t('robot.cap.webNoKey')" class="web-alert" />
        <div class="office">
          <div class="office-row">
            <span>{{ $t('robot.cap.webLimit') }} <span class="text-3 small">{{ $t('robot.cap.webUsed', { n: caps.web.used }) }}</span></span>
            <a-input-number
              :value="caps.web.monthlyLimit"
              :min="0"
              :max="1000000"
              :step="500"
              :disabled="!canEdit || webBusy"
              size="small"
              data-test="web-limit"
              @change="(v: any) => typeof v === 'number' && saveWeb({ monthlyLimit: v })"
            />
          </div>
          <div class="office-row">
            <span>{{ $t('robot.cap.webOnMiss') }}</span>
            <a-switch
              :checked="caps.web.searchOnMiss"
              :disabled="!canEdit"
              :loading="webBusy"
              size="small"
              data-test="web-on-miss"
              @change="(v: any) => saveWeb({ searchOnMiss: !!v })"
            />
          </div>
        </div>
        <div class="web-block">
          <div class="text-2 small">{{ $t('robot.cap.webBlock') }}</div>
          <a-textarea v-model:value="blockText" :auto-size="{ minRows: 2, maxRows: 6 }" :disabled="!canEdit" :placeholder="$t('robot.cap.webBlockPh')" data-test="web-block" />
          <a-button v-if="canEdit" size="small" :loading="webBusy" class="web-save" @click="saveBlock">{{ $t('common.save') }}</a-button>
        </div>
      </section>
      <section v-if="caps.office" class="card group" data-test="cap-office">
        <h3 class="card-title">{{ $t('robot.cap.office') }}</h3>
        <p class="text-3 desc">{{ $t('robot.cap.officeDesc') }}</p>
        <div class="office">
          <div v-for="k in OFFICE_KINDS" :key="k" class="office-row">
            <span>{{ $t(`robot.cap.kind.${k}`) }}</span>
            <a-select
              :value="caps.office[k]"
              :options="scopeOptions"
              :disabled="!canEdit"
              :loading="busy === `office.${k}`"
              size="small"
              style="width: 160px"
              :data-test="`office-${k}`"
              @change="(v: any) => setScope(k, v)"
            />
          </div>
        </div>
      </section>
    </template>
  </div>
</template>

<style scoped lang="less">
.desc {
  margin: 0 0 var(--space-3);
}
.group + .group {
  margin-top: var(--space-4);
}
.items {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(360px, 1fr));
  gap: var(--space-3);
}
.item {
  display: flex;
  gap: var(--space-3);
  justify-content: space-between;
  padding: var(--space-3);
  border: 1px solid var(--color-border);
  border-radius: var(--radius-md);
  p {
    margin: 4px 0 0;
    font-size: 12px;
  }
}
.title {
  display: flex;
  gap: var(--space-2);
  align-items: baseline;
  flex-wrap: wrap;
}
.web-alert {
  margin-bottom: var(--space-3);
}
.web-block {
  margin-top: var(--space-3);
}
.web-save {
  margin-top: var(--space-2);
}
.office {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(260px, 1fr));
  gap: var(--space-3);
}
.office-row {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: var(--space-2);
}
.meta {
  display: flex;
  align-items: center;
  gap: var(--space-2);
  flex-shrink: 0;
}
</style>
