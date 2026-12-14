<template>
  <div class="queue-item queue-item--done">
    <!-- Icon -->
    <AppArtwork
      :src="item.artworkUrl"
      :alt="item.appName"
      :label="item.appName"
      class="queue-item__icon"
    />

    <!-- Info -->
    <div class="queue-item__info">
      <div class="queue-item__name">
        {{ item.appName }}
      </div>
      <div class="queue-item__meta">
        <span>v{{ item.version || '未知' }}</span>
        <span>{{ formatFileSize(item.fileSize) }}</span>
        <span
          v-if="isUploading"
          class="queue-item__webdav queue-item__webdav--uploading"
        >
          WebDAV {{ uploadProgress }}%
        </span>
        <span
          v-else-if="isUploaded"
          class="queue-item__webdav queue-item__webdav--done"
        >
          已上传 WebDAV
        </span>
        <span
          v-else-if="isUploadFailed"
          class="queue-item__webdav queue-item__webdav--error"
          :title="uploadState?.error || 'WebDAV 上传失败'"
        >
          WebDAV 失败
        </span>
      </div>
    </div>

    <!-- Actions -->
    <div class="queue-item__actions">
      <button
        class="q-btn q-btn--download"
        title="下载"
        @click="emit('download', item.downloadUrl)"
      >
        <SvgIcon
          class="h-[14px] w-[14px]"
          :icon="downloadIcon"
        />
      </button>
      <button
        v-if="item.otaInstallable && item.installUrl"
        class="q-btn q-btn--install"
        title="安装"
        @click="emit('install', item.installUrl)"
      >
        <SvgIcon
          class="h-[14px] w-[14px]"
          :icon="layersIcon"
        />
      </button>
      <button
        class="q-btn q-btn--webdav"
        :class="{
          'q-btn--webdav-uploading': isUploading,
          'q-btn--webdav-done': isUploaded,
          'q-btn--webdav-error': isUploadFailed
        }"
        :disabled="isUploading"
        :title="uploadButtonTitle"
        :aria-label="uploadButtonTitle"
        @click="emit('upload-webdav', item)"
      >
        <SvgIcon
          v-if="isUploading"
          class="h-[14px] w-[14px] webdav-spin"
          :icon="spinnerIcon"
        />
        <SvgIcon
          v-else-if="isUploaded"
          class="h-[14px] w-[14px]"
          :icon="checkIcon"
        />
        <SvgIcon
          v-else
          class="h-[14px] w-[14px]"
          :icon="cloudUploadIcon"
        />
      </button>
      <button
        class="q-btn q-btn--danger"
        title="删除"
        @click="emit('remove', item)"
      >
        <SvgIcon
          class="h-[14px] w-[14px]"
          :icon="trashIcon"
        />
      </button>
    </div>
  </div>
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
import trashIcon from '../assets/icons/trash.svg?raw'

const props = defineProps({
  item: { type: Object, required: true },
  webdavUpload: { type: Object, default: null }
})

const emit = defineEmits(['download', 'install', 'upload-webdav', 'remove'])

const uploadState = computed(() => props.webdavUpload || props.item?.webdavUpload || null)
const isUploading = computed(() => uploadState.value?.status === 'uploading')
const isUploaded = computed(() => uploadState.value?.status === 'completed')
const isUploadFailed = computed(() => uploadState.value?.status === 'failed')
const uploadProgress = computed(() => Number(uploadState.value?.progress ?? 0))

