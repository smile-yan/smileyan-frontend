// SVG 点击放大查看器
// 为容器内的内联 <svg> 元素添加点击弹出放大效果，支持移动端全屏、双指缩放、拖动平移与旋转

let activeModal = null
let activeTrigger = null
let activeContainer = null
let stylesInjected = false

let svgList = []
let currentIndex = 0

let stageEl = null
let canvasEl = null
let captionEl = null
let counterEl = null
let scaleLabelEl = null

let fitWidth = 0
let fitHeight = 0
let currentScale = 1
let currentRotation = 0
let translateX = 0
let translateY = 0

const MIN_SCALE = 1
const MAX_SCALE = 6
const DOUBLE_TAP_SCALE = 2.5
const MOBILE_BREAKPOINT = 768

const pointers = new Map()
let dragStart = null
let pinchStart = null
let lastTap = { time: 0, x: 0, y: 0 }

function injectStyles() {
  if (stylesInjected) return
  stylesInjected = true

  const css = `
    .svg-viewer-overlay {
      position: fixed;
      inset: 0;
      background: rgba(15, 23, 42, 0.76);
      backdrop-filter: blur(6px);
      -webkit-backdrop-filter: blur(6px);
      display: flex;
      align-items: center;
      justify-content: center;
      opacity: 0;
      visibility: hidden;
      transition: opacity 0.28s ease, visibility 0.28s ease;
      z-index: 9999;
      padding: 24px;
      overscroll-behavior: contain;
    }

    .svg-viewer-overlay.active {
      opacity: 1;
      visibility: visible;
    }

    .svg-viewer-content {
      background: #ffffff;
      border-radius: 20px;
      padding: 14px 16px 12px;
      max-width: 92vw;
      max-height: 88vh;
      max-height: 88dvh;
      display: flex;
      flex-direction: column;
      align-items: center;
      position: relative;
      transform: scale(0.94) translateY(12px);
      transition: transform 0.32s cubic-bezier(0.22, 1, 0.36, 1);
      box-shadow: 0 24px 80px rgba(0, 0, 0, 0.28);
      overflow: hidden;
    }

    .svg-viewer-overlay.active .svg-viewer-content {
      transform: scale(1) translateY(0);
    }

    .svg-viewer-header {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
      width: 100%;
      min-height: 20px;
      margin-bottom: 6px;
      flex-shrink: 0;
    }

    .svg-viewer-caption {
      font-size: 13px;
      line-height: 1.4;
      color: #64748b;
      white-space: nowrap;
      overflow: hidden;
      text-overflow: ellipsis;
      min-width: 0;
    }

    .svg-viewer-counter {
      font-size: 12px;
      line-height: 1.4;
      color: #94a3b8;
      font-variant-numeric: tabular-nums;
      white-space: nowrap;
      margin-left: auto;
    }

    .svg-viewer-stage {
      position: relative;
      overflow: hidden;
      touch-action: none;
      -webkit-user-select: none;
      user-select: none;
      flex-shrink: 0;
    }

    .svg-viewer-canvas {
      position: absolute;
      transform-origin: center center;
      will-change: transform;
    }

    .svg-viewer-canvas.is-animating {
      transition: transform 0.24s ease-out;
    }

    .svg-viewer-canvas svg {
      width: 100%;
      height: 100%;
      display: block;
      pointer-events: none;
    }

    .svg-viewer-close {
      position: absolute;
      top: 10px;
      right: 12px;
      width: 36px;
      height: 36px;
      display: flex;
      align-items: center;
      justify-content: center;
      background: rgba(255, 255, 255, 0.92);
      border: 1px solid rgba(15, 23, 42, 0.06);
      border-radius: 50%;
      box-shadow: 0 2px 8px rgba(15, 23, 42, 0.08);
      font-size: 22px;
      line-height: 1;
      color: #5e6f8d;
      cursor: pointer;
      padding: 0;
      transition: color 0.2s, background 0.2s, transform 0.2s;
      z-index: 10;
    }

    .svg-viewer-close:hover {
      color: #1a2634;
      background: #f1f5f9;
      transform: rotate(90deg);
    }

    .svg-viewer-toolbar {
      display: flex;
      align-items: center;
      gap: 4px;
      margin-top: 10px;
      padding: 4px;
      background: #f8fafc;
      border: 1px solid #e2e8f0;
      border-radius: 12px;
      flex-shrink: 0;
    }

    .svg-viewer-toolbar button {
      min-width: 36px;
      height: 32px;
      padding: 0 8px;
      display: inline-flex;
      align-items: center;
      justify-content: center;
      background: transparent;
      border: none;
      border-radius: 8px;
      cursor: pointer;
      font-size: 18px;
      line-height: 1;
      color: #475569;
      transition: background 0.2s, color 0.2s;
      -webkit-tap-highlight-color: transparent;
    }

    .svg-viewer-toolbar button:hover:not(:disabled) {
      background: #e2e8f0;
      color: #0f172a;
    }

    .svg-viewer-toolbar button:disabled {
      opacity: 0.35;
      cursor: not-allowed;
    }

    .svg-viewer-toolbar button[data-action="reset"] {
      font-size: 12px;
      font-variant-numeric: tabular-nums;
      min-width: 52px;
    }

    .svg-viewer-toolbar .svg-viewer-divider {
      width: 1px;
      height: 18px;
      background: #cbd5e1;
      margin: 0 2px;
    }

    @media (max-width: ${MOBILE_BREAKPOINT}px) {
      .svg-viewer-overlay {
        padding: 0;
        background: #ffffff;
      }

      .svg-viewer-content {
        width: 100%;
        height: 100vh;
        height: 100dvh;
        max-width: none;
        max-height: none;
        border-radius: 0;
        padding: 0;
        transform: none;
        box-shadow: none;
      }

      .svg-viewer-overlay.active .svg-viewer-content {
        transform: none;
      }

      .svg-viewer-header {
        position: absolute;
        top: calc(env(safe-area-inset-top, 0px) + 15px);
        left: calc(env(safe-area-inset-left, 0px) + 16px);
        right: calc(env(safe-area-inset-right, 0px) + 64px);
        width: auto;
        min-height: 0;
        margin: 0;
        z-index: 5;
        pointer-events: none;
      }

      .svg-viewer-caption {
        font-size: 13px;
      }

      .svg-viewer-stage {
        flex: 1;
        width: 100%;
        min-height: 0;
        margin-top: calc(env(safe-area-inset-top, 0px) + 54px);
        margin-bottom: calc(env(safe-area-inset-bottom, 0px) + 72px);
      }

      .svg-viewer-close {
        top: calc(env(safe-area-inset-top, 0px) + 10px);
        right: calc(env(safe-area-inset-right, 0px) + 12px);
        width: 40px;
        height: 40px;
        font-size: 24px;
      }

      .svg-viewer-toolbar {
        position: absolute;
        bottom: calc(env(safe-area-inset-bottom, 0px) + 14px);
        left: 50%;
        transform: translateX(-50%);
        margin-top: 0;
        padding: 4px;
        border-radius: 999px;
        background: rgba(255, 255, 255, 0.95);
        backdrop-filter: blur(10px);
        -webkit-backdrop-filter: blur(10px);
        box-shadow: 0 6px 24px rgba(15, 23, 42, 0.14), 0 0 0 1px rgba(15, 23, 42, 0.06);
      }

      .svg-viewer-toolbar button {
        min-width: 42px;
        width: 42px;
        height: 42px;
        padding: 0;
        border-radius: 50%;
        font-size: 22px;
      }

      .svg-viewer-toolbar button[data-action="reset"] {
        font-size: 12px;
        min-width: 48px;
        width: auto;
        padding: 0 4px;
      }
    }

    @media (prefers-reduced-motion: reduce) {
      .svg-viewer-overlay,
      .svg-viewer-content,
      .svg-viewer-canvas.is-animating {
        transition: none;
      }
    }
  `

  const style = document.createElement('style')
  style.textContent = css
  document.head.appendChild(style)
}

