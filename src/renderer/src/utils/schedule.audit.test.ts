import { expect, test } from 'vitest'
import { task } from '../../../test/fixtures'
import { eventsFromTasks, allOccurrences, nextOccurrence, findConflicts, eventHours } from './schedule'

// These tests intentionally describe the current defects; see AUDIT.md.
test('F-013 [未修复证据] 无效日期归一化到三月', () => {
  const events = eventsFromTasks([task({ due: '2026-02-30', repeat: 'daily' })], '2026-02-01', '2026-03-02')
  expect(events.map(e => e.date)).toEqual(['2026-03-02'])
})
test('F-014 [未修复证据] 月末锚点经二月漂移', () => {
  const events = eventsFromTasks([task({ due: '2026-01-31', repeat: 'monthly' })], '2026-01-01', '2026-03-31')
  expect(events.map(e => e.date)).toEqual(['2026-01-31', '2026-02-28', '2026-03-28'])
})
test('F-015 [未修复证据] 工作日重复首日为周六', () => {
  expect(eventsFromTasks([task({ due: '2026-11-07', repeat: 'weekdays' })], '2026-11-07', '2026-11-09').map(e => e.date)).toEqual(['2026-11-07', '2026-11-09'])
})
test('F-016 [未修复证据] 逐次日期在进度和日历中跳过规则不一致', () => {
  const t = task({ due: null, occurrences: [{ date: '2026-11-10' }], skipOccurrences: ['2026-11-10'] })
  expect(allOccurrences(t)).toEqual(['2026-11-10'])
  expect(eventsFromTasks([t], '2026-11-10', '2026-11-10')).toEqual([])
})
test('F-017 [未修复证据] includeSkipped 仍过滤链跳过日期', () => {
  const t = task({ due: null, chains: [{ due: '2026-11-10', repeat: 'weekly', repeatUntil: '2026-11-24', skipOccurrences: ['2026-11-17'] }] })
  expect(allOccurrences(t, { includeSkipped: true })).toEqual(['2026-11-10', '2026-11-24'])
})
test('F-018 [未修复证据] nextOccurrence 忽略只有链的任务', () => {
  const t = task({ due: null, chains: [{ due: '2026-11-10', repeat: 'weekly' }] })
  expect(eventsFromTasks([t], '2026-11-10', '2026-11-10')).toHaveLength(1)
  expect(nextOccurrence(t, '2026-11-10')).toBeNull()
})
test('F-019 [未修复证据] 显式日期遮住更早的重复日期', () => {
  expect(nextOccurrence(task({ repeat: 'daily', occurrences: [{ date: '2026-11-20' }] }), '2026-11-11')).toBe('2026-11-20')
})
test('F-020 [未修复证据] 首日越过 repeatUntil 仍能定位', () => {
  const t = task({ due: '2026-11-20', repeat: 'daily', repeatUntil: '2026-11-10' })
  expect(eventsFromTasks([t], '2026-11-01', '2026-11-30')).toEqual([])
  expect(nextOccurrence(t, '2026-11-01')).toBe('2026-11-20')
})
test('F-021 [未修复证据] 长期重复输出查询区间之前的日期', () => {
  const events = eventsFromTasks([task({ due: '2000-01-01', repeat: 'daily' })], '2026-11-10', '2026-11-10')
  expect(events).toHaveLength(800)
  expect(events[0].date < '2026-11-10').toBe(true)
})
test('F-022 [未修复证据] 长区间仅返回 800 次', () => {
  const events = eventsFromTasks([task({ due: '2024-01-01', repeat: 'daily' })], '2024-01-01', '2026-12-31')
  expect(events).toHaveLength(800)
  expect(events.at(-1)!.date < '2026-12-31').toBe(true)
})
test('F-023 [未修复证据] 重复课程本周冲突未发现', () => {
  const repeating = task({ due: '2026-11-03', kind: 'schedule', repeat: 'weekly', startTime: '09:00', endTime: '10:00' })
  const candidate = task({ id: 'other', kind: 'schedule', startTime: '09:30', endTime: '10:30' })
  expect(eventsFromTasks([repeating], candidate.due!, candidate.due!)).toHaveLength(1)
  expect(findConflicts([repeating], candidate)).toEqual([])
})
test('F-024 [未修复证据] 链的地点覆盖未生效', () => {
  const t = task({ due: null, kind: 'schedule', location: '教室 A', chains: [{ due: '2026-11-10', repeat: 'weekly', location: '教室 B', startTime: '14:00' }] })
  const [e] = eventsFromTasks([t], '2026-11-10', '2026-11-10')
  expect(e.time).toBe('14:00')
  expect(e.meta?.location).toBe('教室 A')
})
test('F-025 [未修复证据] doing 在事件中变为 todo', () => {
  expect(eventsFromTasks([task({ status: 'doing' })])[0].meta?.status).toBe('todo')
})
test('F-027 [未修复证据] 十分钟被算成半小时', () => {
  const [e] = eventsFromTasks([task({ kind: 'schedule', startTime: '09:00', endTime: '09:10' })])
  expect(eventHours(e)).toBe(0.5)
})
