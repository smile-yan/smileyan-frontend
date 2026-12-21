import test from 'node:test'
import assert from 'node:assert/strict'
import MarkdownIt from 'markdown-it'
import { cjkEmphasisPlugin } from '../src/utils/cjkEmphasis.js'

const md = new MarkdownIt({ html: true, linkify: true, typographer: true }).use(cjkEmphasisPlugin)

test('renders bold ending with Chinese punctuation followed by Chinese text', () => {
  const src = '但如果你打算听《红楼梦》，前五回恰恰是最值得先弄懂的部分。**它不是普通的开篇铺垫，而是一张提前画好的故事地图。**贾宝玉和林黛玉为什么一见如故。'
  const html = md.render(src)
  assert.ok(
    html.includes('<strong>它不是普通的开篇铺垫，而是一张提前画好的故事地图。</strong>贾宝玉'),
    html
  )
  assert.ok(!html.includes('**'), html)
})

test('renders bold adjacent to Chinese quotes and links', () => {
  assert.equal(md.render('他说**“重点在这里”**，以及').trim(), '<p>他说<strong>“重点在这里”</strong>，以及</p>')
  assert.equal(md.render('看**[链接](https://example.com)**即可').trim(), '<p>看<strong><a href="https://example.com">链接</a></strong>即可</p>')
})

test('keeps intraword underscores literal while allowing strong after punctuation', () => {
  assert.equal(md.render('foo_bar_baz').trim(), '<p>foo_bar_baz</p>')
  assert.equal(md.render('注意__注意事項__：').trim(), '<p>注意__注意事項__：</p>')
  assert.equal(md.render('注意：__注意事項__').trim(), '<p>注意：<strong>注意事項</strong></p>')
})

test('renders CJK friendly strikethrough and nested bold', () => {
  assert.equal(
    md.render('~~**删除线。**~~紧跟下文').trim(),
    '<p><s><strong>删除线。</strong></s>紧跟下文</p>'
  )
})

test('handles CJK extension characters outside the BMP', () => {
  assert.equal(md.render('𠀀**生僻字。**接着').trim(), '<p>𠀀<strong>生僻字。</strong>接着</p>')
})

test('does not touch code spans or fenced code blocks', () => {
  const html = md.render('行内 `**不是粗体。**代码`\n\n```\n**代码块。**不变\n```')
  assert.ok(html.includes('<code>**不是粗体。**代码</code>'), html)
  assert.ok(html.includes('**代码块。**不变'), html)
})
