<template>
  <article
    class="ipa-card"
    :class="{ 'is-selected': selected }"
  >
    <!-- Full-Width Header (resolves mobile 4-icon crowding, title width ~280pt) -->
    <div class="ipa-card__head">
      <label
        v-if="selectable"
        class="ipa-check"
        @click.stop
      >
        <input
          type="checkbox"
          :checked="selected"
          @change="emit('toggle-select', item.id)"
        >
      </label>

      <AppArtwork
        :src="item.artworkUrl"
        :alt="item.appName"
        :label="item.appName"
        class="ipa-card__icon"
      />

      <div class="ipa-card__info">
        <div class="ipa-card__name">
          {{ item.appName || item.fileName || '未知应用' }}
        </div>
        <div class="ipa-card__meta font-mono">
          <span>v{{ item.version || '未知' }}</span>
          <span>· {{ formatFileSize(item.fileSize) }}</span>
          <span v-if="formattedDate">· {{ formattedDate }}</span>
        </div>
        <div
          v-if="item.bundleId"
          class="ipa-card__bundle font-mono"
        >
          {{ item.bundleId }}
        </div>
      </div>
    </div>

    <!-- Live Upload Progress Track -->
    <div
      v-if="isUploading"
      class="ipa-progress-track"
    >
      <div
        class="ipa-progress-fill"
        :style="{ width: `${Math.min(100, Math.max(4, uploadProgress))}%` }"
      />
    </div>

    <!-- Failure Reason Footnote (Opus 5.5 §2.3) -->
    <div
      v-if="isUploadFailed"
      class="ipa-error-footnote"
    >
      备份失败：{{ uploadState?.error || '请检查 WebDAV 连接与目录权限后重试' }}
    </div>

    <!-- 3-Segment Action Footer: [Primary Install] [WebDAV State] [...] -->
    <div class="ipa-card__foot">
      <button
        v-if="item.otaInstallable && item.installUrl"
        type="button"
        class="ipa-btn ipa-btn--primary"
        @click="emit('install', item)"
      >
        <SvgIcon
          class="h-3.5 w-3.5"
          :icon="layersIcon"
        />
        <span>安装</span>
      </button>
      <button
        v-else
        type="button"
        class="ipa-btn ipa-btn--primary"
        @click="emit('download', item.downloadUrl)"
      >
        <SvgIcon
          class="h-3.5 w-3.5"
          :icon="downloadIcon"
        />
        <span>下载 IPA</span>
      </button>

      <!-- WebDAV Secondary Button State Machine (hidden if WebDAV not configured) -->
      <template v-if="webdavConfigured">
        <button
          v-if="isUploading"
          type="button"
          class="ipa-btn ipa-btn--secondary font-mono"
          disabled
        >
          <SvgIcon
            class="h-3.5 w-3.5 webdav-spin"
            :icon="spinnerIcon"
          />
          <span>{{ uploadProgress }}%</span>
        </button>

        <button
          v-else-if="isUploadFailed"
          type="button"
          class="ipa-btn ipa-btn--danger-soft"
          @click="emit('upload-webdav', item)"
        >
          <span>重试</span>
        </button>

        <button
          v-else-if="isUploaded"
          type="button"
          class="ipa-btn ipa-btn--synced"
          title="已备份到 WebDAV（点击可查看路径或重新上传）"
          @click="emit('upload-webdav', item)"
        >
          <SvgIcon
            class="h-3.5 w-3.5"
            :icon="checkIcon"
          />
          <span>已备份</span>
        </button>

        <button
          v-else
          type="button"
          class="ipa-btn ipa-btn--secondary"
          @click="emit('upload-webdav', item)"
        >
          <SvgIcon
            class="h-3.5 w-3.5"
            :icon="cloudUploadIcon"
          />
          <span>备份</span>
        </button>
      </template>

      <!-- Overflow Trigger -> Native UActionSheet (zero card reflow jitter!) -->
      <button
        type="button"
        class="ipa-btn ipa-btn--more"
        aria-label="更多操作"
        title="更多操作"
        @click="emit('open-menu', item)"
      >
        <svg
          class="h-4 w-4"
          viewBox="0 0 24 24"
          fill="currentColor"
          aria-hidden="true"
        >
          <circle
            cx="5"
            cy="12"
            r="2"
          />
          <circle
            cx="12"
            cy="12"
            r="2"
          />
          <circle
            cx="19"
            cy="12"
            r="2"
          />
        </svg>
      </button>
    </div>
  </article>
</template>

