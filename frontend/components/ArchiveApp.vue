<template>
  <div class="archive-page">
    <!-- Frosted Top Nav & 3-Segment Control -->
    <div class="archive-nav">
      <div class="archive-nav__inner">
        <div class="archive-nav__row">
          <h1 class="archive-title">
            收藏
          </h1>
          <button
            type="button"
            class="archive-refresh-btn"
            :disabled="favoritesLoading || delistedLoading || localCandidatesLoading"
            @click="refreshArchiveView"
          >
            {{ favoritesLoading || delistedLoading || localCandidatesLoading ? '刷新中…' : '刷新' }}
          </button>
        </div>
        <div class="aplus-seg">
          <button
            type="button"
            :class="['aplus-seg__btn', { 'is-active': activeTab === 'favorites' }]"
            @click="activeTab = 'favorites'"
          >
            收藏 ({{ favoriteVersionItems.length }})
          </button>
          <button
            type="button"
            :class="['aplus-seg__btn', { 'is-active': activeTab === 'delisted' }]"
            @click="activeTab = 'delisted'"
          >
            社区下架 ({{ delistedApps.length }})
          </button>
          <button
            type="button"
            :class="['aplus-seg__btn', { 'is-active': activeTab === 'candidates' }]"
            @click="activeTab = 'candidates'"
          >
            待贡献 ({{ localCandidates.length }})
          </button>
        </div>
      </div>
    </div>

    <div class="archive-scroll">
      <div class="archive-inner">
        <!-- Tab 1: My Favorites (Opus 5.5 Outside Group Headers + Frameless Notes + Swipe Actions) -->
        <div v-show="activeTab === 'favorites'">
          <div
            v-if="favoritesLoading && favorites.length === 0"
            class="archive-loading"
          >
            <EmptyState
              type="loading"
              text=""
            />
          </div>

          <div
            v-else-if="groupedFavorites.length === 0"
            class="aplus-group archive-empty-card"
          >
            <div class="archive-empty-card__title">
              暂无收藏版本
            </div>
            <p class="archive-empty-card__desc">
              在「探索」页打开任意应用的历史版本列表，轻点行尾星标即可收藏并添加备注。
            </p>
          </div>

          <template v-else>
            <section
              v-for="group in groupedFavorites"
              :key="group.appId"
              class="arch-group"
            >
              <!-- Opus 5.5 §3: 24px icon + name OUTSIDE above the Inset Grouped card -->
              <header class="arch-group__head">
                <AppArtwork
                  :src="group.icon_url"
                  :alt="group.name"
                  :label="group.name"
                  class="arch-group__ico"
                />
                <span class="arch-group__name">{{ group.name }}</span>
                <span
                  v-if="group.delisted"
                  class="arch-badge arch-badge--delisted"
                >已下架</span>
                <span
                  v-if="group.region_label"
                  class="arch-group__region"
                >{{ group.region_label }}</span>
                <button
                  v-if="canContributeFavoriteGroup(group)"
                  type="button"
                  class="arch-group__contribute"
                  :disabled="contributingAppId === group.appId"
                  @click="handleContributeGroup(group)"
                >
                  {{ contributingAppId === group.appId ? '准备中…' : '贡献 PR' }}
                </button>
              </header>

              <div class="aplus-group">
                <ul class="arch-list">
                  <li
                    v-for="item in group.versions"
                    :key="item.rowKey"
                    class="arch-swipe-wrap"
                    :class="{ 'is-swiped': swipedRowKey === item.rowKey }"
                  >
                    <!-- iOS Swipe-Left Actions (备注 / 移除) -->
                    <div class="arch-swipe-actions">
                      <button
                        type="button"
                        class="arch-swipe-btn is-note"
                        @click.stop="triggerRowEditNote(item)"
                      >
                        备注
                      </button>
                      <button
                        type="button"
                        class="arch-swipe-btn is-remove"
                        @click.stop="handleRemoveWithUndo(item)"
                      >
                        移除
                      </button>
                    </div>

                    <!-- Main Clean Version Row (NO redundant star on Favorites page) -->
                    <div
                      class="arch-row"
                      :class="{ 'is-fresh': editingNoteKey === item.rowKey }"
                      @click="toggleRowSwipe(item.rowKey)"
                    >
                      <div class="arch-row__body">
                        <div class="arch-row__title">
                          <span class="tnum">{{ item.version || item.version_id || '最新版' }}</span>
                          <span
                            v-if="item.version_id"
                            class="arch-row__vid font-mono"
                          >#{{ item.version_id }}</span>
                        </div>

                        <!-- Frameless Inline Note (hidden cleanly when empty unless editing) -->
                        <input
                          :ref="(el) => setNoteRef(item.rowKey, el)"
                          :value="item.description || ''"
                          type="text"
                          maxlength="40"
                          enterkeyhint="done"
                          placeholder="添加备注"
                          class="opus-note"
                          @click.stop
                          @keydown="handleNoteKeydown($event, item)"
                          @blur="handleNoteBlur(item, $event.target.value)"
                        >

                        <div
                          v-if="item.artist_name"
                          class="arch-row__meta"
                        >
                          {{ item.artist_name }}
                        </div>
                      </div>

                      <div class="arch-row__trail">
                        <button
                          type="button"
                          class="arch-get-btn"
                          :disabled="downloadingAppId === (item.archive_key || item.appId)"
                          @click.stop="downloadArchivedVersion(item)"
                        >
                          {{ downloadingAppId === (item.archive_key || item.appId) ? '下载中…' : '获取' }}
                        </button>
                      </div>
                    </div>
                  </li>
                </ul>
              </div>
            </section>

            <p class="arch-hint">
              轻点备注文字可原位编辑 · 轻点行空白处展开「备注 / 移除」操作
            </p>
          </template>
        </div>

        <!-- Tab 2: Community Delisted Archive -->
        <div v-show="activeTab === 'delisted'">
          <div
            v-if="integrityWarnings.length"
            class="integrity-box"
          >
            <div
              v-for="w in integrityWarnings"
              :key="w.appId"
              class="integrity-item"
            >
              {{ w.name }}：{{ w.message }}
            </div>
          </div>

          <div
            v-if="delistedLoading && delistedApps.length === 0"
            class="archive-loading"
          >
            <EmptyState
              type="loading"
              text=""
            />
          </div>

          <div
            v-else-if="delistedApps.length === 0"
            class="aplus-group archive-empty-card"
          >
            <div class="archive-empty-card__title">
              暂无社区下架归档
            </div>
            <p class="archive-empty-card__desc">
              未能获取到官方下架索引或当前索引为空。
            </p>
          </div>

          <div
            v-else
            class="aplus-group"
          >
            <div
              v-for="app in delistedApps"
              :key="`delisted-${app.archive_key || app.id}`"
              class="comm-row"
              @click="openArchiveVersionSelect(app)"
            >
              <AppArtwork
                :src="app.icon_url"
                :alt="app.name"
                :label="app.name"
                class="comm-row__ico"
              />
              <div class="comm-row__body">
                <div class="comm-row__name-wrap">
                  <span class="comm-row__name">{{ app.name }}</span>
                  <span class="arch-badge arch-badge--delisted">已下架</span>
                </div>
                <div class="comm-row__meta">
                  {{ app.artist_name || '社区归档' }} · {{ (app.versions || []).length || 1 }} 个归档版本
                </div>
              </div>
              <button
                type="button"
                class="arch-get-btn"
                :disabled="downloadingAppId === (app.archive_key || app.id)"
                @click.stop="openArchiveVersionSelect(app)"
              >
                查看
              </button>
            </div>
          </div>
        </div>

        <!-- Tab 3: Local Delisted Candidates & GitHub PR Contribution -->
        <div v-show="activeTab === 'candidates'">
          <!-- Missing GitHub PAT Empty/Guide Card (Opus 5.5 §5.4) -->
          <div
            v-if="!githubTokenConfigured"
            class="aplus-group pat-banner"
          >
            <div class="pat-banner__title">
              连接 GitHub 以贡献下架归档
            </div>
            <p class="pat-banner__desc">
              检测到本地有 {{ localCandidates.length }} 个商店未收录候选。配置 GitHub PAT 后可预览元数据 Diff 并一键发起 PR。
            </p>
            <button
              type="button"
              class="pat-banner__btn"
              @click="emit('navigate-to-github')"
            >
              去配置 GitHub PAT →
            </button>
          </div>

          <div
            v-if="localCandidatesLoading && localCandidates.length === 0"
            class="archive-loading"
          >
            <EmptyState
              type="loading"
              text=""
            />
          </div>

          <div
            v-else-if="localCandidates.length === 0"
            class="aplus-group archive-empty-card"
          >
            <div class="archive-empty-card__title">
              暂无本地待贡献应用
            </div>
            <p class="archive-empty-card__desc">
              本地下载记录中尚未发现社区未收录的下架应用。
            </p>
          </div>

          <div
            v-else
            class="aplus-group"
          >
            <div
              v-for="app in localCandidates"
              :key="`cand-${app.archive_key || app.id}`"
              class="comm-row"
            >
              <AppArtwork
                :src="app.icon_url"
                :alt="app.name"
                :label="app.name"
                class="comm-row__ico"
              />
              <div class="comm-row__body">
                <div class="comm-row__name-wrap">
                  <span class="comm-row__name">{{ app.name }}</span>
                  <span class="arch-badge arch-badge--delisted">已下架</span>
                </div>
                <div class="comm-row__meta font-mono">
                  {{ (app.versions || []).length || 1 }} 个版本 · {{ app.bundle_id || `App ID ${app.id}` }}
                </div>
              </div>
              <button
                type="button"
                class="arch-get-btn arch-get-btn--primary"
                :disabled="contributingAppId === (app.archive_key || app.id)"
                @click="handleCandidateContribute(app)"
              >
                {{ contributingAppId === (app.archive_key || app.id) ? '准备中…' : (githubTokenConfigured ? '贡献 PR' : '去配置 PAT') }}
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>

    <ArchiveVersionSelectSheet
      v-model="versionSelectSheet.visible"
      :app="versionSelectSheet.app"
      :versions="versionSelectSheet.versions"
      :selected-version-id="versionSelectSheet.selectedVersionId"
      :loading="versionSelectSheet.loading"
      @select="handleArchiveVersionSelect"
      @download="downloadSelectedArchiveVersion"
    />

    <ArchivePublishDialog
      v-model:visible="publishDialog.visible"
      v-model:notes="publishDialog.notes"
      :app-name="publishDialog.appName"
      :preview-json="publishDialog.previewJson"
      :warnings="publishDialog.warnings"
      :loading="publishDialog.loading"
      :result="publishDialog.result"
      @publish="handlePublishAndRefresh"
    />
  </div>
