import { beforeEach, expect, test, vi } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'
import { dataApi } from '../services/data'
import { useJournalIndexStore } from './journalIndex'
import { useNotesStore } from './notes'

beforeEach(() => setActivePinia(createPinia()))
test('F-028 [未修复证据] 索引重复串行读取全部正文', async () => {
  const files = Array.from({ length: 1000 }, (_, i) => `${new Date(Date.UTC(2020, 0, i + 1)).toISOString().slice(0, 10)}.md`)
  vi.spyOn(dataApi, 'listFiles').mockResolvedValue(files)
  let active = 0, peak = 0, chars = 0
  const body = 'x'.repeat(10000)
  const read = vi.spyOn(dataApi, 'readMarkdown').mockImplementation(async () => {
    peak = Math.max(peak, ++active)
    await Promise.resolve()
    active--
    chars += body.length
    return body
  })
  const store = useJournalIndexStore()
  await store.load()
  await store.load()
  expect(read).toHaveBeenCalledTimes(2000)
  expect([peak, chars, store.entries.length]).toEqual([1, 20000000, 1000])
  console.info('F-028: 2000 reads, 20,000,000 chars, peak concurrency 1')
})
test('F-029 [未修复证据] 列表留存千篇完整正文', async () => {
  vi.spyOn(dataApi, 'listFiles').mockResolvedValue(Array.from({ length: 1000 }, (_, i) => `${i}.md`))
  const read = vi.spyOn(dataApi, 'readMarkdown').mockResolvedValue('x'.repeat(10000))
  const store = useNotesStore()
  await store.list()
  expect(read).toHaveBeenCalledTimes(1000)
  expect(store.notes.reduce((sum, note) => sum + note.content.length, 0)).toBe(10000000)
  console.info('F-029: 1000 reads, 10,000,000 retained body chars')
})