<script setup>
import { computed } from 'vue'
import AppArtwork from './AppArtwork.vue'
import SvgIcon from './SvgIcon.vue'
import checkIcon from '../assets/icons/check.svg?raw'
import cloudUploadIcon from '../assets/icons/cloud-upload.svg?raw'
import downloadIcon from '../assets/icons/download.svg?raw'
import layersIcon from '../assets/icons/layers.svg?raw'
import spinnerIcon from '../assets/icons/spinner.svg?raw'

const props = defineProps({
  item: { type: Object, required: true },
  webdavUpload: { type: Object, default: null },
  webdavConfigured: { type: Boolean, default: true },
  selectable: { type: Boolean, default: false },
  selected: { type: Boolean, default: false }
})

const emit = defineEmits(['download', 'install', 'upload-webdav', 'remove', 'open-menu', 'toggle-select'])

const uploadState = computed(() => props.webdavUpload || props.item?.webdavUpload || null)
const isUploading = computed(() => uploadState.value?.status === 'uploading')
const isUploaded = computed(() => uploadState.value?.status === 'completed')
const isUploadFailed = computed(() => uploadState.value?.status === 'failed')
const uploadProgress = computed(() => Number(uploadState.value?.progress ?? 0))

const formattedDate = computed(() => {
  const raw = props.item?.createdAt || props.item?.created_at || props.item?.modifiedAt || ''
  if (!raw) return ''
  const d = new Date(raw)
  if (Number.isNaN(d.getTime())) return ''
  const m = String(d.getMonth() + 1).padStart(2, '0')
  const day = String(d.getDate()).padStart(2, '0')
  return `${m}-${day}`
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
.ipa-card {
  background: var(--bg-surface);
  border-radius: var(--r-lg);
  padding: 14px;
  transition: box-shadow var(--dur-fast) ease;
}

.ipa-card.is-selected {
  box-shadow: 0 0 0 1.5px var(--accent);
}

.ipa-card__head {
  display: flex;
  align-items: center;
  gap: 12px;
}

.ipa-check {
  display: inline-flex;
  align-items: center;
  cursor: pointer;
}

.ipa-check input {
  width: 17px;
  height: 17px;
  accent-color: var(--accent);
  cursor: pointer;
}

.ipa-card__icon {
  width: 50px !important;
  height: 50px !important;
  border-radius: 12px !important;
  flex-shrink: 0;
}

.ipa-card__info {
  flex: 1;
  min-width: 0;
}

.ipa-card__name {
  font-size: 15.5px;
  font-weight: 600;
  color: var(--label-1);
  line-height: 1.25;
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow: hidden;
}

.ipa-card__meta {
  display: flex;
  flex-wrap: wrap;
  gap: 4px;
  font-size: 12px;
  color: var(--label-2);
  margin-top: 3px;
}

.ipa-card__bundle {
  font-size: 11px;
  color: var(--label-3);
  margin-top: 2px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.ipa-progress-track {
  height: 4px;
  border-radius: 99px;
  background: var(--fill-3);
  overflow: hidden;
  margin-top: 10px;
}

.ipa-progress-fill {
  height: 100%;
  border-radius: 99px;
  background: var(--success);
  transition: width 0.25s ease;
}

.ipa-error-footnote {
  margin-top: 8px;
  font-size: 12px;
  color: var(--danger-ink);
  line-height: 1.4;
}

.ipa-card__foot {
  margin-top: 12px;
  padding-top: 10px;
  border-top: 0.5px solid var(--separator-hairline);
  display: flex;
  align-items: center;
  gap: 8px;
}

.ipa-btn {
  position: relative;
  height: 36px;
  padding: 0 12px;
  border-radius: var(--r-sm);
  border: none;
  font-size: 13.5px;
  font-weight: 600;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 5px;
  cursor: pointer;
  white-space: nowrap;
  transition: transform var(--dur-fast) var(--ease-ios), opacity var(--dur-fast) ease;
}

.ipa-btn::before {
  content: '';
  position: absolute;
  inset: -4px 0;
}

.ipa-btn:active:not(:disabled) {
  transform: scale(0.97);
}

.ipa-btn:disabled {
  opacity: 0.65;
  cursor: default;
}

.ipa-btn--primary {
  flex: 1;
  background: var(--accent);
  color: var(--on-accent);
}

.ipa-btn--secondary {
  background: var(--fill-3);
  color: var(--accent-ink);
}

.ipa-btn--danger-soft {
  background: var(--danger-tint);
  color: var(--danger-ink);
}

.ipa-btn--synced {
  background: transparent;
  color: var(--label-2);
  font-weight: 500;
  padding: 0 8px;
}

.ipa-btn--more {
  width: 36px;
  padding: 0;
  background: var(--fill-3);
  color: var(--label-2);
  flex-shrink: 0;
}

.webdav-spin {
  animation: wd-spin 1s linear infinite;
}

@keyframes wd-spin {
  to { transform: rotate(360deg); }
}
</style>