function resolveContainer(target) {
  if (typeof target === 'string') return document.querySelector(target)
  if (target && target.nodeType === Node.ELEMENT_NODE) return target
  return null
}

function isZoomableSvg(svg) {
  if (svg.getAttribute('data-svg-viewer-init') === 'true') return true
  // 跳过链接、按钮、MathJax 公式、PPT 播放器及图标库内部的 SVG
  if (svg.closest('a, button, mjx-container, [data-ppt-id], .el-icon')) return false
  const rect = svg.getBoundingClientRect()
  return rect.width >= 24 && rect.height >= 24
}

function collectZoomableSvgs(container) {
  if (!container) return []
  return Array.from(container.querySelectorAll('svg')).filter(isZoomableSvg)
}

/**
 * 初始化 SVG 放大查看器
 * @param {string|Element} target - 容器选择器或容器 DOM 元素
 */
export function initSvgViewer(target) {
  injectStyles()

  const container = resolveContainer(target)
  if (!container) return

  const svgs = container.querySelectorAll('svg:not([data-svg-viewer-init])')
  svgs.forEach(svg => {
    if (svg.closest('a, button, mjx-container, [data-ppt-id], .el-icon')) return
    const rect = svg.getBoundingClientRect()
    if (rect.width < 24 || rect.height < 24) return

    svg.setAttribute('data-svg-viewer-init', 'true')
    svg.style.cursor = 'zoom-in'
    svg.setAttribute('tabindex', '0')
    svg.setAttribute('role', 'button')
  })

  // 使用事件委托，避免编辑器实时预览时重复绑定监听器
  if (container.getAttribute('data-svg-viewer-bound') === 'true') return
  container.setAttribute('data-svg-viewer-bound', 'true')

  container.addEventListener('click', (e) => {
    const svg = e.target.closest && e.target.closest('svg[data-svg-viewer-init]')
    if (!svg || !container.contains(svg)) return
    e.preventDefault()
    e.stopPropagation()
    openModal(svg, container)
  })

  container.addEventListener('keydown', (e) => {
    if (e.key !== 'Enter' && e.key !== ' ') return
    const svg = e.target.closest && e.target.closest('svg[data-svg-viewer-init]')
    if (!svg || !container.contains(svg)) return
    e.preventDefault()
    openModal(svg, container)
  })
}

