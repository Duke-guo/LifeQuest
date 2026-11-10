import { promises as fs } from 'fs'
import type { FileHandle } from 'fs/promises'
import { dirname, resolve } from 'path'
import { randomUUID } from 'crypto'

const pending = new Map<string, Promise<void>>()

/** 同目录替换避免截断原件；同进程同路径按调用顺序保存。 */
export function atomicWrite(filePath: string, content: string): Promise<void> {
  const target = resolve(filePath)
  const key = process.platform === 'win32' ? target.toLowerCase() : target
  const previous = pending.get(key) ?? Promise.resolve()
  const write = previous.catch(() => {}).then(async () => {
    await fs.mkdir(dirname(target), { recursive: true })
    const temp = `${target}.${randomUUID()}.tmp`
    let handle: FileHandle | undefined
    try {
      await fs.writeFile(temp, content, { encoding: 'utf-8', flag: 'wx' })
      handle = await fs.open(temp, 'r+')
      await handle.sync()
      await handle.close()
      handle = undefined
      await fs.rename(temp, target)
    } finally {
      await handle?.close().catch(() => {})
      // 清理失败不掩盖原来的写入错误；绝不删除目标文件。
      await fs.rm(temp, { force: true }).catch(() => {})
    }
  })
  pending.set(key, write)
  const release = (): void => {
    if (pending.get(key) === write) pending.delete(key)
  }
  void write.then(release, release)
  return write
}
