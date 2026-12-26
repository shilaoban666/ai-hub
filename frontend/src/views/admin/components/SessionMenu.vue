<template>
  <el-dropdown trigger="click" :placement="placement" @command="$emit($event)" @visible-change="$emit('open-change', $event)">
    <slot>
      <button type="button" class="session-menu-trigger" aria-label="更多操作" @click.stop>
        <el-icon><MoreFilled /></el-icon>
      </button>
    </slot>
    <template #dropdown>
      <el-dropdown-menu>
        <el-dropdown-item command="rename" :icon="EditPen">重命名</el-dropdown-item>
        <el-dropdown-item command="delete" :icon="Delete" class="session-menu-danger">删除</el-dropdown-item>
      </el-dropdown-menu>
    </template>
  </el-dropdown>
</template>

<script setup>
import { Delete, EditPen, MoreFilled } from '@element-plus/icons-vue'

defineProps({ placement: { type: String, default: 'bottom-end' } })
defineEmits(['rename', 'delete', 'open-change'])
</script>

<style scoped>
.session-menu-trigger { display: grid; place-items: center; width: 24px; height: 24px; padding: 0; border: 0; border-radius: 6px; color: #6b7079; background: transparent; cursor: pointer; font-size: 15px; }
.session-menu-trigger:hover { color: #202329; background: #00000012; }
.session-menu-trigger:focus-visible { outline: 2px solid #858585; outline-offset: -2px; }
.session-menu-danger { color: #c33f3f; }
.session-menu-danger:not(.is-disabled):focus { color: #c33f3f; background: #fdf1f1; }
</style>
