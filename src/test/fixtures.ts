import type { Task } from '../shared/types'

export function task(patch: Partial<Task> = {}): Task {
  return {
    id: 't-1', kind: 'task', type: 'main', title: '测试任务', description: '',
    importance: 3, status: 'todo', seasonId: null, parentId: null, due: '2026-11-10',
    startTime: null, endTime: null, location: null, remindMinutes: null,
    tags: [], tagIds: [], linkedNoteIds: [], createdAt: '2026-11-10T00:00:00Z',
    completedAt: null, ...patch
  }
}

export function deferred<T>() {
  let resolve!: (value: T) => void
  let reject!: (reason: unknown) => void
  const promise = new Promise<T>((yes, no) => { resolve = yes; reject = no })
  return { promise, resolve, reject }
}
