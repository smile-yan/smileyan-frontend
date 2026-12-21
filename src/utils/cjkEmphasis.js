// markdown-it 的 CJK 友好强调（加粗/斜体/删除线）插件。
//
// 标准 CommonMark 的 flanking 规则下，`**` 前面是中文标点、后面紧跟汉字
// （如 `。**下一句`），或者前面是汉字、后面紧跟引号（如 `是**“重点”**`）
// 时不会被识别为强调定界符，导致页面直接显示 `**`。
//
// 这里与后端 comrak 的 `cjk_friendly_emphasis` 扩展保持同一套判定规则，
// 确保编辑器预览与入库后的 `html_content` 渲染结果一致。

const PUNCT_OR_SYMBOL_RE = /[\p{P}\p{S}]/u

// 与 comrak `parser/inlines/cjk.rs` 一致的 CJK 字符范围
const CJK_RE = /[\u1100-\u11ff\u20a9\u2329\u232a\u2630-\u2637\u268a-\u268f\u2e80-\u2e99\u2e9b-\u2ef3\u2f00-\u2fd5\u2ff0-\u303e\u3041-\u3096\u3099-\u30ff\u3105-\u312f\u3131-\u318e\u3190-\u31e5\u31ef-\u321e\u3220-\u3247\u3250-\ua48c\ua490-\ua4c6\ua960-\ua97c\uac00-\ud7a3\ud7b0-\ud7c6\ud7cb-\ud7fb\uf900-\ufaff\ufe10-\ufe19\ufe30-\ufe52\ufe54-\ufe66\ufe68-\ufe6b\uff01-\uffbe\uffc2-\uffc7\uffca-\uffcf\uffd2-\uffd7\uffda-\uffdc\uffe0-\uffe6\uffe8-\uffee\u{16fe0}-\u{16fe4}\u{16ff0}-\u{16ff6}\u{17000}-\u{18cda}\u{18cff}-\u{18d20}\u{18d80}-\u{18df2}\u{18e00}-\u{19191}\u{191a0}-\u{191d2}\u{1aff0}-\u{1aff3}\u{1aff5}-\u{1affb}\u{1affd}-\u{1affe}\u{1b000}-\u{1b128}\u{1b132}\u{1b150}-\u{1b152}\u{1b155}\u{1b164}-\u{1b168}\u{1b170}-\u{1b2fb}\u{1d300}-\u{1d356}\u{1d360}-\u{1d376}\u{1f1ae}\u{1f200}\u{1f202}\u{1f210}-\u{1f219}\u{1f21b}-\u{1f22e}\u{1f230}-\u{1f231}\u{1f237}\u{1f23b}\u{1f240}-\u{1f248}\u{1f260}-\u{1f265}\u{1f7da}\u{20000}-\u{3fffd}]/u

const PUNCT_CACHE = new Map()

function isPunctChar(code) {
  if (code < 128) {
    return (code >= 33 && code <= 47) || (code >= 58 && code <= 64) ||
      (code >= 91 && code <= 96) || (code >= 123 && code <= 126)
  }
  let result = PUNCT_CACHE.get(code)
  if (result === undefined) {
    result = PUNCT_OR_SYMBOL_RE.test(String.fromCodePoint(code))
    PUNCT_CACHE.set(code, result)
  }
  return result
}

function isWhiteSpace(code) {
  if (code >= 0x2000 && code <= 0x200a) return true
  switch (code) {
    case 0x09:
    case 0x0a:
    case 0x0b:
    case 0x0c:
    case 0x0d:
    case 0x20:
    case 0xa0:
    case 0x1680:
    case 0x202f:
    case 0x205f:
    case 0x3000:
      return true
    default:
      return false
  }
}

function isCjk(code) {
  return code >= 0x1100 && CJK_RE.test(String.fromCodePoint(code))
}

function isIdeographicVs(code) {
  return code >= 0xe0100 && code <= 0xe01ef
}

function isNonEmojiGeneralPurposeVs(code) {
  return code >= 0xfe00 && code <= 0xfe0e
}

function isAmbiguousQuote(code) {
  return code === 0x2018 || code === 0x2019 || code === 0x201c || code === 0x201d
}

// 从 pos 向前读取一个完整码点（兼容 UTF-16 代理对），返回 [码点, 起始下标]
function readBefore(src, pos) {
  if (pos < 0) return [0x0a, -1]
  const code = src.charCodeAt(pos)
  if (code >= 0xdc00 && code <= 0xdfff && pos > 0) {
    const high = src.charCodeAt(pos - 1)
    if (high >= 0xd800 && high <= 0xdbff) {
      return [(high - 0xd800) * 0x400 + (code - 0xdc00) + 0x10000, pos - 1]
    }
  }
  return [code, pos]
}

function scanDelimsCjkFriendly(src, start, canSplitWord) {
  const max = src.length
  const marker = src.charCodeAt(start)

  const [lastCharRaw, lastStart] = start > 0 ? readBefore(src, start - 1) : [0x20, -1]
  const lastChar = start > 0 ? lastCharRaw : 0x20
  const [twoBeforeChar] = lastStart >= 0 ? readBefore(src, lastStart - 1) : [0x0a]

  let pos = start
  while (pos < max && src.charCodeAt(pos) === marker) pos++
  const count = pos - start
  const nextChar = pos < max ? src.codePointAt(pos) : 0x20

  const isLastPunctChar = isPunctChar(lastChar)
  const isNextPunctChar = isPunctChar(nextChar)
  const isLastWhiteSpace = isWhiteSpace(lastChar)
  const isNextWhiteSpace = isWhiteSpace(nextChar)

  const lastIsVs = isNonEmojiGeneralPurposeVs(lastChar)
  const leftContextOk = lastIsVs
    ? isCjk(twoBeforeChar) || isPunctChar(twoBeforeChar) ||
      (isAmbiguousQuote(twoBeforeChar) && lastChar === 0xfe01)
    : isCjk(lastChar) || isIdeographicVs(lastChar) || isLastPunctChar

  const rightPunctBlocked = !isCjk(nextChar) && (
    lastIsVs
      ? !isCjk(twoBeforeChar) && isPunctChar(twoBeforeChar) &&
        !(isAmbiguousQuote(twoBeforeChar) && lastChar === 0xfe01)
      : !isCjk(lastChar) && isLastPunctChar
  )

  const leftFlanking = !isNextWhiteSpace && (
    !isNextPunctChar || isLastWhiteSpace || isCjk(nextChar) || leftContextOk
  )
  const rightFlanking = !isLastWhiteSpace && (
    !rightPunctBlocked || isNextWhiteSpace || isNextPunctChar
  )

  return {
    can_open: canSplitWord
      ? leftFlanking
      : leftFlanking && (!rightFlanking || isLastPunctChar),
    can_close: rightFlanking && (canSplitWord || !leftFlanking || isNextPunctChar),
    length: count
  }
}

/**
 * markdown-it 插件：让中文标点旁的 `**` / `*` / `~~` 正常渲染。
 * @param {import('markdown-it')} md markdown-it 实例
 */
export function cjkEmphasisPlugin(md) {
  const BaseState = md.inline.State
  md.inline.State = class CjkFriendlyStateInline extends BaseState {
    scanDelims(start, canSplitWord) {
      return scanDelimsCjkFriendly(this.src, start, canSplitWord)
    }
  }
}