/**
 * 关闭当前打开的模态框
 */
export function closeSvgModal() {
  if (!activeModal) return

  const modal = activeModal
  const trigger = activeTrigger

  cleanupModalListeners(modal)

  modal.classList.remove('active')
  document.body.style.overflow = ''

  setTimeout(() => {
    if (modal.parentNode) {
      modal.parentNode.removeChild(modal)
    }
    if (activeModal === modal) {
      activeModal = null
      activeTrigger = null
      activeContainer = null
      stageEl = null
      canvasEl = null
      svgList = []
      currentIndex = 0
      pointers.clear()
      dragStart = null
      pinchStart = null
    }
    if (trigger && trigger.isConnected && trigger.focus) {
      trigger.focus()
    }
  }, 300)
}

/**
 * 清理所有状态
 */
export function destroySvgViewer() {
  closeSvgModal()
}

function openModal(svg, container) {
  if (activeModal) {
    cleanupModalListeners(activeModal)
    activeModal.remove()
    document.body.style.overflow = ''
  }

  activeTrigger = svg
  activeContainer = container
  svgList = collectZoomableSvgs(container)
  currentIndex = Math.max(0, svgList.indexOf(svg))
  if (svgList.length === 0) svgList = [svg]

  const overlay = document.createElement('div')
  overlay.className = 'svg-viewer-overlay'
  overlay.setAttribute('role', 'dialog')
  overlay.setAttribute('aria-modal', 'true')
  overlay.setAttribute('aria-label', '矢量图放大预览')

  const content = document.createElement('div')
  content.className = 'svg-viewer-content'

  const header = document.createElement('div')
  header.className = 'svg-viewer-header'
  captionEl = document.createElement('span')
  captionEl.className = 'svg-viewer-caption'
  counterEl = document.createElement('span')
  counterEl.className = 'svg-viewer-counter'
  header.appendChild(captionEl)
  header.appendChild(counterEl)

  stageEl = document.createElement('div')
  stageEl.className = 'svg-viewer-stage'
  canvasEl = document.createElement('div')
  canvasEl.className = 'svg-viewer-canvas'
  stageEl.appendChild(canvasEl)

  const closeBtn = document.createElement('button')
  closeBtn.className = 'svg-viewer-close'
  closeBtn.setAttribute('aria-label', '关闭预览')
  closeBtn.innerHTML = '&#10005;'

  const toolbar = document.createElement('div')
  toolbar.className = 'svg-viewer-toolbar'
  toolbar.setAttribute('role', 'toolbar')
  toolbar.setAttribute('aria-label', '缩放工具栏')

  scaleLabelEl = document.createElement('span')
  scaleLabelEl.className = 'svg-viewer-scale-label'
  scaleLabelEl.textContent = '100%'

  toolbar.appendChild(createToolbarButton('prev', '‹', '上一张'))
  toolbar.appendChild(createToolbarButton('zoomOut', '−', '缩小'))
  const resetBtn = createToolbarButton('reset', '', '适应屏幕')
  resetBtn.appendChild(scaleLabelEl)
  toolbar.appendChild(resetBtn)
  toolbar.appendChild(createToolbarButton('zoomIn', '+', '放大'))
  toolbar.appendChild(createToolbarButton('rotate', '⟳', '旋转 90°'))
  toolbar.appendChild(createToolbarButton('next', '›', '下一张'))

  content.appendChild(header)
  content.appendChild(stageEl)
  content.appendChild(toolbar)
  content.appendChild(closeBtn)
  overlay.appendChild(content)
  document.body.appendChild(overlay)

  activeModal = overlay
  document.body.style.overflow = 'hidden'

  bindModalEvents(overlay, stageEl, toolbar, closeBtn)

  renderCurrentSvg(false)

  requestAnimationFrame(() => {
    if (!activeModal) return
    updateStageAndFit(false)
    overlay.classList.add('active')
    closeBtn.focus()
  })
}

