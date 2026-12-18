export default {
  ops: {
    health: {
      database: 'Database', redis: 'Redis cache', cold: 'Cold storage', dingtalk: 'DingTalk stream', llm: 'Primary model', embedding: 'Embedding', vector: 'Vector store', kbsync: 'KB sync',
      status: { ok: 'OK', warn: 'Degraded', down: 'Down', off: 'Off' },
    },
    topo: {
      title: 'System topology', tip: 'Heart = component health; red tag = firing alerts; click ⋮ for details', alerts: '{n} alerts', noAlerts: 'no alerts', admin: 'Admin console', adminDesc: 'Browser access',
      service: 'Bot service', serviceDesc: 'FastAPI · Q&A / memory / admin API', connections: '{n} connections',
    },
    alerts: {
      level: 'Level', title: 'Alert', source: 'Source', count: 'Count', firstAt: 'First seen', lastAt: 'Last seen / resolved',
      levels: { critical: 'Critical', warning: 'Warning', info: 'Info' },
      status: { firing: 'Firing', acked: 'Acknowledged', resolved: 'Resolved' },
      sources: { system: 'System check', memory: 'Memory check', quota: 'Quota' },
      healthy: 'Healthy components', components: 'Component health', trend: 'Alerts in the last 7 days',
      ack: 'Acknowledge', acked: 'Acknowledged; no more repeat notifications', ackedBy: 'Acknowledged by {who}',
      autoRefresh: 'Refreshes every 15 s · the system checks every 5 min and resolves alerts automatically',
    },
    perf: {
      replicaTip: 'In-process statistics of the replica that served this request; each replica keeps its own and they reset on restart.',
      trend: 'Last 24 hours (per minute)', requests: 'Requests', errors: 'Errors', stagesTitle: 'Stage latency', stage: 'Stage', samples: 'Samples',
      process: 'Process', host: 'Host', uptime: 'Uptime', uptimeValue: '{d}d {h}h {m}m', leader: 'Runs scheduled jobs', yes: 'Yes', no: 'No', dbPool: 'DB pool',
      stages: {
        total: 'Total', first_token: 'First token', llm: 'Model call', memory_recall: 'Memory recall', precheck: 'Pre-check', queue: 'Queue',
        retrieve_vector: 'Vector search', retrieve_bm25: 'Keyword search', retrieve_rerank: 'Rerank', card_create: 'Create card', card_push: 'Push card',
        directory: 'Directory lookup', retrieve_multi: 'Multi-query retrieval', agentic_total: 'Agentic total',
      },
    },
  },
}
