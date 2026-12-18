/** 记忆系统管理：三层存储总览、冷层文件、归档趋势（与后端 /robot/memory/tiers、/archive/* 同结构） */

export type ArchiveKind = 'memory' | 'chat'
export interface KindSize {
  objects: number
  bytes: number
}
export interface ColdSummary {
  backend: string
  configured: boolean
  available: boolean
  location: string
  lastError: string
  objects: number
  bytes: number
  byKind: Record<ArchiveKind, KindSize>
  /** 冷层列举到上限：数字是下限 */
  truncated: boolean
}

export interface MemoryTiers {
  days: number
  /** 热层：Redis 会话 / 记忆缓存 */
  hot: { backend: string; available?: boolean; configured?: boolean; address?: string; usedMemory?: string; maxMemory?: string; lastError?: string; hitRatio: number }
  /** 温层：PostgreSQL 里生效的记忆与对话 */
  warm: {
    total: number
    users: number
    optOut: number
    used: number
    superseded: number
    chats: number
    chatsArchived: number
    byKind: Record<string, number>
    bySource: Record<string, number>
  }
  cold: ColdSummary
  /** 近 days 天的层间流动 */
  flows: { written: number; archived: number; restored: number; purged: number; chatsArchived: number; recalled: number; recallP95Ms: number }
}

export interface ArchiveFile {
  key: string
  size: number
  modified: string
  kind: ArchiveKind | 'other'
  userId: string
}
export interface ArchiveFiles {
  list: ArchiveFile[]
  total: number
  truncated: boolean
}

export interface ArchiveStats extends Omit<ColdSummary, 'configured' | 'available' | 'location' | 'lastError'> {
  byDay: Array<{ date: string; archived: number; restored: number; purged: number; chats: number }>
}
