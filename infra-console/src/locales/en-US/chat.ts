export default {
  chat: {
    desc: 'Search full bot conversations by date, employee, department and keyword.',
    auditTip: 'Chat records contain employee information. Your viewing activity is logged for audit.',
    empty: 'No matching chat records',
    watermark: 'Internal only',
    filter: {
      date: 'Date', dept: 'Department', user: 'Employee', keyword: 'Keyword', keywordPh: 'Matches questions and answers; separate words with spaces',
      hit: 'Knowledge hit', hitYes: 'Hit', hitNo: 'Miss', rating: 'Rating', source: 'Source',
    },
    col: { user: 'Employee', dept: 'Department', question: 'First question', messages: 'Messages', hits: 'Hits', rating: 'Rating', source: 'Source', startedAt: 'Started' },
    rating: { up: 'Helpful', down: 'Not helpful', none: 'No rating' },
    source: { single: 'Direct', group: 'Group' },
    detail: {
      title: 'Conversation', sessionId: 'Session ID', duration: 'Duration', tokens: 'Total tokens', latency: 'Took', score: 'Score',
      references: 'Sources ({n})', openFile: 'Open in Drive', openFolder: 'Folder', miss: 'Miss', addPending: 'Add to gaps', pendingAdded: 'Added to the knowledge gap list',
    },
    stats: {
      sessions: 'Sessions', questions: 'Questions', kbQuestions: 'KB questions', hitRate: 'KB hit rate',
      hitRateHint: 'Answers that searched the knowledge base and cited a source; chit-chat excluded', hits: '{h} / {n} hit',
      satisfaction: 'Satisfaction', votes: '{up} up · {down} down', tokens: 'Tokens', noKb: 'No company-knowledge question in this session',
    },
    export: {
      started: 'Export started', startedDesc: 'You’ll be notified here when it’s ready', done: 'Export ready: {n} rows', clickDownload: 'Click to download the CSV', failed: 'Export failed',
    },
  },
  retrieval: {
    open: 'Retrieval', title: 'Retrieval process', question: 'Question', mode: 'Pipeline', defaultMode: 'Default', result: 'Result', hit: 'Grounded', miss: 'Not grounded',
    perception: 'Understanding', queries: 'Queries', round: 'Round {n}', recalled: '{n} recalled', candidates: 'Candidates (by fused score)',
    doc: 'Document', score: 'Fused', vector: 'Semantic', bm25: 'Keyword', status: 'Outcome', cited: 'Cited', citations: 'Final citations',
    noCitation: 'This answer cited nothing from the knowledge base', noSnapshot: 'This answer predates this feature; no retrieval snapshot was saved', noKb: 'No knowledge base search for this answer (small talk or direct answer)',
  },
}
