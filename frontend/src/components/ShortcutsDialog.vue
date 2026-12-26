<template>
  <el-dialog v-model="visible" title="键盘快捷键" width="min(400px, calc(100vw - 32px))" append-to-body>
    <ul class="shortcut-list">
      <li v-for="(item, name) in SHORTCUTS" :key="name">
        <span>{{ item.label }}</span><ShortcutKeys :name="name" />
      </li>
      <li v-for="item in composerKeys" :key="item.label">
        <span>{{ item.label }}</span><span class="shortcut-text">{{ item.keys }}</span>
      </li>
    </ul>
    <p class="shortcut-note">搜索和新建对话在工作台里可用。</p>
  </el-dialog>
</template>

<script setup>
import ShortcutKeys from './ShortcutKeys.vue'
import { SHORTCUTS } from '@/utils/shortcuts'

const visible = defineModel({ type: Boolean, default: false })
const composerKeys = [
  { label: '发送消息', keys: 'Enter' },
  { label: '输入时换行', keys: 'Shift + Enter' },
  { label: '添加文件、调用技能', keys: '输入 @ 或 /' },
]
</script>

<style scoped>
.shortcut-list { margin: 0; padding: 0; list-style: none; }
.shortcut-list li { display: flex; align-items: center; justify-content: space-between; gap: 16px; min-height: 40px; border-bottom: 1px solid #f0f1f3; color: #33373d; font-size: 14px; }
.shortcut-list li:last-child { border-bottom: 0; }
.shortcut-text { color: #7b8088; font-size: 12px; }
.shortcut-note { margin: 12px 0 0; color: #81868e; font-size: 12px; }
</style>
