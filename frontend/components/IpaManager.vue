<template>
  <div class="queue-page">
    <!-- Frosted Top Header -->
    <div class="queue-nav">
      <div class="queue-nav__row">
        <h1 class="queue-title">
          队列
        </h1>
        <div class="queue-nav__actions">
          <button
            v-if="isDesktop && artifacts.length > 0"
            type="button"
            class="queue-text-btn"
            @click="toggleSelectMode"
          >
            {{ selectMode ? '完成' : '多选' }}
          </button>
          <button
            type="button"
            class="queue-text-btn"
            :disabled="ipaLoading || batchLoading"
            @click="refreshQueue"
          >
            {{ ipaLoading || batchLoading ? '刷新中…' : '刷新' }}
          </button>
        </div>
      </div>
    </div>

    <div class="queue-scroll">
      <div class="queue-inner">
        <!-- Storage & WebDAV Summary Card (Opus 5.5 §5.3) -->
        <div class="aplus-group summary-card">
          <div class="summary-card__top tnum">
            <span>已用 {{ formatFileSize(ipaStorageBytes) }}</span>
            <span class="summary-dot">·</span>
            <span>{{ artifacts.length }} 个本地 IPA</span>
          </div>

          <div
            v-if="webdavConfigured"
            class="summary-card__webdav"
          >
            <span class="summary-card__sub tnum">
              WebDAV 已备份 {{ syncedArtifactCount }}/{{ artifacts.length }}
            </span>
            <button
              v-if="pendingWebdavCount > 0"
              type="button"
              class="summary-pill"
              :disabled="uploadingAllWebdav"
              @click="uploadAllToWebdav"
            >
              {{ uploadingAllWebdav ? '上传中…' : `备份其余 ${pendingWebdavCount} 个` }}
            </button>
            <span
              v-else-if="artifacts.length > 0"
              class="summary-ok"
            >
              ✓ 全部已备份
            </span>
          </div>

          <div
            v-else
            class="summary-card__webdav"
          >
            <span class="summary-card__sub">未配置 WebDAV 云端备份</span>
            <button
              type="button"
              class="queue-text-btn"
              @click="emit('navigate-to-webdav')"
            >
              去设置 →
            </button>
          </div>
        </div>

        <!-- Section 1: Active & Failed Tasks (visible immediately without switching tabs!) -->
        <section
          v-if="visibleActiveTasks.length > 0"
          class="queue-section"
        >
          <div class="aplus-section-title">
            <span>进行中 ({{ visibleActiveTasks.length }})</span>
          </div>
          <div class="aplus-group">
            <IpaActiveTaskCard
              v-for="task in visibleActiveTasks"
              :key="task.id"
              :task="task"
              :paused="pausedTaskIds.includes(task.id)"
              @toggle-pause="togglePause"
              @remove="removeTask"
            />
          </div>
        </section>

        <!-- Section 2: Collapsible BatchQueue Summary (auto-shown only when batch tasks exist) -->
        <section
          v-if="batchTasks.length > 0"
          class="queue-section"
        >
          <div class="aplus-group">
            <button
              type="button"
              class="batch-summary-row"
              @click="batchExpanded = !batchExpanded"
            >
              <div class="batch-summary-row__info">
                <span class="batch-summary-row__title tnum">
                  批量排队 ({{ batchTasks.length }})
                </span>
                <span class="batch-summary-row__sub">
                  点击{{ batchExpanded ? '收起' : '展开查看明细' }}
                </span>
              </div>
              <SvgIcon
                class="batch-chev"
                :class="{ 'is-open': batchExpanded }"
                :icon="chevronDownIcon"
              />
            </button>
            <div
              v-if="batchExpanded"
              class="batch-expand-body"
            >
              <BatchQueue />
            </div>
          </div>
        </section>

        <!-- Section 3: Local IPA Library -->
        <section class="queue-section">
          <div class="aplus-section-title">
            <span>本地库</span>
            <select
              v-if="artifacts.length > 1"
              v-model="sortBy"
              class="sort-select"
              aria-label="排序方式"
            >
              <option value="time">
                按时间
              </option>
              <option value="size">
                按体积
              </option>
              <option value="name">
                按名称
              </option>
            </select>
          </div>

          <!-- iOS Segmented Control for WebDAV Sync Filter -->
          <div
            v-if="webdavConfigured && artifacts.length > 0"
            class="aplus-seg queue-seg-wrap"
          >
            <button
              type="button"
              :class="['aplus-seg__btn', { 'is-active': webdavFilter === 'all' }]"
              @click="webdavFilter = 'all'"
            >
              全部 ({{ artifacts.length }})
            </button>
            <button
              type="button"
              :class="['aplus-seg__btn', { 'is-active': webdavFilter === 'unsynced' }]"
              @click="webdavFilter = 'unsynced'"
            >
              未备份 ({{ pendingWebdavCount }})
            </button>
            <button
              type="button"
              :class="['aplus-seg__btn', { 'is-active': webdavFilter === 'synced' }]"
              @click="webdavFilter = 'synced'"
            >
              已备份 ({{ syncedArtifactCount }})
            </button>
          </div>

          <div
            v-if="filteredArtifacts.length === 0"
            class="aplus-group queue-empty"
          >
            <div class="queue-empty__title">
              {{ artifacts.length === 0 ? '本地库为空' : '当前筛选下没有安装包' }}
            </div>
            <p class="queue-empty__desc">
              {{ artifacts.length === 0 ? '在「探索」页搜索并下载应用后，IPA 会保存在这里以便随时 OTA 安装或备份到 WebDAV。' : '切换上方分组查看其他安装包。' }}
            </p>
          </div>

          <div
            v-else
            class="ipa-grid"
            :class="{ 'ipa-grid--desktop': isDesktop }"
          >
            <IpaArtifactCard
              v-for="item in filteredArtifacts"
              :key="item.id"
              :item="item"
              :webdav-upload="webdavUploads[item.id] || item.webdavUpload || null"
              :webdav-configured="webdavConfigured"
              :selectable="selectMode"
              :selected="selectedIds.has(item.id)"
              :can-contribute="canContributeArtifact(item)"
              :contributing="contributingAppId === String(item.appId || '')"
              :community-status="getArtifactCommunityStatus(item)"
              @download="download"
              @install="openArtifactInstall"
              @upload-webdav="uploadArtifactToWebdav"
              @open-menu="openArtifactMenu"
              @remove="removeArtifact"
              @toggle-select="toggleArtifactSelect"
              @contribute="handleContributeArtifact"
            />
          </div>
        </section>

        <!-- Standalone Destructive Clear-All Row at Page Bottom (Opus 5.5 §5.3) -->
        <div
          v-if="artifacts.length > 0"
          class="aplus-group clear-all-card"
        >
          <button
            type="button"
            class="clear-all-btn"
            @click="clearAllArtifacts"
          >
            清除全部本地 IPA ({{ artifacts.length }})…
          </button>
        </div>
      </div>
    </div>

    <!-- Desktop Multi-Select Floating Batch Dock -->
    <div
      v-if="selectMode && selectedIds.size > 0"
      class="batch-dock"
    >
      <span class="batch-dock__count tnum">已选 {{ selectedIds.size }} 项</span>
      <div class="batch-dock__actions">
        <button
          v-if="webdavConfigured"
          type="button"
          class="batch-dock__btn"
          @click="batchUploadSelected"
        >
          备份到 WebDAV
        </button>
        <button
          type="button"
          class="batch-dock__btn is-danger"
          @click="batchDeleteSelected"
        >
          删除所选
        </button>
      </div>
    </div>

    <!-- Native iOS Action Sheet for Card Overflow (...) -->
    <UActionSheet
      v-model="actionSheet.visible"
      :title="actionSheet.item?.appName || '本地 IPA 操作'"
      :subtitle="actionSheetSubtitle"
      :actions="actionSheetActions"
      @select="handleActionSheetSelect"
    />

    <!-- Safari OTA Guide / Desktop QR Code Sheet -->
    <InstallGuideSheet
      v-model="otaGuide.visible"
      :app-name="otaGuide.appName"
      :version="otaGuide.version"
      :install-url="otaGuide.installUrl"
      :download-url="otaGuide.downloadUrl"
      @trigger-install="install"
      @download-ipa="handleOtaDownload"
    />

    <!-- Community Delisted Contribution Dialog -->
    <ArchivePublishDialog
      v-model:visible="publishDialog.visible"
      v-model:notes="publishDialog.notes"
      :app-name="publishDialog.appName"
      :repo-slug="publishDialog.repoSlug"
      :version-count="publishDialog.versionCount"
      :preview-json="publishDialog.previewJson"
      :icon-data-url="publishDialog.iconDataUrl"
      :has-downloadable-icon="publishDialog.hasDownloadableIcon"
      :github-token-configured="publishDialog.tokenConfigured || githubTokenConfigured"
      :warnings="publishDialog.warnings"
      :loading="publishDialog.loading"
      :result="publishDialog.result"
      @open-issue="openGithubIssue"
      @copy-payload="copyIssuePayload"
      @download-icon="downloadIconPng"
      @publish="handlePublishCommunity"
    />
  </div>