function createToolbarButton(action, text, title) {
  const button = document.createElement('button')
  button.type = 'button'
  button.dataset.action = action
  button.title = title
  button.setAttribute('aria-label', title)
  if (action === 'reset') {
    button.appendChild(document.createTextNode(text))
  } else {
    button.textContent = text
  }
  return button
}

function renderCurrentSvg(animate = false) {
  if (!canvasEl || svgList.length === 0) return

  const svg = svgList[currentIndex]
  canvasEl.replaceChildren(cloneSvg(svg))
  currentScale = 1
  currentRotation = 0
  translateX = 0
  translateY = 0

  const title = getSvgTitle(svg)
  captionEl.textContent = title
  captionEl.style.display = title ? '' : 'none'

  const multiple = svgList.length > 1
  counterEl.textContent = multiple ? `${currentIndex + 1} / ${svgList.length}` : ''
  counterEl.style.display = multiple ? '' : 'none'

  updateStageAndFit(animate)
}

function updateStageAndFit(animate = false) {
  if (!stageEl || !canvasEl || svgList.length === 0) return

  const svg = svgList[currentIndex]
  const ratio = getSvgAspectRatio(svg)
  const isMobile = window.innerWidth <= MOBILE_BREAKPOINT

  let availW
  let availH

  if (isMobile) {
    // 移动端：stage 已通过 flex + margin 避开顶部关闭按钮与底部工具栏
    availW = Math.max(1, stageEl.clientWidth - 12)
    availH = Math.max(1, stageEl.clientHeight - 8)
  } else {
    // 桌面端：根据可用空间计算紧贴图形比例的尺寸，避免大面积留白
    const maxW = Math.min(1100, window.innerWidth * 0.92 - 32)
    const maxH = window.innerHeight * 0.88 - 110
    const size = fitSizeWithin(ratio, maxW, maxH)
    stageEl.style.width = `${Math.round(size.width)}px`
    stageEl.style.height = `${Math.round(size.height)}px`
    availW = size.width
    availH = size.height
  }

  if (isMobile) {
    stageEl.style.width = '100%'
    stageEl.style.height = ''
  }

  const size = fitSizeWithin(ratio, availW, availH)
  fitWidth = size.width
  fitHeight = size.height

  canvasEl.style.width = `${fitWidth}px`
  canvasEl.style.height = `${fitHeight}px`
  canvasEl.style.left = `${(stageEl.clientWidth - fitWidth) / 2}px`
  canvasEl.style.top = `${(stageEl.clientHeight - fitHeight) / 2}px`

  clampTranslation()
  applyTransform(animate)
  updateToolbarState()
}

