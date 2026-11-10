import { expect, test } from 'vitest'
import { task } from '../../../test/fixtures'
import { diffDays, daysLeft, deadlineBump, effectiveImportance, deadlineText, deadlineShort, deadlineTier, upcomingDeadlines, deadlineIntensity } from './deadline'

test.each([
  ['2026-11-10', '2026-11-10', 0], ['2026-12-31', '2027-01-01', 1],
  ['2024-02-28', '2024-03-01', 2], ['2026-03-01', '2026-02-28', -1],
  ['2026-03-07', '2026-03-09', 2], ['2026-10-31', '2026-11-02', 2]
])('F-013 日期差 %s → %s = %s', (from, to, expected) => {
  expect(diffDays(from as string, to as string)).toBe(expected)
})
test('F-026 已完成、归档和日程不增加截止压力', () => {
  for (const t of [task({ status: 'done' }), task({ status: 'archived' }), task({ kind: 'schedule' })]) {
    expect(daysLeft(t, '2026-11-10')).toBeNull()
    expect(deadlineBump(t, '2026-11-10')).toBe(0)
  }
})
test('F-026 三天边界及重要度封顶', () => {
  expect(deadlineBump(task(), '2026-11-07')).toBe(1)
  expect(deadlineBump(task(), '2026-11-06')).toBe(0)
  expect(effectiveImportance(task({ importance: 5 }), '2026-11-10')).toBe(5)
})
test('F-026 截止文案保留具体时刻', () => {
  expect(deadlineText(task({ dueTime: '23:59' }), '2026-11-10')).toBe('今天 23:59 截止')
  expect(deadlineShort(task(), '2026-11-11')).toBe('逾期 1 天')
  expect(deadlineTier(task(), '2026-11-09')).toBe('soon')
})
test('F-026 截止清单按日期和时刻排序，不修改输入', () => {
  const input = [task({ id: 'late', dueTime: '18:00' }), task({ id: 'early', dueTime: '09:00' })]
  expect(upcomingDeadlines(input, '2026-11-10').map(t => t.id)).toEqual(['early', 'late'])
  expect(input[0].id).toBe('late')
})
test('F-026 截止强度边界', () => {
  expect(deadlineIntensity(task(), '2026-11-10')).toBe(1)
  expect(deadlineIntensity(task(), '2026-10-01')).toBe(0.12)
})
