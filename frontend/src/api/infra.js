import api from './request'

export const infraApi = {
  overview(params) {
    return api.get('/infra/overview', { params })
  },
  models(params) {
    return api.get('/infra/models', { params })
  },
  updatePolicy(modelId, policy) {
    return api.put(`/infra/models/${modelId}/policy`, policy)
  },
  traces(params) {
    return api.get('/infra/traces', { params })
  },
  run(runId) {
    return api.get(`/infra/runs/${encodeURIComponent(runId)}`)
  },
  health() {
    return api.get('/infra/health')
  },
  guardrails() {
    return api.get('/infra/guardrails')
  },
  preflight() {
    return api.get('/infra/preflight')
  },
  setupStatus() {
    return api.get('/infra/setup-status')
  },
  uxMetrics(params) {
    return api.get('/infra/ux-metrics', { params })
  },
  seedDemo(params) {
    return api.post('/infra/demo/seed', null, { params })
  },
  clearDemo() {
    return api.post('/infra/demo/clear')
  },
}