function fitSizeWithin(ratio, availW, availH) {
  const rotated = currentRotation % 180 !== 0
  // 可视宽高比：旋转 90°/270° 后为原宽高的倒数
  const visRatio = rotated ? 1 / ratio : ratio
  let visW = Math.min(availW, availH * visRatio)
  let visH = visW / visRatio
  if (visH > availH) {
    visH = availH
    visW = visH * visRatio
  }
  // 画布未旋转时的宽高：旋转 90°/270° 后画布宽对应可视高，画布高对应可视宽
  return rotated
    ? { width: Math.max(1, visH), height: Math.max(1, visW) }
    : { width: Math.max(1, visW), height: Math.max(1, visH) }
}

function applyTransform(animate = false) {
  if (!canvasEl) return
  canvasEl.classList.toggle('is-animating', animate)
  canvasEl.style.transform = `translate(${translateX}px, ${translateY}px) rotate(${currentRotation}deg) scale(${currentScale})`
  if (scaleLabelEl) {
    scaleLabelEl.textContent = `${Math.round(currentScale * 100)}%`
  }
}

function updateToolbarState() {
  if (!activeModal) return
  const prevBtn = activeModal.querySelector('button[data-action="prev"]')
  const nextBtn = activeModal.querySelector('button[data-action="next"]')
  if (prevBtn) prevBtn.disabled = svgList.length <= 1 || currentIndex === 0
  if (nextBtn) nextBtn.disabled = svgList.length <= 1 || currentIndex === svgList.length - 1
}

function clampTranslation() {
  if (!stageEl) return
  const rotated = currentRotation % 180 !== 0
  const visW = (rotated ? fitHeight : fitWidth) * currentScale
  const visH = (rotated ? fitWidth : fitHeight) * currentScale
  const limitX = Math.max(0, (visW - stageEl.clientWidth) / 2)
  const limitY = Math.max(0, (visH - stageEl.clientHeight) / 2)
  translateX = Math.min(limitX, Math.max(-limitX, translateX))
  translateY = Math.min(limitY, Math.max(-limitY, translateY))
}

function zoomTo(nextScale, anchorX = 0, anchorY = 0, animate = true) {
  const clamped = Math.min(MAX_SCALE, Math.max(MIN_SCALE, nextScale))
  const ratio = clamped / currentScale
  translateX = anchorX - (anchorX - translateX) * ratio
  translateY = anchorY - (anchorY - translateY) * ratio
  currentScale = clamped
  if (currentScale <= 1.001) {
    currentScale = 1
    translateX = 0
    translateY = 0
  }
  clampTranslation()
  applyTransform(animate)
}

function handleToolbarAction(action) {
  switch (action) {
    case 'prev':
      if (currentIndex > 0) {
        currentIndex--
        renderCurrentSvg(false)
      }
      break
    case 'next':
      if (currentIndex < svgList.length - 1) {
        currentIndex++
        renderCurrentSvg(false)
      }
      break
    case 'zoomIn':
      zoomTo(currentScale * 1.4, 0, 0, true)
      break
    case 'zoomOut':
      zoomTo(currentScale / 1.4, 0, 0, true)
      break
    case 'reset':
      zoomTo(1, 0, 0, true)
      break
    case 'rotate':
      currentRotation = (currentRotation + 90) % 360
      translateX = 0
      translateY = 0
      updateStageAndFit(true)
      break
  }
}

