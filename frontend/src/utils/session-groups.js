import { parseBackendDateTime } from './date-time.js'

const sessionDate = session => parseBackendDateTime(session?.last_message_at || session?.created_at)

// Conversations are found by "when did I have it", so lists are grouped by day.
export const groupSessionsByDay = (sessions, now = new Date()) => {
  const startOf = daysAgo => new Date(now.getFullYear(), now.getMonth(), now.getDate() - daysAgo)
  const groups = [
    { key: 'today', label: '今天', since: startOf(0), items: [] },
    { key: 'yesterday', label: '昨天', since: startOf(1), items: [] },
    { key: 'week', label: '最近 7 天', since: startOf(7), items: [] },
    { key: 'month', label: '最近 30 天', since: startOf(30), items: [] },
    { key: 'earlier', label: '更早', since: null, items: [] },
  ]
  sessions.forEach(session => {
    const date = sessionDate(session)
    const group = groups.find(item => !item.since || (date && date >= item.since))
    group.items.push(session)
  })
  return groups.filter(group => group.items.length).map(({ key, label, items }) => ({ key, label, items }))
}
