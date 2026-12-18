import { http } from '@/utils/request'
import type { AlertPage, AlertQuery, AlertTrendPoint, HealthComponent, OpsAlert, OpsPerformance } from '@/types/ops'

export const opsApi = {
  health: () => http.get<HealthComponent[]>('/ops/health'),
  alerts: (q: AlertQuery) => http.get<AlertPage>('/ops/alerts', q),
  trend: (days = 7) => http.get<AlertTrendPoint[]>('/ops/alerts/trend', { days }),
  ack: (id: number) => http.post<OpsAlert>(`/ops/alerts/${id}/ack`),
  performance: () => http.get<OpsPerformance>('/ops/performance'),
}
