export default {
  insight: {
    tabs: { overview: 'Overview', flow: 'Knowledge flow', kb: 'Knowledge health', engagement: 'Engagement', depts: 'Departments' },
    dataNote: 'Data up to yesterday', privacyTip: 'Aggregates only: no individual question text, small groups are hidden, excluded people are not counted.',
    rebuild: 'Recompute yesterday', rebuilt: 'Recomputed {n} questions',
    lastDays: 'Last {n} days', vsPrev: 'vs. previous', rangeText: '{start} ~ {end} · {n} employees', trend: 'Last 12 weeks',
    highlights: 'Highlights', noHighlights: 'Nothing notable', agentLive: '{name} · live',
    kpi: {
      effectiveRate: 'Resolution rate', coverage: 'Employee coverage', crossDeptRate: 'Cross-dept self-service', satisfaction: 'Satisfaction',
      savedHours: 'Hours saved (est.)', weeklyActive: 'Weekly active', kbCoverage: 'Knowledge coverage', perCapitaWeekly: 'Questions per person / week', bizQuestions: 'Business questions',
    },
    kpiHint: {
      effectiveRate: 'Effective answers ÷ business questions; effective = cited, not 👎, not re-asked within 10 minutes',
      coverage: 'Employees with a business question in 30 days ÷ active employees (excluding exemptions)',
      crossDeptRate: 'Effective answers citing another department’s knowledge ÷ business questions',
      satisfaction: '👍 ÷ (👍 + 👎)', savedHours: 'Effective answers × {minutes} min ÷ 60 (configurable)',
      weeklyActive: 'Employees with a business question in the last 7 days', kbCoverage: 'Cited answers ÷ answers that searched the knowledge base',
      perCapitaWeekly: 'Business questions in 7 days ÷ employees', bizQuestions: 'Questions not tagged as chit-chat',
    },
    settings: {
      title: 'Definitions', weights: 'Engagement index weights', sum: 'Sum {sum}', sumHint: 'Weights must add up to 1 (now {sum})',
      savedMinutes: 'Minutes saved per effective answer', savedMinutesHint: 'Hours saved = effective answers × minutes; default 8',
      minGroup: 'Minimum group size', minGroupHint: 'Cells or departments with fewer people show no numbers',
      report: 'Weekly leadership report', reportEnabled: 'Send a weekly DingTalk report (aggregates only, no names or question text)', reportUsers: 'Recipients',
      weekday: 'Day', time: 'Time',
    },
    weekdays: { 1: 'Monday', 2: 'Tuesday', 3: 'Wednesday', 4: 'Thursday', 5: 'Friday', 6: 'Saturday', 7: 'Sunday' },
    weight: {
      activeDays: 'Active days', bizQuestions: 'Business questions', bizShare: 'Business share', specificity: 'Specificity',
      breadth: 'Topic breadth', newTopics: 'New topics', roleCoverage: 'Role knowledge coverage',
    },
    flow: {
      hint: 'Rows = asking department, columns = knowledge source; the diagonal (own department) is dimmed',
      matrix: 'Cross-department knowledge matrix', sankey: 'Knowledge flow', output: 'Knowledge output index', source: 'Source', asker: 'Asker',
      hidden: 'Fewer than {n} people, hidden', cell: '{n} effective answers', dept: 'Department', cites: 'Cited by other depts', docs: 'Documents', index: 'Output index',
    },
    gap: {
      board: 'Knowledge gaps', hint: 'Similar questions without effective answers. Mark “filled” after adding documents; a retest verifies it automatically.',
      title: 'Representative question', unresolved: 'Unresolved', users: 'People', depts: 'Asked by', owner: 'Owner', lastAt: 'Last seen',
      status: { open: 'Open', filled: 'Filled', verified: 'Verified', ignored: 'Ignored' },
      assign: 'Assign', markFilled: 'Filled', ignore: 'Ignore', reopen: 'Reopen', verifiedNow: 'Retest hit — verified',
      closeP50: 'Median time to close: {h} h', closeHours: 'Closed in {h} h', empty: 'No knowledge gaps',
    },
    kb: {
      quality: 'Retrieval quality (answer found, 7 days)', qualityHint: 'Share of knowledge-base questions that found a document; click for the worst questions this week', qualityMom: 'vs last week',
      cites: 'Citations', coldRate: 'Cold documents', coldHint: 'Current documents not cited in 90 days ÷ all documents', docs: 'Documents',
      latency: 'Update latency P50', latencyHint: 'Drive modification → searchable', hours: 'h', bases: 'Citations and cold documents by base',
      failures: 'Sync failures', topDocs: 'Top 20 cited documents', doc: 'Document', kb: 'Knowledge base', askedBy: 'Asked by',
      fail: {
        no_permission: 'No permission', scanned_pdf: 'Scanned PDF', encrypted: 'Encrypted', object_missing: 'Original missing', unknown: 'Other',
        parse_failed: 'Parse failed', too_large: 'Too large', unsupported_type: 'Unsupported type', corrupted: 'Corrupted',
      },
    },
    quadrant: { core: 'Core', precise: 'Precise but rare', shallow: 'Frequent but shallow', attention: 'Needs attention' },
    engage: {
      hint: 'Percentiles within job family + tenure; small groups widen to department / company',
      scatter: 'Quadrants: activity × question quality', activity: 'Activity (percentile)', quality: 'Quality (percentile)',
      index: 'Engagement index', biz: 'Business questions', signals: 'Signals to follow up',
      signalsHint: 'Each signal comes with evidence and likely causes. Use it for coaching and improving knowledge, not for performance reviews.',
      signal: 'Signal', evidence: 'Evidence', advice: 'Suggested action', firstAt: 'First seen', new: 'New', note: 'Note',
      knowledgeGap: 'Mostly a knowledge gap', noSignals: 'No signals', onboarding: 'Onboarding curve',
      onboardingHint: '{n} people hired in the last 180 days: role knowledge coverage by tenure; band = P25 ~ P75 of peers', dayN: 'Day {n}',
    },
    signal: {
      silent: 'Silent', chitchat: 'Chit-chat only', repeat: 'Repeat questions', slow_onboarding: 'Slow onboarding', poor_experience: 'Poor experience', high_potential: 'High potential',
    },
    signalStatus: { open: 'Open', following: 'Following', resolved: 'Resolved' },
    dept: {
      hint: 'Departments with fewer than {n} people show no metrics', radar: 'Department radar', ranking: 'Ranking', members: 'People', biz: 'Business questions',
      activeRate: 'Active rate', effectiveRate: 'Resolution rate', crossOut: 'Cross-dept output', kbCoverage: 'Coverage', satisfaction: 'Satisfaction', hidden: 'Too small',
    },
  },
}
