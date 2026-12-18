import { http } from '@/utils/request'
import type {
  AnalysisQuery,
  DeptOverview,
  DeptStatRow,
  HeatmapData,
  HotWord,
  PageResult,
  RankItem,
  SeriesTrend,
  TopicShare,
  TopQuestion,
  TopUser,
  UserOverview,
  UserProfile,
  UserStatRow,
  UserTableQuery,
} from '@/types/models'

export const analysisApi = {
  deptOverview: (q: AnalysisQuery) => http.get<DeptOverview>('/analysis/dept/overview', q),
  deptTrend: (q: AnalysisQuery) => http.get<SeriesTrend>('/analysis/dept/trend', q),
  deptRanking: (q: AnalysisQuery) => http.get<RankItem[]>('/analysis/dept/ranking', q),
  deptHeatmap: (q: AnalysisQuery) => http.get<HeatmapData>('/analysis/dept/heatmap', q),
  topQuestions: (q: AnalysisQuery) => http.get<TopQuestion[]>('/analysis/dept/top-questions', q),
  hotWords: (q: AnalysisQuery) => http.get<HotWord[]>('/analysis/dept/hot-words', q),
  unanswered: (q: AnalysisQuery) => http.get<TopQuestion[]>('/analysis/dept/unanswered', q),
  deptTable: (q: AnalysisQuery) => http.get<DeptStatRow[]>('/analysis/dept/table', q),

  userOverview: (q: AnalysisQuery) => http.get<UserOverview>('/analysis/user/overview', q),
  userTrend: (q: AnalysisQuery) => http.get<SeriesTrend>('/analysis/user/trend', q),
  userHeatmap: (q: AnalysisQuery) => http.get<HeatmapData>('/analysis/user/heatmap', q),
  userDistribution: (q: AnalysisQuery) => http.get<{ buckets: string[]; counts: number[] }>('/analysis/user/distribution', q),
  userTopics: (q: AnalysisQuery) => http.get<TopicShare[]>('/analysis/user/topics', q),
  userTop: (q: AnalysisQuery & { limit?: number }) => http.get<TopUser[]>('/analysis/user/top', q),
  userTable: (q: UserTableQuery) => http.get<PageResult<UserStatRow>>('/analysis/user/table', q),
  /** 导出员工明细（最多 5000 行）：时间范围与部门放在查询参数，其余筛选放在请求体 */
  userExport: ({ start, end, deptIds, ...body }: UserTableQuery) =>
    http.post<{ rows: UserStatRow[]; total: number }>(`/analysis/user/export?${exportQuery({ start, end, deptIds })}`, body),
  userProfile: (id: string, q?: Partial<AnalysisQuery>) => http.get<UserProfile>(`/analysis/user/profile/${id}`, q),
}

function exportQuery(q: AnalysisQuery) {
  const p = new URLSearchParams({ start: q.start, end: q.end })
  if (q.deptIds?.length) p.set('deptIds', q.deptIds.join(','))
  return p.toString()
}
