<template>
  <div
    class="explore-shell"
    :class="isDesktop ? 'explore-shell--desktop' : 'explore-shell--mobile'"
  >
    <!-- Primary List Column (Full-width on Mobile, 396px Master Pane on Desktop) -->
    <div class="explore-pane">
      <!-- Frosted Top Navigation & Search -->
      <div class="explore-nav">
        <div
          v-if="!isDesktop"
          class="explore-nav__row"
        >
          <h1 :class="isSearchFocused && !searchQuery.trim() ? 'explore-stitle' : 'explore-ltitle'">
            探索
          </h1>
          <AccountScopeButton
            :accounts="accounts"
            :selected-account="selectedAccount"
            @update:selected-account="selectedAccount = $event"
            @go-to-account="emit('navigate-to-account')"
          />
        </div>
        <div
          v-else
          class="explore-nav__desk-head"
        >
          <span class="explore-desk-title">
            {{ activeAccountRegionName }}商店检索
          </span>
          <span class="explore-desk-kbd font-mono">⌘K</span>
        </div>

        <div class="explore-search-row">
          <div class="explore-search">
            <Search class="explore-search__icon" />
            <input
              ref="searchInputRef"
              v-model="searchQuery"
              data-home-search-input
              type="search"
              class="explore-search__input"
              :disabled="accounts.length === 0"
              :placeholder="accounts.length === 0 ? '请先在设置中登录 Apple 账号' : '名称、App ID 或商店链接'"
              @focus="isSearchFocused = true"
              @input="handleSearchInput"
              @keyup.enter="handleSearchEnter"
            >
            <button
              v-if="searchQuery"
              type="button"
              class="explore-search__clear"
              aria-label="清空搜索"
              @click="clearQuery"
            >
              <SvgIcon
                class="h-3.5 w-3.5"
                :icon="closeIcon"
              />
            </button>
          </div>
          <button
            v-if="isSearchFocused || searchQuery.trim() || searchResults.length > 0"
            type="button"
            class="explore-cancel-btn"
            @click="cancelSearch"
          >
            取消
          </button>
        </div>
      </div>

      <!-- Scrollable State-Driven Body (S0 / S1 / S2 / S3) -->
      <div class="explore-scroll">
        <div class="explore-scroll__inner">
          <!-- No Accounts Banner -->
          <div
            v-if="accounts.length === 0"
            class="aplus-group explore-empty-card"
          >
            <div class="explore-empty-card__title">
              尚未登录 Apple ID
            </div>
            <p class="explore-empty-card__desc">
              添加一个或多个区服（国区 / 美区 / 日区）的 Apple 账号即可开始检索与下载历史版本 IPA。
            </p>
            <button
              type="button"
              class="explore-primary-btn"
              @click="emit('navigate-to-account')"
            >
              添加 Apple 账号
            </button>
          </div>

          <!-- S1: Focused + Empty Query -> Search History Only -->
          <template v-else-if="homeState === 's1'">
            <div
              v-if="searchHistory.length > 0"
              class="explore-block"
            >
              <div class="aplus-section-title">
                <span>最近搜索</span>
                <button
                  type="button"
                  class="explore-text-btn"
                  @click="clearSearchHistory"
                >
                  清除
                </button>
              </div>
              <div class="aplus-group">
                <button
                  v-for="item in searchHistory.slice(0, 8)"
                  :key="`${item.region}:${item.query}:${item.ts}`"
                  type="button"
                  class="history-row"
                  @click="applyHistoryQuery(item.query)"
                >
                  <Search class="history-row__icon" />
                  <span class="history-row__text">{{ item.query }}</span>
                  <SvgIcon
                    class="history-row__chev"
                    :icon="chevronRightIcon"
                  />
                </button>
              </div>
            </div>
            <div
              v-else
              class="explore-subtle-hint"
            >
              输入应用名称、纯数字 App ID 或 App Store 商店链接开始检索
            </div>
          </template>

          <!-- S2: Direct App ID or App Store Link Resolve Card -->
          <template v-else-if="homeState === 's2'">
            <div class="aplus-section-title">
              <span>App ID 精准直达</span>
              <span class="font-mono">id{{ parsedDirectAppId }}</span>
            </div>
            <div class="aplus-group direct-card">
              <div class="direct-card__title">
                App ID {{ parsedDirectAppId }}
              </div>
              <p class="direct-card__desc">
                即使商店搜索未返回该条目（如已下架应用），也可直接查询其历史版本列表。
              </p>
              <button
                type="button"
                class="explore-primary-btn"
                @click="handleConfirmDirectAppId"
              >
                查询历史版本
              </button>
            </div>
          </template>

          <!-- S3: Keyword Search Results (or Loading Skeleton) -->
          <template v-else-if="homeState === 's3'">
            <div
              v-if="searching && searchResults.length === 0"
              class="aplus-group"
              aria-busy="true"
              aria-label="搜索中"
            >
              <div
                v-for="n in 5"
                :key="`sk-${n}`"
                class="res-row res-row--skeleton"
              >
                <div class="sk-box sk-icon" />
                <div class="res-row__body">
                  <div class="sk-box sk-line-1" />
                  <div class="sk-box sk-line-2" />
                </div>
                <div class="sk-box sk-pill" />
              </div>
            </div>

            <template v-else-if="searchResults.length > 0">
              <div class="aplus-section-title">
                <span>{{ activeAccountRegionName }}商店结果 ({{ searchResults.length }})</span>
                <button
                  v-if="activeTaskCount > 0"
                  type="button"
                  class="active-mini-tag tnum"
                  @click="goToQueueTab"
                >
                  <span class="active-mini-dot" />
                  下载中 {{ activeTaskCount }} 项
                </button>
              </div>
              <div class="aplus-group">
                <div
                  v-for="app in searchResults"
                  :key="app.trackId"
                  class="res-row"
                  :class="{ 'is-selected': isDesktop && selectedApp?.trackId === app.trackId }"
                  role="button"
                  tabindex="0"
                  @click="openAppFromSearch(app)"
                  @keydown.enter.prevent="openAppFromSearch(app)"
                >
                  <AppArtwork
                    :src="app.artworkUrl100 || app.artworkUrl60"
                    :alt="app.trackName"
                    :label="app.trackName"
                    class="res-row__icon"
                  />
                  <div class="res-row__body">
                    <div class="res-row__title">
                      {{ app.trackName }}
                    </div>
                    <div class="res-row__sub">
                      {{ app.artistName || getSearchResultCategory(app) }} · {{ getSearchResultCategory(app) }}
                    </div>
                    <div class="res-row__meta font-mono">
                      {{ getSearchResultVersionLabel(app) }} · {{ getSearchResultSizeLabel(app) }}
                    </div>
                  </div>
                  <button
                    type="button"
                    class="dec-pill"
                    :class="getDecisionPill(app).cls"
                    :title="getDecisionPill(app).title"
                    @click.stop="handleDecisionPillClick(app)"
                  >
                    {{ getDecisionPill(app).label }}
                  </button>
                </div>
              </div>
            </template>

            <div
              v-else
              class="aplus-group explore-empty-card"
            >
              <div class="explore-empty-card__title">
                未找到匹配应用
              </div>
              <p class="explore-empty-card__desc">
                可尝试切换右上角账号区服，或直接粘贴纯数字 App ID 查询历史版本。
              </p>
            </div>
          </template>

          <!-- S0: Idle Home (Active Task Strip + Recent Local IPA Rail + Quick Prompt) -->
          <template v-else>
            <!-- Single-line Active Task Summary Bar (only shown when tasks are active) -->
            <button
              v-if="activeTaskCount > 0"
              type="button"
              class="aplus-group active-strip"
              @click="goToQueueTab"
            >
              <span class="active-strip__left">
                <span class="active-mini-dot" />
                <span class="tnum">正在下载 {{ activeTaskCount }} 项 · {{ activeSummaryPercent }}%</span>
              </span>
              <SvgIcon
                class="history-row__chev"
                :icon="chevronRightIcon"
              />
            </button>

            <!-- Recent Local IPAs Horizontal Quick-Install Rail -->
            <div
              v-if="recentLocalIpas.length > 0"
              class="explore-block"
            >
              <div class="aplus-section-title">
                <span>最近本地 IPA · 点击直装</span>
                <button
                  type="button"
                  class="explore-text-btn"
                  @click="goToQueueTab"
                >
                  全部 {{ downloadedIpaFiles.length }} 个
                </button>
              </div>
              <div class="recent-rail">
                <button
                  v-for="ipa in recentLocalIpas"
                  :key="ipa.id || `${ipa.appId}-${ipa.versionId}`"
                  type="button"
                  class="recent-tile"
                  @click="openLocalIpaInstall(ipa)"
                >
                  <div class="recent-tile__art-wrap">
                    <AppArtwork
                      :src="ipa.artworkUrl"
                      :alt="ipa.appName"
                      :label="ipa.appName"
                      class="recent-tile__icon"
                    />
                    <span
                      v-if="ipa.delisted"
                      class="recent-tile__delisted"
                    >下架</span>
                  </div>
                  <span class="recent-tile__name">{{ ipa.appName || `App ${ipa.appId}` }}</span>
                  <span class="recent-tile__ver font-mono">v{{ ipa.version || '?' }}</span>
                </button>
              </div>
            </div>

            <!-- Search History Preview in Idle (when no recent IPAs or alongside) -->
            <div
              v-if="searchHistory.length > 0"
              class="explore-block"
            >
              <div class="aplus-section-title">
                <span>最近搜索</span>
                <button
                  type="button"
                  class="explore-text-btn"
                  @click="clearSearchHistory"
                >
                  清除
                </button>
              </div>
              <div class="aplus-group">
                <button
                  v-for="item in searchHistory.slice(0, 5)"
                  :key="`idle-${item.region}:${item.query}:${item.ts}`"
                  type="button"
                  class="history-row"
                  @click="applyHistoryQuery(item.query)"
                >
                  <Search class="history-row__icon" />
                  <span class="history-row__text">{{ item.query }}</span>
                  <SvgIcon
                    class="history-row__chev"
                    :icon="chevronRightIcon"
                  />
                </button>
              </div>
            </div>

            <!-- Clean Minimal Prompt when brand-new -->
            <div
              v-if="recentLocalIpas.length === 0 && searchHistory.length === 0 && activeTaskCount === 0"
              class="aplus-group explore-empty-card"
            >
              <div class="explore-empty-card__title">
                搜索应用或粘贴 App ID
              </div>
              <p class="explore-empty-card__desc">
                支持查询历史版本、领取免费应用、无框备注收藏及 Safari OTA 一键安装。
              </p>
            </div>
          </template>
        </div>
      </div>
    </div>

    <!-- Version Inspector (Inline Right Column on Desktop, Bottom Sheet on Mobile) -->
    <DownloadVersionSheet
      :variant="isDesktop ? 'inline' : 'sheet'"
      :app="selectedApp"
      :versions="versions"
      :selected-version="selectedVersion"
      :versions-fetched="versionsFetched"
      :fetching-versions="fetchingVersions"
      :appid="appid"
      :format-file-size="formatFileSize"
      :purchase-required="purchaseRequired"
      :download-blocked-reason="downloadBlockedReason"
      :selected-account="selectedAccount"
      :account-region-label="activeAccountRegionName"
      :checking-purchase-status="checkingPurchaseStatus"
      :claim-required="claimRequired"
      :claiming-selected-app="claimingSelectedApp"
      :purchase-action-label="purchaseActionLabel"
      :show-current-version-progress-card="showCurrentVersionProgressCard"
      :current-version-progress-button-label="currentVersionProgressButtonLabel"
      :download-blocked="downloadBlocked"
      :is-current-version-downloaded="isCurrentVersionDownloaded"
      :favorited-version-ids="currentAppFavoritedVersionIds"
      :version-notes-map="archivedVersionNotes"
      :downloaded-version-ids="currentAppDownloadedVersionIds"
      :can-contribute="canContributeSelectedApp"
      :contributing="contributingAppId === String(selectedApp?.trackId || '')"
      @close="emit('app-selected', null)"
      @version-selected="handleVersionSelected"
      @manual-version-submit="handleManualVersionSubmit"
      @download-ipa="downloadCompletedIpa"
      @install-ipa="openCurrentVersionOtaGuide"
      @buy-or-claim="buyOrClaimSelectedApp"
      @download="directLinkDownload"
      @install="startInstallFlow"
      @favorite-version="handleRowFavoriteVersion"
      @save-note="handleRowSaveNote"
      @unfavorite-version="handleRowUnfavoriteVersion"
      @contribute="handleContributeSelectedApp"
    />

    <!-- Safari OTA Closure Guide & Desktop QR Sheet -->
    <InstallGuideSheet
      v-model="otaGuide.visible"
      :app-name="otaGuide.appName"
      :version="otaGuide.version"
      :install-url="otaGuide.installUrl"
      :download-url="otaGuide.downloadUrl"
      @trigger-install="handleOtaTrigger"
      @download-ipa="handleOtaDownloadFallback"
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
      @publish="handleSelectedAppPublish"
    />
  </div>
