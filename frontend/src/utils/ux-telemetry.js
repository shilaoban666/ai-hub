import api from '@/api/request'

/**
 * Best-effort UX telemetry helper (T23).
 * Records setup step completions, first-chat latency, and page errors without ever breaking UX.
 */
export function trackUxEvent(payload) {
  const token = localStorage.getItem('access_token')
  if (!token) return
  api.post('/telemetry/ux', payload, { skipAuthRefresh: true }).catch(() => {})
}
