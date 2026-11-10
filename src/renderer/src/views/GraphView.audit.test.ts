import { expect, test } from 'vitest'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { transformSync } from 'esbuild'

test('F-030 [未修复证据] 实际布局函数的两两运算随节点平方增长', () => {
  // Compile the existing function verbatim; esbuild is already a Vite dependency.
  const source = readFileSync(resolve('src/renderer/src/views/GraphView.vue'), 'utf8')
  const fn = source.slice(source.indexOf('function layout('), source.indexOf('const nodeById'))
  const js = transformSync(fn, { loader: 'ts' }).code
  let count = 0
  const math = Object.create(Math)
  math.sqrt = (value: number) => { count++; return Math.sqrt(value) }
  const run = new Function('Math', `const W=980,H=560; ${js}; return layout`)(math)
  const nodes = (n: number) => Array.from({ length: n }, (_, i) => ({ id: String(i), x: 0, y: 0, vx: 0, vy: 0 }))
  run(nodes(100), [])
  expect(count).toBe(240 * 100 * 99 / 2)
  count = 0
  run(nodes(200), [])
  expect(count).toBe(240 * 200 * 199 / 2)
  console.info(`F-030: measured 100/200 nodes; 1000-node pair count by formula = ${240 * 1000 * 999 / 2}`)
})
