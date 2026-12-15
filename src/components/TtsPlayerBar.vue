<template>
  <div class="tts-player-bar" role="region" aria-label="朗读播放器">
    <el-button
      class="tts-play-btn"
      type="primary"
      circle
      :icon="state === 'playing' ? VideoPause : VideoPlay"
      :loading="state === 'loading'"
      :title="state === 'playing' ? '暂停' : '播放'"
      @click="$emit('toggle')"
    />
    <el-button
      class="tts-stop-btn"
      circle
      title="停止朗读"
      @click="$emit('stop')"
    >
      <span class="tts-stop-icon">■</span>
    </el-button>

    <div class="tts-track-info">
      <span class="tts-title" :title="title">{{ title }}</span>
      <span v-if="state === 'loading' || seeking" class="tts-status">
        {{ seeking ? '正在跳转…' : '正在合成语音…' }}
      </span>
      <span v-else-if="state === 'paused'" class="tts-status">已暂停</span>
    </div>

    <span class="tts-time">{{ formatTime(displayTime) }}</span>
    <el-slider
      class="tts-slider"
      :model-value="displayTime"
      :min="0"
      :max="Math.max(duration, 1)"
      :step="0.1"
      :show-tooltip="false"
      aria-label="播放进度"
      @input="onSliderInput"
      @change="onSliderChange"
    />
    <span class="tts-time">{{ estimated ? '~' : '' }}{{ formatTime(duration) }}</span>
  </div>
</template>

<script setup>
import { computed, ref } from 'vue'
import { VideoPlay, VideoPause } from '@element-plus/icons-vue'

const props = defineProps({
  state: { type: String, default: 'loading' },
  currentTime: { type: Number, default: 0 },
  duration: { type: Number, default: 0 },
  estimated: { type: Boolean, default: true },
  seeking: { type: Boolean, default: false },
  title: { type: String, default: '' }
})

const emit = defineEmits(['toggle', 'stop', 'seek'])

const dragging = ref(false)
const dragValue = ref(0)

const displayTime = computed(() =>
  dragging.value ? dragValue.value : Math.min(props.currentTime, props.duration || 0)
)

function onSliderInput(value) {
  dragging.value = true
  dragValue.value = value
}

function onSliderChange(value) {
  dragging.value = false
  emit('seek', value)
}

function formatTime(seconds) {
  const total = Math.max(0, Math.floor(Number(seconds) || 0))
  const h = Math.floor(total / 3600)
  const m = Math.floor((total % 3600) / 60)
  const s = total % 60
  const mm = String(m).padStart(2, '0')
  const ss = String(s).padStart(2, '0')
  return h > 0 ? `${h}:${mm}:${ss}` : `${mm}:${ss}`
}
</script>

<style scoped>
.tts-player-bar {
  position: fixed;
  left: 50%;
  bottom: 20px;
  transform: translateX(-50%);
  z-index: 2000;
  display: flex;
  align-items: center;
  gap: 12px;
  width: min(760px, calc(100vw - 32px));
  padding: 10px 16px;
  background: #fff;
  border: 1px solid #e4e7ed;
  border-radius: 12px;
  box-shadow: 0 8px 28px rgba(0, 0, 0, 0.16);
}

.tts-play-btn,
.tts-stop-btn {
  flex-shrink: 0;
}

.tts-play-btn + .tts-stop-btn {
  margin-left: -6px;
}

.tts-stop-icon {
  font-size: 11px;
  line-height: 1;
}

.tts-track-info {
  display: flex;
  flex-direction: column;
  min-width: 0;
  width: 160px;
  flex-shrink: 1;
}

.tts-title {
  font-size: 13px;
  font-weight: 500;
  color: #303133;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.tts-status {
  font-size: 11px;
  color: #909399;
  margin-top: 2px;
}

.tts-time {
  flex-shrink: 0;
  font-size: 12px;
  font-variant-numeric: tabular-nums;
  color: #606266;
}

.tts-slider {
  flex: 1;
  min-width: 80px;
}

@media (max-width: 640px) {
  .tts-player-bar {
    left: 10px;
    right: 10px;
    bottom: calc(env(safe-area-inset-bottom, 0px) + 10px);
    transform: none;
    width: auto;
    gap: 8px;
    padding: 8px 10px;
  }

  .tts-track-info {
    display: none;
  }
}
</style>