</template>

<script setup>
import { computed, onActivated, onDeactivated, onMounted, onUnmounted, reactive, ref, watch } from 'vue'
import { API_BASE } from '../config.js'
import { useAppStore } from '../stores/app'
import { apiFetch } from '../utils/api.js'
import { reconcileWebdavUploadsSnapshot } from '../utils/webdavUploads.js'
import { useJobPolling } from '../composables/useJobPolling.js'
import { useBatchTasks } from '../composables/useBatchTasks.js'
import { useArchivePublish } from '../composables/useArchivePublish.js'
import { normalizeDelistedPayload } from '../utils/archiveNormalize.js'
import { Toast } from './MobileToast.vue'
import { Confirm } from './MobileConfirm.vue'
import IpaActiveTaskCard from './IpaActiveTaskCard.vue'
import IpaArtifactCard from './IpaArtifactCard.vue'
import ArchivePublishDialog from './ArchivePublishDialog.vue'
import BatchQueue from './BatchQueue.vue'
import UActionSheet from './ui/UActionSheet.vue'
import InstallGuideSheet from './ui/InstallGuideSheet.vue'
import SvgIcon from './SvgIcon.vue'
import chevronDownIcon from '../assets/icons/chevron-down.svg?raw'

const props = defineProps({
  queue: { type: Array, default: () => [] },
  isDesktop: { type: Boolean, default: false }
})