</template>

<script setup>
import { computed, nextTick, onActivated, onBeforeUnmount, onMounted, reactive, ref, watch } from 'vue'
import { API_BASE } from '../config.js'
import { useAppStore } from '../stores/app'
import { useSearch } from '../composables/useSearch.js'
import { useAccounts } from '../composables/useAccounts.js'
import { useDownload } from '../composables/useDownload.js'
import { useCurrentVersionArtifacts } from '../composables/useCurrentVersionArtifacts.js'
import { useDownloadAccountSelection } from '../composables/useDownloadAccountSelection.js'
import { useDownloadArchiveFavorites } from '../composables/useDownloadArchiveFavorites.js'
import { useDownloadVersions } from '../composables/useDownloadVersions.js'
import { useArchivePublish } from '../composables/useArchivePublish.js'
import { normalizeDelistedPayload } from '../utils/archiveNormalize.js'
import { apiFetch } from '../utils/api.js'
import { formatRegionName } from '../utils/region.js'
import { normalizeFetchedVersion } from '../utils/version.js'
import { Search } from './icons'
import { Toast } from './MobileToast.vue'
import AppArtwork from './AppArtwork.vue'
import AccountScopeButton from './AccountScopeButton.vue'
import DownloadVersionSheet from './DownloadVersionSheet.vue'
import ArchivePublishDialog from './ArchivePublishDialog.vue'
import InstallGuideSheet from './ui/InstallGuideSheet.vue'
import SvgIcon from './SvgIcon.vue'
import closeIcon from '../assets/icons/close.svg?raw'
import chevronRightIcon from '../assets/icons/chevron-right.svg?raw'