</template>

<script setup>
import { computed, nextTick, onActivated, onMounted, reactive, ref } from 'vue'
import { API_BASE } from '../config.js'
import { apiFetch } from '../utils/api.js'
import { useAppStore } from '../stores/app'
import AppArtwork from './AppArtwork.vue'
import EmptyState from './EmptyState.vue'
import { Toast } from './MobileToast.vue'
import ArchiveVersionSelectSheet from './ArchiveVersionSelectSheet.vue'
import ArchivePublishDialog from './ArchivePublishDialog.vue'
import { useArchiveAccounts } from '../composables/useArchiveAccounts.js'
import { useArchiveData } from '../composables/useArchiveData.js'
import { useArchiveDownload } from '../composables/useArchiveDownload.js'
import { useArchivePublish } from '../composables/useArchivePublish.js'
import { useArchiveVersions } from '../composables/useArchiveVersions.js'

const emit = defineEmits(['navigate-to-github'])
const appStore = useAppStore()

const activeTab = computed({
  get: () => {
    const val = appStore.archiveTab || 'favorites'
    return ['favorites', 'delisted', 'candidates'].includes(val) ? val : 'favorites'
  },
  set: (value) => {
    appStore.archiveTab = value
  }
})

const swipedRowKey = ref('')
const editingNoteKey = ref('')
const noteRefs = new Map()

