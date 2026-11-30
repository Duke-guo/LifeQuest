import { join } from 'path'
import type { DataPaths } from './dataStore'

export const CURRENT_SCHEMA_VERSION = 1

// Task.queue / Task.attachments 为 v1 可选扩展，缺省即未加入清单/无附件。
// queue.date 可为 null：小事先进入总清单，用户再选择执行日；不触发批量迁移。
// 不为这两个字段触发写盘迁移，旧文件保持原样；契约见 docs/日常队列与任务附件.md。

// 只抽取现有行为；此处不新增 schema 校验或默认字段合并。
const migrations: Record<number, (data: Record<string, unknown>) => Record<string, unknown>> = {}

export function schemaVersionOf(data: unknown): number {
  return (data as { schemaVersion?: number } | null)?.schemaVersion ?? 0
}

export function migrateData<T>(data: T): T {
  const version = schemaVersionOf(data)
  if (version >= CURRENT_SCHEMA_VERSION) return data
  let migrated: Record<string, unknown> = { ...(data as Record<string, unknown>) }
  for (let v = version; v < CURRENT_SCHEMA_VERSION; v++) {
    const migrate = migrations[v]
    if (migrate) migrated = migrate(migrated)
  }
  return { ...migrated, schemaVersion: CURRENT_SCHEMA_VERSION } as T
}

export function defaultDocuments(paths: DataPaths): Array<[string, unknown]> {
  return [
    [
      join(paths.config, 'settings.json'),
      {
        schemaVersion: CURRENT_SCHEMA_VERSION,
        dataRoot: paths.root,
        theme: 'light',
        animations: { enabled: true },
        gamification: { enabled: true, level: 'light' },
        ai: { enabled: false, baseUrl: 'https://api.deepseek.com', apiKey: '', model: 'deepseek-chat' }
      }
    ],
    [join(paths.config, 'seasons.json'), { schemaVersion: CURRENT_SCHEMA_VERSION, seasons: [] }],
    [join(paths.config, 'achievements.json'), { schemaVersion: CURRENT_SCHEMA_VERSION, achievements: [] }],
    [join(paths.config, 'tags.json'), { schemaVersion: CURRENT_SCHEMA_VERSION, tags: [] }],
    [join(paths.config, 'links.json'), { schemaVersion: CURRENT_SCHEMA_VERSION, links: [] }],
    [join(paths.config, 'daynotes.json'), { schemaVersion: CURRENT_SCHEMA_VERSION, days: [] }],
    [join(paths.config, 'history.json'), { schemaVersion: CURRENT_SCHEMA_VERSION, entries: [] }],
    [
      join(paths.config, 'semester.json'),
      {
        schemaVersion: CURRENT_SCHEMA_VERSION,
        name: '2026 秋季学期',
        start: '2026-09-07',
        teachingEnd: '2026-12-27',
        examStart: '2026-12-28',
        examEnd: '2027-01-10',
        holidays: [
          { id: 'h-1', name: '中秋节', start: '2026-09-25', end: '2026-09-25', noClass: true },
          { id: 'h-2', name: '国庆节', start: '2026-10-01', end: '2026-10-07', noClass: true },
          { id: 'h-3', name: '元旦', start: '2027-01-01', end: '2027-01-01', noClass: true }
        ]
      }
    ],
    [join(paths.tasks, 'tasks.json'), { schemaVersion: CURRENT_SCHEMA_VERSION, tasks: [] }],
    [join(paths.plans, 'plans.json'), { schemaVersion: CURRENT_SCHEMA_VERSION, plans: [] }]
  ]
}