function getStagePoint(clientX, clientY) {
  const rect = stageEl.getBoundingClientRect()
  return {
    x: clientX - (rect.left + rect.width / 2),
    y: clientY - (rect.top + rect.height / 2)
  }
}

function getPointerDistance() {
  const pts = Array.from(pointers.values())
  return Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y)
}

function getPointerMidpoint() {
  const pts = Array.from(pointers.values())
  return getStagePoint((pts[0].x + pts[1].x) / 2, (pts[0].y + pts[1].y) / 2)
}

function safeCapturePointer(pointerId) {
  try {
    stageEl?.setPointerCapture?.(pointerId)
  } catch {
    // 忽略非活跃指针或已释放指针的捕获异常
  }
}

function safeReleasePointer(pointerId) {
  try {
    stageEl?.releasePointerCapture?.(pointerId)
  } catch {
    // 忽略重复释放异常
  }
}

function handlePointerDown(e) {
  if (!stageEl || (e.pointerType === 'mouse' && e.button !== 0)) return
  safeCapturePointer(e.pointerId)
  pointers.set(e.pointerId, { x: e.clientX, y: e.clientY })

  canvasEl?.classList.remove('is-animating')

  if (pointers.size === 1) {
    dragStart = {
      pointerId: e.pointerId,
      startX: e.clientX,
      startY: e.clientY,
      startTx: translateX,
      startTy: translateY,
      time: performance.now(),
      moved: false
    }
    pinchStart = null
  } else if (pointers.size === 2) {
    dragStart = null
    const mid = getPointerMidpoint()
    pinchStart = {
      distance: Math.max(1, getPointerDistance()),
      scale: currentScale,
      midX: mid.x,
      midY: mid.y,
      tx: translateX,
      ty: translateY
    }
  }
}

function handlePointerMove(e) {
  if (!pointers.has(e.pointerId)) return
  pointers.set(e.pointerId, { x: e.clientX, y: e.clientY })

  if (pointers.size >= 2 && pinchStart) {
    e.preventDefault()
    const dist = getPointerDistance()
    const mid = getPointerMidpoint()
    const nextScale = Math.min(MAX_SCALE, Math.max(MIN_SCALE, pinchStart.scale * (dist / pinchStart.distance)))
    const ratio = nextScale / pinchStart.scale
    currentScale = nextScale
    translateX = mid.x - (pinchStart.midX - pinchStart.tx) * ratio
    translateY = mid.y - (pinchStart.midY - pinchStart.ty) * ratio
    clampTranslation()
    applyTransform(false)
  } else if (pointers.size === 1 && dragStart && dragStart.pointerId === e.pointerId) {
    const dx = e.clientX - dragStart.startX
    const dy = e.clientY - dragStart.startY
    if (!dragStart.moved && Math.hypot(dx, dy) > 6) {
      dragStart.moved = true
    }
    if (currentScale > 1) {
      e.preventDefault()
      translateX = dragStart.startTx + dx
      translateY = dragStart.startTy + dy
      clampTranslation()
      applyTransform(false)
    }
  }
}

function handlePointerUp(e) {
  if (!pointers.has(e.pointerId)) return
  const wasPinching = pointers.size >= 2
  pointers.delete(e.pointerId)
  safeReleasePointer(e.pointerId)

  if (wasPinching) {
    lastTap = { time: 0, x: 0, y: 0 }
    if (pointers.size === 1) {
      // 双指变单指时重置拖动起点，避免画面跳动
      const [remainingId, pt] = Array.from(pointers.entries())[0]
      dragStart = {
        pointerId: Number(remainingId),
        startX: pt.x,
        startY: pt.y,
        startTx: translateX,
        startTy: translateY,
        time: performance.now(),
        moved: true
      }
    }
    pinchStart = null
    if (currentScale <= 1.02) zoomTo(1, 0, 0, true)
    return
  }

  if (dragStart && dragStart.pointerId === e.pointerId) {
    const duration = performance.now() - dragStart.time
    const { startX, startY, moved } = dragStart
    dragStart = null

    if (!moved && duration < 350) {
      const now = performance.now()
      const pt = getStagePoint(e.clientX, e.clientY)
      const isDoubleTap = now - lastTap.time < 320 &&
        Math.hypot(e.clientX - lastTap.x, e.clientY - lastTap.y) < 32

      if (isDoubleTap) {
        if (currentScale > 1.05) {
          zoomTo(1, 0, 0, true)
        } else {
          zoomTo(DOUBLE_TAP_SCALE, pt.x, pt.y, true)
        }
        lastTap = { time: 0, x: 0, y: 0 }
      } else {
        lastTap = { time: now, x: e.clientX, y: e.clientY }
      }
    } else if (currentScale === 1 && svgList.length > 1) {
      const dx = e.clientX - startX
      const dy = e.clientY - startY
      if (Math.abs(dx) > 64 && Math.abs(dx) > Math.abs(dy) * 2) {
        handleToolbarAction(dx < 0 ? 'next' : 'prev')
      }
    }
  }
}