const appStore = useAppStore()

const props = defineProps({
  selectedApp: { type: Object, default: null },
  accountsUpdated: { type: Number, default: 0 },
  isDesktop: { type: Boolean, default: false }
})

const selectedApp = computed(() => props.selectedApp)
const emit = defineEmits(['download-started', 'app-selected', 'navigate-to-account', 'navigate-to-github'])

const searchInputRef = ref(null)
const isSearchFocused = ref(false)
const pendingAppStoreCheck = ref(false)
const downloadedIpaFiles = ref([])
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

const loadCommunityDelistedStatus = async () => {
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

const otaGuide = reactive({
  visible: false,
  appName: '',
  version: '',
  installUrl: '',
  downloadUrl: ''
})

const { accounts, loadAccounts } = useAccounts()
const {
  selectedAccount,
  getRegionLabel,
  normalizeAccountIndex,
  resolveActiveAccount
} = useDownloadAccountSelection({ accounts, loadAccounts, appStore })

// Keep desktop sidebar account switch synced into DownloadManager
watch(() => appStore.downloadState.selectedAccountIndex, (storeIdx) => {
  const normalized = normalizeAccountIndex(storeIdx)
  if (normalized !== null && normalized !== selectedAccount.value && accounts.value[normalized]) {
    selectedAccount.value = normalized
  }
})

const activeAccountRegionName = computed(() => {
  const acc = accounts.value[selectedAccount.value]
  return formatRegionName(acc?.region || 'US')
})

const normalizeDownloadedIpaFile = (file) => ({
  ...file,
  appId: String(file?.appId ?? file?.app_id ?? file?.trackId ?? file?.id ?? ''),
  accountEmail: String(file?.accountEmail ?? file?.account_email ?? file?.apple_id ?? file?.email ?? ''),
  version: String(file?.version ?? file?.bundle_version ?? file?.appVersion ?? ''),
  versionId: String(file?.versionId ?? file?.version_id ?? file?.appVerId ?? file?.app_version_id ?? file?.external_identifier ?? '')
})

const loadDownloadedIpaFiles = async () => {
  try {
    const { data } = await apiFetch(`${API_BASE}/ipa-files`, { credentials: 'include' })
    if (data.ok && Array.isArray(data.data)) {
      downloadedIpaFiles.value = data.data.map(normalizeDownloadedIpaFile)
    }
  } catch (e) {
    console.warn('Failed to load ipa files:', e)
  }
}

const {
  downloading,
  showProgress,
  progressPercent,
  progressStage,
  showActionButtons,
  activeDownloadAppId,
  activeDownloadVersionId,
  activeDownloadAccountEmail,
  checkingPurchaseStatus,
  claimingSelectedApp,
  purchaseStatusText,
  purchaseRequired,
  claimRequired,
  downloadBlocked,
  downloadBlockedReason,
  purchaseActionLabel,
  isHttps,
  currentProtocol,
  startDownloadWithProgress,
  refreshPurchaseStatus,
  claimSelectedAppInBackground,
  addLog,
  localizeProgressStage,
  formatFileSize,
  openInstallUrl,
  openExternalUrl,
  getSelectedAppPrice
} = useDownload({
  onDownloadStarted: (queueItem) => {
    emit('download-started', queueItem)
    appStore.addToQueue(queueItem)
  },
  onDownloadComplete: () => {
    loadDownloadedIpaFiles()
  },
  onDownloadFailed: (error) => {
    console.error('Download failed:', error)
  },
  selectedApp,
  selectedAccount,
  accounts
})

const {
  searchQuery,
  searchResults,
  searchResultPurchaseStatusMap,
  searching,
  isAppIdInput,
  searchHistory,
  clearSearchHistory,
  handleSearch,
  confirmDirectAppId: rawConfirmDirectAppId,
  refreshSearchResultsPurchaseStatus,
  getSearchResultCategory,
  getSearchResultVersionLabel,
  getSearchResultSizeLabel,
  getSearchResultPriceLabel,
  getSearchResultPurchaseState
} = useSearch(
  accounts,
  selectedAccount,
  (app) => emit('app-selected', app),
  { debounceDelay: 300 }
)

let syncSelectedVersionNote = () => {}

const {
  appid,
  appVerId,
  versions,
  selectedVersion,
  versionsFetched,
  fetchingVersions,
  debouncedFetchVersions,
  resetVersionStateForAppChange,
  confirmDirectAppId,
  handleVersionSelected,
  handleManualVersionSubmit
} = useDownloadVersions({
  accounts,
  selectedAccount,
  rawConfirmDirectAppId,
  getRegionLabel,
  addLog,
  syncSelectedVersionNote: (options) => syncSelectedVersionNote(options),
  Toast
})

const {
  archivedVersionNotes,
  versionNote,
  getArchivedVersionSet,
  loadArchivedAppIds,
  upsertFavoriteVersion,
  unfavoriteVersion,
  syncSelectedVersionNote: syncArchiveSelectedVersionNote
} = useDownloadArchiveFavorites({
  accounts,
  selectedAccount,
  selectedApp,
  versions,
  selectedVersion,
  appVerId,
  Toast
})

syncSelectedVersionNote = syncArchiveSelectedVersionNote

const {
  showCurrentVersionProgressCard,
  currentVersionDownloadUrl,
  currentVersionInstallUrl,
  currentVersionProgressButtonLabel,
  isCurrentVersionDownloaded,
  resolveSelectedVersionPayload
} = useCurrentVersionArtifacts({
  appid,
  appVerId,
  versions,
  selectedVersion,
  selectedApp,
  selectedAccount,
  accounts,
  downloadedIpaFiles,
  taskQueue: computed(() => appStore.taskQueue),
  localizeProgressStage
})

// S0 / S1 / S2 / S3 State Machine (Opus 5.5 §2.4)
const parsedDirectAppId = computed(() => {
  const raw = String(searchQuery.value || '').trim()
  if (/^\d{5,}$/.test(raw)) return raw
  const linkMatch = raw.match(/apps\.apple\.com\/.*\/id(\d{5,})/i)
  if (linkMatch) return linkMatch[1]
  return isAppIdInput.value ? raw : ''
})

const homeState = computed(() => {
  const q = String(searchQuery.value || '').trim()
  if (!q) {
    if (searchResults.value.length > 0) return 's3'
    return isSearchFocused.value ? 's1' : 's0'
  }
  if (parsedDirectAppId.value) return 's2'
  return 's3'
})

const activeTasks = computed(() =>
  appStore.taskQueue.filter(t => t && ['downloading', 'processing', 'queued', 'running'].includes(t.status))
)
const activeTaskCount = computed(() => activeTasks.value.length)
const activeSummaryPercent = computed(() => {
  if (activeTasks.value.length === 0) return 0
  const total = activeTasks.value.reduce((sum, t) => sum + Number(t.progress || 0), 0)
  return Math.round(total / activeTasks.value.length)
})

const recentLocalIpas = computed(() => {
  const seen = new Set()
  const out = []
  for (const ipa of downloadedIpaFiles.value) {
    const key = ipa.appId || ipa.id
    if (!key || seen.has(key)) continue
    seen.add(key)
    out.push(ipa)
    if (out.length >= 8) break
  }
  return out
})

const localIpaByAppId = computed(() => {
  const map = new Map()
  for (const ipa of downloadedIpaFiles.value) {
    if (ipa.appId && !map.has(ipa.appId)) map.set(ipa.appId, ipa)
  }
  return map
})

const currentAppFavoritedVersionIds = computed(() =>
  selectedApp.value?.trackId ? getArchivedVersionSet(selectedApp.value.trackId) : new Set()
)

const currentAppDownloadedVersionIds = computed(() => {
  const set = new Set()
  const trackId = String(selectedApp.value?.trackId || appid.value || '')
  if (!trackId) return set
  for (const ipa of downloadedIpaFiles.value) {
    if (ipa.appId === trackId && ipa.versionId) set.add(ipa.versionId)
  }
  return set
})

const canContributeSelectedApp = computed(() => {
  const app = selectedApp.value
  const trackId = String(app?.trackId || '')
  if (!trackId || !/^\d+$/.test(trackId)) return false
  if (!(app?.isDelisted || app?.delisted)) return false
  if (remoteDelistedIds.value.has(trackId) || inReviewIds.value.has(trackId)) return false
  const hasLocalIpa = localIpaByAppId.value.has(trackId)
  const hasArchived = currentAppFavoritedVersionIds.value.size > 0
  return hasLocalIpa || hasArchived
})

const handleContributeSelectedApp = async (app) => {
  const trackId = String(app?.trackId || '')
  if (!trackId) return
  await prepareCandidateContribution({
    id: trackId,
    archive_key: trackId,
    name: app?.trackName || `App ID: ${trackId}`,
    icon_url: app?.artworkUrl100 || app?.artworkUrl60 || ''
  })
}

const handleSelectedAppPublish = async () => {
  await doPublish()
  if (publishDialog.result?.ok) {
    await loadCommunityDelistedStatus()
  }
}

// Single trailing Decision Pill state machine (Opus 5.5 §2.6)
const getDecisionPill = (app) => {
  const localIpa = localIpaByAppId.value.get(String(app.trackId))
  if (localIpa && localIpa.installUrl) {
    return { label: '安装', cls: 'dec-pill--primary', action: 'install-local', title: '本地已有安装包，点击直装', localIpa }
  }
  const st = getSearchResultPurchaseState(app)
  const price = Number(app?.price ?? 0)
  const priceLabel = getSearchResultPriceLabel(app)

  if ((!st && searching.value) || st?.status === 'checking') {
    return { label: '检测中', cls: 'dec-pill--muted', action: 'open', title: '正在检测当前账号购买状态' }
  }
  if (st?.purchased || st?.status === 'owned') {
    return { label: '下载', cls: 'dec-pill--tinted', action: 'open', title: '当前账号已拥有，点击选择历史版本' }
  }
  if (st?.needsPurchase || st?.status === 'not_owned') {
    if (price > 0) {
      return {
        label: `${priceLabel} ⓘ`,
        cls: 'dec-pill--paid',
        action: 'paid-info',
        title: '付费应用需先在 App Store 完成购买'
      }
    }
    return { label: '领取', cls: 'dec-pill--primary', action: 'claim', title: '免费应用，点击领取并选择版本' }
  }
  if (st?.status === 'error') {
    const isMismatch = /not in this store|not valid for use/i.test(String(st.error || ''))
    return {
      label: isMismatch ? '跨区' : '异常',
      cls: 'dec-pill--muted',
      action: 'open',
      title: st.error || '状态检测异常，点击进入详情重试'
    }
  }
  return { label: '获取', cls: 'dec-pill--tinted', action: 'open', title: '点击查看历史版本' }
}

const openAppFromSearch = (app) => {
  emit('app-selected', app)
}

const handleDecisionPillClick = async (app) => {
  const pill = getDecisionPill(app)
  if (pill.action === 'install-local' && pill.localIpa) {
    openLocalIpaInstall(pill.localIpa)
    return
  }
  if (pill.action === 'paid-info') {
    const appStoreUrl = app.trackViewUrl || `https://apps.apple.com/app/id${app.trackId}`
    Toast.show({
      message: 'ipaTool 无法代付，请先在 App Store 购买后再回此处下载历史版',
      type: 'info',
      duration: 4500,
      action: {
        label: '前往商店',
        onClick: () => openExternalUrl(appStoreUrl)
      }
    })
    return
  }
  openAppFromSearch(app)
  if (pill.action === 'claim') {
    await nextTick()
    try {
      const account = await resolveActiveAccount()
      if (account) {
        await claimSelectedAppInBackground(String(app.trackId), '')
      }
    } catch (error) {
      Toast.error(error?.message || '领取失败')
    }
  }
}

const handleSearchInput = () => {
  if (!parsedDirectAppId.value) {
    handleSearch()
  }
}

const handleSearchEnter = () => {
  if (parsedDirectAppId.value) {
    handleConfirmDirectAppId()
  } else {
    handleSearch()
  }
}

const clearQuery = () => {
  searchQuery.value = ''
  searchResults.value = []
  searchInputRef.value?.focus()
}

const cancelSearch = () => {
  searchQuery.value = ''
  searchResults.value = []
  isSearchFocused.value = false
  searchInputRef.value?.blur()
}

const applyHistoryQuery = (q) => {
  searchQuery.value = q
  isSearchFocused.value = false
  if (!parsedDirectAppId.value) {
    handleSearch()
  }
}

const handleConfirmDirectAppId = () => {
  if (!parsedDirectAppId.value) return
  searchQuery.value = parsedDirectAppId.value
  isSearchFocused.value = false
  confirmDirectAppId()
}

const goToQueueTab = () => {
  appStore.activeTab = 'ipa'
}

// OTA Closure Helpers
const openLocalIpaInstall = (ipa) => {
  otaGuide.appName = ipa.appName || `App ${ipa.appId}`
  otaGuide.version = ipa.version || ''
  otaGuide.installUrl = ipa.installUrl || ''
  otaGuide.downloadUrl = ipa.downloadUrl || ''
  otaGuide.visible = true
}

const openCurrentVersionOtaGuide = () => {
  if (!currentVersionInstallUrl.value) {
    Toast.warning('安装链接尚未生成')
    return
  }
  const activeVer = versions.value.find(v => String(v.external_identifier ?? v.version_id ?? v.id) === String(selectedVersion.value))
  otaGuide.appName = selectedApp.value?.trackName || `App ${appid.value}`
  otaGuide.version = activeVer?.bundle_version || activeVer?.version || ''
  otaGuide.installUrl = currentVersionInstallUrl.value
  otaGuide.downloadUrl = currentVersionDownloadUrl.value
  otaGuide.visible = true
}

const handleOtaTrigger = (url) => {
  if (url) openInstallUrl(url)
}

const handleOtaDownloadFallback = () => {
  if (otaGuide.downloadUrl) {
    window.open(otaGuide.downloadUrl, '_blank', 'noopener')
  }
}

// Row-level Favorite & Frameless Note handlers (Opus 5.5 spec)
const handleRowFavoriteVersion = async (ver) => {
  await upsertFavoriteVersion(ver, '', { silent: true })
}

const handleRowSaveNote = async ({ ver, note }) => {
  await upsertFavoriteVersion(ver, note)
}

const handleRowUnfavoriteVersion = async (ver) => {
  await unfavoriteVersion(ver)
}

// Store Sync & Existing Lifecycle
const syncStateToStore = () => {
  appStore.updateDownloadState('selectedAccountIndex', selectedAccount.value)
  appStore.updateDownloadState('appVersionId', appVerId.value)
  appStore.updateDownloadState('availableVersions', versions.value)
  appStore.updateDownloadState('selectedVersionId', selectedVersion.value)
  appStore.updateDownloadState('versionsLoaded', versionsFetched.value)
  appStore.updateDownloadState('showProgressPanel', showProgress.value)
  appStore.updateDownloadState('progressPercentage', progressPercent.value)
  appStore.updateDownloadState('progressMessage', progressStage.value)
  appStore.updateDownloadState('activeDownloadAppId', activeDownloadAppId.value)
  appStore.updateDownloadState('activeDownloadVersionId', activeDownloadVersionId.value)
  appStore.updateDownloadState('activeDownloadAccountEmail', activeDownloadAccountEmail.value)
  appStore.updateDownloadState('searchQuery', searchQuery.value)
  appStore.updateDownloadState('searchResults', searchResults.value)
  appStore.updateDownloadState('searchResultPurchaseStatusMap', searchResultPurchaseStatusMap.value)
}

const restoreStateFromStore = () => {
  const st = appStore.downloadState
  if (st.selectedAccountIndex !== undefined && st.selectedAccountIndex !== null && st.selectedAccountIndex !== '') {
    selectedAccount.value = normalizeAccountIndex(st.selectedAccountIndex)
  }
  if (st.appId !== undefined) appid.value = st.appId
  if (st.appVersionId !== undefined) appVerId.value = st.appVersionId
  if (st.availableVersions !== undefined) {
    versions.value = (Array.isArray(st.availableVersions) ? st.availableVersions : [])
      .map(normalizeFetchedVersion)
      .filter(Boolean)
  }
  if (st.selectedVersionId !== undefined) selectedVersion.value = st.selectedVersionId
  if (st.versionsLoaded !== undefined) versionsFetched.value = st.versionsLoaded
  if (st.showProgressPanel !== undefined) showProgress.value = st.showProgressPanel
  if (st.progressPercentage !== undefined) progressPercent.value = st.progressPercentage
  if (st.progressMessage !== undefined) progressStage.value = localizeProgressStage(st.progressMessage)
  if (st.activeDownloadAppId !== undefined) activeDownloadAppId.value = st.activeDownloadAppId || ''
  if (st.activeDownloadVersionId !== undefined) activeDownloadVersionId.value = st.activeDownloadVersionId || ''
  if (st.activeDownloadAccountEmail !== undefined) activeDownloadAccountEmail.value = st.activeDownloadAccountEmail || ''
  downloading.value = !!(showProgress.value && !showActionButtons.value && progressPercent.value < 100)
  if (st.searchQuery !== undefined) searchQuery.value = st.searchQuery || ''
  if (st.searchResults !== undefined) searchResults.value = Array.isArray(st.searchResults) ? st.searchResults : []
  if (st.searchResultPurchaseStatusMap !== undefined) {
    searchResultPurchaseStatusMap.value = st.searchResultPurchaseStatusMap && typeof st.searchResultPurchaseStatusMap === 'object'
      ? st.searchResultPurchaseStatusMap
      : {}
  }
  if (!props.selectedApp) {
    appid.value = ''
    versions.value = []
    selectedVersion.value = ''
    versionsFetched.value = false
    appVerId.value = ''
  }
}

watch(() => props.selectedApp, (newApp, oldApp) => {
  const newTrackId = newApp?.trackId ? String(newApp.trackId) : ''
  const oldTrackId = oldApp?.trackId ? String(oldApp.trackId) : ''
  if (newTrackId !== oldTrackId) {
    resetVersionStateForAppChange({ loading: true })
    versionNote.value = ''
    loadArchivedAppIds()
  }
  appid.value = newTrackId
}, { immediate: true })

watch([selectedAccount, appid], ([newAccount, newAppid]) => {
  if (newAccount !== '' && newAccount !== null && newAppid) {
    debouncedFetchVersions()
  }
})

watch(selectedAccount, (newIdx, oldIdx) => {
  if (newIdx === oldIdx || newIdx === '' || newIdx === null) return
  const acc = accounts.value[newIdx]
  if (!acc) return
  const q = String(searchQuery.value || '').trim()
  if (q && !parsedDirectAppId.value) {
    handleSearch()
  } else if (searchResults.value.length > 0 && acc.token) {
    refreshSearchResultsPurchaseStatus(searchResults.value, acc.token)
  }
})

watch(selectedVersion, () => {
  syncSelectedVersionNote({ force: true })
})

watch(
  [() => props.selectedApp?.trackId, selectedAccount],
  async ([trackId, accountIndex]) => {
    if (!trackId) {
      purchaseStatusText.value = '待检测'
      return
    }
    if (accountIndex === '' || accountIndex === null || accountIndex === undefined) {
      purchaseStatusText.value = '请选择账号后检测'
      return
    }
    await refreshSelectedAppMetadata()
    await refreshPurchaseStatus()
  },
  { immediate: true }
)

watch(
  [
    selectedAccount,
    appVerId,
    versions,
    selectedVersion,
    versionsFetched,
    showProgress,
    progressPercent,
    progressStage,
    activeDownloadAppId,
    activeDownloadVersionId,
    activeDownloadAccountEmail,
    searchQuery,
    searchResults,
    searchResultPurchaseStatusMap
  ],
  () => syncStateToStore(),
  { deep: true }
)

const refreshSelectedAppMetadata = async () => {
  if (!props.selectedApp?.trackId) return
  const trackId = String(props.selectedApp.trackId)
  const region = accounts.value[selectedAccount.value]?.region || 'US'
  const needsFill = !props.selectedApp?.formattedPrice
    || !props.selectedApp?.fileSizeBytes
    || props.selectedApp?.isDirectAppId
  if (!needsFill) return
  try {
    const { response, data } = await apiFetch(`${API_BASE}/app-meta?appid=${encodeURIComponent(trackId)}&region=${encodeURIComponent(region)}`)
    const app = data?.data
    if (response.ok && data?.ok && app) {
      appStore.setSelectedApp({ ...props.selectedApp, ...app, isDelisted: false, isDirectAppId: false })
      return
    }
    if (response.status === 404) {
      // 仅当后端多区核验确认已下架（或已存在于社区/本地下架记录）时才标记 isDelisted，避免把跨区未上架误标为已下架
      const localIpa = localIpaByAppId.value.get(trackId)
      const confirmedDelisted = data?.delisted === true
        || remoteDelistedIds.value.has(trackId)
        || Boolean(localIpa?.delisted)
      const patch = data?.delisted === false
        ? { isDelisted: false }
        : (confirmedDelisted ? { isDelisted: true } : {})
      if (localIpa) {
        if (localIpa.appName && !/^app id[:\s]/i.test(localIpa.appName)) patch.trackName = localIpa.appName
        if (localIpa.bundleId && localIpa.bundleId !== 'unknown.bundle') patch.bundleId = localIpa.bundleId
        if (localIpa.artistName) patch.artistName = localIpa.artistName
        if (localIpa.artworkUrl) {
          patch.artworkUrl100 = localIpa.artworkUrl
          patch.artworkUrl60 = localIpa.artworkUrl
        }
      }
      if (!patch.trackName || !patch.artworkUrl100) {
        try {
          const { response: cResp, data: cData } = await apiFetch(`${API_BASE}/community/delisted/${encodeURIComponent(trackId)}`)
          if (cResp.ok && cData?.ok && cData.data) {
            const cApp = cData.data
            if (data?.delisted !== false) patch.isDelisted = true
            if (!patch.trackName && cApp.name) patch.trackName = cApp.name
            if (!patch.bundleId && cApp.bundle_id) patch.bundleId = cApp.bundle_id
            if (!patch.artistName && cApp.artist_name) patch.artistName = cApp.artist_name
            if (!patch.artworkUrl100 && cApp.icon_url) {
              patch.artworkUrl100 = cApp.icon_url
              patch.artworkUrl60 = cApp.icon_url
            }
          }
        } catch {}
      }
      if (Object.keys(patch).length > 0 && String(props.selectedApp?.trackId || '') === trackId) {
        appStore.setSelectedApp({ ...props.selectedApp, ...patch })
      }
    }
  } catch (error) {
    console.warn('Failed to enrich selected app metadata:', error)
  }
}

const downloadCompletedIpa = () => {
  if (!currentVersionDownloadUrl.value) {
    Toast.warning('下载链接未就绪')
    return
  }
  window.open(currentVersionDownloadUrl.value, '_blank', 'noopener')
}

const buyOrClaimSelectedApp = async () => {
  try {
    const price = getSelectedAppPrice()
    if (price === null) {
      Toast.show('价格未知，请先确认商店信息')
      return
    }
    if (price <= 0) {
      const account = await resolveActiveAccount()
      if (!account) return
      await claimSelectedAppInBackground(appid.value, selectedVersion.value)
      return
    }
    const appStoreUrl = props.selectedApp?.trackViewUrl || `https://apps.apple.com/app/id${props.selectedApp.trackId}`
    pendingAppStoreCheck.value = true
    purchaseStatusText.value = '等待完成 App Store 购买后自动复检'
    Toast.info('即将打开 App Store 商品页，购买完成后返回会自动复检状态')
    openExternalUrl(appStoreUrl)
  } catch (error) {
    Toast.error(error.message || '操作失败')
  }
}

const startInstallFlow = async () => {
  try {
    const { versionId, versionLabel } = resolveSelectedVersionPayload()
    selectedVersion.value = versionId
    appVerId.value = versionId
    await startDownloadWithProgress(appid.value, versionId, false, true, versionLabel)
  } catch (error) {
    Toast.error(error.message || '安装启动失败')
  }
}

const directLinkDownload = async (autoPurchase = false) => {
  try {
    const { versionId, versionLabel } = resolveSelectedVersionPayload()
    selectedVersion.value = versionId
    appVerId.value = versionId
    await startDownloadWithProgress(appid.value, versionId, autoPurchase, false, versionLabel)
  } catch (error) {
    Toast.error(error.message || '下载启动失败')
  }
}

const handleAppStoreReturn = async () => {
  if (document.hidden || !pendingAppStoreCheck.value || checkingPurchaseStatus.value) return
  pendingAppStoreCheck.value = false
  await refreshPurchaseStatus(appid.value, selectedVersion.value)
}

onMounted(() => {
  loadAccounts()
  loadArchivedAppIds()
  loadDownloadedIpaFiles()
  loadCommunityDelistedStatus()
  appStore.loadGithubTokenStatus().catch(() => {})
  restoreStateFromStore()
  isHttps.value = window.location.protocol === 'https:'
  currentProtocol.value = window.location.protocol
  window.addEventListener('focus', handleAppStoreReturn)
  window.addEventListener('pageshow', handleAppStoreReturn)
  document.addEventListener('visibilitychange', handleAppStoreReturn)
})

onActivated(() => {
  loadArchivedAppIds()
  loadDownloadedIpaFiles()
  loadCommunityDelistedStatus()
})

onBeforeUnmount(() => {
  window.removeEventListener('focus', handleAppStoreReturn)
  window.removeEventListener('pageshow', handleAppStoreReturn)
  document.removeEventListener('visibilitychange', handleAppStoreReturn)
})
</script>

<style scoped>
.explore-shell {
  flex: 1;
  min-height: 0;
  height: 100%;
  display: flex;
  overflow: hidden;
  background: var(--bg-canvas);
}

.explore-shell--mobile {
  flex-direction: column;
}

.explore-shell--desktop {
  flex-direction: row;
}

.explore-pane {
  flex: 1;
  min-width: 0;
  min-height: 0;
  display: flex;
  flex-direction: column;
  overflow: hidden;
}

.explore-shell--desktop .explore-pane {
  flex: 0 0 396px;
  border-right: 0.5px solid var(--separator-hairline);
}

/* Frosted Header & Search */
.explore-nav {
  flex-shrink: 0;
  padding: max(12px, env(safe-area-inset-top, 0px)) 16px 12px;
  background: var(--material-bar);
  -webkit-backdrop-filter: var(--blur-bar);
  backdrop-filter: var(--blur-bar);
  border-bottom: 0.5px solid var(--separator-hairline);
  position: relative;
  z-index: 25;
}

.explore-shell--desktop .explore-nav {
  padding: 16px 16px 12px;
  background: var(--bg-canvas);
  backdrop-filter: none;
  border-bottom: none;
}

.explore-nav__row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  margin-bottom: 10px;
}

