import test from 'node:test'
import assert from 'node:assert/strict'
import { stripMarkdown } from '../src/utils/ttsText.js'

test('skips inline and display math formulas in all MathJax delimiter styles', () => {
  const src = [
    '质能方程 $E = mc^2$ 与 \\(a_i + b_j\\) 是行内公式。',
    '',
    '$$\\int_0^1 x^2\\,dx = \\frac{1}{3}$$',
    '',
    '\\[',
    '  \\sum_{i=1}^{n} i = \\frac{n(n+1)}{2}',
    '\\]',
    '',
    '公式结束。'
  ].join('\n')
  assert.equal(stripMarkdown(src), '质能方程 与 是行内公式。\n\n公式结束。')
})

test('skips currency-like dollar amounts without swallowing prose between them', () => {
  assert.equal(stripMarkdown('价格是 $5 和 $10，转义 \\$20 也要去掉 $。'), '价格是 5 和 10，转义 20 也要去掉 。')
})

test('skips markdown images before links without leaving exclamation marks', () => {
  const src = '前文 ![流程图](images/flow.svg) 与 ![普通图](a(1).png "标题") 以及 ![引用图][ref] 后文。'
  assert.equal(stripMarkdown(src), '前文 与 以及 后文。')
  assert.ok(!stripMarkdown(src).includes('!'))
})

test('skips inline SVG blocks, HTML images, and links/URLs pointing to SVG files', () => {
  const src = [
    '图一 <svg viewBox="0 0 100 100"><text>内部节点文字</text><style>text{fill:red}</style></svg> 图二。',
    '<img src="diagram.svg" alt="架构图">',
    '<object data="chart.svg"></object>',
    '[查看 SVG](assets/chart.svg?raw=1) 与 <https://example.com/a.svg>',
    '保留 [普通链接](https://example.com/post) 的文字。'
  ].join('\n')
  const result = stripMarkdown(src)
  assert.equal(
    result,
    '图一 图二。\n\n 与 \n保留 普通链接 的文字。'
  )
  assert.ok(!result.includes('内部节点文字'))
})

test('strips leftover underscores and dollar signs from prose and identifiers', () => {
  assert.equal(
    stripMarkdown('调用 get_user_name 和 _private，价格 $100，__加粗__ 与 _斜体_。'),
    '调用 get user name 和 private，价格 100， 加粗 与 斜体 。'
  )
})

test('preserves existing markdown cleanup for code blocks, headings, lists and tables', () => {
  const src = [
    '# 标题',
    '',
    '```js',
    'const $x = a_b // 代码不读',
    '```',
    '',
    '- 第一项 **加粗**',
    '1. 第二项 `code`',
    '',
    '| 列 A | 列 B |',
    '| --- | :---: |',
    '| 值 1 | 值 2 |',
    '',
    '---'
  ].join('\n')
  assert.equal(
    stripMarkdown(src),
    '标题\n\n第一项 加粗\n第二项 code\n\n| 列 A | 列 B |\n\n| 值 1 | 值 2 |'
  )
})

test('handles empty or punctuation-only input safely', () => {
  assert.equal(stripMarkdown(''), '')
  assert.equal(stripMarkdown('$_$'), '')
})
