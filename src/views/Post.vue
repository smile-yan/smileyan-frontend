<template>
  <div class="post-detail">
    <div v-if="loading" class="loading">
      <el-skeleton :rows="10" animated />
    </div>
    <template v-else-if="post">
      <div class="post-container">
        <article class="article" ref="articleRef">
          <header class="article-header">
            <h1>{{ post.title }}</h1>
            <div class="article-meta">
              <span>{{ formatDate(post.created_at) }}</span>
              <span class="category" v-if="post.category">{{ post.category.name }}</span>
              <span>阅读 {{ post.view_count }}</span>
            </div>
            <div class="article-tags" v-if="post.tags && post.tags.length">
              <el-tag v-for="tag in post.tags" :key="tag.id" size="small">{{ tag.name }}</el-tag>
            </div>
          </header>
          <div class="article-content" v-html="post.html_content" ref="articleContent"></div>
        </article>

        <!-- 右侧栏：操作按钮 + 目录 + 相关博客 -->
        <aside class="post-side">
          <div class="post-actions">
            <el-button
              v-if="userStore.isLoggedIn && userStore.isAdmin"
              type="primary"
              size="small"
              @click="editPost"
              :icon="Edit"
              title="编辑文章"
            >
              编辑
            </el-button>
            <el-button
              size="small"
              :icon="CopyDocument"
              @click="copyMarkdown"
              title="复制 Markdown 原文"
            >
              复制
            </el-button>
            <el-dropdown trigger="click" @command="handleExport">
              <el-button size="small" :icon="Download" title="导出文章">
                导出
              </el-button>
              <template #dropdown>
                <el-dropdown-menu>
                  <el-dropdown-item command="md">Markdown (.md)</el-dropdown-item>
                  <el-dropdown-item command="html">HTML (.html)</el-dropdown-item>
                  <el-dropdown-item command="pdf">PDF (.pdf)</el-dropdown-item>
                </el-dropdown-menu>
              </template>
            </el-dropdown>
            <el-button
              :type="ttsState !== 'idle' ? 'danger' : 'primary'"
              size="small"
              @click="toggleSpeak"
              circle
              :loading="ttsState === 'loading'"
              :title="ttsState === 'playing' ? '停止朗读' : ttsState === 'loading' ? '正在合成语音…' : '朗读文章'"
            >
              <span v-if="ttsState === 'playing'">■</span>
              <span v-else-if="ttsState === 'idle'">🔊</span>
            </el-button>
          </div>

          <nav class="toc-nav" v-if="toc.length > 0">
            <div class="toc-title">目录</div>
            <ul class="toc-list">
              <li v-for="item in toc" :key="item.id"
                  :class="['toc-item', `toc-level-${item.level}`, { active: activeId === item.id }]">
                <a :href="'#' + item.id" @click.prevent="scrollTo(item.id)">{{ item.text }}</a>
              </li>
            </ul>
          </nav>

          <!-- 相关博客 -->
          <div class="related-posts" v-if="relatedPosts.length > 0">
            <div class="related-title">相关博客</div>
            <ul class="related-list">
              <li v-for="item in relatedPosts" :key="item.id" class="related-item">
                <router-link :to="`/post/${item.slug}`">{{ item.title }}</router-link>
              </li>
            </ul>
            <router-link class="related-all" :to="`/post/${route.params.slug}/related`">
              查看全部
            </router-link>
          </div>
        </aside>
      </div>

      <!-- 评论区域 -->
      <section class="comments-section">
        <h2>评论</h2>
        <div v-if="userStore.isLoggedIn" class="comment-form">
          <el-input
            v-model="newComment"
            type="textarea"
            :rows="3"
            placeholder="写下你的评论..."
          />
          <el-button type="primary" @click="submitComment" :disabled="!newComment.trim()">
            发表评论
          </el-button>
        </div>
        <div v-else class="login-tip">
          <el-button type="primary" @click="$parent.showLogin = true">登录后发表评论</el-button>
        </div>

        <div class="comment-list">
          <div v-for="comment in comments" :key="comment.id" class="comment-item" :id="'comment-' + comment.id">
            <div class="comment-header">
              <img :src="comment.user.avatar || '/default-avatar.png'" class="comment-avatar" />
              <span class="comment-author">{{ comment.user.nickname }}</span>
              <span class="comment-time">{{ formatDate(comment.created_at) }}</span>
            </div>
            <div class="comment-content">{{ comment.content }}</div>
            <div class="comment-actions">
              <el-button link type="primary" @click="showReplyForm(comment.id)" v-if="userStore.isLoggedIn">
                回复
              </el-button>
            </div>
            <!-- 回复列表 -->
            <div v-if="comment.children && comment.children.length" class="reply-list">
              <div v-for="reply in comment.children" :key="reply.id" class="comment-item reply">
                <div class="comment-header">
                  <img :src="reply.user.avatar || '/default-avatar.png'" class="comment-avatar" />
                  <span class="comment-author">{{ reply.user.nickname }}</span>
                  <span class="comment-time">{{ formatDate(reply.created_at) }}</span>
                </div>
                <div class="comment-content">{{ reply.content }}</div>
              </div>
            </div>
          </div>
        </div>
      </section>
    </template>
    <div v-else class="not-found">
      <el-empty description="文章不存在" />
    </div>
  </div>
