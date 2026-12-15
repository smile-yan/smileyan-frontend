// HTML PPT 内嵌播放器
//
// 文章/页面正文里通过 `<div class="html-ppt" data-ppt-id="ID"></div>` 占位，
// 本模块扫描占位符，调用 `GET /api/html-ppts/{id}` 拉取整份 HTML 幻灯片文件，
// 在前端把其中的 <section>（或 [data-slide]）拆成单页，提供内嵌翻页播放和
// 全屏播放。渲染与交互方式对齐 utils/imageViewer.js / utils/svgViewer.js：
// 对 v-html 渲染后的 DOM 做增强，导出 init/destroy 配对函数。
//
// 幻灯片文件约定：一个完整的 HTML 文档，每张幻灯片是一个顶层 <section>
// （或带 data-slide 属性的元素）；找不到分节时整份文档视为单页。

import axios from '@/utils/axios'

let activeOverlay = null
let overlayKeyHandler = null
let stylesInjected = false

function injectStyles() {
  if (stylesInjected) return
  stylesInjected = true

  const css = `
    .html-ppt-player {
      margin: 24px 0;
      border: 1px solid #e3e9f2;
      border-radius: 12px;
      overflow: hidden;
      background: #ffffff;
      box-shadow: 0 4px 16px rgba(26, 38, 52, 0.06);
    }

    .html-ppt-player-header {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
      padding: 10px 16px;
      background: #f6f9fd;
      border-bottom: 1px solid #e3e9f2;
    }

    .html-ppt-player-title {
      font-size: 14px;
      font-weight: 600;
      color: #1a2634;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }

    .html-ppt-player-count {
      flex-shrink: 0;
      font-size: 13px;
      color: #5e6f8d;
      font-variant-numeric: tabular-nums;
    }

    .html-ppt-player-stage {
      position: relative;
      width: 100%;
      aspect-ratio: 16 / 9;
      background: #0f1620;
    }

    .html-ppt-player-stage iframe {
      position: absolute;
      inset: 0;
      width: 100%;
      height: 100%;
      border: 0;
      display: block;
    }

    .html-ppt-player-toolbar {
      display: flex;
      align-items: center;
      justify-content: center;
      gap: 10px;
      padding: 10px 16px;
      background: #f6f9fd;
      border-top: 1px solid #e3e9f2;
    }

    .html-ppt-btn {
      display: inline-flex;
      align-items: center;
      gap: 6px;
      border: 1px solid #d4ddea;
      background: #ffffff;
      color: #33415c;
      font-size: 13px;
      line-height: 1;
      padding: 7px 14px;
      border-radius: 8px;
      cursor: pointer;
      transition: all 0.2s;
      user-select: none;
    }

    .html-ppt-btn:hover:not(:disabled) {
      border-color: #5b7cfa;
      color: #4a6cf7;
    }

    .html-ppt-btn:disabled {
      opacity: 0.45;
      cursor: not-allowed;
    }

    .html-ppt-btn-primary {
      background: #4a6cf7;
      border-color: #4a6cf7;
      color: #ffffff;
    }

    .html-ppt-btn-primary:hover:not(:disabled) {
      background: #3b5ce0;
      color: #ffffff;
    }

    .html-ppt-card {
      margin: 24px 0;
      border: 1px dashed #c6d2e3;
      border-radius: 12px;
      padding: 24px 20px;
      text-align: center;
      color: #5e6f8d;
      font-size: 14px;
      background: #f9fbfe;
    }

    .html-ppt-card.html-ppt-card-error {
      border-color: #e8b4b4;
      color: #b34747;
      background: #fdf6f6;
    }

    /* ── 全屏播放层 ─────────────────────────── */

    .html-ppt-overlay {
      position: fixed;
      inset: 0;
      height: 100%;
      height: 100dvh;
      background: rgba(10, 16, 26, 0.92);
      display: flex;
      flex-direction: column;
      opacity: 0;
      visibility: hidden;
      transition: opacity 0.3s ease, visibility 0.3s ease;
      z-index: 9999;
    }

    .html-ppt-overlay.active {
      opacity: 1;
      visibility: visible;
    }

    /* 覆盖内嵌卡片样式，让顶栏 / 舞台 / 底栏在视口高度内做纵向 flex 布局 */
    .html-ppt-overlay > .html-ppt-player {
      flex: 1;
      min-height: 0;
      display: flex;
      flex-direction: column;
      margin: 0;
      border: 0;
      border-radius: 0;
      background: transparent;
      box-shadow: none;
    }

    .html-ppt-overlay-header {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 16px;
      padding: 14px 24px;
      color: #e6ecf5;
      background: #0d1522;
      border-bottom: 1px solid rgba(255, 255, 255, 0.14);
      flex-shrink: 0;
    }

    .html-ppt-overlay-title {
      font-size: 18px;
      font-weight: 600;
      color: #ffffff;
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }

    .html-ppt-overlay-count {
      font-size: 14px;
      color: #c3cfdf;
      font-variant-numeric: tabular-nums;
      flex-shrink: 0;
    }

    .html-ppt-overlay-close {
      background: none;
      border: none;
      color: #9fb0c8;
      font-size: 28px;
      line-height: 1;
      cursor: pointer;
      padding: 4px 10px;
      border-radius: 10px;
      transition: all 0.2s;
      flex-shrink: 0;
    }

    .html-ppt-overlay-close:hover {
      color: #ffffff;
      background: rgba(255, 255, 255, 0.12);
    }

    .html-ppt-overlay-stage {
      flex: 1;
      min-height: 0;
      width: 100%;
      display: flex;
      align-items: center;
      justify-content: center;
      padding: 16px 24px;
      box-sizing: border-box;
      container-type: size;
    }

    /* 按可用高度与宽度等比收缩 16:9 舞台，避免窗口较矮时裁掉幻灯片底部 */
    .html-ppt-overlay-stage .html-ppt-player-stage {
      width: min(100%, calc((100dvh - 165px) * 16 / 9), 1600px);
      width: min(100%, calc(100cqh * 16 / 9), 1600px);
      height: auto;
      max-height: none;
      aspect-ratio: 16 / 9;
      border-radius: 8px;
      overflow: hidden;
      box-shadow: 0 24px 80px rgba(0, 0, 0, 0.5);
    }

    .html-ppt-overlay-toolbar {
      display: flex;
      align-items: center;
      justify-content: center;
      gap: 14px;
      padding: 14px 24px calc(20px + env(safe-area-inset-bottom, 0px));
      flex-shrink: 0;
    }

    .html-ppt-overlay .html-ppt-btn {
      background: rgba(255, 255, 255, 0.08);
      border-color: rgba(255, 255, 255, 0.18);
      color: #e6ecf5;
      font-size: 14px;
      padding: 9px 18px;
    }

    .html-ppt-overlay .html-ppt-btn:hover:not(:disabled) {
      background: rgba(255, 255, 255, 0.16);
      border-color: rgba(255, 255, 255, 0.35);
      color: #ffffff;
    }

    .html-ppt-overlay .html-ppt-btn-primary {
      background: #4a6cf7;
      border-color: #4a6cf7;
      color: #ffffff;
    }

    @media (max-width: 640px) {
      .html-ppt-overlay-header {
        padding: 10px 12px;
        gap: 10px;
      }
      .html-ppt-overlay-title {
        font-size: 15px;
      }
      .html-ppt-overlay-stage {
        padding: 8px;
      }
      .html-ppt-overlay-toolbar {
        padding: 10px 12px calc(14px + env(safe-area-inset-bottom, 0px));
        gap: 10px;
      }
    }
  `

  const style = document.createElement('style')
  style.textContent = css
  document.head.appendChild(style)
}