const emit = defineEmits(['remove-item', 'navigate-to-webdav', 'navigate-to-github'])
const appStore = useAppStore()

// Pause state
const pausedTasks = reactive(new Set())
const pausedTaskIds = computed(() => Array.from(pausedTasks))
const togglePause = (taskId) => {
  if (pausedTasks.has(taskId)) pausedTasks.delete(taskId)
  else pausedTasks.add(taskId)
}

// Batch queue check (only renders section when tasks actually exist)
const { tasks: batchTasks, loading: batchLoading, fetchTasks: fetchBatchTasks } = useBatchTasks()
const batchExpanded = ref(false)

// Filtering, Sorting & Desktop Multi-select
const webdavFilter = ref('all') // 'all' | 'unsynced' | 'synced'
const sortBy = ref('time') // 'time' | 'size' | 'name'
const selectMode = ref(false)
const selectedIds = reactive(new Set())

const toggleSelectMode = () => {
  selectMode.value = !selectMode.value
  if (!selectMode.value) selectedIds.clear()
}
const toggleArtifactSelect = (id) => {
  if (selectedIds.has(id)) selectedIds.delete(id)
  else selectedIds.add(id)
}

// Helpers
const download = (url) => {
  if (url) window.open(url, '_blank', 'noopener')
}

const rewriteToCurrentOrigin = (rawUrl) => {
  const url = new URL(rawUrl, window.location.origin)
  url.protocol = window.location.protocol
  url.host = window.location.host
  return url.toString()
}

const buildInstallUrl = (installUrl) => {
  if (!installUrl) return null
  try {
    if (installUrl.startsWith('itms-services://')) {
      const itmsMatch = installUrl.match(/itms-services:\/\/\?action=download-manifest&url=(.+)/)
      if (!itmsMatch) return installUrl
      const manifestUrl = rewriteToCurrentOrigin(decodeURIComponent(itmsMatch[1]))
      return `itms-services://?action=download-manifest&url=${encodeURIComponent(manifestUrl)}`
    }
    const url = new URL(installUrl, window.location.origin)
    if (url.pathname === '/api/public/install' || url.pathname === '/api/install') {
      const manifest = url.searchParams.get('manifest')
      if (manifest) {
        const rewrittenManifest = rewriteToCurrentOrigin(manifest)
        return `itms-services://?action=download-manifest&url=${encodeURIComponent(rewrittenManifest)}`
      }
      return installUrl
    }
    return rewriteToCurrentOrigin(installUrl)
  } catch {
    return installUrl
  }
}

const install = (installUrl) => {
  const url = buildInstallUrl(installUrl)
  if (url) window.location.href = url
}

const formatFileSize = (bytes) => {
  if (!bytes) return '0 B'
  const units = ['B', 'KB', 'MB', 'GB']
  let value = bytes
  let unitIndex = 0
  while (value >= 1024 && unitIndex < units.length - 1) { value /= 1024; unitIndex += 1 }
  return `${value.toFixed(value >= 100 || unitIndex === 0 ? 0 : 1)} ${units[unitIndex]}`
}

// Active & Failed Tasks
const visibleActiveTasks = computed(() =>
  props.queue.filter(task => ['downloading', 'processing', 'queued', 'waiting', 'running', 'failed', 'error'].includes(task?.status))
)

const isFinalStatus = (status) => ['completed', 'ready', 'failed', 'error'].includes(status)

const { syncPolling, stopPolling } = useJobPolling({
  isFinalStatus,
  pollInterval: 1500,
  maxFailures: 5,
  onUpdate: (taskId, snapshot) => {
    const serverToClientStatus = { running: 'downloading', active: 'downloading' }
    const normalizedStatus = serverToClientStatus[snapshot.status]
      || (snapshot.status === 'ready' ? 'completed' : snapshot.status)
    appStore.updateQueueItem(taskId, {
      stage: snapshot.stage || '',
      progress: snapshot.progress ?? 0,
      error: snapshot.error || '',
      status: normalizedStatus,
      packageKind: snapshot.packageKind,
      otaInstallable: snapshot.otaInstallable,
      installMethod: snapshot.installMethod,
      inspection: snapshot.inspection
    })
  },
  onComplete: async (taskId, snapshot) => {
    appStore.updateQueueItem(taskId, {
      status: 'completed',
      stage: snapshot.stage || 'done',
      progress: 100,
      downloadUrl: snapshot.downloadUrl,
      installUrl: snapshot.installUrl,
      fileSize: snapshot.fileSize || 0,
      packageKind: snapshot.packageKind,
      otaInstallable: snapshot.otaInstallable,
      installMethod: snapshot.installMethod,
      inspection: snapshot.inspection
    })
    await loadArtifacts()
    setTimeout(() => { appStore.removeFromQueue(taskId) }, 1500)
  },
  onFailed: (taskId, snapshot) => {
    appStore.updateQueueItem(taskId, {
      stage: snapshot.stage || '',
      error: snapshot.error || '任务失败',
      status: snapshot.status === 'ready' ? 'completed' : (snapshot.status === 'failed' || snapshot.status === 'error' ? snapshot.status : 'failed')
    })
  },
  onInterrupted: (taskId, message) => {
    appStore.updateQueueItem(taskId, {
      status: 'failed',
      stage: 'interrupted',
      error: message
    })
  },
  onError: (taskId, message, failureCount) => {
    console.warn(`Polling error for task ${taskId} (${failureCount}/5): ${message}`)
  }
})