.explore-ltitle {
  font-size: 28px;
  font-weight: 700;
  letter-spacing: -0.025em;
  line-height: 1.15;
  color: var(--label-1);
}

.explore-stitle {
  font-size: 17px;
  font-weight: 600;
  color: var(--label-1);
}

.explore-nav__desk-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  margin-bottom: 10px;
}

.explore-desk-title {
  font-size: 15px;
  font-weight: 700;
  color: var(--label-1);
}

.explore-desk-kbd {
  font-size: 11px;
  color: var(--label-3);
}

.explore-search-row {
  display: flex;
  align-items: center;
  gap: 8px;
}

.explore-search {
  flex: 1;
  min-width: 0;
  height: 36px;
  border-radius: var(--r-sm);
  background: var(--fill-3);
  display: flex;
  align-items: center;
  gap: 7px;
  padding: 0 10px;
}

.explore-search__icon {
  width: 15px;
  height: 15px;
  color: var(--label-2);
  flex-shrink: 0;
}

.explore-search__input {
  flex: 1;
  min-width: 0;
  border: none;
  background: transparent;
  outline: none;
  color: var(--label-1);
  font-size: 14px;
}

.explore-search__input::placeholder {
  color: var(--label-2);
}

.explore-search__clear {
  width: 20px;
  height: 20px;
  border: none;
  border-radius: 99px;
  background: var(--fill-1);
  color: var(--bg-surface);
  display: grid;
  place-items: center;
  cursor: pointer;
  flex-shrink: 0;
}

