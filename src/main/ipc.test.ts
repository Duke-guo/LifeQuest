import { beforeEach, expect, test } from 'vitest'
import { promises as fs } from 'node:fs'
import { join } from 'node:path'
import { setupIpc } from './ipc'
import { handlers, shell } from '../test/electron'

const root = () => process.env.LIFEQUEST_DATA_ROOT!
const call = (name: string, value: string) => Promise.resolve().then(() => handlers.get(name)!({}, value))
beforeEach(async () => { handlers.clear(); await setupIpc() })

test.each(['data:readImage', 'data:deleteImage', 'data:openAttachment', 'data:deleteAttachment'])('F-002 %s 拒绝父目录及绝对路径且不触及哨兵', async (channel) => {
  const outside = join(root(), 'outside.md')
  const tasks = join(root(), 'tasks', 'tasks.json')
  await fs.writeFile(outside, 'sentinel')
  const originalTasks = await fs.readFile(tasks, 'utf8')
  for (const name of ['../outside.md', '..\\outside.md', '../tasks/tasks.json', outside]) {
    await expect(call(channel, name)).rejects.toThrow('非法路径')
    expect(await fs.readFile(outside, 'utf8')).toBe('sentinel')
    expect(await fs.readFile(tasks, 'utf8')).toBe(originalTasks)
  }
  expect(shell.openPath).not.toHaveBeenCalled()
})
test.each(['data:readImage', 'data:deleteImage', 'data:openAttachment', 'data:deleteAttachment'])('F-002 %s 拒绝指向 assets 之外的目录联接', async (channel) => {
  const outside = join(root(), 'outside')
  await fs.mkdir(outside)
  await fs.writeFile(join(outside, 'sentinel.md'), 'keep')
  await fs.symlink(outside, join(root(), 'assets', 'escape'), 'junction')
  await expect(call(channel, 'escape')).rejects.toThrow('非法路径')
  expect(await fs.readFile(join(outside, 'sentinel.md'), 'utf8')).toBe('keep')
  expect(shell.openPath).not.toHaveBeenCalled()
})
test('F-002 正常中文空格附件可读取、打开、删除，缺失文件兼容', async () => {
  const file = join(root(), 'assets', '课程 图片.png')
  await fs.writeFile(file, Buffer.from([1, 2, 3]))
  expect(await call('data:readImage', '课程 图片.png')).toBe('data:image/png;base64,AQID')
  expect(await call('data:openAttachment', '课程 图片.png')).toBe(true)
  expect(shell.openPath).toHaveBeenCalledWith(file)
  expect(await call('data:deleteAttachment', '课程 图片.png')).toBe(true)
  expect(await call('data:readImage', '课程 图片.png')).toBe('')
  expect(await call('data:deleteImage', '课程 图片.png')).toBe(true)
})
test('F-002 普通 Markdown 原有父目录防护仍生效', async () => {
  await expect(call('data:readMarkdown', '../outside.md')).rejects.toThrow('非法路径')
})
