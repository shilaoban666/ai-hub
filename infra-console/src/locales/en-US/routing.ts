export default {
  routing: {
    demo: { tip: 'Routing is not connected to a real gateway yet; this page shows demo data. Changes (enable, replicas, weights) are kept in this browser across reloads.', reset: 'Reset demo data', resetConfirm: 'Discard the changes saved in this browser and restore the initial demo data?', resetDone: 'Demo data restored' },
    target: { local: 'Local GPU', cloud: 'Cloud' },
    kpi: { qps: 'Live QPS', tokensToday: 'Tokens today', localShare: 'Served locally', p95: 'End-to-end P95', errorRate: 'Error rate', gpuUtil: 'Avg GPU utilization' },
    dashboard: {
      autoRefresh: 'Refreshes every 10 s', screen: 'Big screen', exitScreen: 'Exit big screen',
      topology: 'Node deployment & traffic', topologyTip: 'Cluster → Deployment → Pod; Services are collapsed; click ⋮ for node and other details',
      flow: 'Token flow (QPS)', trend: 'Tokens in the last 24 hours', nodes: 'K8s GPU nodes',
    },
    nodeStatus: { healthy: 'Healthy', busy: 'Busy', degraded: 'Degraded', offline: 'Offline' },
    topo: {
      replicas: '{n} replicas', restarts: '{n} restarts', pods: '{n} pods', pending: '{n} pending', ram: 'RAM', scheduled: 'Pod scheduled on node',
      gateway: 'Model gateway', nodes: '{n} nodes', node: 'Node', nodesLabel: 'Nodes', restartsLabel: 'Restarts' },
    node: { gpuUtil: 'GPU', mem: 'VRAM', temp: 'Temp', empty: 'No models deployed' },
    kind: { finetuned: 'Fine-tuned', base: 'Open base', embedding: 'Embedding', rerank: 'Rerank' },
    deploy: { running: 'Running', stopped: 'Stopped', deploying: 'Deploying' },
    local: {
      tip: 'Models run on GPU nodes in the company K8s cluster; versions of the same model split traffic by canary weight.',
      name: 'Model', kind: 'Type', nodes: 'Nodes', replicas: 'Replicas', weight: 'Canary weight', gpuMem: 'VRAM', updatedAt: 'Updated',
      qpsChart: 'QPS and P95 of running models', memChart: 'VRAM allocation per node (GB)',
      adjust: 'Adjust', start: 'Start', stop: 'Stop', startConfirm: 'Start this model?', stopConfirm: 'Replicas drop to 0 and traffic moves to other models or the cloud. Stop it?',
      replicasTip: 'Each replica takes its own VRAM; 0 means no traffic.', weightTip: 'Traffic share among versions of the same model, for canary releases.',
    },
    role: {
      direct: 'Direct', overflow: 'Overflow', fallback: 'Fallback',
      directTip: 'Specific tasks go straight to this cloud model', overflowTip: 'Takes extra requests when local GPUs are saturated', fallbackTip: 'Takes over automatically when a local model fails',
    },
    cloud: {
      tip: 'Local GPUs serve first; cloud models catch overflow and failures by role. API keys and prices live in Agents → Model settings.',
      usageChart: 'Tokens and cost today', roleChart: 'Live traffic by routing role',
      model: 'Model', role: 'Role', tokensToday: 'Tokens today', costToday: 'Cost today', errorRate: 'Error rate',
    },
    trace: {
      at: 'Time', user: 'Employee', target: 'Target', model: 'Model', reason: 'Reason', latency: 'Latency', keyword: 'Employee / dept / model / node / trace ID',
      calls: 'Calls', byHour: 'Calls in the last 24 hours', latencyDist: 'Latency distribution', reasonDist: 'Routing reasons',
      detail: 'Trace details', id: 'Trace ID', agent: 'Agent', waterfall: 'Latency breakdown',
      noContent: 'Traces keep routing and timing only, never conversation content.', toRecords: "View this employee's chats in Chat records",
    },
    reason: { default: 'Default', gray: 'Canary', overflow: 'Local overflow', fallback: 'Local failure fallback', sensitive: 'Sensitive → local only' },
    traceStatus: { ok: 'OK', fallback: 'Fell back', error: 'Failed' },
    span: { route: 'Routing', local_failed: 'Local failed', queue: 'Queue', first_token: 'First token', stream: 'Streaming' },
  },
}
