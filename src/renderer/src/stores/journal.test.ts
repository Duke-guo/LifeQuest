import { beforeEach, expect, test, vi } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'
import { dataApi } from '../services/data'
import { useJournalStore } from './journal'
import { deferred } from '../../../test/fixtures'
import { parseFrontMatter } from '../utils/frontmatter'

beforeEach(() => setActivePinia(createPinia()))
test('F-003 慢的 A 日返回不能覆盖最新 B 日及其保存内容', async () => {
  const a = deferred<string>(), b = deferred<string>()
  vi.spyOn(dataApi, 'readMarkdown').mockImplementation(path => path.endsWith('10.md') ? a.promise : b.promise)
  const write = vi.spyOn(dataApi, 'writeMarkdown').mockResolvedValue(true)
  const store = useJournalStore()
  const loadA = store.load('2026-11-10'), loadB = store.load('2026-11-11')
  b.resolve('B 日正文'); await loadB
  a.resolve('A 日正文'); await loadA
  expect([store.date, store.content, store.loaded]).toEqual(['2026-11-11', 'B 日正文', true])
  await store.save()
  expect(write.mock.calls[0][0]).toBe('journal/2026-11-11.md')
  expect(parseFrontMatter(write.mock.calls[0][1]).body).toBe('B 日正文')
})
test('F-003 载入 B 未完成时不能把旧正文写入 B', async () => {
  const pending = deferred<string>()
  vi.spyOn(dataApi, 'readMarkdown').mockResolvedValueOnce('A 日正文').mockReturnValueOnce(pending.promise)
  const write = vi.spyOn(dataApi, 'writeMarkdown').mockResolvedValue(true)
  const store = useJournalStore()
  await store.load('2026-11-10')
  const loading = store.load('2026-11-11')
  try {
    await expect(store.save()).rejects.toThrow()
    expect(store.loaded).toBe(false)
    expect(write).not.toHaveBeenCalled()
  } finally { pending.resolve('B 日正文'); await loading }
})
test('F-003 最新载入失败后保持不可保存，重试可恢复', async () => {
  vi.spyOn(dataApi, 'readMarkdown').mockResolvedValueOnce('旧内容').mockRejectedValueOnce(new Error('EACCES')).mockResolvedValueOnce('恢复内容')
  const write = vi.spyOn(dataApi, 'writeMarkdown').mockResolvedValue(true)
  const store = useJournalStore()
  await store.load('2026-11-10')
  await expect(store.load('2026-11-11')).rejects.toThrow('EACCES')
  await expect(store.save()).rejects.toThrow()
  expect(write).not.toHaveBeenCalled()
  await store.load('2026-11-11')
  await store.save()
  expect(parseFrontMatter(write.mock.calls[0][1]).body).toBe('恢复内容')
})
test('F-003 过期返回不能让尚未完成的当前请求变为已载入', async () => {
  const a = deferred<string>(), b = deferred<string>()
  vi.spyOn(dataApi, 'readMarkdown').mockReturnValueOnce(a.promise).mockReturnValueOnce(b.promise)
  const store = useJournalStore()
  const first = store.load('2026-11-10'), last = store.load('2026-11-11')
  a.resolve('旧内容'); await first
  const readyWhilePending = store.loaded
  b.resolve('新内容'); await last
  expect(readyWhilePending).toBe(false)
  expect(store.content).toBe('新内容')
})
test('F-003 首次未载入或直接改日期时均不得保存', async () => {
  vi.spyOn(dataApi, 'readMarkdown').mockResolvedValue('当前正文')
  const write = vi.spyOn(dataApi, 'writeMarkdown').mockResolvedValue(true)
  const store = useJournalStore()
  await expect(store.save()).rejects.toThrow()
  await store.load('2026-11-10')
  store.date = '2026-11-12'
  await expect(store.save()).rejects.toThrow()
  expect(write).not.toHaveBeenCalled()
})
test('F-003 正常载入、编辑和保存保留天气心情与原格式', async () => {
  vi.spyOn(dataApi, 'readMarkdown').mockResolvedValue('---\nweather: rain\nmood: good\ntags: [学习]\n---\n原正文')
  const write = vi.spyOn(dataApi, 'writeMarkdown').mockResolvedValue(true)
  const store = useJournalStore()
  await store.load('2026-11-10')
  store.content = '新正文'
  await store.save()
  expect(write.mock.calls[0]).toEqual(['journal/2026-11-10.md', '---\ndate: 2026-11-10\nweather: rain\nmood: good\ntags: [学习]\n---\n\n新正文'])
})
