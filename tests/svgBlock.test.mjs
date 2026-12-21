import test from 'node:test'
import assert from 'node:assert/strict'
import MarkdownIt from 'markdown-it'
import { cjkEmphasisPlugin } from '../src/utils/cjkEmphasis.js'
import { svgBlockPlugin } from '../src/utils/svgBlock.js'

const md = new MarkdownIt({ html: true, linkify: true, typographer: true })
  .use(cjkEmphasisPlugin)
  .use(svgBlockPlugin)

test('renders multi-line SVG with blank lines and indented shapes intact', () => {
  const svg = [
    '<svg viewBox="0 0 100 100" width="100%" xmlns="http://www.w3.org/2000/svg">',
    '  <defs>',
    '    <marker id="arrow" viewBox="0 0 10 10"><path d="M0 0L10 5L0 10z"/></marker>',
    '  </defs>',
    '',
    '  <!-- 分组之间的空行不应截断 SVG -->',
    '  <g font-size="12">',
    '    <rect x="1" y="1" width="20" height="10" marker-end="url(#arrow)"/>',
    '',
    '    <rect x="1" y="20" width="20" height="10"/>',
    '    <text x="30" y="28">第二行节点</text>',
    '',
    '    <svg x="60" y="1" width="20" height="20"><circle cx="10" cy="10" r="5"/></svg>',
    '  </g>',
    '</svg>'
  ].join('\n')
  const html = md.render(`## 学习路线\n\n${svg}\n\n下一节正文。\n`)
  assert.ok(html.includes(svg), html)
  assert.ok(html.includes('<h2>学习路线</h2>'), html)
  assert.ok(html.includes('<p>下一节正文。</p>'), html)
  assert.ok(!html.includes('<pre>'), html)
})

test('keeps SVG raw text from typographer and emphasis parsing', () => {
  const svg = '<svg width="100" height="30"><text x="1" y="20">a -- b ... "c" **d**</text></svg>'
  assert.equal(md.render(`${svg}\n`), `${svg}\n`)
})

test('does not end SVG early on closing tag inside a comment', () => {
  const svg = '<svg width="10" height="10">\n<!-- </svg> -->\n\n  <rect width="5" height="5"/>\n</svg>'
  assert.equal(md.render(`${svg}\n`), `${svg}\n`)
})

test('handles multi-line SVG open tags and single-line SVGs', () => {
  const multiLineOpen = '<svg\n  viewBox="0 0 10 10"\n>\n\n  <rect width="5" height="5"/>\n</svg>'
  assert.equal(md.render(`${multiLineOpen}\n`), `${multiLineOpen}\n`)

  const single = '<svg width="10" height="10"><circle cx="5" cy="5" r="4"/></svg>'
  assert.equal(md.render(`${single}\n`), `${single}\n`)
})

test('leaves SVG examples inside fenced code blocks as code', () => {
  const src = '```html\n<svg width="10">\n\n    <rect width="5"/>\n</svg>\n```\n'
  const html = md.render(src)
  assert.ok(html.includes('<pre><code class="language-html">'), html)
  assert.ok(html.includes('&lt;svg width=&quot;10&quot;&gt;'), html)
})

test('leaves unclosed SVG untouched instead of swallowing the rest of the post', () => {
  const html = md.render('<svg width="10">\n\n正文段落。\n')
  assert.ok(html.includes('<p>正文段落。</p>'), html)
})

test('works inside blockquotes', () => {
  const src = '> <svg viewBox="0 0 10 10">\n>\n>   <rect width="5" height="5"/>\n> </svg>\n'
  const html = md.render(src)
  assert.ok(html.includes('<blockquote>'), html)
  assert.ok(html.includes('<rect width="5" height="5"/>'), html)
  assert.ok(!html.includes('&lt;rect'), html)
})
