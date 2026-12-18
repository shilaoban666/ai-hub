<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { message } from 'ant-design-vue'
import { ToolOutlined, ThunderboltOutlined, ApiOutlined } from '@ant-design/icons-vue'
import { useI18n } from 'vue-i18n'
import { capabilityApi } from '@/api/system'
import type { Capabilities, Capability } from '@/types/models'
import { usePermission } from '@/composables/usePermission'

defineOptions({ name: 'RobotCapabilities' })
const { t } = useI18n()
const { has } = usePermission()
const canEdit = computed(() => has('robot:edit'))
const caps = ref<Capabilities | null>(null)
const busy = ref('')

onMounted(async () => {
  caps.value = await capabilityApi.list()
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
.meta {
  display: flex;
  align-items: center;
  gap: var(--space-2);
  flex-shrink: 0;
}
</style>