const setNoteRef = (key, el) => {
  if (el) noteRefs.set(key, el)
  else noteRefs.delete(key)
}

const { activeAccount, ensureAccounts, requireActiveAccount } = useArchiveAccounts()
const {
  selectedVersionByApp,
  getVersionOptions,
  setSelectedVersion,
  applyVersionDefaults,
  prepareVersions
} = useArchiveVersions({ activeAccount })

const {
  favorites,
  delistedApps,
  localCandidates,
  remoteDelistedIds,
  inReviewIds,
  favoritesLoading,
  delistedLoading,
  localCandidatesLoading,
  integrityWarnings,
  favoriteVersionItems,
  refreshAll,
  loadFavorites,
  prepareCommunityApp
} = useArchiveData({ ensureAccounts, applyVersionDefaults, prepareVersions })

const groupedFavorites = computed(() => {
  const map = new Map()
  for (const item of favoriteVersionItems.value) {
    const appId = String(item.appId || '')
    if (!map.has(appId)) {
      map.set(appId, {
        appId,
        name: item.name,
        icon_url: item.icon_url,
        region_label: item.region_label,
        delisted: Boolean(item.delisted || remoteDelistedIds.value.has(appId)),
        versions: []
      })
    }
    map.get(appId).versions.push({
      ...item,
      rowKey: `${appId}:${item.version_id || item.version || 'default'}`
    })
  }
  return [...map.values()]
})