.explore-cancel-btn {
  border: none;
  background: transparent;
  color: var(--accent-ink);
  font-size: 14px;
  font-weight: 500;
  cursor: pointer;
  padding: 4px 2px;
  flex-shrink: 0;
}

.explore-scroll {
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  overscroll-behavior: contain;
}

.explore-scroll__inner {
  padding: 14px 16px 28px;
  display: flex;
  flex-direction: column;
  gap: 16px;
}

.explore-block {
  display: flex;
  flex-direction: column;
}

.explore-text-btn {
  border: none;
  background: transparent;
  color: var(--accent-ink);
  font-size: 12px;
  font-weight: 600;
  cursor: pointer;
  padding: 0;
}

/* S0 Active Task Bar */
.active-strip {
  width: 100%;
  border: none;
  padding: 12px 14px;
  display: flex;
  align-items: center;
  justify-content: space-between;
  cursor: pointer;
  color: var(--label-1);
}

.active-strip__left {
  display: flex;
  align-items: center;
  gap: 8px;
  font-size: 13.5px;
  font-weight: 600;
}

.active-mini-tag {
  border: none;
  border-radius: var(--r-pill);
  background: var(--accent-tint);
  color: var(--accent-ink);
  font-size: 11px;
  font-weight: 600;
  padding: 3px 9px;
  display: inline-flex;
  align-items: center;
  gap: 5px;
  cursor: pointer;
}

