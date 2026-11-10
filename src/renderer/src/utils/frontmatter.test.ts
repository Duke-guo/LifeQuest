import { expect, test } from 'vitest'
import { parseFrontMatter as parse, serializeFrontMatter as serialize } from './frontmatter'

test('F-009 普通 Markdown 正文保持不变', () => {
  expect(parse('# 标题\n正文')).toEqual({ meta: {}, body: '# 标题\n正文' })
})
test('F-012 UTF-8 BOM 不影响头部解析', () => {
  expect(parse('\uFEFF---\ntitle: 测试\n---\n正文').meta.title).toBe('测试')
})
test('F-012 支持 Windows CRLF', () => {
  expect(parse('---\r\nrating: 4\r\n---\r\n\r\n正文')).toEqual({ meta: { rating: 4 }, body: '正文' })
})
test('F-011 未闭合头部保留原文', () => {
  const raw = '---\ntitle: 未闭合\n正文'
  expect(parse(raw)).toEqual({ meta: {}, body: raw })
})
test('F-010 兼容旧式中文标签', () => {
  expect(parse('---\ntags: [学习, 高数]\n---\n').meta.tags).toEqual(['学习', '高数'])
})
test('F-010 附件对象数组往返保留中文与空格', () => {
  const meta = { attachments: [{ name: '课程 资料.pdf', file: 'att-1.pdf' }] }
  expect(parse(serialize(meta, '正文'))).toEqual({ meta, body: '正文' })
})
test('F-009 未知对象在纯解析层不会消失', () => {
  const meta = { custom: { owner: '同学' } }
  expect(parse(serialize(meta, '')).meta).toEqual(meta)
})
test('F-011 反复保存不会累积空行', () => {
  let raw = serialize({ title: '标题' }, '正文\n第二行\n')
  const expected = raw
  for (let i = 0; i < 20; i++) { const p = parse(raw); raw = serialize(p.meta, p.body) }
  expect(raw).toBe(expected)
})
test('F-012 未定义可选字段不写入', () => {
  expect(serialize({ title: '记录', optional: undefined }, '内容')).not.toContain('optional')
})
