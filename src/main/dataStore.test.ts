import { expect, test, vi } from 'vitest'
import { promises as fs } from 'node:fs'
import { join } from 'node:path'
import { initDataStore, resolveDataRoot, readJsonFile, writeJsonFile, readMarkdownFile, writeMarkdownFile, listFiles, exportData, deleteFile } from './dataStore'

const root = () => process.env.LIFEQUEST_DATA_ROOT!
test('F-001 所有数据根严格来自临时环境变量', () => expect(resolveDataRoot()).toBe(root()))
test('F-006 默认文档与目录在抽取前后保持一致', async () => {
  const ds = await initDataStore()
  expect(ds.root).toBe(root())
  expect((await fs.readdir(root())).sort()).toEqual(['archive', 'assets', 'config', 'journal', 'notes', 'plans', 'tasks'])
  const settings = await readJsonFile(join(ds.paths.config, 'settings.json'))
  expect(settings).toEqual({ schemaVersion: 1, dataRoot: root(), theme: 'light', animations: { enabled: true }, gamification: { enabled: true, level: 'light' }, ai: { enabled: false, baseUrl: 'https://api.deepseek.com', apiKey: '', model: 'deepseek-chat' } })
  expect(await readJsonFile(join(ds.paths.tasks, 'tasks.json'))).toEqual({ schemaVersion: 1, tasks: [] })
  expect(await fs.readdir(ds.paths.config)).toHaveLength(8)
})
test('F-008 再次初始化保留用户字段与已有文件', async () => {
  const ds = await initDataStore()
  const file = join(ds.paths.tasks, 'tasks.json')
  await writeJsonFile(file, { schemaVersion: 1, tasks: [], custom: '保留' })
  await initDataStore()
  expect(await readJsonFile(file)).toEqual({ schemaVersion: 1, tasks: [], custom: '保留' })
})
test('F-006 v0 先备份原字节再升到 v1，并保留未知字段', async () => {
  const file = join(root(), 'old.json')
  const raw = '{"tasks":[],"custom":{"value":42}}'
  await fs.writeFile(file, raw)
  expect(await readJsonFile(file)).toEqual({ schemaVersion: 1, tasks: [], custom: { value: 42 } })
  const backup = (await fs.readdir(root())).find(f => f.endsWith('.bak'))!
  expect(await fs.readFile(join(root(), backup), 'utf8')).toBe(raw)
})
test('F-006 备份失败不迁移且不覆盖原文件', async () => {
  const file = join(root(), 'old.json')
  await fs.writeFile(file, '{"tasks":[]}')
  vi.spyOn(fs, 'copyFile').mockRejectedValueOnce(new Error('EACCES'))
  await expect(readJsonFile(file)).rejects.toThrow('EACCES')
  expect(await fs.readFile(file, 'utf8')).toBe('{"tasks":[]}')
})
test('F-007 当前及未来版本读取保持字节不变', async () => {
  for (const schemaVersion of [1, 99]) {
    const file = join(root(), `v${schemaVersion}.json`)
    const raw = JSON.stringify({ schemaVersion, tasks: [], extra: true })
    await fs.writeFile(file, raw)
    expect(await readJsonFile(file)).toEqual(JSON.parse(raw))
    expect(await fs.readFile(file, 'utf8')).toBe(raw)
  }
  expect((await fs.readdir(root())).filter(f => f.endsWith('.bak'))).toEqual([])
})
test('F-005 缺失文件返回约定空值', async () => {
  expect(await readJsonFile(join(root(), 'missing.json'))).toBeNull()
  expect(await readMarkdownFile(join(root(), 'missing.md'))).toBe('')
  expect(await listFiles(join(root(), 'missing'))).toEqual([])
})
test('F-001 中文和空格路径可完整读写 JSON 及 Markdown', async () => {
  const file = join(root(), '中文 文件夹', '日记.md')
  await writeMarkdownFile(file, '第一行\n第二行🌱\r\n')
  expect(await readMarkdownFile(file)).toBe('第一行\n第二行🌱\r\n')
  await writeJsonFile(join(root(), '中文 文件.json'), { schemaVersion: 1, 中文: '空 格' })
  expect(await readJsonFile(join(root(), '中文 文件.json'))).toEqual({ schemaVersion: 1, 中文: '空 格' })
})
test('F-028 列表过滤扩展名且不返回目录', async () => {
  await fs.writeFile(join(root(), 'a.md'), 'a')
  await fs.writeFile(join(root(), 'b.json'), '{}')
  await fs.mkdir(join(root(), 'folder.md'))
  expect(await listFiles(root(), '.md')).toEqual(['a.md'])
})
test('F-001 导出复制原字节，删除不存在文件可重复执行', async () => {
  const source = join(root(), 'source')
  await writeMarkdownFile(join(source, 'journal', 'a.md'), '合成日记')
  const dest = join(root(), 'export')
  await exportData(source, dest)
  expect(await readMarkdownFile(join(dest, 'journal', 'a.md'))).toBe('合成日记')
  await deleteFile(join(dest, 'journal', 'a.md'))
  await deleteFile(join(dest, 'journal', 'a.md'))
  expect(await readMarkdownFile(join(source, 'journal', 'a.md'))).toBe('合成日记')
})
