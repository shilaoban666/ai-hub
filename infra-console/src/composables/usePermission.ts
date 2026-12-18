import { useUserStore } from '@/stores/user'

export function usePermission() {
  const user = useUserStore()
  return { has: (p?: string | string[]) => user.has(p) }
}