/**
 * 初始化 HTML PPT 内嵌播放器
 * @param {string} containerSelector - 容器选择器，例如 '.article-content'
 */
export function initPptViewer(containerSelector) {
  injectStyles()

  const container = document.querySelector(containerSelector)
  if (!container) return

  const placeholders = container.querySelectorAll('.html-ppt[data-ppt-id]:not([data-ppt-init])')
  placeholders.forEach((placeholder) => {
    placeholder.setAttribute('data-ppt-init', 'true')
    mountPlaceholder(placeholder)
  })
}

/**
 * 关闭全屏播放层并清理状态
 */
export function destroyPptViewer() {
  closeOverlay()
}

/**
 * 把占位符替换为加载卡片并异步拉取 PPT 内容
 */
function mountPlaceholder(placeholder) {
  const pptId = placeholder.getAttribute('data-ppt-id')
  placeholder.appendChild(renderCard('PPT 加载中…（ID: ' + escapeHtml(pptId) + '）'))

  axios
    .get(`/api/html-ppts/${encodeURIComponent(pptId)}`)
    .then((res) => {
      const deck = parseDeck(res.data)
      placeholder.innerHTML = ''
      placeholder.appendChild(buildPlayer(deck, false))
    })
    .catch((err) => {
      console.error('Failed to load HTML PPT', pptId, err)
      placeholder.innerHTML = ''
      placeholder.appendChild(renderCard('PPT 加载失败（ID: ' + escapeHtml(pptId) + '）', true))
    })
}

