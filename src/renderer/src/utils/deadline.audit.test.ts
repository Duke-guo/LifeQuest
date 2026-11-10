import { expect, test } from 'vitest'
import { task } from '../../../test/fixtures'
import { daysLeft, deadlineBump } from './deadline'

test('F-026 [未修复证据] 已完成的当日重复待办仍显示首日逾期', () => {
  const t = task({ due: '2026-11-01', repeat: 'daily', doneDates: ['2026-11-10'] })
  expect(daysLeft(t, '2026-11-10')).toBe(-9)
  expect(deadlineBump(t, '2026-11-10')).toBe(2)
})
