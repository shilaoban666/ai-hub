<template>
  <article class="manage-card">
    <header class="manage-card__head">
      <span class="manage-card__icon" aria-hidden="true">
        <img v-if="cover" :src="cover" alt="" />
        <el-icon v-else><component :is="icon" /></el-icon>
      </span>
      <div class="manage-card__identity">
        <h3><router-link :to="to" :title="title">{{ title }}</router-link></h3>
        <p v-if="meta">{{ meta }}</p>
      </div>
      <el-dropdown trigger="click" placement="bottom-end" class="manage-card__menu" @command="$emit('command', $event)">
        <button type="button" class="manage-card__more" :aria-label="`${title}，更多操作`"><el-icon><MoreFilled /></el-icon></button>
        <template #dropdown>
          <el-dropdown-menu>
            <el-dropdown-item command="visibility" :icon="isPublic ? Hide : View">{{ isPublic ? '设为私有' : '设为公开' }}</el-dropdown-item>
            <el-dropdown-item command="cover" :icon="Picture">{{ cover ? '更换封面' : '添加封面' }}</el-dropdown-item>
            <el-dropdown-item v-if="cover" command="remove-cover" :icon="Close">移除封面</el-dropdown-item>
            <el-dropdown-item v-if="deletable" command="delete" :icon="Delete" divided class="manage-card__danger">删除</el-dropdown-item>
          </el-dropdown-menu>
        </template>
      </el-dropdown>
    </header>
    <p class="manage-card__desc">{{ description || '无' }}</p>
    <footer class="manage-card__foot">
      <span class="manage-card__tags"><slot name="tags" /></span>
      <span class="manage-card__visibility"><el-icon><View v-if="isPublic" /><Lock v-else /></el-icon>{{ isPublic ? '公开' : '私有' }}</span>
    </footer>
  </article>
</template>

<script setup>
// Card for lists the user manages. The whole card is one real link, so it can be
// opened in a new tab; everything else sits in a labelled menu.
import { Close, Delete, Hide, Lock, MoreFilled, Picture, View } from '@element-plus/icons-vue'

defineProps({
  to: { type: [String, Object], required: true },
  title: { type: String, required: true },
  icon: { type: [Object, Function], required: true },
  cover: { type: String, default: '' },
  meta: { type: String, default: '' },
  description: { type: String, default: '' },
  isPublic: Boolean,
  deletable: { type: Boolean, default: true },
})
defineEmits(['command'])
</script>

<style scoped>
.manage-card { position: relative; display: flex; flex-direction: column; min-width: 0; padding: 18px 18px 14px; border: 1px solid #e1e6ed; border-radius: 14px; background: #fff; box-sizing: border-box; transition: border-color .2s, box-shadow .2s; }
.manage-card:hover { border-color: #bbd3ef; box-shadow: 0 8px 22px rgba(31, 41, 55, .08); }
.manage-card:has(a:focus-visible) { border-color: #409eff; box-shadow: 0 0 0 2px rgba(64, 158, 255, .2); }
.manage-card__head { display: flex; align-items: center; gap: 12px; }
.manage-card__icon { display: grid; place-items: center; flex-shrink: 0; width: 42px; height: 42px; overflow: hidden; border-radius: 11px; color: #409eff; background: #eef5fe; font-size: 21px; }
.manage-card__icon img { width: 100%; height: 100%; object-fit: cover; }
.manage-card__identity { flex: 1; min-width: 0; }
.manage-card__identity h3 { margin: 0; font-size: 15px; font-weight: 600; line-height: 22px; }
.manage-card__identity h3 a { display: block; overflow: hidden; color: #202329; text-decoration: none; text-overflow: ellipsis; white-space: nowrap; outline: none; }
.manage-card__identity h3 a::after { content: ''; position: absolute; inset: 0; border-radius: inherit; }
.manage-card__identity p { margin: 0; overflow: hidden; color: #858b94; font-size: 12px; line-height: 18px; text-overflow: ellipsis; white-space: nowrap; }
.manage-card__menu { z-index: 1; flex-shrink: 0; align-self: flex-start; margin: -4px -6px 0 0; }
.manage-card__more { display: grid; place-items: center; width: 32px; height: 32px; padding: 0; border: 0; border-radius: 8px; color: #7b8088; background: transparent; cursor: pointer; font-size: 16px; }
.manage-card__more:hover { color: #202329; background: #f1f2f4; }
.manage-card__more:focus-visible { outline: 2px solid #409eff; outline-offset: -2px; }
.manage-card__desc { display: -webkit-box; min-height: 42px; margin: 14px 0 16px; overflow: hidden; color: #555b64; font-size: 13px; line-height: 21px; -webkit-box-orient: vertical; -webkit-line-clamp: 2; line-clamp: 2; overflow-wrap: anywhere; }
.manage-card__foot { display: flex; align-items: center; justify-content: space-between; gap: 12px; min-height: 24px; margin-top: auto; }
.manage-card__tags { display: flex; flex-wrap: wrap; gap: 6px; min-width: 0; max-height: 24px; overflow: hidden; }
.manage-card__visibility { display: inline-flex; align-items: center; flex-shrink: 0; gap: 4px; color: #858b94; font-size: 12px; }
.manage-card__danger { color: #c33f3f; }
@media (prefers-reduced-motion: reduce) { .manage-card { transition: none; } }
</style>