const removeTask = async (id) => {
  const task = props.queue.find(t => t?.id === id)
  if (!task) { stopPolling(id); emit('remove-item', id); return }
  const isActive = !isFinalStatus(task.status)
  if (isActive) {
    const confirmed = await Confirm.show({
      title: '从列表移除任务',
      message: `任务「${task.appName || '未知'}」仍在进行中。移除后后台下载和 WebDAV 上传会继续，确定从列表移除吗？`,
      confirmText: '从列表移除',
      cancelText: '继续等待',
      type: 'danger'
    })
    if (!confirmed) return
  }
  stopPolling(id)
  emit('remove-item', id)
}

// Local IPA Artifacts & WebDAV Manual Upload State
const artifacts = ref([])
const ipaLoading = ref(false)
const deletingArtifact = ref(false)

const webdavConfigured = ref(false)
const webdavRemotePath = ref('/')
const webdavUploads = ref({})
const uploadingAllWebdav = ref(false)
const watchedUploadNames = new Map()
let webdavPollTimer = null
let webdavStateVersion = 0

// Community delisted archive status & direct contribution from Queue
const remoteDelistedIds = ref(new Set())
const inReviewIds = ref(new Set())
const githubTokenConfigured = computed(() => appStore.githubTokenStatus.configured)

const {
  contributingAppId,
  publishDialog,
  prepareCandidateContribution,
  openGithubIssue,
  copyIssuePayload,
  downloadIconPng,
  doPublish
} = useArchivePublish({ githubTokenConfigured, remoteDelistedIds })

const loadCommunityStatus = async () => {
  try {
    const [indexRes, contribRes] = await Promise.allSettled([
      apiFetch(`${API_BASE}/community/delisted-index`),
      apiFetch(`${API_BASE}/community/contributing-ids`)
    ])
    if (indexRes.status === 'fulfilled' && indexRes.value.response.ok && indexRes.value.data?.ok) {
      const list = normalizeDelistedPayload(indexRes.value.data.data)
      remoteDelistedIds.value = new Set(list.map(a => String(a?.id || '')).filter(Boolean))
    }
    if (contribRes.status === 'fulfilled' && contribRes.value.response.ok && contribRes.value.data?.ok) {
      const inReview = contribRes.value.data.data?.in_review || []
      inReviewIds.value = new Set(inReview.map(id => String(id)).filter(Boolean))
    }
  } catch {}
}

const getArtifactCommunityStatus = (item) => {
  const id = String(item?.appId || '')
  if (!id || !/^\d+$/.test(id)) return ''
  if (remoteDelistedIds.value.has(id)) return 'archived'
  if (inReviewIds.value.has(id)) return 'in_review'
  return ''
}

const canContributeArtifact = (item) => {
  if (!item?.delisted) return false
  const id = String(item?.appId || '')
  if (!/^\d+$/.test(id)) return false
  return !getArtifactCommunityStatus(item)
}

const handleContributeArtifact = async (item) => {
  if (!item?.appId) return
  await prepareCandidateContribution({
    id: String(item.appId),
    archive_key: String(item.appId),
    name: item.appName || `App ID: ${item.appId}`,
    icon_url: item.artworkUrl || ''
  })
}

const handlePublishCommunity = async () => {
  await doPublish()
  if (publishDialog.result?.ok) {
    await loadCommunityStatus()
  }
}

const hasActiveWebdavUploads = computed(() =>
  Object.values(webdavUploads.value).some(st => st?.status === 'uploading')
)

const isArtifactSynced = (item) =>
  (webdavUploads.value[item.id]?.status || item.webdavUpload?.status) === 'completed'

const syncedArtifactCount = computed(() => artifacts.value.filter(isArtifactSynced).length)
const pendingWebdavCount = computed(() => artifacts.value.length - syncedArtifactCount.value)
const ipaStorageBytes = computed(() => artifacts.value.reduce((sum, item) => sum + Number(item.fileSize || 0), 0))

const filteredArtifacts = computed(() => {
  let list = [...artifacts.value]
  if (webdavConfigured.value) {
    if (webdavFilter.value === 'synced') list = list.filter(isArtifactSynced)
    else if (webdavFilter.value === 'unsynced') list = list.filter(item => !isArtifactSynced(item))
  }
  if (sortBy.value === 'size') {
    list.sort((a, b) => Number(b.fileSize || 0) - Number(a.fileSize || 0))
  } else if (sortBy.value === 'name') {
    list.sort((a, b) => String(a.appName || '').localeCompare(String(b.appName || ''), 'zh-CN'))
  }
  return list
})

