import { expect, test } from 'vitest'
import { task } from '../../../test/fixtures'
import { eventsFromTasks, allOccurrences, nextOccurrence, everyNDays, isDoneOn, eventHours, deadlineTimeOf, findConflicts, summarizeWeek } from './schedule'

const dates = (t = task(), start = '2026-11-10', end = '2026-11-30') => eventsFromTasks([t], start, end).map(e => e.date)
test('F-013 单次任务只在请求范围内返回', () => {
  expect(dates()).toEqual(['2026-11-10'])
  expect(dates(task(), '2026-11-11')).toEqual([])
})
test('F-025 归档任务不进入日历', () => expect(dates(task({ status: 'archived' }))).toEqual([]))
test('F-020 每日重复包含截止当天', () => {
  expect(dates(task({ repeat: 'daily', repeatUntil: '2026-11-12' }))).toEqual(['2026-11-10', '2026-11-11', '2026-11-12'])
})
test.each([
  ['weekly', ['2026-11-10', '2026-11-17', '2026-11-24']],
  ['biweekly', ['2026-11-10', '2026-11-24']],
  ['every-n', ['2026-11-10', '2026-11-20', '2026-11-30']]
] as const)('F-021 %s 重复保留日期锚点', (repeat, expected) => {
  expect(dates(task({ repeat, repeatEvery: 10 }))).toEqual(expected)
})
test('F-015 工作日跳过后续周末', () => {
  expect(dates(task({ due: '2026-11-06', repeat: 'weekdays' }), '2026-11-06', '2026-11-09')).toEqual(['2026-11-06', '2026-11-09'])
})
test('F-016 停课日跳过课程但保留作业', () => {
  const skip = new Set(['2026-11-10'])
  expect(eventsFromTasks([task({ kind: 'schedule' })], '2026-11-10', '2026-11-10', skip)).toHaveLength(0)
  expect(eventsFromTasks([task()], '2026-11-10', '2026-11-10', skip)).toHaveLength(1)
})
test('F-016 主重复可跳过某次并恢复查询', () => {
  const t = task({ repeat: 'daily', repeatUntil: '2026-11-11', skipOccurrences: ['2026-11-10'] })
  expect(allOccurrences(t)).toEqual(['2026-11-11'])
  expect(allOccurrences(t, { includeSkipped: true })).toEqual(['2026-11-10', '2026-11-11'])
})
test('F-018 仅逐次日期也能进入日历', () => {
  expect(dates(task({ due: null, occurrences: [{ date: '2026-11-12', startTime: '09:00' }] }))).toEqual(['2026-11-12'])
})
test('F-025 按次完成不影响下一天', () => {
  const t = task({ repeat: 'daily', doneDates: ['2026-11-10'] })
  expect(isDoneOn(t, '2026-11-10')).toBe(true)
  expect(isDoneOn(t, '2026-11-11')).toBe(false)
})
test('F-025 进行中的重复任务按次完成优先，其余日期保持进行中', () => {
  const t = task({ status: 'doing', repeat: 'daily', doneDates: ['2026-11-10'] })
  const events = eventsFromTasks([t], '2026-11-10', '2026-11-11')
  expect(events.map(e => e.meta?.status)).toEqual(['done', 'doing'])
})
test.each(['todo', 'done'] as const)('F-025 单次任务保留 %s 状态', (status) => {
  expect(eventsFromTasks([task({ status })])[0].meta?.status).toBe(status)
})
test('F-022 每 N 天非法值回退并限制上限', () => {
  expect(everyNDays({ repeatEvery: NaN })).toBe(2)
  expect(everyNDays({ repeatEvery: -1 })).toBe(2)
  expect(everyNDays({ repeatEvery: 999 })).toBe(180)
})
test('F-020 最近重复日跳过已取消日期', () => {
  expect(nextOccurrence(task({ repeat: 'daily', skipOccurrences: ['2026-11-11'] }), '2026-11-11')).toBe('2026-11-12')
})
test('F-027 24:00 为当天结束；无时段截止不占时长', () => {
  const [e] = eventsFromTasks([task({ kind: 'schedule', startTime: '23:00', endTime: '24:00' })])
  expect(eventHours(e)).toBe(1)
  const [d] = eventsFromTasks([task()])
  expect(eventHours(d)).toBe(0)
  expect(deadlineTimeOf(d)).toBe('24:00')
})
test('F-023 相邻时段不冲突，交叠时段冲突', () => {
  const a = task({ kind: 'schedule', startTime: '09:00', endTime: '10:00' })
  expect(findConflicts([a], task({ ...a, id: 'b', startTime: '10:00', endTime: '11:00' }))).toEqual([])
  expect(findConflicts([a], task({ ...a, id: 'b', startTime: '09:30' }))).toHaveLength(1)
})
test('F-027 跨年周摘要覆盖连续七天', () => {
  const summary = summarizeWeek([], new Date(2026, 11, 28))
  expect([summary.start, summary.end, summary.hours]).toEqual(['2026-12-28', '2027-01-03', 0])
})