const canContributeFavoriteGroup = (group) =>
  Boolean(group?.delisted && /^\d+$/.test(String(group.appId || '')) && !remoteDelistedIds.value.has(group.appId) && !inReviewIds.value.has(group.appId))

const versionSelectSheet = reactive({
  visible: false,
  app: null,
  versions: [],
  selectedVersionId: '',
  loading: false
})

const githubTokenConfigured = computed(() => appStore.githubTokenStatus.configured)

const prepareApp = async (app) => {
  try {
    const versions = await prepareVersions(app)
    if (!versions.length && !getVersionOptions(app).length) {
      Toast.warning('未获取到可用版本')
    }
  } catch (error) {
    if (!getVersionOptions(app).length) {
      Toast.warning(error.message || '加载版本失败')
    }
  }
}

const openArchiveVersionSelect = async (app) => {
  versionSelectSheet.visible = true
  versionSelectSheet.app = app
  versionSelectSheet.loading = true
  const archiveKey = app.archive_key || app.id
  try {
    await prepareCommunityApp(app)
    const options = getVersionOptions(app)
    versionSelectSheet.versions = options
    const selectedVersion = selectedVersionByApp.value[archiveKey] || options[0]?.version_id || ''
    versionSelectSheet.selectedVersionId = selectedVersion
    if (selectedVersion) setSelectedVersion(archiveKey, selectedVersion)
  } catch (error) {
    versionSelectSheet.versions = []
    Toast.warning(error.message || '加载归档版本失败')
  } finally {
    versionSelectSheet.loading = false
  }
}

const handleArchiveVersionSelect = (versionId) => {
  if (!versionSelectSheet.app) return
  const archiveKey = versionSelectSheet.app.archive_key || versionSelectSheet.app.id
  versionSelectSheet.selectedVersionId = versionId
  setSelectedVersion(archiveKey, versionId)
}

const {
  downloadingAppId,
  downloadArchivedApp,
  downloadArchivedVersion
} = useArchiveDownload({
  appStore,
  requireActiveAccount,
  selectedVersionByApp,
  getVersionOptions,
  prepareApp,
  prepareCommunityApp
})

const downloadSelectedArchiveVersion = async () => {
  if (!versionSelectSheet.app) return
  await downloadArchivedApp(versionSelectSheet.app, versionSelectSheet.selectedVersionId, {
    onSuccess: () => {
      versionSelectSheet.visible = false
    }
  })
}

