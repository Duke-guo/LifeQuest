import { expect, test } from 'vitest'
import { promises as fs } from 'node:fs'
import { join } from 'node:path'
import { readJsonFile } from './dataStore'

test('F-005 [未修复证据] 损坏 JSON 抛出原始异常', async () => {
  const file = join(process.env.LIFEQUEST_DATA_ROOT!, 'broken.json')
  const raw = '{"schemaVersion":1,'
  await fs.writeFile(file, raw)
  await expect(readJsonFile(file)).rejects.toBeInstanceOf(SyntaxError)
  expect(await fs.readFile(file, 'utf8')).toBe(raw)
})
test('F-006 [未修复证据] null 被迁移并覆盖为 v1 对象', async () => {
  const file = join(process.env.LIFEQUEST_DATA_ROOT!, 'null.json')
  await fs.writeFile(file, 'null')
  expect(await readJsonFile(file)).toEqual({ schemaVersion: 1 })
  expect(JSON.parse(await fs.readFile(file, 'utf8'))).toEqual({ schemaVersion: 1 })
})
