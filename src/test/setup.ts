import { afterAll, beforeEach } from 'vitest'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, relative, isAbsolute } from 'node:path'

const root = mkdtempSync(join(tmpdir(), 'lifequest-test-'))
process.env.LIFEQUEST_DATA_ROOT = root
beforeEach(() => {
  process.env.LIFEQUEST_DATA_ROOT = mkdtempSync(join(root, 'case-'))
})
afterAll(() => {
  const rel = relative(tmpdir(), root)
  if (isAbsolute(rel) || rel.startsWith('..') || !rel.startsWith('lifequest-test-')) {
    throw new Error(`Refusing cleanup outside test root: ${root}`)
  }
  rmSync(root, { recursive: true, force: true })
})
