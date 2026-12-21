// markdown-it 的多行内联 SVG 块插件。
//
// 标准 CommonMark 的 HTML block（type 6/7）遇到第一个空行就会结束；手绘 SVG
// 常在分组之间留空行，空行之后的缩进图形会被解析成 `<pre><code>` 或 `<p>`。
// 浏览器的 HTML5 解析器遇到 `<svg>` 内的 `<pre>`/`<p>` 会直接退出 SVG 命名空间，
// 导致整张矢量图渲染失败。这里把 `<svg>` 到匹配的 `</svg>` 作为完整 HTML 块输出，
// 与后端 `services/markdown.rs` 的 SVG 保护逻辑保持一致。

function isSpace(code) {
  return code === 0x20 || code === 0x09
}

function isTagNameChar(code) {
  return (code >= 0x41 && code <= 0x5a) ||
    (code >= 0x61 && code <= 0x7a) ||
    (code >= 0x30 && code <= 0x39) ||
    code === 0x3a || code === 0x5f || code === 0x2d
}

function startsWithIgnoreCase(src, pos, prefix) {
  return src.slice(pos, pos + prefix.length).toLowerCase() === prefix
}

function createScanState() {
  return {
    depth: 0,
    ignored: null, // 'comment' | 'cdata' | 'pi'
    quote: 0, // 当前属性值的引号字符码（0 表示不在引号内）
    pendingTag: null // 跨行标签：{ name, isClosing }
  }
}

function applyTag(scan, tagName, isClosing, selfClosing) {
  if (tagName !== 'svg') return
  if (isClosing) {
    if (scan.depth > 0) scan.depth--
  } else if (!selfClosing) {
    scan.depth++
  }
}

/**
 * 扫描一行中的标签事件，跨行状态保存在 scan 中（支持注释、CDATA、引号与多行标签）。
 */
function scanSvgLine(line, scan) {
  let pos = 0
  const max = line.length

  while (pos < max) {
    if (scan.ignored) {
      const endMark = scan.ignored === 'comment'
        ? '-->'
        : scan.ignored === 'cdata'
          ? ']]>'
          : '?>'
      const end = line.indexOf(endMark, pos)
      if (end === -1) return scan
      pos = end + endMark.length
      scan.ignored = null
      continue
    }

    if (scan.pendingTag) {
      const pending = scan.pendingTag
      while (pos < max) {
        const code = line.charCodeAt(pos)
        if (scan.quote) {
          if (code === scan.quote) scan.quote = 0
        } else if (code === 0x22 || code === 0x27) {
          scan.quote = code
        } else if (code === 0x3e) {
          let last = pos - 1
          while (isSpace(line.charCodeAt(last))) last--
          applyTag(scan, pending.name, pending.isClosing, !pending.isClosing && line.charCodeAt(last) === 0x2f)
          scan.pendingTag = null
          pos++
          break
        }
        pos++
      }
      continue
    }

    const lt = line.indexOf('<', pos)
    if (lt === -1) break

    if (startsWithIgnoreCase(line, lt, '<!--')) {
      scan.ignored = 'comment'
      pos = lt + 4
      continue
    }
    if (startsWithIgnoreCase(line, lt, '<![cdata[')) {
      scan.ignored = 'cdata'
      pos = lt + 9
      continue
    }
    if (startsWithIgnoreCase(line, lt, '<?')) {
      scan.ignored = 'pi'
      pos = lt + 2
      continue
    }
    if (line.charCodeAt(lt + 1) === 0x21) {
      const end = line.indexOf('>', lt + 2)
      if (end === -1) return scan
      pos = end + 1
      continue
    }

    let i = lt + 1
    let isClosing = false
    if (line.charCodeAt(i) === 0x2f) {
      isClosing = true
      i++
    }
    while (isSpace(line.charCodeAt(i))) i++

    const nameStart = i
    while (isTagNameChar(line.charCodeAt(i))) i++
    if (nameStart === i) {
      pos = lt + 1
      continue
    }
    const tagName = line.slice(nameStart, i).toLowerCase()

    while (i < max) {
      const code = line.charCodeAt(i)
      if (scan.quote) {
        if (code === scan.quote) scan.quote = 0
      } else if (code === 0x22 || code === 0x27) {
        scan.quote = code
      } else if (code === 0x3e) {
        break
      }
      i++
    }

    if (i >= max) {
      scan.pendingTag = { name: tagName, isClosing }
      return scan
    }

    let last = i - 1
    while (isSpace(line.charCodeAt(last))) last--
    applyTag(scan, tagName, isClosing, !isClosing && line.charCodeAt(last) === 0x2f)
    pos = i + 1
  }

  return scan
}

function svgBlockRule(state, startLine, endLine, silent) {
  if (state.sCount[startLine] - state.blkIndent >= 4) return false

  const startPos = state.bMarks[startLine] + state.tShift[startLine]
  const firstLine = state.src.slice(startPos, state.eMarks[startLine])
  if (!/^<svg(?=[\s/>]|$)/i.test(firstLine)) return false

  const scan = createScanState()
  let nextLine = startLine

  for (; nextLine < endLine; nextLine++) {
    if (nextLine > startLine && state.sCount[nextLine] < state.blkIndent && !state.isEmpty(nextLine)) {
      return false
    }
    const pos = state.bMarks[nextLine] + state.tShift[nextLine]
    const max = state.eMarks[nextLine]
    scanSvgLine(state.src.slice(pos, max), scan)
    if (scan.depth === 0 && !scan.pendingTag) {
      nextLine++
      break
    }
  }

  if (scan.depth !== 0 || scan.pendingTag) return false
  if (silent) return true

  state.line = nextLine
  const token = state.push('html_block', '', 0)
  token.map = [startLine, nextLine]
  token.content = state.getLines(startLine, nextLine, state.blkIndent, true)
  return true
}

/**
 * markdown-it 插件：让含空行的多行内联 `<svg>...</svg>` 原样作为 HTML 块渲染。
 * @param {import('markdown-it')} md markdown-it 实例
 */
export function svgBlockPlugin(md) {
  md.block.ruler.before('html_block', 'svg_block', svgBlockRule, {
    alt: ['paragraph', 'reference', 'blockquote']
  })
}
