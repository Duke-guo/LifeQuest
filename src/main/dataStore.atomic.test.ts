import { expect, test, vi } from 'vitest'
import { promises as fs } from 'node:fs'
import type { FileHandle } from 'node:fs/promises'
import { join } from 'node:path'
import { deferred } from '../test/fixtures'
import { writeJsonFile, writeMarkdownFile } from './dataStore'

const root = () => process.env.LIFEQUEST_DATA_ROOT!
test.each(['json', 'markdown'])('F-001 %s 写到一半失败时原字节完整保留，随后仍可保存', async (kind) => {
  const file = join(root(), `原 文件.${kind === 'json' ? 'json' : 'md'}`)
  const old = kind === 'json' ? '{"schemaVersion":1,"tasks":["旧内容"]}' : '# 日记\n完整旧内容'
  await fs.writeFile(file, old)
  const realWrite = fs.writeFile.bind(fs)
  vi.spyOn(fs, 'writeFile').mockImplementationOnce(async (path, data, options) => {
    await realWrite(path, String(data).slice(0, 6), options)
    throw Object.assign(new Error('模拟磁盘写满'), { code: 'ENOSPC' })
  })
  const save = () => kind === 'json' ? writeJsonFile(file, { schemaVersion: 1, tasks: ['新内容'] }) : writeMarkdownFile(file, '# 新日记\n完整新内容')
  await expect(save()).rejects.toThrow('模拟磁盘写满')
  expect(await fs.readFile(file, 'utf8')).toBe(old)
  expect(await fs.readdir(root())).toEqual([file.split(/[\\/]/).pop()])
  await save()
  expect(await fs.readFile(file, 'utf8')).toContain('新内容')
})
test('F-001 替换被拒绝时原文件保留且临时文件清理', async () => {
  const file = join(root(), 'journal.md')
  await fs.writeFile(file, 'original')
  vi.spyOn(fs, 'rename').mockRejectedValueOnce(Object.assign(new Error('EPERM'), { code: 'EPERM' }))
  await expect(writeMarkdownFile(file, 'replacement')).rejects.toThrow('EPERM')
  expect(await fs.readFile(file, 'utf8')).toBe('original')
  expect(await fs.readdir(root())).toEqual(['journal.md'])
})
test('F-001 同步失败时不替换原文件且关闭句柄', async () => {
  const file = join(root(), 'journal.md')
  await fs.writeFile(file, 'original')
  const close = vi.fn(async () => {})
  vi.spyOn(fs, 'open').mockResolvedValueOnce({ sync: async () => { throw new Error('EIO') }, close } as unknown as FileHandle)
  await expect(writeMarkdownFile(file, 'replacement')).rejects.toThrow('EIO')
  expect(await fs.readFile(file, 'utf8')).toBe('original')
  expect(close).toHaveBeenCalled()
  expect(await fs.readdir(root())).toEqual(['journal.md'])
})
test('F-001 同路径保存顺序稳定且不同文件不互相阻塞', async () => {
  const file = join(root(), 'journal.md')
  const entered = deferred<void>(), release = deferred<void>()
  const realWrite = fs.writeFile.bind(fs)
  vi.spyOn(fs, 'mkdir').mockResolvedValue(undefined)
  const writes = vi.spyOn(fs, 'writeFile').mockImplementationOnce(async (...args) => {
    entered.resolve()
    await release.promise
    return realWrite(...args)
  })
  const first = writeMarkdownFile(file, 'first')
  await entered.promise
  const second = writeMarkdownFile(file, 'second')
  await new Promise<void>(resolve => setImmediate(resolve))
  const samePathCalls = writes.mock.calls.length
  const other = writeMarkdownFile(join(root(), 'other.md'), 'independent')
  try { await other } finally { release.resolve() }
  await Promise.all([first, second])
  expect(samePathCalls).toBe(1)
  expect(await fs.readFile(file, 'utf8')).toBe('second')
  expect((await fs.readdir(root())).sort()).toEqual(['journal.md', 'other.md'])
})