const uploadButtonTitle = computed(() => {
  if (isUploading.value) return `WebDAV 上传中（${uploadProgress.value}%）`
  if (isUploaded.value) return '已上传到 WebDAV（点击可重新上传）'
  if (isUploadFailed.value) {
    return `WebDAV 上传失败：${uploadState.value?.error || '点击重试'}`
  }
  return '上传到 WebDAV'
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
.dark .queue-item--done {
 background: var(--color-surface);
 border-color: var(--color-surface-muted);
}

/* Queue Item */
.queue-item {
 display: flex;
 align-items: center;
 gap: 12px;
 padding: 12px;
 background: var(--color-surface);
 border: 1px solid var(--color-border);
 border-radius: var(--radius-xl);
 transition: opacity 0.2s ease;
}
.queue-item:active {
 opacity: 0.8;
}
.dark .queue-item {
 background: var(--color-surface);
 border-color: var(--color-surface-muted);
}

/* Icon container — override AppArtwork sizing */
.queue-item__icon {
  width: 44px !important;
  height: 44px !important;
  border-radius: var(--radius-lg) !important;
  flex-shrink: 0;
}

/* Info area */
.queue-item__info {
  flex: 1;
  min-width: 0;
}

.queue-item__name {
 font-size: var(--font-size-body);
 font-weight: 600;
 color: var(--color-text);
 white-space: nowrap;
 overflow: hidden;
 text-overflow: ellipsis;
}
.dark .queue-item__name {
 color: var(--color-text);
}

.queue-item__meta {
 display: flex;
 flex-wrap: wrap;
 column-gap: 10px;
 row-gap: 2px;
 font-size: var(--font-size-micro);
 color: var(--color-text-muted);
 margin-top: 2px;
}
.dark .queue-item__meta {
 color: var(--color-text-muted);
}

.queue-item__webdav {
  font-weight: 500;
  white-space: nowrap;
}
.queue-item__webdav--uploading {
  color: var(--color-blue);
}
.queue-item__webdav--done {
  color: var(--color-success);
}
.queue-item__webdav--error {
  color: var(--color-danger);
}

/* Actions */
.queue-item__actions {
  display: flex;
  gap: 4px;
  flex-shrink: 0;
}

/* Action button base */
.q-btn {
 width: 32px;
 height: 32px;
 border-radius: var(--radius-base);
 border: 1px solid var(--color-border);
 background: var(--color-surface);
 color: var(--color-text-muted);
 font-size: var(--font-size-body);
 display: flex;
 align-items: center;
 justify-content: center;
 cursor: pointer;
 transition: all 0.2s ease;
 -webkit-tap-highlight-color: transparent;
 touch-action: manipulation;
 user-select: none;
 -webkit-user-select: none;
 padding: 0;
 position: relative;
}

@media (pointer: coarse) {
  .q-btn::before {
    content: '';
    position: absolute;
    top: 50%;
    left: 50%;
    transform: translate(-50%, -50%);
    min-width: 44px;
    min-height: 44px;
    width: 100%;
    height: 100%;
  }
}
.dark .q-btn {
 background: var(--color-surface);
 border-color: var(--color-surface-muted);
 color: var(--color-text-muted);
}
.q-btn:active {
  opacity: 0.7;
}

.q-btn--download {
  color: var(--color-primary);
  border-color: var(--color-primary-border);
}
.dark .q-btn--download {
  color: var(--color-primary);
  border-color: rgba(var(--rgb-brand), 0.3);
  background: rgba(var(--rgb-brand), 0.15);
}

.q-btn--install {
  color: var(--color-primary);
  border-color: var(--color-primary-border);
}
.dark .q-btn--install {
  color: var(--color-primary);
  border-color: rgba(var(--rgb-brand), 0.3);
  background: rgba(var(--rgb-brand), 0.15);
}

.q-btn:disabled {
  opacity: 0.65;
  cursor: default;
}

.q-btn--webdav {
  color: var(--color-blue);
  border-color: var(--color-border);
}
.dark .q-btn--webdav {
  color: var(--color-blue);
  border-color: rgba(var(--rgb-ios-blue), 0.3);
  background: var(--color-blue-soft);
}

.q-btn--webdav-done {
  color: var(--color-success);
  border-color: var(--color-success-border);
}
.dark .q-btn--webdav-done {
  color: var(--color-success);
  border-color: rgba(var(--rgb-brand), 0.3);
  background: rgba(var(--rgb-brand), 0.15);
}

.q-btn--webdav-error {
  color: var(--color-danger);
  border-color: var(--color-danger-border);
}
.dark .q-btn--webdav-error {
  color: var(--color-danger);
  border-color: rgba(var(--rgb-red), 0.3);
  background: rgba(var(--rgb-red), 0.15);
}

.webdav-spin {
  animation: webdav-rotate 1.1s linear infinite;
}

@keyframes webdav-rotate {
  from {
    transform: rotate(0deg);
  }
  to {
    transform: rotate(360deg);
  }
}

.q-btn--danger {
  color: var(--color-danger);
  border-color: var(--color-danger-border);
}
.dark .q-btn--danger {
  color: var(--color-danger);
  border-color: rgba(var(--rgb-red), 0.3);
  background: rgba(var(--rgb-red), 0.15);
}
</style>