const {
  contributingAppId,
  publishDialog,
  prepareCandidateContribution,
  doPublish
} = useArchivePublish({ githubTokenConfigured, remoteDelistedIds })

const handleCandidateContribute = (app) => {
  if (!githubTokenConfigured.value) {
    emit('navigate-to-github')
    return
  }
  prepareCandidateContribution(app)
}

const handleContributeGroup = (group) => {
  handleCandidateContribute({
    id: group.appId,
    archive_key: group.appId,
    name: group.name,
    icon_url: group.icon_url
  })
}

const handlePublishAndRefresh = async () => {
  await doPublish()
  if (publishDialog.result?.ok) {
    await refreshAll()
  }
}

// Frameless inline note & swipe handlers (Opus 5.5 spec)
const toggleRowSwipe = (key) => {
  swipedRowKey.value = swipedRowKey.value === key ? '' : key
}

const triggerRowEditNote = (item) => {
  swipedRowKey.value = ''
  editingNoteKey.value = item.rowKey
  nextTick(() => {
    const el = noteRefs.get(item.rowKey)
    if (el) {
      el.focus()
      const len = el.value.length
      el.setSelectionRange(len, len)
    }
  })
}

const handleNoteKeydown = (e, item) => {
  if (e.key === 'Enter') {
    e.preventDefault()
    e.target.blur()
  } else if (e.key === 'Escape') {
    e.target.value = item.description || ''
    e.target.blur()
  }
}

const saveArchiveVersionNote = async (item, nextNote) => {
  const payload = {
    app_id: String(item.appId),
    app_name: item.name || `App ${item.appId}`,
    icon_url: item.icon_url || null,
    bundle_id: item.bundle_id || null,
    artist_name: item.artist_name || null,
    versions: [{
      version_id: item.version_id || item.version || '',
      version: item.version || item.version_id || '',
      description: nextNote || null
    }]
  }
  const { response, data } = await apiFetch(`${API_BASE}/archive`, {
    method: 'POST',
    credentials: 'include',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload)
  })
  if (!response.ok || !data?.ok) {
    throw new Error(data?.error || '保存备注失败')
  }
  await loadFavorites()
}

const handleNoteBlur = async (item, rawVal) => {
  const trimmed = String(rawVal || '').trim()
  editingNoteKey.value = ''
  if (trimmed === (item.description || '')) return
  try {
    await saveArchiveVersionNote(item, trimmed)
    Toast.success(trimmed ? '备注已保存' : '备注已清空')
  } catch (error) {
    Toast.error(error.message || '保存备注失败')
  }
}

const handleRemoveWithUndo = async (item) => {
  swipedRowKey.value = ''
  const snapshot = { ...item }
  try {
    const url = item.version_id
      ? `${API_BASE}/archive/${encodeURIComponent(item.appId)}/versions/${encodeURIComponent(item.version_id)}`
      : `${API_BASE}/archive/${encodeURIComponent(item.appId)}`
    const { data: res } = await apiFetch(url, { method: 'DELETE' })
    if (!res.ok) throw new Error(res.error || '移除失败')
    await loadFavorites()
    Toast.show({
      message: `已移除 ${snapshot.name} ${snapshot.version || ''}`,
      type: 'info',
      duration: 4200,
      action: {
        label: '撤销',
        onClick: () => {
          saveArchiveVersionNote(snapshot, snapshot.description || '')
            .then(() => Toast.success('已恢复收藏与备注'))
            .catch(() => Toast.error('恢复失败'))
        }
      }
    })
  } catch (error) {
    Toast.error(error.message || '移除失败')
  }
}

const refreshArchiveView = async () => {
  await Promise.all([
    refreshAll(),
    appStore.loadGithubTokenStatus().catch(() => {})
  ])
}

onMounted(refreshArchiveView)
onActivated(refreshArchiveView)
</script>

