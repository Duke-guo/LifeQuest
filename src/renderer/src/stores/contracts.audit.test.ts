import { beforeEach, expect, test, vi } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'
import { dataApi } from '../services/data'
import { task } from '../../../test/fixtures'
import { useTasksStore } from './tasks'
import { useNotesStore } from './notes'
import { useJournalStore } from './journal'
import { parseFrontMatter } from '../utils/frontmatter'

beforeEach(() => setActivePinia(createPinia()))
test('F-004 [任务域回归] 保存 false 报错并恢复内存', async () => {
  vi.spyOn(dataApi, 'readTasks').mockResolvedValue({ schemaVersion: 1, tasks: [task()] })
  vi.spyOn(dataApi, 'writeTasks').mockResolvedValue(false)
  const store = useTasksStore()
  await store.load()
  await expect(store.updateTask('t-1', { title: '没有存到磁盘' })).rejects.toThrow('任务保存失败')
  expect(store.tasks[0].title).toBe('测试任务')
})
test('F-007 [任务域回归] 保存保留原版本', async () => {
  vi.spyOn(dataApi, 'readTasks').mockResolvedValue({ schemaVersion: 99, tasks: [task()] })
  const write = vi.spyOn(dataApi, 'writeTasks').mockResolvedValue(true)
  const store = useTasksStore()
  await store.load()
  await store.persist()
  expect(write.mock.calls[0][0].schemaVersion).toBe(99)
})
test('F-008 [任务域回归] 顶层与任务内部未知字段均保留', async () => {
  const file = { schemaVersion: 1, customOwner: 'keep', tasks: [{ ...task(), customTask: 'keep' }] }
  vi.spyOn(dataApi, 'readTasks').mockResolvedValue(file)
  const write = vi.spyOn(dataApi, 'writeTasks').mockResolvedValue(true)
  const store = useTasksStore()
  await store.load()
  await store.persist()
  expect(write.mock.calls[0][0]).toHaveProperty('customOwner', 'keep')
  expect(write.mock.calls[0][0].tasks[0]).toHaveProperty('customTask', 'keep')
})
test('F-009 [未修复证据] 笔记及日记未知元数据保存后消失', async () => {
  vi.spyOn(dataApi, 'listFiles').mockResolvedValue(['a.md'])
  vi.spyOn(dataApi, 'readMarkdown').mockResolvedValue('---\ntitle: 测试\ncustom: keep\n---\n正文')
  const write = vi.spyOn(dataApi, 'writeMarkdown').mockResolvedValue(true)
  const notes = useNotesStore()
  await notes.list()
  await notes.persist(notes.notes[0])
  const journal = useJournalStore()
  await journal.load('2026-11-10')
  await journal.save()
  for (const [, raw] of write.mock.calls) expect(parseFrontMatter(raw).meta).not.toHaveProperty('custom')
  expect(write).toHaveBeenCalledTimes(2)
})
