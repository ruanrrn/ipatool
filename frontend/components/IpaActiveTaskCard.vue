<template>
  <div class="task-row">
    <div class="task-row__main">
      <AppArtwork
        :src="task.artworkUrl"
        :alt="task.appName"
        :label="task.appName"
        class="task-row__icon"
      />

      <div class="task-row__body">
        <div class="task-row__top">
          <span class="task-row__name">{{ task.appName || '下载任务' }}</span>
          <span
            v-if="task.status !== 'failed' && task.progress !== undefined"
            class="task-row__pct font-mono"
          >
            {{ task.progress }}%
          </span>
        </div>

        <div class="task-row__meta font-mono">
          <span>v{{ task.version || '未知' }}</span>
          <span v-if="task.accountEmail || task.account?.email">· {{ task.accountEmail || task.account?.email }}</span>
          <span v-if="task.fileSize">· {{ formatFileSize(task.fileSize) }}</span>
        </div>

        <!-- Progress Track -->
        <div
          v-if="task.status !== 'failed' && task.progress !== undefined"
          class="task-row__progress"
        >
          <div class="task-track">
            <div
              class="task-track__fill"
              :class="{ 'is-warn': task.stage === 'signing' }"
              :style="{ width: `${Math.min(100, Math.max(0, Number(task.progress || 0)))}%` }"
            />
          </div>
          <div class="task-row__stage">
            {{ localizeProgressStage(task.stage || '下载中') }}
          </div>
        </div>

        <!-- Failed State with Expandable Monospace Log (Opus 5.5 §3) -->
        <div
          v-if="task.error || task.status === 'failed'"
          class="task-row__error-wrap"
        >
          <div class="task-row__error">
            {{ task.error || '下载失败' }}
          </div>
          <button
            type="button"
            class="task-log-toggle"
            @click="showLogs = !showLogs"
          >
            {{ showLogs ? '隐藏日志' : '显示日志' }}
          </button>
        </div>
      </div>

      <div class="task-row__actions">
        <button
          v-if="task.status !== 'failed'"
          type="button"
          class="task-icon-btn"
          :title="paused ? '继续任务' : '暂停任务'"
          @click="emit('toggle-pause', task.id)"
        >
          <SvgIcon
            class="h-3.5 w-3.5"
            :icon="paused ? playIcon : pauseIcon"
          />
        </button>
        <button
          type="button"
          class="task-icon-btn"
          title="从列表移除"
          @click="emit('remove', task.id)"
        >
          <SvgIcon
            class="h-3.5 w-3.5"
            :icon="closeIcon"
          />
        </button>
      </div>
    </div>

    <pre
      v-if="showLogs && (task.error || task.status === 'failed')"
      class="task-log-pre font-mono"
    >{{ diagnosticLog }}</pre>
  </div>
</template>

<script setup>
import { computed, ref } from 'vue'
import AppArtwork from './AppArtwork.vue'
import SvgIcon from './SvgIcon.vue'
import { localizeProgressStage } from '../composables/useDownload.js'
import pauseIcon from '../assets/icons/pause-fill.svg?raw'
import playIcon from '../assets/icons/play-fill.svg?raw'
import closeIcon from '../assets/icons/close.svg?raw'

const props = defineProps({
  task: { type: Object, required: true },
  paused: { type: Boolean, default: false }
})

const emit = defineEmits(['toggle-pause', 'remove'])

const showLogs = ref(false)

const diagnosticLog = computed(() => {
  const t = props.task || {}
  return [
    `task_id: ${t.id || '-'}`,
    `status: ${t.status || 'failed'} | stage: ${t.stage || '-'}`,
    `app: ${t.appName || '-'} (v${t.version || '-'})`,
    `account: ${t.accountEmail || t.account?.email || '-'}`,
    `error: ${t.error || 'unknown error'}`
  ].join('\n')
})

const formatFileSize = (bytes) => {
  if (!bytes) return '未知'
  const units = ['B', 'KB', 'MB', 'GB']
  let value = bytes
  let unitIndex = 0
  while (value >= 1024 && unitIndex < units.length - 1) { value /= 1024; unitIndex += 1 }
  return `${value.toFixed(value >= 100 || unitIndex === 0 ? 0 : 1)} ${units[unitIndex]}`
}
</script>

<style scoped>
.task-row {
  padding: 12px 14px;
  position: relative;
}

.task-row + .task-row::before {
  content: '';
  position: absolute;
  top: 0;
  left: 70px;
  right: 0;
  height: 0.5px;
  background: var(--separator-hairline);
}

.task-row__main {
  display: flex;
  align-items: flex-start;
  gap: 11px;
}

.task-row__icon {
  width: 44px !important;
  height: 44px !important;
  border-radius: 10px !important;
  flex-shrink: 0;
}

.task-row__body {
  flex: 1;
  min-width: 0;
}

.task-row__top {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 8px;
}

.task-row__name {
  font-size: 14.5px;
  font-weight: 600;
  color: var(--label-1);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.task-row__pct {
  font-size: 12px;
  font-weight: 600;
  color: var(--accent-ink);
  flex-shrink: 0;
}

.task-row__meta {
  font-size: 11.5px;
  color: var(--label-2);
  margin-top: 2px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.task-row__progress {
  margin-top: 7px;
}

.task-track {
  height: 4px;
  border-radius: 99px;
  background: var(--fill-3);
  overflow: hidden;
}

.task-track__fill {
  height: 100%;
  border-radius: 99px;
  background: var(--accent);
  transition: width 0.25s ease;
}

.task-track__fill.is-warn {
  background: var(--warning);
}

.task-row__stage {
  font-size: 11px;
  color: var(--label-3);
  margin-top: 4px;
}

.task-row__error-wrap {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  margin-top: 5px;
}

.task-row__error {
  font-size: 12px;
  color: var(--danger-ink);
  min-width: 0;
  flex: 1;
}

.task-log-toggle {
  border: none;
  background: var(--fill-3);
  color: var(--label-2);
  font-size: 11px;
  font-weight: 600;
  padding: 3px 8px;
  border-radius: 6px;
  cursor: pointer;
  flex-shrink: 0;
}

.task-log-pre {
  margin-top: 9px;
  padding: 9px 10px;
  border-radius: 9px;
  background: var(--bg-surface-2);
  color: var(--label-2);
  font-size: 11px;
  line-height: 1.5;
  overflow-x: auto;
  white-space: pre-wrap;
  word-break: break-all;
}

.task-row__actions {
  display: flex;
  gap: 6px;
  flex-shrink: 0;
}

.task-icon-btn {
  width: 30px;
  height: 30px;
  border: none;
  border-radius: var(--r-pill);
  background: var(--fill-3);
  color: var(--label-2);
  display: grid;
  place-items: center;
  cursor: pointer;
}

.task-icon-btn:active {
  background: var(--fill-2);
}
</style>
