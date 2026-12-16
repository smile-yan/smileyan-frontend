// 朗读前的 Markdown 纯文本清洗。
//
// 后端 comrak 未开启数学扩展，公式与内联 SVG 都以原始文本/HTML 保留在
// Markdown 源码里；直接交给 Edge TTS 会把 LaTeX 命令、SVG 内文字以及 `_`、
// `$` 等符号逐字读出来。这里按“先移除代码块、SVG/图片与公式块，再清理行内
// 语法和残留符号”的顺序处理，避免标记符号被当成正文朗读。

// 支持一层括号嵌套的 Markdown 链接/图片地址，如 `![图](a(1).svg "标题")`
const MD_TARGET = String.raw`[^()]*(?:\([^()]*\)[^()]*)*`

const RE_FENCED_CODE = /^(?: {0,3})(`{3,}|~{3,})[^\n]*\n[\s\S]*?^(?: {0,3})\1[ \t]*$/gm
const RE_HTML_COMMENT = /<!--[\s\S]*?-->/g
const RE_SVG_BLOCK = /<svg\b[^>]*>[\s\S]*?<\/svg\s*>/gi
const RE_SVG_SELF_CLOSING = /<svg\b[^>]*\/>/gi
const RE_SVG_EMBED = /<(?:object|iframe)\b[^>]*(?:src|data)=["'][^"']*\.svg(?:[?#][^"']*)?["'][^>]*>[\s\S]*?<\/(?:object|iframe)\s*>/gi
const RE_HTML_MEDIA = /<(?:img|embed|source)\b[^>]*>/gi
const RE_STYLE_SCRIPT = /<(style|script)\b[^>]*>[\s\S]*?<\/\1\s*>/gi
const RE_MD_IMAGE = new RegExp(String.raw`!\[[^\]]*\]\(${MD_TARGET}\)`, 'g')
const RE_MD_REF_IMAGE = /!\[[^\]]*\](?:\[[^\]]*\])?/g
const RE_MD_LINK = new RegExp(String.raw`\[([^\]]+)\]\((${MD_TARGET})\)`, 'g')
const RE_SVG_URL = /https?:\/\/[^\s<>()]+\.svg(?:[?#][^\s<>()]*)?/gi
const RE_TABLE_DIVIDER = /^[ \t]*\|?[ \t]*:?-+:?[ \t]*(\|[ \t]*:?-+:?[ \t]*)*\|?[ \t]*$/gm

/**
 * 把 Markdown 源码清洗为适合朗读的纯文本。
 * 跳过代码块、数学公式、SVG/图片，并去除残留的 `_`、`$` 符号。
 * @param {string} text Markdown 原文
 * @returns {string} 纯文本
 */
export function stripMarkdown(text) {
  if (!text) return ''
  let result = text

  // 代码块需最先移除，否则反引号被清理后就无法区分代码与普通正文
  result = result.replace(RE_FENCED_CODE, '\n')
  result = result.replace(RE_HTML_COMMENT, ' ')
  result = result.replace(RE_STYLE_SCRIPT, ' ')

  // 跳过 SVG 图片：内联 <svg> 整块移除（含内部文字），HTML 图片与 .svg 嵌入一并移除。
  // 行内媒体用空格替换，避免把同一句正文拆成两段。
  result = result.replace(RE_SVG_BLOCK, ' ')
  result = result.replace(RE_SVG_SELF_CLOSING, ' ')
  result = result.replace(RE_SVG_EMBED, ' ')
  result = result.replace(RE_HTML_MEDIA, ' ')

  // 图片必须先于链接处理，否则 `![alt](url)` 会匹配成链接并留下 `!`
  result = result.replace(RE_MD_IMAGE, ' ')
  result = result.replace(RE_MD_REF_IMAGE, ' ')
  result = result.replace(RE_MD_LINK, (match, label, target) => {
    // 指向 .svg 文件的链接同样跳过，普通链接保留可读的文字
    return /\.svg(?:[?#\s)]|$)/i.test(target) ? ' ' : label
  })
  result = result.replace(RE_SVG_URL, ' ')

  // 跳过公式：与 index.html 的 MathJax 配置一致，支持 $...$、$$...$$、\(...\)、\[...\]
  // 转义的 \$ 先按普通符号去掉，避免被误判为公式定界符；行内 $ 采用 Pandoc 规则
  // （开定界符后非空白、闭定界符前非空白且后非数字），防止把 `$5 和 $10` 这类金额当公式吞掉。
  result = result.replace(/\\\$/g, ' ')
  result = result.replace(/\$\$[\s\S]*?\$\$/g, ' ')
  result = result.replace(/\\\[[\s\S]*?\\\]/g, ' ')
  result = result.replace(/\\\([\s\S]*?\\\)/g, ' ')
  result = result.replace(/\$(?=\S)[^$\n]+?(?<=\S)\$(?!\d)/g, ' ')

  // 去除 Markdown 行内标记与结构符号
  result = result.replace(/^#{1,6}\s+/gm, '')
  result = result.replace(/\*\*/g, '')
  result = result.replace(/\*/g, '')
  result = result.replace(/~~/g, '')
  result = result.replace(/`/g, '')
  result = result.replace(/^---+$/gm, '')
  result = result.replace(RE_TABLE_DIVIDER, '')
  result = result.replace(/^[\t ]*[-*+][ \t]+/gm, '')
  result = result.replace(/^[\t ]*\d+\.[ \t]+/gm, '')

  // 去除剩余 HTML 标签，以及残留的 `_`、`$` 符号（用空格分隔避免英文标识符粘连）
  result = result.replace(/<[^>]+>/g, '')
  result = result.replace(/[_$]/g, ' ')

  // 去除纯空白行与多余空白
  result = result.replace(/^[ \t]+$/gm, '')
  result = result.replace(/[ \t]{2,}/g, ' ')
  result = result.replace(/\n{3,}/g, '\n\n')
  return result.trim()
}
