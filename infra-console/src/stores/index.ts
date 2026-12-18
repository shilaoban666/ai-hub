import { createPinia } from 'pinia'
import { createPersistedState } from 'pinia-plugin-persistedstate'
import { safeLocalStorage } from '@/utils/storage'

export const pinia = createPinia()
pinia.use(createPersistedState({ storage: safeLocalStorage as Storage }))
