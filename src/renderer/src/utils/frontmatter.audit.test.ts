import { expect, test } from 'vitest'
import { parseFrontMatter as parse, serializeFrontMatter as serialize } from './frontmatter'

// Characterization only: these assertions demonstrate UNFIXED defects.
test('F-010 [未修复证据] 逗号标签拆分，空项丢失', () => {
  expect(parse(serialize({ tags: ['a,b', ''] }, '')).meta.tags).toEqual(['a', 'b'])
})
test('F-011 [未修复证据] 多行标题第二行丢失', () => {
  expect(parse(serialize({ title: '第一行\n第二行' }, '')).meta.title).toBe('第一行')
})
test('F-012 [未修复证据] YAML 标量引号未解码', () => {
  expect(parse('---\ntitle: "课程记录"\n---\n').meta.title).toBe('"课程记录"')
})