function handleWheel(e) {
  if (!stageEl) return
  e.preventDefault()
  const pt = getStagePoint(e.clientX, e.clientY)
  const factor = Math.exp(-e.deltaY * 0.002)
  zoomTo(currentScale * factor, pt.x, pt.y, false)
}

function handleKeydown(e) {
  if (!activeModal) return
  switch (e.key) {
    case 'Escape':
      closeSvgModal()
      break
    case 'ArrowLeft':
      if (currentScale === 1) handleToolbarAction('prev')
      break
    case 'ArrowRight':
      if (currentScale === 1) handleToolbarAction('next')
      break
    case '+':
    case '=':
      zoomTo(currentScale * 1.4, 0, 0, true)
      break
    case '-':
      zoomTo(currentScale / 1.4, 0, 0, true)
      break
    case '0':
      zoomTo(1, 0, 0, true)
      break
  }
}

function preventNativeGesture(e) {
  e.preventDefault()
}

function bindModalEvents(overlay, stage, toolbar, closeBtn) {
  closeBtn.addEventListener('click', (e) => {
    e.stopPropagation()
    closeSvgModal()
  })

  overlay.addEventListener('click', (e) => {
    if (e.target === overlay) closeSvgModal()
  })

  toolbar.addEventListener('click', (e) => {
    const btn = e.target.closest('button[data-action]')
    if (!btn || btn.disabled) return
    e.stopPropagation()
    handleToolbarAction(btn.dataset.action)
  })

  stage.addEventListener('pointerdown', handlePointerDown)
  stage.addEventListener('pointermove', handlePointerMove)
  stage.addEventListener('pointerup', handlePointerUp)
  stage.addEventListener('pointercancel', handlePointerUp)
  stage.addEventListener('wheel', handleWheel, { passive: false })
  stage.addEventListener('contextmenu', preventNativeGesture)
  overlay.addEventListener('gesturestart', preventNativeGesture)
  overlay.addEventListener('gesturechange', preventNativeGesture)
  overlay.addEventListener('gestureend', preventNativeGesture)

  document.addEventListener('keydown', handleKeydown)
  window.addEventListener('resize', handleViewportResize)
  window.addEventListener('orientationchange', handleViewportResize)
}

function cleanupModalListeners(overlay) {
  document.removeEventListener('keydown', handleKeydown)
  window.removeEventListener('resize', handleViewportResize)
  window.removeEventListener('orientationchange', handleViewportResize)
  overlay?.removeEventListener('gesturestart', preventNativeGesture)
  overlay?.removeEventListener('gesturechange', preventNativeGesture)
  overlay?.removeEventListener('gestureend', preventNativeGesture)
}

function handleViewportResize() {
  if (!activeModal || !stageEl) return
  // 旋转或视口变化后重新计算适配尺寸，避免图形被裁切
  updateStageAndFit(false)
}

/**
 * 克隆 SVG 并解决 ID 冲突与尺寸限制问题
 */
