export default {
  analysis: {
    desc: 'Bot usage and knowledge gaps by department and by employee.',
    tabs: { dept: 'Departments', user: 'Employee overview', userDetail: 'Employee details' },
    weekday: { 1: 'Mon', 2: 'Tue', 3: 'Wed', 4: 'Thu', 5: 'Fri', 6: 'Sat', 7: 'Sun' },
    col: {
      dept: 'Department', members: 'Members', active: 'Active', sessions: 'Sessions', hitRate: 'Hit rate', satisfaction: 'Satisfaction', tokens: 'Tokens',
      user: 'Employee', lastActive: 'Last active', firstSeen: 'First used', title: 'Title', jobNo: 'Employee No.', email: 'Email', questions: 'Questions',
    },
    dept: {
      activeDepts: 'Active departments', sessions: 'Sessions', qpu: 'Questions per user', hitRate: 'Knowledge hit rate', satisfaction: 'Satisfaction',
      hitRateHint: 'Share of sessions that cited at least one chunk', satisfactionHint: 'Helpful / (Helpful + Not helpful)',
      trend: 'Sessions by department', max5: 'Compare up to 5 departments', ranking: 'Usage by department', rankHint: 'Click a bar to focus the table on it; click again to clear',
      clearFocus: 'Clear focus', heatmap: 'Department × topic', topQuestions: 'Top 10 questions', hotWords: 'Hot words', unanswered: 'Unanswered questions',
      detail: 'Department details', drill: 'Employees',
    },
    user: {
      activeUsers: 'Active employees', penetration: 'Adoption', penetrationHint: 'Active employees / employees in scope', spu: 'Sessions per user', newUsers: 'New users',
      trend: 'Active employees', heatmap: 'Usage by weekday × hour', distribution: 'Questions per employee', bucket: '{b}×', people: 'People',
      detail: 'Employee details', searchPh: 'Name / No. / department', profile: 'Employee profile', viewRecords: 'View chat records',
      domains: 'Topics of interest', portrait: 'Profile', frequent: 'Frequent questions', recent: 'Recent sessions',
      questions: 'Questions', questionsUnit: 'Questions', qpu: 'Questions per user', kbRatio: 'Knowledge-base share', kbRatioHint: 'Questions that searched the knowledge base / all questions',
      topicDist: 'Question topics', topicHint: 'Tagged by cited department and keywords; the rest by the model', topUsers: 'Most active employees', topHint: 'Click to open the profile',
      titlePh: 'Title', status: { active: 'Used in range', inactive: 'Not used in range', all: 'All employees' },
      inactiveHint: '"Not used" and "All" come from the DingTalk directory; run scripts\\win\\sync_org.cmd on the backend first.',
      detailBtn: 'Details', exported: 'Exported {n} employees', exportLimit: '{total} in total; at most {n} per export, narrow the filters', exportFailed: 'Export failed, please retry',
    },
    profile: {
      deptBaseline: 'Department peers', median: 'Median', pct: 'Above {n}% of employees', notFound: 'Employee not found',
      firstSeen: 'First used', lastActive: 'Last active',
      topicRadar: 'Topic preference', topicRadarHint: 'Share of questions per topic; dashed line = department peers',
      behaviorRadar: 'Usage habits', behaviorRadarHint: 'Percentile among active employees; dashed line = median (50)',
      insufficient: 'Fewer than {n} questions ({m} so far); habits radar not shown yet',
      hours: 'Questions by hour', noSummary: 'The model writes a profile summary after 20 questions.', updatedAt: 'Profile updated',
    },
  },
}
