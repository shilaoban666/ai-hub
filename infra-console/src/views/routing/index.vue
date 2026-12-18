<script setup lang="ts">
import { message } from 'ant-design-vue'
import { useI18n } from 'vue-i18n'
import { UndoOutlined } from '@ant-design/icons-vue'
import MenuPage from '@/components/MenuPage.vue'
import DemoTag from '@/components/DemoTag.vue'
import { routingApi } from '@/api/routing'

defineOptions({ name: 'RoutingIndex' })
const { t } = useI18n()

/** 路由管理是纯演示模块：修改存在本浏览器，这里一键清掉并刷新页面（各子页重新拉数据） */
async function reset() {
  await routingApi.reset()
  message.success(t('routing.demo.resetDone'))
  setTimeout(() => location.reload(), 300)
}
</script>

<template>
  <MenuPage menu="routing">
    <template #extra>
      <DemoTag tip-key="routing.demo.tip" />
      <a-popconfirm :title="$t('routing.demo.resetConfirm')" @confirm="reset">
        <a-button size="small" type="link" data-test="routing-reset"><UndoOutlined /> {{ $t('routing.demo.reset') }}</a-button>
      </a-popconfirm>
    </template>
  </MenuPage>
</template>
