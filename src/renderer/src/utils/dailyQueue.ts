import type { Task } from '../../../shared/types'
import { isRepeating } from './schedule'

/** 总清单包含未安排及已安排的小事；不把旧课程或大任务自动加入。 */
export function allQueueTasks(tasks: Task[]): { pending: Task[]; completed: Task[] } {
  const eligible = tasks.filter(t => t.queue && t.kind === 'task' && t.status !== 'archived' && !isRepeating(t))
    .sort((a, b) => a.createdAt.localeCompare(b.createdAt))
  return { pending: eligible.filter(t => t.status !== 'done'), completed: eligible.filter(t => t.status === 'done') }
}

/** 单次行动队列，未定时间排最后；总清单里未挑选执行日的小事不出现在这里。 */
export function queueForDate(tasks: Task[], date: string): { pending: Task[]; completed: Task[]; overdue: Task[] } {
  const eligible = tasks.filter(t => t.queue?.date && t.kind === 'task' && t.status !== 'archived' && !isRepeating(t))
  const sorted = eligible.filter(t => t.queue!.date === date).sort((a, b) =>
    (a.queue!.time || '99:99').localeCompare(b.queue!.time || '99:99') || a.createdAt.localeCompare(b.createdAt))
  return {
    pending: sorted.filter(t => t.status !== 'done'),
    completed: sorted.filter(t => t.status === 'done'),
    overdue: eligible.filter(t => t.queue!.date! < date && t.status !== 'done')
      .sort((a, b) => a.queue!.date!.localeCompare(b.queue!.date!) || (a.queue!.time || '99:99').localeCompare(b.queue!.time || '99:99'))
  }
}

/** 只统计直接子任务，不让归档步骤影响分母，不自动完成父任务。 */
export function childProgress(tasks: Task[], parentId: string): { done: number; total: number; percent: number } | null {
  const children = tasks.filter(t => t.parentId === parentId && t.status !== 'archived')
  if (!children.length) return null
  const done = children.filter(t => t.status === 'done').length
  return { done, total: children.length, percent: Math.round(done / children.length * 100) }
}