const stopWebdavPolling = () => {
  if (webdavPollTimer !== null) {
    clearInterval(webdavPollTimer)
    webdavPollTimer = null
  }
}

const syncWebdavUploadMap = (incoming) => {
  if (!incoming || typeof incoming !== 'object') return
  const { nextUploads, hasActive, events } = reconcileWebdavUploadsSnapshot(incoming, watchedUploadNames)
  webdavUploads.value = nextUploads
  for (const event of events) {
    if (event.type === 'completed') {
      Toast[event.state?.skipped ? 'info' : 'success'](
        event.state?.skipped
          ? `「${event.appName}」远端已存在同版本备份，已快速跳过`
          : `「${event.appName}」已上传到 WebDAV`
      )
    } else if (event.type === 'failed') {
      Toast.error(`「${event.appName}」WebDAV 上传失败：${event.state?.error || '未知错误'}`)
    } else if (event.type === 'interrupted') {
      Toast.warning(`「${event.appName}」WebDAV 上传已中断，请重试`)
    }
  }
  if (!hasActive) stopWebdavPolling()
}

const pollWebdavUploads = async () => {
  const requestVersion = webdavStateVersion
  try {
    const { response, data } = await apiFetch(`${API_BASE}/ipa-files/webdav-uploads`, {}, { retries: 0 })
    if (requestVersion !== webdavStateVersion) return
    if (response.ok && data?.ok && data.data) {
      syncWebdavUploadMap(data.data)
    }
  } catch {}
}

const ensureWebdavPolling = () => {
  if (webdavPollTimer !== null || !hasActiveWebdavUploads.value) return
  webdavPollTimer = setInterval(pollWebdavUploads, 1500)
}

const loadWebdavConfig = async () => {
  try {
    const { response, data } = await apiFetch(`${API_BASE}/webdav/config`)
    if (response.ok && data?.ok && data.data) {
      webdavConfigured.value = Boolean(String(data.data.url || '').trim())
      webdavRemotePath.value = data.data.remote_path || '/'
      return webdavConfigured.value
    }
  } catch {}
  return webdavConfigured.value
}

const triggerSingleWebdavUpload = async (item) => {
  const { response, data } = await apiFetch(
    `${API_BASE}/ipa-files/${encodeURIComponent(item.id)}/webdav-upload`,
    { method: 'POST' },
    { retries: 0 }
  )
  if (!response.ok || !data?.ok) {
    throw new Error(data?.error || '触发 WebDAV 上传失败')
  }
  const payload = data.data || {}
  const targetId = payload.artifactId || item.id
  webdavStateVersion += 1
  if (payload.upload) {
    webdavUploads.value = { ...webdavUploads.value, [targetId]: payload.upload }
  }
  if (payload.upload?.status === 'uploading') {
    watchedUploadNames.set(targetId, item.appName || item.fileName || 'IPA')
    ensureWebdavPolling()
  }
  return payload
}

const uploadArtifactToWebdav = async (item) => {
  if (!item?.id) return
  const name = item.appName || item.fileName || '该应用'
  if (webdavUploads.value[item.id]?.status === 'uploading') return
  if (isArtifactSynced(item)) {
    Toast.info(`「${name}」该版本已备份到 WebDAV，无需重复上传`)
    return
  }
  if (!webdavConfigured.value) {
    const configured = await loadWebdavConfig()
    if (!configured) {
      Toast.warning('请先在「设置 → WebDAV 备份」中配置服务器地址')
      return
    }
  }
  try {
    const payload = await triggerSingleWebdavUpload(item)
    if (payload.alreadyBackedUp || payload.skipped) {
      Toast.info(`「${name}」远端已存在同版本备份，已快速跳过`)
    } else if (payload.alreadyUploading) {
      Toast.info(`「${name}」正在上传到 WebDAV`)
    } else {
      Toast.info(`已开始上传「${name}」到 WebDAV`)
    }
  } catch (error) {
    Toast.error(error?.message || '触发 WebDAV 上传失败')
  }
}

const uploadAllToWebdav = async () => {
  if (uploadingAllWebdav.value || artifacts.value.length === 0) return
  if (!webdavConfigured.value) {
    const configured = await loadWebdavConfig()
    if (!configured) {
      Toast.warning('请先在「设置 → WebDAV 备份」中配置服务器地址')
      return
    }
  }
  const targets = artifacts.value.filter(
    item => !isArtifactSynced(item) && webdavUploads.value[item.id]?.status !== 'uploading'
  )
  if (targets.length === 0) {
    Toast.info('当前没有待备份的安装包')
    return
  }
  const confirmed = await Confirm.show({
    title: '备份到 WebDAV',
    message: `确定将 ${targets.length} 个未备份的本地 IPA 上传到 WebDAV（${webdavRemotePath.value || '/'}）吗？`,
    confirmText: '开始备份',
    cancelText: '取消'
  })
  if (!confirmed) return

  uploadingAllWebdav.value = true
  let startedCount = 0
  let skippedCount = 0
  let failedCount = 0
  let firstError = ''
  try {
    for (const item of targets) {
      try {
        const payload = await triggerSingleWebdavUpload(item)
        if (payload.alreadyBackedUp || payload.skipped) skippedCount += 1
        else startedCount += 1
      } catch (error) {
        failedCount += 1
        if (!firstError) firstError = error?.message || '触发失败'
      }
    }
    if (failedCount === 0 && startedCount > 0 && skippedCount > 0) {
      Toast.info(`已开始备份 ${startedCount} 个，快速跳过 ${skippedCount} 个同版本备份`)
    } else if (failedCount === 0 && startedCount > 0) {
      Toast.info(`已开始备份 ${startedCount} 个安装包到 WebDAV`)
    } else if (failedCount === 0 && skippedCount > 0) {
      Toast.info(`远端已存在 ${skippedCount} 个同版本备份，已全部快速跳过`)
    } else if (startedCount > 0 || skippedCount > 0) {
      Toast.warning(`已处理 ${startedCount + skippedCount} 个，${failedCount} 个失败：${firstError}`)
    } else if (failedCount > 0) {
      Toast.error(firstError || '批量备份失败')
    }
  } finally {
    uploadingAllWebdav.value = false
  }
}