.active-mini-dot {
  width: 7px;
  height: 7px;
  border-radius: 99px;
  background: var(--success);
  flex-shrink: 0;
}

/* S0 Recent Local IPA Horizontal Rail */
.recent-rail {
  display: flex;
  gap: 12px;
  overflow-x: auto;
  scrollbar-width: none;
  padding: 2px 2px 4px;
}

.recent-rail::-webkit-scrollbar {
  display: none;
}

.recent-tile {
  width: 72px;
  flex-shrink: 0;
  border: none;
  background: transparent;
  padding: 0;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 5px;
  cursor: pointer;
  color: var(--label-1);
}

.recent-tile__art-wrap {
  position: relative;
  display: inline-flex;
}

.recent-tile__icon {
  width: 56px !important;
  height: 56px !important;
  border-radius: 13px !important;
}

.recent-tile__delisted {
  position: absolute;
  top: -3px;
  right: -5px;
  padding: 1px 5px;
  border-radius: var(--r-pill);
  background: var(--warning-tint);
  color: var(--warning-ink);
  font-size: 9.5px;
  font-weight: 700;
  line-height: 1.3;
  box-shadow: 0 0 0 1.5px var(--bg-canvas);
}

.recent-tile__name {
  width: 100%;
  font-size: 11.5px;
  font-weight: 500;
  text-align: center;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.recent-tile__ver {
  font-size: 10px;
  color: var(--label-3);
}

/* S1 History Rows */
.history-row {
  width: 100%;
  min-height: 44px;
  border: none;
  background: transparent;
  padding: 10px 14px;
  display: flex;
  align-items: center;
  gap: 10px;
  cursor: pointer;
  color: var(--label-1);
  text-align: left;
  position: relative;
}

.history-row + .history-row::before {
  content: '';
  position: absolute;
  top: 0;
  left: 38px;
  right: 0;
  height: 0.5px;
  background: var(--separator-hairline);
}

.history-row:active,
.history-row:hover {
  background: var(--fill-4);
}

.history-row__icon {
  width: 14px;
  height: 14px;
  color: var(--label-3);
  flex-shrink: 0;
}

.history-row__text {
  flex: 1;
  min-width: 0;
  font-size: 14px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.history-row__chev {
  width: 14px;
  height: 14px;
  color: var(--label-3);
  flex-shrink: 0;
}

/* S2 Direct App ID Card & Empty Cards */
.direct-card,
.explore-empty-card {
  padding: 20px 18px;
  text-align: center;
}

.direct-card__title,
.explore-empty-card__title {
  font-size: 16px;
  font-weight: 700;
  color: var(--label-1);
}

.direct-card__desc,
.explore-empty-card__desc {
  font-size: 13px;
  color: var(--label-2);
  margin: 6px 0 16px;
  line-height: 1.5;
}

.explore-primary-btn {
  width: 100%;
  height: 44px;
  border: none;
  border-radius: var(--r-sm);
  background: var(--accent);
  color: var(--on-accent);
  font-size: 14.5px;
  font-weight: 600;
  cursor: pointer;
}

.explore-subtle-hint {
  text-align: center;
  padding: 28px 16px;
  font-size: 13px;
  color: var(--label-2);
}

/* S3 App Store Result Rows */
.res-row {
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 11px 14px;
  cursor: pointer;
  position: relative;
  transition: background var(--dur-fast) ease;
}

.res-row + .res-row::before {
  content: '';
  position: absolute;
  top: 0;
  left: 78px;
  right: 0;
  height: 0.5px;
  background: var(--separator-hairline);
}

.res-row:hover {
  background: var(--fill-4);
}

.res-row.is-selected {
  background: var(--accent-tint);
}

.res-row__icon {
  width: 52px !important;
  height: 52px !important;
  border-radius: 12px !important;
  flex-shrink: 0;
}

.res-row__body {
  flex: 1;
  min-width: 0;
}

.res-row__title {
  font-size: 15px;
  font-weight: 600;
  color: var(--label-1);
  line-height: 1.25;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.res-row__sub {
  font-size: 12.5px;
  color: var(--label-2);
  margin-top: 2px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.res-row__meta {
  font-size: 11.5px;
  color: var(--label-3);
  margin-top: 2px;
}

/* Trailing Single Decision Pill (44pt hit area via ::before) */
.dec-pill {
  position: relative;
  height: 30px;
  padding: 0 14px;
  border-radius: var(--r-pill);
  border: none;
  font-size: 13px;
  font-weight: 700;
  cursor: pointer;
  flex-shrink: 0;
  white-space: nowrap;
  transition: transform var(--dur-fast) var(--ease-ios);
}

.dec-pill::before {
  content: '';
  position: absolute;
  inset: -7px -6px;
}

.dec-pill:active {
  transform: scale(0.95);
}

.dec-pill--primary {
  background: var(--accent);
  color: var(--on-accent);
}

.dec-pill--tinted {
  background: var(--fill-3);
  color: var(--accent-ink);
}

.dec-pill--muted {
  background: var(--fill-4);
  color: var(--label-3);
  font-weight: 600;
}

.dec-pill--paid {
  background: transparent;
  border: 1px solid var(--separator-opaque);
  color: var(--label-2);
  font-weight: 600;
}

/* Skeletons */
.res-row--skeleton {
  pointer-events: none;
}

.sk-box {
  background: var(--fill-3);
  border-radius: 6px;
  animation: sk-pulse 1.4s ease-in-out infinite;
}

.sk-icon {
  width: 52px;
  height: 52px;
  border-radius: 12px;
  flex-shrink: 0;
}

.sk-line-1 {
  width: 58%;
  height: 15px;
  margin-bottom: 7px;
}

.sk-line-2 {
  width: 82%;
  height: 12px;
}

.sk-pill {
  width: 58px;
  height: 30px;
  border-radius: 99px;
}

@keyframes sk-pulse {
  0%, 100% { opacity: 1; }
  50% { opacity: 0.45; }
}
</style>
