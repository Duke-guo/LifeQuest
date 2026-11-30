import { expect, test } from 'vitest'
import { task } from '../../../test/fixtures'
import { allQueueTasks, queueForDate, childProgress } from './dailyQueue'

const date = '2026-11-22'
test('总清单包含未安排、当天和未来小事及已完成，旧任务不自动混入', () => {
  const tasks = [
    task({ id: 'backlog', queue: { date: null, time: null } }),
    task({ id: 'today', queue: { date, time: '09:00' } }),
    task({ id: 'future', queue: { date: '2026-11-23', time: null } }),
    task({ id: 'done', status: 'done', queue: { date: null, time: null } }),
    task({ id: 'archived', status: 'archived', queue: { date: null, time: null } }),
    task({ id: 'old' }), task({ id: 'removed', queue: null }),
    task({ id: 'course', kind: 'schedule', queue: { date: null, time: null } }),
    task({ id: 'repeat', repeat: 'daily', queue: { date: null, time: null } })
  ]
  expect(allQueueTasks(tasks).pending.map(t => t.id)).toEqual(['backlog', 'today', 'future'])
  expect(allQueueTasks(tasks).completed.map(t => t.id)).toEqual(['done'])
  expect(queueForDate(tasks, date).pending.map(t => t.id)).toEqual(['today'])
  expect(queueForDate(tasks, date).overdue).toEqual([])
})
test('从总清单挑选当天、取消安排和完成均共享原任务，不复制或删除', () => {
  const t = task({ queue: { date: null, time: null } })
  const tasks = [t]
  expect(queueForDate(tasks, date).pending).toHaveLength(0)
  t.queue = { date, time: '14:00' }
  expect(allQueueTasks(tasks).pending[0]).toBe(queueForDate(tasks, date).pending[0])
  t.queue = { date: null, time: null }
  expect(allQueueTasks(tasks).pending).toEqual([t])
  expect(queueForDate(tasks, date).pending).toHaveLength(0)
  t.status = 'done'
  expect(allQueueTasks(tasks).completed).toEqual([t])
  expect(tasks).toHaveLength(1)
})
test('队列按计划时间排序，截止时间不影响执行顺序，未定时间排最后', () => {
  const afternoon = task({ id: 'afternoon', dueTime: '08:00', queue: { date, time: '15:00' } })
  const morning = task({ id: 'morning', dueTime: '23:59', queue: { date, time: '09:00' } })
  const anytime = task({ id: 'anytime', queue: { date, time: null } })
  const result = queueForDate([afternoon, anytime, morning], date)
  expect(result.pending.map(t => t.id)).toEqual(['morning', 'afternoon', 'anytime'])
})
test('相同时间按创建顺序，不修改输入数组', () => {
  const tasks = [task({ id: 'new', createdAt: '2026-11-22T08:00:00Z', queue: { date, time: '09:00' } }), task({ id: 'old', queue: { date, time: '09:00' } })]
  expect(queueForDate(tasks, date).pending.map(t => t.id)).toEqual(['old', 'new'])
  expect(tasks[0].id).toBe('new')
})
test('旧任务、课程和重复任务不自动混入队列，其他日期与归档任务不进入当天', () => {
  const tasks = [task(), task({ kind: 'schedule', queue: { date, time: null } }), task({ repeat: 'daily', queue: { date, time: null } }), task({ queue: { date: '2026-11-23', time: null } }), task({ status: 'archived', queue: { date, time: null } })]
  expect(queueForDate(tasks, date)).toEqual({ pending: [], completed: [], overdue: [] })
})
test('完成进入已完成，撤销回到原计划位置，之前未完成保留原日期', () => {
  const current = task({ queue: { date, time: '10:00' } })
  const previous = task({ id: 'previous', queue: { date: '2026-11-21', time: '16:00' } })
  current.status = 'done'
  expect(queueForDate([current, previous], date).completed).toEqual([current])
  expect(queueForDate([current, previous], date).overdue).toEqual([previous])
  current.status = 'todo'
  expect(queueForDate([current, previous], date).pending).toEqual([current])
  expect(previous.queue?.date).toBe('2026-11-21')
})
test('大任务按直接子任务计进度，排除归档步骤，全部完成也不修改父任务', () => {
  const parent = task({ id: 'paper' })
  const tasks = [parent, task({ id: 'a', parentId: 'paper', status: 'done' }), task({ id: 'b', parentId: 'paper' }), task({ id: 'archived', parentId: 'paper', status: 'archived' }), task({ id: 'grandchild', parentId: 'a', status: 'done' })]
  expect(childProgress(tasks, 'paper')).toEqual({ done: 1, total: 2, percent: 50 })
  tasks[2].status = 'done'
  expect(childProgress(tasks, 'paper')?.percent).toBe(100)
  expect(parent.status).toBe('todo')
  expect(childProgress(tasks, 'missing')).toBeNull()
})
