import { expect, test } from 'vitest'
import { defaultDocuments, migrateData, schemaVersionOf } from './dataPolicy'
import { getDataPaths } from './dataStore'

test('F-006 纯版本读取兼容无版本旧文件', () => {
  expect(schemaVersionOf({ tasks: [] })).toBe(0)
  expect(schemaVersionOf({ schemaVersion: 1 })).toBe(1)
})
test('F-008 纯迁移保留未知数据且不修改输入', () => {
  const old = { tasks: [], custom: { nested: '保留' } }
  expect(migrateData(old)).toEqual({ ...old, schemaVersion: 1 })
  expect(old).not.toHaveProperty('schemaVersion')
})
test('F-007 当前及未来版本不做迁移计算', () => {
  for (const schemaVersion of [1, 99]) {
    const input = { schemaVersion, tasks: [] }
    expect(migrateData(input)).toBe(input)
  }
})
test('F-006 默认文档各自独立且不改变已有学期契约', () => {
  const paths = getDataPaths(process.env.LIFEQUEST_DATA_ROOT!)
  const a = defaultDocuments(paths), b = defaultDocuments(paths)
  expect(a).toEqual(b)
  expect(a[0][1]).not.toBe(b[0][1])
  expect(a).toHaveLength(10)
  const semester = a.find(([file]) => file.endsWith('semester.json'))![1]
  expect(semester).toMatchObject({ schemaVersion: 1, start: '2026-09-07', examEnd: '2027-01-10' })
})