/**
 * 解析后端返回的整份 HTML，拆出单页幻灯片
 * @returns {{ title: string, headHtml: string, slides: string[] }}
 */
function parseDeck(data) {
  const doc = new DOMParser().parseFromString(data.content || '', 'text/html')

  let slideEls = Array.from(doc.querySelectorAll('section'))
  if (slideEls.length === 0) {
    slideEls = Array.from(doc.querySelectorAll('[data-slide]'))
  }
  const slides = slideEls.length > 0
    ? slideEls.map((el) => el.outerHTML)
    : [doc.body ? doc.body.innerHTML : data.content]

  return {
    title: data.title || '未命名 PPT',
    headHtml: doc.head ? doc.head.innerHTML : '',
    slides: slides.filter((html) => html.trim().length > 0),
  }
}

/**
 * 构造单个幻灯片 iframe 的完整 HTML 文档（页内脚本/样式随页携带）
 */
function slideDocument(deck, index) {
  return (
    '<!DOCTYPE html><html><head><meta charset="utf-8">' +
    deck.headHtml +
    '<style>html,body{margin:0;padding:0;width:100%;height:100%;overflow:hidden;}</style>' +
    '</head><body>' +
    deck.slides[index] +
    '</body></html>'
  )
}

/**
 * 构造播放器 DOM
 * @param {object} deck - parseDeck 的结果
 * @param {boolean} isOverlay - 全屏层使用暗色工具栏布局
 * @param {number} [startIndex] - 起始页（0 基），默认第 1 页
 */