const loadArtifacts = async () => {
  ipaLoading.value = true
  const requestVersion = webdavStateVersion
  try {
    const { data } = await apiFetch(`${API_BASE}/ipa-files`)
    if (!data.ok) throw new Error(data.error || '加载失败')
    const list = data.data || []
    artifacts.value = list
    if (requestVersion === webdavStateVersion) {
      const incoming = {}
      for (const item of list) {
        if (item?.id && item.webdavUpload) incoming[item.id] = item.webdavUpload
      }
      syncWebdavUploadMap(incoming)
      ensureWebdavPolling()
    }
  } catch (error) {
    Toast.error(error.message || '加载失败')
  } finally {
    ipaLoading.value = false
  }
}

const deleteArtifactById = async (id) => {
  const { response, data } = await apiFetch(`${API_BASE}/ipa-files/${id}`, { method: 'DELETE' })
  if (data.ok || response.status === 404 || data.error === 'IPA 文件不存在') {
    watchedUploadNames.delete(id)
    selectedIds.delete(id)
    webdavStateVersion += 1
    if (id in webdavUploads.value) {
      const next = { ...webdavUploads.value }
      delete next[id]
      webdavUploads.value = next
    }
    return { missing: !data.ok }
  }
  throw new Error(data.error || '删除失败')
}

const removeArtifact = async (item) => {
  if (deletingArtifact.value || !item) return
  const versionLabel = item?.version ? ` v${item.version}` : ''
  const confirmed = await Confirm.show({
    title: '删除本地 IPA',
    message: `确定删除「${item?.appName || '未知应用'}」${versionLabel}吗？此操作不可恢复。`,
    confirmText: '删除',
    cancelText: '取消',
    type: 'danger'
  })
  if (!confirmed) return

  deletingArtifact.value = true
  try {
    const result = await deleteArtifactById(item.id)
    Toast[result.missing ? 'warning' : 'success'](result.missing ? '文件已不存在，列表已刷新' : '本地 IPA 已删除')
    await loadArtifacts()
  } catch (error) {
    Toast.error(error.message || '删除失败')
  } finally {
    deletingArtifact.value = false
  }
}

const clearAllArtifacts = async () => {
  if (artifacts.value.length === 0) return
  const totalCount = artifacts.value.length
  const totalSizeLabel = formatFileSize(ipaStorageBytes.value)
  const confirmed = await Confirm.show({
    title: '清除全部本地 IPA',
    message: `确定删除全部 ${totalCount} 个安装包吗？将释放 ${totalSizeLabel} 空间，且不可恢复。`,
    confirmText: `删除 ${totalCount} 个`,
    cancelText: '取消',
    type: 'danger'
  })
  if (!confirmed) return

  try {
    for (const item of [...artifacts.value]) {
      await deleteArtifactById(item.id)
    }
    Toast.success(`已清除全部安装包（${totalCount} 个）`)
    await loadArtifacts()
  } catch (error) {
    Toast.error(error?.message || '清除失败')
  }
}

// Desktop Multi-select Batch Actions
const batchUploadSelected = async () => {
  const targets = artifacts.value.filter(i => selectedIds.has(i.id))
  const pending = targets.filter(i => !isArtifactSynced(i) && webdavUploads.value[i.id]?.status !== 'uploading')
  const preSkipped = targets.length - pending.length
  if (pending.length === 0) {
    Toast.info(preSkipped > 0 ? `所选 ${preSkipped} 个版本均已备份，无需重复上传` : '没有可备份的安装包')
    selectedIds.clear()
    selectMode.value = false
    return
  }
  let started = 0
  let skipped = preSkipped
  for (const item of pending) {
    try {
      const payload = await triggerSingleWebdavUpload(item)
      if (payload.alreadyBackedUp || payload.skipped) skipped += 1
      else started += 1
    } catch (error) {
      Toast.error(`「${item.appName || item.fileName}」备份失败：${error?.message || '未知错误'}`)
    }
  }
  if (started > 0 && skipped > 0) Toast.info(`已开始备份 ${started} 个，跳过 ${skipped} 个已备份版本`)
  else if (started > 0) Toast.info(`已开始备份 ${started} 个安装包到 WebDAV`)
  else if (skipped > 0) Toast.info(`所选 ${skipped} 个版本均已备份，已快速跳过`)
  selectedIds.clear()
  selectMode.value = false
}

