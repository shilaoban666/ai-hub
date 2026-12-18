<template>
  <main class="not-found">
    <p class="not-found__code" aria-hidden="true">404</p>
    <h1 class="not-found__title">这个页面不存在</h1>
    <p class="not-found__desc">链接可能已经失效，或者地址输入有误。</p>
    <div class="not-found__actions">
      <el-button type="primary" @click="router.push('/workspace/chat')">回到工作台</el-button>
      <el-button @click="goBack">返回上一页</el-button>
    </div>
  </main>
</template>

<script setup>
import { useRouter } from 'vue-router'

const router = useRouter()
const goBack = () => (window.history.length > 1 ? router.back() : router.push('/workspace/chat'))
</script>

<style scoped>
.not-found { display: flex; flex-direction: column; align-items: center; justify-content: center; min-height: 100vh; padding: 24px; text-align: center; background: #fafafa; }
.not-found__code { margin: 0 0 8px; color: #c4c7cc; font-size: 56px; font-weight: 700; line-height: 1; letter-spacing: 2px; }
.not-found__title { margin: 0; color: #23262b; font-size: 20px; font-weight: 600; }
.not-found__desc { margin: 8px 0 0; color: #6b7079; font-size: 14px; }
.not-found__actions { display: flex; gap: 8px; margin-top: 20px; }
</style>
