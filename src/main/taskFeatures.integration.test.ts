import { beforeEach, expect, test, vi } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'
import { promises as fs } from 'node:fs'
import { join } from 'node:path'
import { setupIpc } from './ipc'
import { dialog, handlers, shell } from '../test/electron'
import { dataApi } from '../renderer/src/services/data'
import { useTasksStore } from '../renderer/src/stores/tasks'
import { useHistoryStore } from '../renderer/src/stores/history'
import { allQueueTasks, queueForDate, childProgress } from '../renderer/src/utils/dailyQueue'
import { task } from '../test/fixtures'

const root = () => process.env.LIFEQUEST_DATA_ROOT!
const call = async (name: string, ...args: unknown[]) => handlers.get(name)!({}, ...args)
const date = '2026-11-22'
beforeEach(async () => {
  setActivePinia(createPinia())
  handlers.clear()
  await setupIpc()
  vi.spyOn(dataApi, 'readTasks').mockImplementation(() => call('data:readJson', 'tasks'))
  vi.spyOn(dataApi, 'writeTasks').mockImplementation(value => call('data:writeJson', 'tasks', JSON.parse(JSON.stringify(value))))
  vi.spyOn(useHistoryStore(), 'record').mockResolvedValue()
})

test('日常行动真实写盘、重新加载、完成撤销、改期和父任务进度', async () => {
  const store = useTasksStore()
  await store.load()
  const parent = await store.addTask({ title: '论文', type: 'main', importance: 3, due: '2026-12-01' })
  const child = await store.addTask({ title: '收集资料', type: 'side', importance: 3, due: null, parentId: parent.id, queue: { date, time: '09:00' } })
  await store.toggleDone(child.id)
  await store.load()
  expect(queueForDate(store.tasks, date).completed.map(t => t.id)).toEqual([child.id])
  expect(childProgress(store.tasks, parent.id)?.percent).toBe(100)
  expect(store.tasks.find(t => t.id === parent.id)?.status).toBe('todo')
  await store.toggleDone(child.id)
  await store.updateTask(child.id, { queue: { date: '2026-11-23', time: '14:00' } })
  await store.load()
  expect(queueForDate(store.tasks, date).pending).toHaveLength(0)
  expect(queueForDate(store.tasks, '2026-11-23').pending[0].queue?.time).toBe('14:00')
  expect(childProgress(store.tasks, parent.id)?.percent).toBe(0)
})

test('未定日期的小事真实写盘，挑选和取消当天安排后仍在总清单，附件与父任务不变', async () => {
  const store = useTasksStore()
  await store.load()
  const t = await store.addTask({ title: '读论文', type: 'side', importance: 3, due: null,
    parentId: 'paper', queue: { date: null, time: null }, attachments: [{ name: '要求.txt', file: 'requirements.txt' }] })
  await store.load()
  expect(allQueueTasks(store.tasks).pending.map(t => t.id)).toEqual([t.id])
  expect(queueForDate(store.tasks, date).pending).toHaveLength(0)
  await store.updateTask(t.id, { queue: { date, time: '10:00' } })
  await store.load()
  expect(queueForDate(store.tasks, date).pending.map(t => t.id)).toEqual([t.id])
  expect(allQueueTasks(store.tasks).pending).toHaveLength(1)
  await store.updateTask(t.id, { queue: { date: null, time: null } })
  await store.load()
  expect(queueForDate(store.tasks, date).pending).toHaveLength(0)
  expect(allQueueTasks(store.tasks).pending).toHaveLength(1)
  expect(store.tasks[0].parentId).toBe('paper')
  expect(store.tasks[0].attachments).toEqual([{ name: '要求.txt', file: 'requirements.txt' }])
  await store.toggleDone(t.id)
  await store.load()
  expect(allQueueTasks(store.tasks).completed).toHaveLength(1)
  await store.toggleDone(t.id)
  expect(allQueueTasks(store.tasks).pending).toHaveLength(1)
})

test('选取中文附件、保存、重载、打开及解除关联均不修改或删除原文件与副本', async () => {
  const original = join(root(), '论文 要求.txt')
  await fs.writeFile(original, '格式与要求：保留原文', 'utf8')
  dialog.showOpenDialog.mockResolvedValueOnce({ canceled: false, filePaths: [original] })
  const attachment = await call('data:attachFile')
  expect(attachment.canceled).toBe(false)
  const copied = join(root(), 'assets', attachment.file)
  const store = useTasksStore()
  await store.load()
  const t = await store.addTask({ title: '论文', type: 'main', importance: 3, due: null, attachments: [{ name: attachment.name, file: attachment.file }] })
  await store.load()
  expect(store.tasks[0].attachments).toEqual([{ name: '论文 要求.txt', file: attachment.file }])
  expect(await call('data:openAttachment', attachment.file)).toBe(true)
  expect(shell.openPath).toHaveBeenCalledWith(copied)
  await store.updateTask(t.id, { attachments: [] })
  await store.load()
  expect(store.tasks[0].attachments).toEqual([])
  for (const path of [original, copied]) expect(await fs.readFile(path, 'utf8')).toBe('格式与要求：保留原文')
})

test('旧任务加载不写盘，编辑时保留自定义字段，默认不加入队列', async () => {
  const file = join(root(), 'tasks', 'tasks.json')
  const original = JSON.stringify({ schemaVersion: 1, owner: 'keep', tasks: [{ ...task(), custom: '保留' }] })
  await fs.writeFile(file, original)
  const store = useTasksStore()
  await store.load()
  expect(await fs.readFile(file, 'utf8')).toBe(original)
  expect(store.tasks[0].queue).toBeUndefined()
  await store.updateTask('t-1', { title: '编辑旧任务' })
  const saved = JSON.parse(await fs.readFile(file, 'utf8'))
  expect(saved.owner).toBe('keep')
  expect(saved.tasks[0].custom).toBe('保留')
  expect(saved.tasks[0].queue).toBeUndefined()
})

test.each(['false', 'reject'])('存盘 %s 时完成和改期回滚，不把任务误移出队列', async mode => {
  await fs.writeFile(join(root(), 'tasks', 'tasks.json'), JSON.stringify({ schemaVersion: 1, tasks: [task({ queue: { date, time: '10:00' } })] }))
  const store = useTasksStore()
  await store.load()
  if (mode === 'false') vi.spyOn(dataApi, 'writeTasks').mockResolvedValue(false)
  else vi.spyOn(dataApi, 'writeTasks').mockRejectedValue(new Error('disk full'))
  await expect(store.toggleDone('t-1')).rejects.toThrow()
  expect(queueForDate(store.tasks, date).pending).toHaveLength(1)
  await expect(store.updateTask('t-1', { queue: { date: '2026-11-23', time: null } })).rejects.toThrow()
  expect(store.tasks[0].queue).toEqual({ date, time: '10:00' })
  await expect(store.addTask({ title: '未存入', type: 'side', importance: 3, due: null, queue: { date, time: null } })).rejects.toThrow()
  expect(store.tasks).toHaveLength(1)
})
