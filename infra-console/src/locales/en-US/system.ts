export default {
  system: {
    title: 'System', desc: 'Data mode, admin access and audit logs (super admin only).',
    tabs: { settings: 'Settings', access: 'Access' },
    settings: {
      dataMode: 'Data mode', modes: { demo: 'Demo', live: 'Live' },
      modeDesc: {
        demo: 'Business pages use demo data (departments and names from a DingTalk directory snapshot, simulated chats). For presentations and training; you stay signed in and can switch back anytime.',
        live: 'All data comes from the backend.',
      },
      fixedDemo: 'Routing and Alerts & performance use demo data in both modes.',
      switched: 'Switched to {mode} data', pinned: 'Saved, but this build is demo-only or has a fixed data mode, so the page will not switch',
    },
    access: {
      admins: 'Admins', roleGroups: 'DingTalk role groups', logs: 'Audit log', sync: 'Sync contacts', synced: 'Synced: {d} depts, {u} users, {l} marked as left', role: 'Admin role', source: 'Source',
      sources: { manual: 'Manual', auto: 'Auto' }, grant: 'Grant', revoke: 'Revoke', restoreAuto: 'Back to auto', dingtalkAdmin: 'DingTalk admin',
      grantTip: 'Admins come from DingTalk: DingTalk admins become super admins, department managers become dept leaders; you can also grant by person or role group. Leavers lose access immediately.', unbound: 'Legacy accounts (not bound to DingTalk, re-grant by person)', noGrant: 'No access', autoRule: 'DingTalk admin → super admin; dept manager → dept leader', self: 'You cannot change your own access',
      logCols: { time: 'Time', account: 'Operator', action: 'Action', target: 'Target' },
    },
  },
}