function buildPlayer(deck, isOverlay, startIndex = 0) {
  const state = { index: 0 }

  const player = document.createElement('div')
  player.className = 'html-ppt-player'

  const header = document.createElement('div')
  header.className = isOverlay ? 'html-ppt-overlay-header' : 'html-ppt-player-header'

  const title = document.createElement('span')
  title.className = isOverlay ? 'html-ppt-overlay-title' : 'html-ppt-player-title'
  title.textContent = deck.title

  const count = document.createElement('span')
  count.className = isOverlay ? 'html-ppt-overlay-count' : 'html-ppt-player-count'

  if (isOverlay) {
    const closeBtn = document.createElement('button')
    closeBtn.className = 'html-ppt-overlay-close'
    closeBtn.setAttribute('aria-label', '退出全屏播放')
    closeBtn.innerHTML = '&#10005;'
    closeBtn.addEventListener('click', (e) => {
      e.stopPropagation()
      closeOverlay()
    })
    header.appendChild(title)
    header.appendChild(count)
    header.appendChild(closeBtn)
  } else {
    header.appendChild(title)
    header.appendChild(count)
  }

  const stage = document.createElement('div')
  stage.className = 'html-ppt-player-stage'

  const iframe = document.createElement('iframe')
  iframe.setAttribute('allowfullscreen', '')
  iframe.setAttribute('sandbox', 'allow-scripts allow-same-origin allow-popups')
  stage.appendChild(iframe)

  const toolbar = document.createElement('div')
  toolbar.className = isOverlay ? 'html-ppt-overlay-toolbar' : 'html-ppt-player-toolbar'

  const prevBtn = document.createElement('button')
  prevBtn.className = 'html-ppt-btn'
  prevBtn.innerHTML = '&#8249; 上一页'

  const nextBtn = document.createElement('button')
  nextBtn.className = 'html-ppt-btn'
  nextBtn.innerHTML = '下一页 &#8250;'

  prevBtn.addEventListener('click', () => goTo(state.index - 1))
  nextBtn.addEventListener('click', () => goTo(state.index + 1))

  toolbar.appendChild(prevBtn)
  toolbar.appendChild(nextBtn)

  if (!isOverlay) {
    const fullscreenBtn = document.createElement('button')
    fullscreenBtn.className = 'html-ppt-btn html-ppt-btn-primary'
    fullscreenBtn.innerHTML = '&#x26F6; 全屏播放'
    fullscreenBtn.addEventListener('click', () => openOverlay(deck, state.index))
    toolbar.appendChild(fullscreenBtn)
  }

  function goTo(index) {
    if (index < 0 || index >= deck.slides.length) return
    state.index = index
    iframe.srcdoc = slideDocument(deck, index)
    count.textContent = `${index + 1} / ${deck.slides.length}`
    prevBtn.disabled = index === 0
    nextBtn.disabled = index === deck.slides.length - 1
  }

  player.appendChild(header)
  if (isOverlay) {
    const overlayStage = document.createElement('div')
    overlayStage.className = 'html-ppt-overlay-stage'
    overlayStage.appendChild(stage)
    player.appendChild(overlayStage)
  } else {
    player.appendChild(stage)
  }
  player.appendChild(toolbar)
  goTo(Math.min(Math.max(startIndex, 0), deck.slides.length - 1))

  return player
}

/**
 * 打开全屏播放层，从当前页继续
 */
function openOverlay(deck, startIndex) {
  closeOverlay()

  const overlay = document.createElement('div')
  overlay.className = 'html-ppt-overlay'
  overlay.setAttribute('role', 'dialog')
  overlay.setAttribute('aria-modal', 'true')
  overlay.setAttribute('aria-label', 'PPT 全屏播放')

  overlay.appendChild(buildPlayer(deck, true, startIndex))
  document.body.appendChild(overlay)
  document.body.style.overflow = 'hidden'
  activeOverlay = overlay

  requestAnimationFrame(() => {
    overlay.classList.add('active')
  })

  overlayKeyHandler = (e) => {
    if (e.key === 'Escape') {
      closeOverlay()
      return
    }
    if (e.key === 'ArrowLeft') {
      clickToolbarButton(overlay, 0)
    } else if (e.key === 'ArrowRight' || e.key === ' ') {
      clickToolbarButton(overlay, 1)
      e.preventDefault()
    }
  }
  document.addEventListener('keydown', overlayKeyHandler)
}

function clickToolbarButton(overlay, btnIndex) {
  const toolbar = overlay.querySelector('.html-ppt-overlay-toolbar')
  if (!toolbar) return
  const btn = toolbar.querySelectorAll('.html-ppt-btn')[btnIndex]
  if (btn && !btn.disabled) btn.click()
}

function closeOverlay() {
  if (overlayKeyHandler) {
    document.removeEventListener('keydown', overlayKeyHandler)
    overlayKeyHandler = null
  }
  if (!activeOverlay) return

  const overlay = activeOverlay
  activeOverlay = null
  overlay.classList.remove('active')
  document.body.style.overflow = ''

  setTimeout(() => {
    if (overlay.parentNode) {
      overlay.parentNode.removeChild(overlay)
    }
  }, 300)
}

function renderCard(text, isError = false) {
  const card = document.createElement('div')
  card.className = 'html-ppt-card' + (isError ? ' html-ppt-card-error' : '')
  card.textContent = text
  return card
}

function escapeHtml(value) {
  return String(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
}