<style scoped>
.archive-page {
  flex: 1;
  min-height: 0;
  height: 100%;
  display: flex;
  flex-direction: column;
  overflow: hidden;
  background: var(--bg-canvas);
}

.archive-nav {
  flex-shrink: 0;
  padding: max(12px, env(safe-area-inset-top, 0px)) 16px 12px;
  background: var(--material-bar);
  -webkit-backdrop-filter: var(--blur-bar);
  backdrop-filter: var(--blur-bar);
  border-bottom: 0.5px solid var(--separator-hairline);
}

.archive-nav__inner {
  max-width: 820px;
  margin: 0 auto;
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.archive-nav__row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
}

.archive-title {
  font-size: 28px;
  font-weight: 700;
  letter-spacing: -0.025em;
  line-height: 1.15;
  color: var(--label-1);
}

.archive-refresh-btn {
  border: none;
  background: transparent;
  color: var(--accent-ink);
  font-size: 14px;
  font-weight: 600;
  cursor: pointer;
  padding: 4px 2px;
}

.archive-refresh-btn:disabled {
  opacity: 0.45;
  cursor: default;
}

.archive-scroll {
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  overscroll-behavior: contain;
}

.archive-inner {
  max-width: 820px;
  margin: 0 auto;
  padding: 16px 16px 36px;
}

.archive-loading {
  padding: 40px 0;
}

.archive-empty-card,
.pat-banner {
  padding: 24px 18px;
  text-align: center;
  margin-bottom: 16px;
}

.archive-empty-card__title,
.pat-banner__title {
  font-size: 15.5px;
  font-weight: 600;
  color: var(--label-1);
}

.archive-empty-card__desc,
.pat-banner__desc {
  font-size: 13px;
  color: var(--label-2);
  margin-top: 6px;
  line-height: 1.5;
}

.pat-banner__btn {
  margin-top: 14px;
  height: 38px;
  padding: 0 18px;
  border: none;
  border-radius: var(--r-pill);
  background: var(--accent);
  color: var(--on-accent);
  font-size: 13.5px;
  font-weight: 600;
  cursor: pointer;
}

/* Opus 5.5 Outside Group Head */
.arch-group {
  margin-bottom: 22px;
}

.arch-group__head {
  display: flex;
  align-items: center;
  gap: 8px;
  margin: 0 0 8px 4px;
}

.arch-group__ico {
  width: 24px !important;
  height: 24px !important;
  border-radius: 5.5px !important;
  flex-shrink: 0;
}

.arch-group__name {
  font-size: 15px;
  font-weight: 600;
  color: var(--label-1);
}

.arch-group__region {
  font-size: 12px;
  color: var(--label-3);
}

.arch-badge {
  display: inline-flex;
  align-items: center;
  height: 19px;
  padding: 0 6px;
  border-radius: var(--r-pill);
  font-size: 10.5px;
  font-weight: 600;
  flex-shrink: 0;
}

.arch-badge--delisted {
  background: var(--warning-tint);
  color: var(--warning-ink);
}

.arch-group__contribute {
  margin-left: auto;
  height: 26px;
  padding: 0 10px;
  border-radius: var(--r-pill);
  border: none;
  background: var(--accent-tint);
  color: var(--accent-ink);
  font-size: 12px;
  font-weight: 600;
  cursor: pointer;
  flex-shrink: 0;
}

.arch-group__contribute:disabled {
  opacity: 0.5;
  cursor: default;
}

.comm-row__name-wrap {
  display: flex;
  align-items: center;
  gap: 6px;
  min-width: 0;
}

.arch-list {
  list-style: none;
  margin: 0;
  padding: 0;
}

.arch-swipe-wrap {
  position: relative;
  overflow: hidden;
}

.arch-swipe-wrap + .arch-swipe-wrap::before {
  content: '';
  position: absolute;
  top: 0;
  left: 16px;
  right: 0;
  height: 0.5px;
  background: var(--separator-hairline);
  z-index: 3;
}