const batchDeleteSelected = async () => {
  const targets = artifacts.value.filter(i => selectedIds.has(i.id))
  if (targets.length === 0) return
  const confirmed = await Confirm.show({
    title: '批量删除',
    message: `确定删除选中的 ${targets.length} 个本地 IPA 吗？`,
    confirmText: `删除 ${targets.length} 个`,
    cancelText: '取消',
    type: 'danger'
  })
  if (!confirmed) return
  for (const item of targets) {
    await deleteArtifactById(item.id)
  }
  Toast.success(`已删除 ${targets.length} 个安装包`)
  selectedIds.clear()
  selectMode.value = false
  await loadArtifacts()
}

// Native iOS Action Sheet for (...)
const actionSheet = reactive({
  visible: false,
  item: null
})

const actionSheetSubtitle = computed(() => {
  const it = actionSheet.item
  if (!it) return ''
  return `v${it.version || '未知'} · ${formatFileSize(it.fileSize)}`
})

const actionSheetActions = computed(() => {
  const it = actionSheet.item
  if (!it) return []
  const list = [
    { id: 'download', label: '下载 IPA 到本机' }
  ]
  if (it.installUrl) {
    list.push({ id: 'copy-install', label: '复制安装链接' })
  }
  if (canContributeArtifact(it)) {
    list.push({ id: 'contribute', label: '贡献到社区归档' })
  }
  if (webdavConfigured.value) {
    if (isArtifactSynced(it)) {
      list.push({ id: 'webdav', label: '已备份到 WebDAV', disabled: true })
    } else if (webdavUploads.value[it.id]?.status === 'uploading') {
      list.push({ id: 'webdav', label: '正在备份到 WebDAV…', disabled: true })
    } else {
      list.push({ id: 'webdav', label: '备份到 WebDAV' })
    }
  }
  list.push({ id: 'delete', label: '删除本地 IPA', destructive: true })
  return list
})

const openArtifactMenu = (item) => {
  actionSheet.item = item
  actionSheet.visible = true
}

const handleActionSheetSelect = async (act) => {
  const item = actionSheet.item
  if (!item) return
  if (act.id === 'download') {
    download(item.downloadUrl)
  } else if (act.id === 'copy-install') {
    const url = buildInstallUrl(item.installUrl) || item.installUrl
    try {
      await navigator.clipboard.writeText(url)
      Toast.success('已复制安装链接')
    } catch {
      Toast.info(url)
    }
  } else if (act.id === 'contribute') {
    handleContributeArtifact(item)
  } else if (act.id === 'webdav') {
    uploadArtifactToWebdav(item)
  } else if (act.id === 'delete') {
    removeArtifact(item)
  }
}

// OTA Guide Sheet
const otaGuide = reactive({
  visible: false,
  appName: '',
  version: '',
  installUrl: '',
  downloadUrl: ''
})

const openArtifactInstall = (item) => {
  otaGuide.appName = item.appName || item.fileName || '应用'
  otaGuide.version = item.version || ''
  otaGuide.installUrl = buildInstallUrl(item.installUrl) || item.installUrl || ''
  otaGuide.downloadUrl = item.downloadUrl || ''
  otaGuide.visible = true
}

const handleOtaDownload = () => {
  if (otaGuide.downloadUrl) download(otaGuide.downloadUrl)
}

watch(
  () => props.queue.map(task => `${task?.id}:${task?.status}:${task?.progress}:${task?.stage}`),
  () => { syncPolling(props.queue) },
  { immediate: true }
)

watch(() => props.isDesktop, (desktop) => {
  if (!desktop) {
    selectMode.value = false
    selectedIds.clear()
  }
})

watch(() => artifacts.value.length, (len) => {
  if (len === 0) {
    selectMode.value = false
    selectedIds.clear()
  }
})

watch(webdavConfigured, (configured) => {
  if (!configured) {
    webdavFilter.value = 'all'
  }
})

const refreshQueue = () => Promise.allSettled([
  loadArtifacts(),
  loadCommunityStatus(),
  fetchBatchTasks()
])

onMounted(() => {
  loadArtifacts()
  loadWebdavConfig()
  loadCommunityStatus()
  appStore.loadGithubTokenStatus().catch(() => {})
  fetchBatchTasks().catch(() => {})
  syncPolling(props.queue)
})

onActivated(() => {
  loadArtifacts()
  loadWebdavConfig()
  loadCommunityStatus()
  appStore.loadGithubTokenStatus().catch(() => {})
  fetchBatchTasks().catch(() => {})
})

onDeactivated(() => {
  stopWebdavPolling()
})

onUnmounted(() => {
  stopWebdavPolling()
})
</script>

<style scoped>
.queue-page {
  flex: 1;
  min-height: 0;
  height: 100%;
  display: flex;
  flex-direction: column;
  overflow: hidden;
  background: var(--bg-canvas);
}