</template>

<script setup>
import { ref, onMounted, onUnmounted, nextTick, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { useUserStore } from '../store/user'
import { Edit, CopyDocument, Download } from '@element-plus/icons-vue'
import axios from '@/utils/axios'
import { ElMessage } from 'element-plus'
import { initImageViewer as initNativeImageViewer, destroy as destroyNativeViewer } from '@/utils/imageViewer'
import { initSvgViewer as initNativeSvgViewer, destroySvgViewer as destroyNativeSvgViewer } from '@/utils/svgViewer'
import { initPptViewer as initNativePptViewer, destroyPptViewer as destroyNativePptViewer } from '@/utils/pptViewer'
import { typesetMathJax } from '@/utils/mathjax'
import { copyText, exportPostAsMarkdown, exportPostAsHtml, printPost } from '@/utils/postExport'

const route = useRoute()
const router = useRouter()
const userStore = useUserStore()

const post = ref(null)
const comments = ref([])
const loading = ref(true)
const newComment = ref('')
const replyTo = ref(null)
const articleRef = ref(null)
const articleContent = ref(null)
const toc = ref([])
const relatedPosts = ref([])
const activeId = ref('')
const tocLeft = ref(0)
// 朗读状态机：idle -> loading -> playing；ttsSession 持有本次朗读的
// WebSocket / MSE 资源（或降级模式的中止控制器与待播队列），停止/切页时统一清理。
const ttsState = ref('idle')
// 降级模式（不支持 MSE 的浏览器）按 240 字切块请求；流式模式由后端统一切块。
const TTS_FIRST_CHUNK_CHARS = 120
const TTS_CHUNK_CHARS = 240
const TTS_MAX_CHARS = 100000
let ttsAudio = null
let ttsSession = null

// 图片查看器功能 - 使用原生实现
function initImageViewer() {
  console.log('Initializing native image viewer...')

  // 使用 requestAnimationFrame 确保 DOM 完全渲染
  requestAnimationFrame(() => {
    try {
      // 使用原生图片查看器
      initNativeImageViewer('.article-content')
      // 初始化 SVG 放大查看器
      initNativeSvgViewer('.article-content')
      console.log('Native image viewer initialized successfully')
    } catch (e) {
      console.error('Error initializing native image viewer:', e)
    }
  })
}

function stripMarkdown(text) {
  if (!text) return ''
  // 去除 Markdown 标记
  let result = text
  // 去除标题标记 # 等
  result = result.replace(/^#{1,6}\s+/gm, '')
  // 去除加粗 ** 等
  result = result.replace(/\*\*/g, '')
  // 去除斜体 * 等
  result = result.replace(/\*/g, '')
  // 去除行内代码 ` 等
  result = result.replace(/`/g, '')
  // 去除链接文字 [text](url) -> text
  result = result.replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
  // 去除图片 ![alt](url)
  result = result.replace(/!\[[^\]]*\]\([^)]+\)/g, '')
  // 去除分割线 --- 及 Markdown 表格分隔行（如 | --- | :---: | --- |）
  result = result.replace(/^---+$/gm, '')
  result = result.replace(/^[ \t]*\|?[ \t]*:?-+:?[ \t]*(\|[ \t]*:?-+:?[ \t]*)*\|?[ \t]*$/gm, '')
  // 去除围栏代码块、行内代码与数学公式，避免把源码或 LaTeX 命令逐字读出来
  result = result.replace(/```[\s\S]*?```/g, '\n')
  result = result.replace(/\$\$[\s\S]*?\$\$/g, ' ')
  result = result.replace(/\$[^$\n]+\$/g, ' ')
  // 去除列表标记 - 或 * 或数字.
  result = result.replace(/^[\s]*[-*]\s+/gm, '')
  result = result.replace(/^[\s]*\d+\.\s+/gm, '')
  // 去除 SVG 内嵌样式/脚本，再去除 HTML 标签
  result = result.replace(/<(style|script)\b[^>]*>[\s\S]*?<\/\1>/gi, '')
  result = result.replace(/<[^>]+>/g, '')
  // 去除多余空白
  result = result.replace(/\n{3,}/g, '\n\n')
  result = result.trim()
  return result
}

// 纯标点/符号（如表格残片、分割线）没有可发音内容，微软 Edge TTS 会返回空音频。
function isSpeakable(text) {
  return /[\p{L}\p{N}]/u.test(text)
}

// 超长段落优先在句号/问号等句末标点处断开，避免把一句话拦腰切断。
function splitLongParagraph(para, limit) {
  const pieces = []
  let rest = para
  while (rest.length > limit) {
    const window = rest.slice(0, limit)
    const matches = [...window.matchAll(/[。！？；!?;]/g)]
    const last = matches[matches.length - 1]
    const cut = last && last.index >= Math.floor(limit * 0.4) ? last.index + 1 : limit
    pieces.push(rest.slice(0, cut).trim())
    rest = rest.slice(cut).trim()
  }
  if (rest) pieces.push(rest)
  return pieces
}

// 把纯文本切成可发音的小块：首块用 firstMaxChars（1~2 句）尽快开播，
// 其余块合并相邻短段落到 maxChars，减少请求次数同时利用播放时间预取。
function splitSpeakText(text, maxChars, firstMaxChars = maxChars) {
  const chunks = []
  let current = ''
  const flush = () => {
    const trimmed = current.trim()
    if (trimmed && isSpeakable(trimmed)) chunks.push(trimmed)
    current = ''
  }
  for (const paragraph of text.split(/\n+/)) {
    const para = paragraph.trim()
    if (!para) continue
    const limit = chunks.length === 0 ? firstMaxChars : maxChars
    if ((current + '\n' + para).trim().length > limit && current) {
      flush()
    }
    if (para.length > limit) {
      flush()
      const pieces = splitLongParagraph(para, limit)
      const tail = pieces.pop()
      chunks.push(...pieces.filter(isSpeakable))
      current = tail || ''
      continue
    }
    current = current ? `${current}\n${para}` : para
  }
  flush()
  return chunks
}

async function fetchChunkAudio(text, signal) {
  const maxAttempts = 2
  for (let attempt = 1; ; attempt++) {
    try {
      const response = await axios.post('/api/tts', { input: text }, {
        responseType: 'blob',
        timeout: 45000,
        signal
      })
      if (!response.data || response.data.size === 0) {
        throw new Error('Empty audio response')
      }
      return response.data
    } catch (err) {
      // responseType 为 blob 时，后端的 JSON 错误体也在 Blob 里，解析出来便于定位。
      if (err.response?.data instanceof Blob && err.response.data.type.includes('application/json')) {
        try {
          const body = JSON.parse(await err.response.data.text())
          if (body.error) err.message = body.error
        } catch { /* 保留原始错误 */ }
      }
      const status = err.response?.status
      const retryable = !signal.aborted && attempt < maxAttempts && status !== 400 && status !== 429
      if (!retryable) throw err
      console.warn(`TTS request failed (attempt ${attempt}/${maxAttempts}), retrying:`, err)
    }
  }
}

function toggleSpeak() {
  if (ttsState.value !== 'idle') {
    stopSpeaking()
    return
  }
  startSpeaking()
}

function getTtsWsUrl() {
  const base = (import.meta.env.VITE_API_BASE_URL || '').replace(/\/+$/, '')
  const path = base.endsWith('/api') ? `${base}/tts/ws` : `${base}/api/tts/ws`
  if (/^https?:\/\//i.test(path)) {
    return path.replace(/^http/i, 'ws')
  }
  const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:'
  return `${proto}//${window.location.host}${path}`
}

function canUseMseTts() {
  return typeof window.MediaSource !== 'undefined' &&
    window.MediaSource.isTypeSupported('audio/mpeg')
}

function startSpeaking() {
  let text = stripMarkdown(post.value?.content || '')
  if (!text) {
    ElMessage.warning('没有可朗读的内容')
    return
  }
  if (text.length > TTS_MAX_CHARS) {
    text = text.slice(0, TTS_MAX_CHARS)
    ElMessage.warning('文章过长，只朗读开头部分内容')
  }
  if (canUseMseTts()) {
    startStreamingSpeak(text)
  } else {
    startChunkedSpeaking(text)
  }
}

// 流式朗读：单条 WebSocket 发送全文，后端边合成边推送 MP3 帧，
// 前端通过 MSE 边收边播，避免按段发起几十个 HTTP 请求触发 429。
function startStreamingSpeak(text) {
  const session = {
    stopped: false,
    ws: null,
    mediaSource: null,
    sourceBuffer: null,
    objectUrl: null,
    queue: [],
    streamDone: false,
    startedPlayback: false,
    failed: false
  }
  ttsSession = session
  ttsState.value = 'loading'

  let ws
  try {
    ws = new WebSocket(getTtsWsUrl())
  } catch (err) {
    console.error('Failed to open TTS WebSocket:', err)
    ttsSession = null
    ttsState.value = 'idle'
    ElMessage.error('无法连接语音服务，请稍后再试')
    return
  }
  session.ws = ws
  ws.binaryType = 'arraybuffer'

  ttsAudio = new Audio()
  ttsAudio.addEventListener('ended', () => {
    if (!session.stopped) stopSpeaking()
  })
  ttsAudio.addEventListener('error', () => {
    if (!session.stopped) {
      ElMessage.error('语音播放失败')
      stopSpeaking()
    }
  })
  ttsAudio.addEventListener('timeupdate', () => trimMseBuffer(session))

  const fail = (message) => {
    if (session.stopped || session.failed) return
    session.failed = true
    ElMessage.error(message)
    stopSpeaking()
  }

  ws.onopen = () => {
    if (session.stopped) {
      ws.close()
      return
    }
    ws.send(JSON.stringify({ type: 'start', input: text }))
  }

  ws.onmessage = (event) => {
    if (session.stopped) return
    if (typeof event.data === 'string') {
      let msg
      try {
        msg = JSON.parse(event.data)
      } catch {
        return
      }
      if (msg.type === 'started') {
        setupMsePipeline(session)
      } else if (msg.type === 'done') {
        session.streamDone = true
        maybeEndStream(session)
      } else if (msg.type === 'error') {
        fail(msg.status === 429 ? '朗读请求过于频繁，请稍后再试' : (msg.message || '语音合成失败，请稍后再试'))
      }
    } else if (event.data instanceof ArrayBuffer) {
      session.queue.push(new Uint8Array(event.data))
      flushMseQueue(session)
    }
  }

  ws.onerror = () => {
    console.warn('TTS WebSocket encountered an error')
  }

  ws.onclose = () => {
    if (session.stopped || session.streamDone || session.failed) return
    fail(session.startedPlayback ? '语音连接已中断' : '语音合成失败，请稍后再试')
  }
}

function setupMsePipeline(session) {
  const mediaSource = new MediaSource()
  session.mediaSource = mediaSource
  session.objectUrl = URL.createObjectURL(mediaSource)
  mediaSource.addEventListener('sourceopen', () => {
    if (session.stopped || mediaSource.readyState !== 'open') return
    try {
      const sourceBuffer = mediaSource.addSourceBuffer('audio/mpeg')
      session.sourceBuffer = sourceBuffer
      sourceBuffer.addEventListener('updateend', () => {
        flushMseQueue(session)
        maybeEndStream(session)
      })
      sourceBuffer.addEventListener('error', () => {
        if (!session.stopped) {
          ElMessage.error('语音播放失败')
          stopSpeaking()
        }
      })
      flushMseQueue(session)
    } catch (err) {
      console.error('Failed to initialize MSE SourceBuffer:', err)
      if (!session.stopped) {
        ElMessage.error('当前浏览器不支持流式语音播放')
        stopSpeaking()
      }
    }
  }, { once: true })
  ttsAudio.src = session.objectUrl
}

function flushMseQueue(session) {
  const { sourceBuffer, queue } = session
  if (!sourceBuffer || sourceBuffer.updating || session.stopped) return
  if (queue.length === 0) {
    maybeEndStream(session)
    return
  }
  try {
    sourceBuffer.appendBuffer(queue.shift())
  } catch (err) {
    console.error('MSE appendBuffer failed:', err)
    if (!session.stopped) {
      ElMessage.error('语音播放失败')
      stopSpeaking()
    }
    return
  }
  if (!session.startedPlayback) {
    session.startedPlayback = true
    ttsState.value = 'playing'
    ttsAudio.play().catch((err) => {
      console.error('TTS playback failed:', err)
      if (!session.stopped) stopSpeaking()
    })
  }
}

function maybeEndStream(session) {
  if (session.stopped || !session.streamDone || session.queue.length > 0) return
  const { mediaSource, sourceBuffer } = session
  if (!mediaSource || mediaSource.readyState !== 'open') return
  if (sourceBuffer?.updating) return
  try {
    mediaSource.endOfStream()
  } catch (err) {
    console.warn('MSE endOfStream failed:', err)
  }
}

// 播放进度远超缓冲末尾时丢弃已播旧数据，避免长文章在移动端占用过多内存。
function trimMseBuffer(session) {
  const sb = session.sourceBuffer
  if (!sb || sb.updating || sb.buffered.length === 0 || session.stopped) return
  const current = ttsAudio.currentTime
  const end = sb.buffered.end(sb.buffered.length - 1)
  if (end - current > 90 && sb.buffered.start(0) < current - 30) {
    try {
      sb.remove(0, current - 15)
    } catch { /* 忽略清理失败，不影响播放 */ }
  }
}

// 降级方案：不支持 MSE 的浏览器按块请求 HTTP /api/tts。
async function startChunkedSpeaking(text) {
  const chunks = splitSpeakText(text, TTS_CHUNK_CHARS, TTS_FIRST_CHUNK_CHARS)
  if (chunks.length === 0) {
    ElMessage.warning('没有可朗读的内容')
    return
  }
  const session = {
    stopped: false,
    controller: new AbortController(),
    // 已合成待播放的音频 Blob 队列。
    pending: [],
    // 播放速度追上合成速度时为 true，新块到达要立即开播。
    waiting: false
  }
  ttsSession = session
  ttsState.value = 'loading'

  ttsAudio = new Audio()
  ttsAudio.addEventListener('ended', () => {
    if (session.stopped) return
    playNextChunk(session)
  })
  ttsAudio.addEventListener('error', () => {
    if (!session.stopped) {
      ElMessage.error('语音播放失败')
      stopSpeaking()
    }
  })

  const feed = (blob) => {
    const url = URL.createObjectURL(blob)
    session.pending.push(url)
    if (session.waiting) {
      session.waiting = false
      playNextChunk(session)
    }
  }

  try {
    // 首块单独等待，合成完成即刻开播；首块失败则整次朗读失败。
    const first = await fetchChunkAudio(chunks[0], session.controller.signal)
    if (session.stopped) return
    ttsState.value = 'playing'
    feed(first)

    // 剩余块后台逐个预取；单块失败跳过继续播，不中断整篇文章。
    for (let i = 1; i < chunks.length; i++) {
      try {
        const blob = await fetchChunkAudio(chunks[i], session.controller.signal)
        if (session.stopped) return
        feed(blob)
      } catch (err) {
        if (session.stopped || session.controller.signal.aborted) return
        console.warn(`TTS chunk ${i + 1}/${chunks.length} failed, skipped:`, err)
      }
    }
    session.waiting = false
    if (session.pending.length === 0) {
      stopSpeaking()
    } else {
      session.waiting = true
    }
  } catch (err) {
    if (session.stopped || session.controller.signal.aborted) return
    console.error('TTS synthesis failed:', err)
    ElMessage.error(err.response?.status === 429 ? '朗读请求过于频繁，请稍后再试' : '语音合成失败，请稍后再试')
    stopSpeaking()
  }
}

function playNextChunk(session) {
  if (session.stopped) return
  const url = session.pending.shift()
  if (!url) {
    session.waiting = true
    return
  }
  if (ttsAudio.src) {
    URL.revokeObjectURL(ttsAudio.src)
  }
  ttsAudio.src = url
  ttsAudio.play().catch((err) => {
    if (!session.stopped) {
      console.error('TTS playback failed:', err)
      stopSpeaking()
    }
  })
}

function stopSpeaking() {
  const session = ttsSession
  if (!session) return
  session.stopped = true
  if (session.controller) {
    session.controller.abort()
  }
  if (session.ws) {
    session.ws.onmessage = null
    session.ws.onclose = null
    session.ws.onerror = null
    if (session.ws.readyState === WebSocket.OPEN) {
      session.ws.send(JSON.stringify({ type: 'stop' }))
    }
    session.ws.close()
  }
  if (session.mediaSource?.readyState === 'open') {
    try {
      session.mediaSource.endOfStream()
    } catch { /* 已关闭 */ }
  }
  if (session.objectUrl) {
    URL.revokeObjectURL(session.objectUrl)
  }
  if (ttsAudio) {
    ttsAudio.pause()
    if (ttsAudio.src) {
      if (!session.objectUrl) URL.revokeObjectURL(ttsAudio.src)
      ttsAudio.removeAttribute('src')
    }
    ttsAudio.load()
  }
  for (const url of session.pending || []) {
    URL.revokeObjectURL(url)
  }
  ttsSession = null
  ttsState.value = 'idle'
}

function updateTocPosition() {
  if (!articleRef.value) return
  const article = articleRef.value
  const rect = article.getBoundingClientRect()
  // 导航栏的左边位置 = 文章的右边位置 + 20px 间距
  tocLeft.value = rect.right + 20
}

onMounted(async () => {
  await loadPost()
  await loadComments()
  window.addEventListener('scroll', updateActiveToc)
  window.addEventListener('resize', updateTocPosition)
  nextTick(() => {
    updateTocPosition()
  })
})

onUnmounted(() => {
  window.removeEventListener('scroll', updateActiveToc)
  window.removeEventListener('resize', updateTocPosition)
  stopSpeaking()
  destroyNativeViewer()
  destroyNativeSvgViewer()
  destroyNativePptViewer()
})

// Prism 在 index.html 中同步加载，正常情况下立即可用；
// 若网络/插件异常导致尚未挂载，短暂重试，避免代码块永远停留在未高亮状态。
function waitForPrism(timeoutMs = 3000) {
  if (window.Prism) return Promise.resolve(window.Prism)
  return new Promise((resolve) => {
    const start = Date.now()
    const timer = setInterval(() => {
      if (window.Prism) {
        clearInterval(timer)
        resolve(window.Prism)
      } else if (Date.now() - start >= timeoutMs) {
        clearInterval(timer)
        resolve(null)
      }
    }, 100)
  })
}

async function highlightCodeBlocks() {
  const prism = await waitForPrism()
  if (!prism) return
  // 先尝试对每个代码块单独处理，单个代码块失败不影响其余代码块
  const codeBlocks = document.querySelectorAll('.article-content pre code')
  codeBlocks.forEach((block) => {
    try {
      prism.highlightElement(block)
    } catch (e) {
      console.warn('Prism highlight failed for code block:', e)
    }
  })
  // 如果没有找到，再尝试 highlightAll
  if (codeBlocks.length === 0) {
    try {
      prism.highlightAll()
    } catch (e) {
      console.warn('Prism highlightAll failed:', e)
    }
  }
}

function buildToc() {
  if (!articleRef.value) return
  const headings = articleRef.value.querySelectorAll('h1, h2, h3')
  toc.value = []
  headings.forEach((heading, index) => {
    // 生成唯一 ID
    if (!heading.id) {
      heading.id = `heading-${index}`
    }
    toc.value.push({
      id: heading.id,
      text: heading.textContent,
      level: parseInt(heading.tagName[1])
    })
  })
}

function updateActiveToc() {
  if (!articleRef.value) return
  const headings = articleRef.value.querySelectorAll('h1, h2, h3')
  const scrollTop = window.scrollY + 100

  for (let i = headings.length - 1; i >= 0; i--) {
    const heading = headings[i]
    if (heading.offsetTop <= scrollTop) {
      activeId.value = heading.id
      return
    }
  }
  if (headings.length > 0) {
    activeId.value = headings[0].id
  }
}

function scrollTo(id) {
  const el = document.getElementById(id)
  if (el) {
    el.scrollIntoView({ behavior: 'smooth' })
    activeId.value = id
  }
}

async function loadPost() {
  try {
    const res = await axios.get(`/api/posts/${route.params.slug}`)
    post.value = res.data
    loadRelatedPosts()
    // 渲染代码高亮 - 需要等待 v-html 内容渲染完成
    await nextTick()
    setTimeout(async () => {
      // 渲染代码高亮（不阻塞后续目录和图片查看器初始化）
      highlightCodeBlocks()
      // 渲染数学公式：MathJax 脚本 async 加载，可能尚未就绪，等待后再排版
      await typesetMathJax()
      // 构建目录
      buildToc()
      // 初始化图片查看器
      initImageViewer()
      // 初始化 HTML PPT 内嵌播放器
      initNativePptViewer('.article-content')
    }, 200)
  } catch (e) {
    console.error('Failed to load post', e)
  } finally {
    loading.value = false
  }
}

// 相关博客：默认取 5 篇，与"查看全部"页共用同一接口
async function loadRelatedPosts() {
  try {
    const res = await axios.get(`/api/posts/${route.params.slug}/related`, {
      params: { page: 1, page_size: 5 }
    })
    relatedPosts.value = res.data.list || []
  } catch (e) {
    console.error('Failed to load related posts', e)
  }
}

// 相关博客等入口会在文章之间跳转；路由复用组件时需要重新加载
watch(() => route.params.slug, (slug) => {
  if (!slug) return
  stopSpeaking()
  post.value = null
  comments.value = []
  relatedPosts.value = []
  toc.value = []
  activeId.value = ''
  loading.value = true
  window.scrollTo({ top: 0 })
  loadPost()
  loadComments()
})

async function loadComments() {
  try {
    const res = await axios.get('/api/comments', {
      params: { post_id: post.value?.id }
    })
    comments.value = res.data
  } catch (e) {
    console.error('Failed to load comments', e)
  }
}

async function submitComment() {
  if (!newComment.value.trim()) return
  try {
    await axios.post('/api/comments', {
      post_id: post.value.id,
      content: newComment.value,
      parent_id: replyTo.value
    })
    ElMessage.success('评论已提交，等待审核')
    newComment.value = ''
    replyTo.value = null
    await loadComments()
  } catch (e) {
    ElMessage.error(e.response?.data?.error || '评论失败')
  }
}

function showReplyForm(commentId) {
  replyTo.value = commentId
  newComment.value = ''
  ElMessage.info('请在上方输入回复内容')
}

function formatDate(date) {
  return new Date(date).toLocaleDateString('zh-CN')
}

function editPost() {
  const returnUrl = encodeURIComponent(window.location.pathname)
  router.push(`/admin/editor/${post.value.id}?returnUrl=${returnUrl}`)
}

// 复制 Markdown 原文到剪贴板
function copyMarkdown() {
  if (!post.value?.content) {
    ElMessage.warning('没有可复制的 Markdown 内容')
    return
  }
  copyText(post.value.content)
    .then(() => ElMessage.success('Markdown 已复制到剪贴板'))
    .catch(() => ElMessage.error('复制失败，请尝试手动复制'))
}

// 导出：Markdown / HTML / PDF
function handleExport(command) {
  if (!post.value) return
  if (command === 'md') {
    exportPostAsMarkdown(post.value)
    ElMessage.success('已开始下载 Markdown 文件')
  } else if (command === 'html') {
    exportPostAsHtml(post.value)
    ElMessage.success('已开始下载 HTML 文件')
  } else if (command === 'pdf') {
    printPost(post.value)
    ElMessage.info('请在打印对话框中选择"另存为 PDF"')
  }
}
</script>

<style scoped>
.post-detail {
  width: 100%;
}

.post-container {
  display: flex;
  max-width: 1200px;
  margin: 0 auto;
  justify-content: center;
  gap: 40px;
}

.article {
  flex: 1 1 auto;
  min-width: 0;
  max-width: 800px;
}

/* 右侧栏：目录 + 相关博客共用一个 sticky 列
   固定在视口内，高度撑满视口（上下各留 20px），内容过长时整列内部滚动 */
.post-side {
  position: sticky;
  top: 20px;
  align-self: flex-start;
  width: 200px;
  max-height: calc(100vh - 40px);
  display: flex;
  flex-direction: column;
  gap: 16px;
  flex-shrink: 0;
  overflow-y: auto;
}

/* 右侧目录导航 */
.toc-nav {
  flex-shrink: 0;
  padding: 15px;
  background: #fff;
  border: 1px solid #e4e7ed;
  border-radius: 8px;
  box-shadow: 0 4px 12px rgba(0, 0, 0, 0.1);
}

.toc-title {
  font-size: 14px;
  font-weight: 600;
  color: #303133;
  margin-bottom: 10px;
  padding-bottom: 8px;
  border-bottom: 1px solid #e4e7ed;
}

.toc-list {
  list-style: none;
  padding: 0;
  margin: 0;
}

.toc-item {
  margin: 4px 0;
}

.toc-item a {
  display: block;
  color: #606266;
  text-decoration: none;
  font-size: 13px;
  padding: 4px 8px;
  border-radius: 4px;
  transition: all 0.2s;
}

.toc-item a:hover {
  color: #409eff;
  background: #f5f7fa;
}

.toc-item.active a {
  color: #409eff;
  background: #ecf5ff;
  font-weight: 500;
}

.toc-level-1 {
  padding-left: 0;
}

.toc-level-2 {
  padding-left: 12px;
}

.toc-level-3 {
  padding-left: 24px;
}

/* 相关博客卡片：与目录卡片同风格 */
.related-posts {
  flex-shrink: 0;
  padding: 15px;
  background: #fff;
  border: 1px solid #e4e7ed;
  border-radius: 8px;
  box-shadow: 0 4px 12px rgba(0, 0, 0, 0.1);
}

.related-title {
  font-size: 14px;
  font-weight: 600;
  color: #303133;
  margin-bottom: 10px;
  padding-bottom: 8px;
  border-bottom: 1px solid #e4e7ed;
}

.related-list {
  list-style: none;
  padding: 0;
  margin: 0;
}

.related-item {
  margin: 4px 0;
}

.related-item a {
  display: block;
  color: #606266;
  text-decoration: none;
  font-size: 13px;
  line-height: 1.5;
  padding: 4px 8px;
  border-radius: 4px;
  transition: all 0.2s;
}

.related-item a:hover {
  color: #409eff;
  background: #f5f7fa;
}

.related-all {
  display: block;
  margin-top: 8px;
  padding: 4px 8px;
  font-size: 13px;
  color: #409eff;
  text-decoration: none;
  text-align: center;
}

.related-all:hover {
  color: #66b1ff;
}

.article-header {
  margin-bottom: 30px;
}

/* 右侧栏顶部的操作按钮区 */
.post-actions {
  flex-shrink: 0;
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  padding: 12px;
  background: #fff;
  border: 1px solid #e4e7ed;
  border-radius: 8px;
  box-shadow: 0 4px 12px rgba(0, 0, 0, 0.1);
}

/* Element Plus 默认给相邻按钮加左间距，这里由 gap 统一控制 */
.post-actions :deep(.el-button + .el-button) {
  margin-left: 0;
}

.post-actions :deep(.el-dropdown) {
  display: inline-flex;
}

.article-header h1 {
  font-size: 32px;
  margin-bottom: 15px;
}

.article-meta {
  display: flex;
  gap: 20px;
  color: #999;
  font-size: 14px;
}

.category {
  color: #409eff;
}

.article-tags {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 8px;
  margin-top: 10px;
  max-width: 100%;
  min-width: 0;
}

/* 标签允许换行，超长标签名在标签内部折行而不撑破布局 */
.article-tags :deep(.el-tag) {
  max-width: 100%;
  height: auto;
  min-height: 20px;
  padding: 1px 7px;
  line-height: 18px;
  white-space: normal;
  word-break: break-word;
}

.article-content {
  line-height: 1.8;
  font-size: 16px;
  max-width: 100%;
}

/* 文章内容中的图片自适应 */
:deep(.article-content img) {
  max-width: 100%;
  width: 100%;
  height: auto;
  cursor: zoom-in;
  transition: transform 0.3s ease, box-shadow 0.3s ease;
  border-radius: 4px;
}

:deep(.article-content img:hover) {
  transform: scale(1.02);
  box-shadow: 0 4px 12px rgba(0, 0, 0, 0.15);
}

/* 文章内容中的 SVG 可点击放大 */
:deep(.article-content svg[data-svg-viewer-init]) {
  outline: none;
}

:deep(.article-content svg[data-svg-viewer-init]:focus-visible) {
  outline: 2px solid #5b7cfa;
  outline-offset: 4px;
  border-radius: 4px;
}

/* blockquote 样式 */
:deep(.article-blockquote) {
  border-left: 4px solid #409eff;
  margin: 15px 0;
  color: #666;
  overflow: hidden;
}

/* blockquote 内部段落样式 */
:deep(.article-blockquote .article-p) {
  margin: 0;
  padding-left: 15px;
}

/* blockquote 内的链接样式 */
:deep(.article-blockquote .article-link) {
  color: #666 !important;
}

:deep(.article-content code:not(pre code)) {
  color: #2672c5 !important;
}

:deep(.article-h1) {
  margin: 40px 0 20px;
  font-size: 32px;
  padding-bottom: 10px;
  border-bottom: 1px solid #eee;
}

:deep(.article-h2) {
  margin: 35px 0 18px;
  font-size: 26px;
}

:deep(.article-h3) {
  margin: 30px 0 15px;
  font-size: 22px;
}

:deep(.article-h4) {
  margin: 25px 0 12px;
  font-size: 18px;
}

:deep(.article-h5),
:deep(.article-h6) {
  margin: 20px 0 10px;
  font-size: 16px;
}

:deep(.article-p) {
  margin: 15px 0;
}

:deep(strong),
:deep(b) {
  font-weight: 800;
}

:deep(.article-hr) {
  margin: 2px 0;
  border: none;
  border-top: 1px solid #e0e0e0;
}

/* 列表样式 */
:deep(.article-list) {
  margin: 16px 0;
  padding-left: 24px;
}

:deep(.article-list-item) {
  margin: 8px 0;
  line-height: 1.8;
}

/* PrismJS 代码块样式 - Tomorrow Night
   后端输出 <pre class="language-* line-numbers">（无语言时为 <pre class="line-numbers">），
   直接覆盖 .article-content pre，保证 Prism 尚未执行或加载失败时也有深色容器与横向滚动 */
:deep(.article-content pre),
:deep(.code-block) {
  background: #1d1f21;
  border-radius: 5px;
  padding: 15px;
  overflow-x: auto;
  margin: 15px 0;
}

/* 保留行号插件的左侧行号栏宽度（3.8em），避免行号与代码重叠 */
:deep(.article-content pre.line-numbers) {
  padding-left: 3.8em;
}

:deep(.article-content pre code),
:deep(.code-block code) {
  background: none;
  padding: 0;
  font-family: 'JetBrains Mono', 'Monaco', 'Menlo', 'Consolas', monospace;
  font-size: 14px;
}

:deep(.article-image) {
  max-width: 100%;
}

/* 图片标题样式 */
:deep(.article-figure) {
  text-align: center;
  margin: 20px 0;
}

:deep(.article-figure .article-image) {
  max-width: 100%;
}

:deep(.article-figcaption) {
  font-size: 13px;
  color: #666;
  margin-top: 0;
  margin-bottom: 0;
  text-align: center;
}

/* 表格样式 - Typora 风格 */
:deep(.article-table) {
  border-collapse: collapse;
  width: 100%;
  margin: 16px 0;
  font-size: 14px;
  overflow: hidden;
  border-radius: 6px;
  box-shadow: 0 0 0 1px #e5e9f2;
}

:deep(.article-thead) {
  background: #e8eef5 !important;
}

:deep(.article-th),
:deep(.article-td) {
  padding: 16px 20px;
  border: 1px solid #e5e9f2;
  text-align: left;
  line-height: 1.8;
}

:deep(.article-th) {
  font-weight: 600;
  color: #2c3e50;
  background: #e8eef5 !important;
}

:deep(.article-tbody) {
  border-bottom: 1px solid #e5e9f2;
}

:deep(.article-tr) {
  border-bottom: 1px solid #e5e9f2;
}

:deep(.article-tr:nth-child(even)) {
  background: #fafbfc;
}

:deep(.article-tr:hover) {
  background: #f0f4f8;
}

.comments-section {
  margin-top: 50px;
  padding-top: 30px;
  border-top: 1px solid #eee;
}

.comments-section h2 {
  margin-bottom: 20px;
}

.comment-form {
  margin-bottom: 30px;
}

.comment-form .el-button {
  margin-top: 10px;
}

.login-tip {
  margin-bottom: 30px;
}

.comment-list {
  display: flex;
  flex-direction: column;
  gap: 20px;
}

.comment-item {
  padding: 15px;
  background: #f9f9f9;
  border-radius: 8px;
}

.comment-item.reply {
  margin-left: 40px;
  background: #f5f5f5;
}

.comment-header {
  display: flex;
  align-items: center;
  gap: 10px;
  margin-bottom: 10px;
}

.comment-avatar {
  width: 32px;
  height: 32px;
  border-radius: 50%;
}

.comment-author {
  font-weight: 500;
}

.comment-time {
  color: #999;
  font-size: 12px;
}

.comment-content {
  line-height: 1.6;
}

.comment-actions {
  margin-top: 10px;
}

.reply-list {
  margin-top: 15px;
}

.not-found {
  text-align: center;
  padding: 50px;
}

/* 移动端/平板适配：隐藏右侧栏，正文独占一行 */
@media (max-width: 1024px) {
  .post-container {
    flex-direction: column;
    gap: 0;
  }

  .article {
    max-width: 100%;
    width: 100%;
    margin-right: 0;
    padding: 0 15px;
    flex: none;
  }

  .article-header h1 {
    font-size: 24px;
  }

  .article-content {
    font-size: 15px;
  }

  /* 移动端图片自适应 */
  :deep(.article-content img) {
    max-width: 100% !important;
    height: auto !important;
    cursor: zoom-in;
    transition: transform 0.3s ease, box-shadow 0.3s ease;
    border-radius: 4px;
  }

  :deep(.article-content img:hover) {
    transform: scale(1.02);
    box-shadow: 0 4px 12px rgba(0, 0, 0, 0.15);
  }

  :deep(.article-h1) {
    font-size: 24px;
  }

  :deep(.article-h2) {
    font-size: 20px;
  }

  :deep(.article-h3) {
    font-size: 18px;
  }

  /* 移动端：侧栏不再粘性定位，只保留操作按钮并置于正文上方 */
  .post-side {
    position: static;
    order: -1;
    align-self: stretch;
    width: 100%;
    max-height: none;
    overflow: visible;
    margin-bottom: 16px;
    padding: 0 15px;
  }

  .post-side .toc-nav,
  .post-side .related-posts {
    display: none;
  }

  .post-actions {
    padding: 10px;
  }

  .comments-section {
    padding: 0 15px;
  }

  .comment-item.reply {
    margin-left: 20px;
  }
}
</style>