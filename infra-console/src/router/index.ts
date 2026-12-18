import { createRouter, createWebHashHistory, createWebHistory } from 'vue-router'
import { routes } from './routes'
import { setupGuards } from './guards'
import { ROUTER_HISTORY } from '@/utils/env'

export const router = createRouter({
  history: ROUTER_HISTORY === 'hash' ? createWebHashHistory(import.meta.env.BASE_URL) : createWebHistory(import.meta.env.BASE_URL),
  routes,
  scrollBehavior: () => ({ top: 0 }),
})

setupGuards(router)