.queue-nav {
  flex-shrink: 0;
  padding: max(12px, env(safe-area-inset-top, 0px)) 16px 10px;
  background: var(--material-bar);
  -webkit-backdrop-filter: var(--blur-bar);
  backdrop-filter: var(--blur-bar);
  border-bottom: 0.5px solid var(--separator-hairline);
}

.queue-nav__row {
  max-width: 960px;
  margin: 0 auto;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
}

.queue-title {
  font-size: 28px;
  font-weight: 700;
  letter-spacing: -0.025em;
  line-height: 1.15;
  color: var(--label-1);
}

.queue-nav__actions {
  display: flex;
  align-items: center;
  gap: 14px;
}

.queue-text-btn {
  border: none;
  background: transparent;
  color: var(--accent-ink);
  font-size: 14px;
  font-weight: 600;
  cursor: pointer;
  padding: 4px 2px;
}

.queue-text-btn:disabled {
  opacity: 0.45;
  cursor: default;
}

.queue-scroll {
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  overscroll-behavior: contain;
}

.queue-inner {
  max-width: 960px;
  margin: 0 auto;
  padding: 14px 16px 36px;
  display: flex;
  flex-direction: column;
  gap: 18px;
}

/* Summary Card */
.summary-card {
  padding: 14px 16px;
}

.summary-card__top {
  font-size: 15px;
  font-weight: 600;
  color: var(--label-1);
  display: flex;
  align-items: center;
  gap: 6px;
}

.summary-dot {
  color: var(--label-3);
}

.summary-card__webdav {
  margin-top: 8px;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
}

.summary-card__sub {
  font-size: 13px;
  color: var(--label-2);
}

.summary-pill {
  border: none;
  height: 28px;
  padding: 0 12px;
  border-radius: var(--r-pill);
  background: var(--fill-3);
  color: var(--accent-ink);
  font-size: 12.5px;
  font-weight: 600;
  cursor: pointer;
}

.summary-pill:disabled {
  opacity: 0.5;
  cursor: default;
}

.summary-ok {
  font-size: 12px;
  font-weight: 600;
  color: var(--success-ink);
}

/* BatchQueue Collapsible Row */
.batch-summary-row {
  width: 100%;
  border: none;
  background: transparent;
  padding: 12px 14px;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  cursor: pointer;
  text-align: left;
}

.batch-summary-row__info {
  display: flex;
  flex-direction: column;
  gap: 2px;
}

.batch-summary-row__title {
  font-size: 14px;
  font-weight: 600;
  color: var(--label-1);
}

.batch-summary-row__sub {
  font-size: 12px;
  color: var(--label-2);
}

.batch-chev {
  width: 16px;
  height: 16px;
  color: var(--label-3);
  transition: transform var(--dur-fast) ease;
}

.batch-chev.is-open {
  transform: rotate(180deg);
}

.batch-expand-body {
  border-top: 0.5px solid var(--separator-hairline);
  padding: 10px 12px;
}

/* Local Library Section */
.queue-section {
  display: flex;
  flex-direction: column;
}

.sort-select {
  border: none;
  background: transparent;
  color: var(--accent-ink);
  font-size: 12px;
  font-weight: 600;
  cursor: pointer;
  outline: none;
}

.queue-seg-wrap {
  margin-bottom: 12px;
}

.ipa-grid {
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.ipa-grid--desktop {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(340px, 1fr));
  gap: 12px;
}

.queue-empty {
  padding: 28px 18px;
  text-align: center;
}

.queue-empty__title {
  font-size: 15px;
  font-weight: 600;
  color: var(--label-1);
}

.queue-empty__desc {
  font-size: 13px;
  color: var(--label-2);
  margin-top: 6px;
  line-height: 1.5;
}

/* Clear All Destructive Row */
.clear-all-card {
  margin-top: 4px;
}

.clear-all-btn {
  width: 100%;
  min-height: 48px;
  border: none;
  background: transparent;
  color: var(--danger-ink);
  font-size: 15px;
  font-weight: 600;
  cursor: pointer;
}

.clear-all-btn:active {
  background: var(--fill-4);
}

/* Desktop Floating Multi-select Batch Dock */
.batch-dock {
  position: sticky;
  bottom: 16px;
  margin: 0 auto 12px;
  width: min(calc(100% - 32px), 460px);
  background: var(--material-menu);
  -webkit-backdrop-filter: var(--blur-menu);
  backdrop-filter: var(--blur-menu);
  border-radius: 14px;
  padding: 10px 14px;
  box-shadow: var(--shadow-pop);
  border: 0.5px solid var(--separator-hairline);
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  z-index: 40;
}

.batch-dock__count {
  font-size: 13px;
  font-weight: 600;
  color: var(--label-1);
}

.batch-dock__actions {
  display: flex;
  gap: 8px;
}

.batch-dock__btn {
  height: 32px;
  padding: 0 12px;
  border: none;
  border-radius: 8px;
  background: var(--fill-3);
  color: var(--accent-ink);
  font-size: 12.5px;
  font-weight: 600;
  cursor: pointer;
}

.batch-dock__btn.is-danger {
  background: var(--danger-tint);
  color: var(--danger-ink);
}
</style>