function cloneSvg(svg) {
  const clone = svg.cloneNode(true)

  clone.removeAttribute('data-svg-viewer-init')
  clone.removeAttribute('tabindex')
  clone.removeAttribute('role')
  clone.removeAttribute('aria-label')

  // 若原 SVG 没有 viewBox 但有明确宽高，补充 viewBox 以便等比放大
  if (!clone.getAttribute('viewBox')) {
    const w = parseSvgLength(svg.getAttribute('width')) || svg.getBoundingClientRect().width
    const h = parseSvgLength(svg.getAttribute('height')) || svg.getBoundingClientRect().height
    if (w > 0 && h > 0) {
      clone.setAttribute('viewBox', `0 0 ${w} ${h}`)
    }
  }

  // 重写内部 ID，防止与页面中其他 SVG 的渐变/遮罩引用冲突
  const idMap = new Map()
  const uid = 'svgv-' + Date.now() + '-' + Math.random().toString(36).slice(2, 7) + '-'
  let index = 0

  if (clone.id) {
    idMap.set(clone.id, uid + index++)
    clone.id = idMap.get(clone.id)
  }

  clone.querySelectorAll('[id]').forEach(el => {
    const oldId = el.getAttribute('id')
    const newId = uid + index++
    idMap.set(oldId, newId)
    el.setAttribute('id', newId)
  })

  rewriteSvgRefs(clone, idMap)

  // 清除原始尺寸限制，避免页面中的 max-width/height 影响弹出框放大效果
  clone.removeAttribute('width')
  clone.removeAttribute('height')
  clone.style.width = '100%'
  clone.style.height = '100%'
  clone.style.maxWidth = ''
  clone.style.maxHeight = ''
  clone.style.minWidth = ''
  clone.style.minHeight = ''
  clone.style.cursor = 'default'
  clone.style.transition = 'none'
  clone.style.transform = 'none'
  clone.style.animation = 'none'
  clone.style.filter = 'none'
  clone.style.display = 'block'
  clone.setAttribute('preserveAspectRatio', 'xMidYMid meet')

  return clone
}

function parseSvgLength(value) {
  if (!value) return 0
  const trimmed = value.trim()
  if (trimmed.endsWith('%')) return 0
  const num = parseFloat(trimmed)
  return Number.isFinite(num) && num > 0 ? num : 0
}

function getSvgAspectRatio(svg) {
  const viewBox = svg.getAttribute('viewBox')
  if (viewBox) {
    const parts = viewBox.trim().split(/[\s,]+/).map(Number)
    if (parts.length === 4 && parts.every(Number.isFinite) && parts[2] > 0 && parts[3] > 0) {
      return parts[2] / parts[3]
    }
  }
  const w = parseSvgLength(svg.getAttribute('width'))
  const h = parseSvgLength(svg.getAttribute('height'))
  if (w > 0 && h > 0) return w / h
  const rect = svg.getBoundingClientRect()
  if (rect.width > 0 && rect.height > 0) return rect.width / rect.height
  return 16 / 9
}

function rewriteSvgRefs(root, idMap) {
  const rewriteValue = (value) => value.replace(/url\(\s*#([^)\s]+)\s*\)/g, (match, id) => {
    return idMap.has(id) ? `url(#${idMap.get(id)})` : match
  })

  const visit = (el) => {
    Array.from(el.attributes || []).forEach(attr => {
      if (attr.name === 'href' || attr.name === 'xlink:href') {
        const refId = attr.value.startsWith('#') ? attr.value.slice(1) : null
        if (refId && idMap.has(refId)) {
          el.setAttribute(attr.name, `#${idMap.get(refId)}`)
        }
      }
      if (attr.value.includes('url(')) {
        el.setAttribute(attr.name, rewriteValue(attr.value))
      }
    })
    if (el.tagName && el.tagName.toLowerCase() === 'style' && el.textContent.includes('url(')) {
      el.textContent = rewriteValue(el.textContent)
    }
    Array.from(el.children || []).forEach(visit)
  }

  visit(root)
}

function getSvgTitle(svg) {
  const title = svg.querySelector('title')
  if (title && title.textContent.trim()) {
    return title.textContent.trim()
  }
  const ariaLabel = svg.getAttribute('aria-label')
  if (ariaLabel) return ariaLabel
  return ''
}