.arch-swipe-actions {
  position: absolute;
  top: 0;
  right: 0;
  bottom: 0;
  width: 136px;
  display: grid;
  grid-template-columns: 1fr 1fr;
  z-index: 1;
  opacity: 0;
  visibility: hidden;
  pointer-events: none;
  transition: opacity 150ms ease, visibility 0s linear 180ms;
}

.arch-swipe-wrap.is-swiped .arch-swipe-actions {
  opacity: 1;
  visibility: visible;
  pointer-events: auto;
  transition: opacity 150ms ease, visibility 0s linear 0s;
}

.arch-swipe-btn {
  border: none;
  font-size: 13.5px;
  font-weight: 600;
  cursor: pointer;
}

.arch-swipe-btn.is-note {
  background: var(--accent);
  color: var(--on-accent);
}

.arch-swipe-btn.is-remove {
  background: var(--danger-ink);
  color: var(--color-white);
}

.arch-row {
  position: relative;
  z-index: 2;
  background: var(--bg-surface);
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  padding: 12px 16px;
  cursor: pointer;
  transition: transform 240ms var(--ease-ios);
}

.arch-swipe-wrap.is-swiped .arch-row {
  transform: translateX(-136px);
}

.arch-row__body {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 1px;
}

.arch-row__title {
  font-size: 16px;
  line-height: 21px;
  font-weight: 500;
  color: var(--label-1);
  display: flex;
  align-items: baseline;
  gap: 6px;
}

.arch-row__vid {
  font-size: 11.5px;
  color: var(--label-3);
  font-weight: 400;
}

.arch-row__meta {
  font-size: 12px;
  color: var(--label-3);
  margin-top: 1px;
}

/* Frameless Inline Note (hidden cleanly when empty unless editing) */
.opus-note {
  all: unset;
  box-sizing: border-box;
  display: block;
  width: 100%;
  font-size: 14.5px;
  line-height: 20px;
  color: var(--label-2);
  caret-color: var(--accent);
  text-overflow: ellipsis;
  white-space: nowrap;
  overflow: hidden;
  cursor: text;
  margin: 1px 0;
}

.opus-note::placeholder {
  color: var(--label-3);
}

.opus-note:focus {
  color: var(--label-1);
}

.arch-row:not(.is-fresh) .opus-note:placeholder-shown:not(:focus) {
  display: none;
}

.arch-get-btn {
  height: 29px;
  padding: 0 14px;
  border: none;
  border-radius: var(--r-pill);
  background: var(--fill-3);
  color: var(--accent-ink);
  font-size: 13px;
  font-weight: 600;
  cursor: pointer;
  flex-shrink: 0;
}

.arch-get-btn--primary {
  background: var(--accent);
  color: var(--on-accent);
}

.arch-get-btn:disabled {
  opacity: 0.45;
  cursor: not-allowed;
}

.arch-hint {
  text-align: center;
  font-size: 12px;
  color: var(--label-3);
  margin-top: 4px;
}

/* Community & Candidate Rows */
.comm-row {
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 12px 14px;
  cursor: pointer;
  position: relative;
}

.comm-row + .comm-row::before {
  content: '';
  position: absolute;
  top: 0;
  left: 72px;
  right: 0;
  height: 0.5px;
  background: var(--separator-hairline);
}

.comm-row:hover {
  background: var(--fill-4);
}

.comm-row__ico {
  width: 46px !important;
  height: 46px !important;
  border-radius: 11px !important;
  flex-shrink: 0;
}

.comm-row__body {
  flex: 1;
  min-width: 0;
}

.comm-row__name {
  font-size: 15px;
  font-weight: 600;
  color: var(--label-1);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.comm-row__meta {
  font-size: 12px;
  color: var(--label-2);
  margin-top: 2px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.integrity-box {
  border-radius: var(--r-md);
  background: var(--warning-tint);
  color: var(--warning-ink);
  padding: 10px 12px;
  font-size: 12.5px;
  margin-bottom: 14px;
  display: flex;
  flex-direction: column;
  gap: 4px;
}
</style>
