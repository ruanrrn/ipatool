<template>
  <!-- Desktop Inline Inspector Mode (variant === 'inline') -->
  <div
    v-if="variant === 'inline'"
    class="vs-inline"
  >
    <div
      v-if="!app"
      class="vs-inline-empty"
    >
      <div class="vs-inline-empty__icon">
        <SvgIcon
          class="h-7 w-7"
          :icon="documentIcon"
        />
      </div>
      <div class="vs-inline-empty__title">
        选择一个应用查看历史版本
      </div>
      <div class="vs-inline-empty__desc">
        在左侧列表中点击任意应用，即可查看历史版本、添加无框收藏备注或扫码 OTA 安装
      </div>
    </div>

    <div
      v-else
      class="vs-panel vs-panel--inline"
    >
      <div class="vs-header">
        <img
          v-if="app.artworkUrl100 || app.artworkUrl60"
          :src="app.artworkUrl100 || app.artworkUrl60"
          :alt="app.trackName"
          class="vs-icon"
        >
        <div
          v-else
          class="vs-icon vs-icon--placeholder"
        >
          <SvgIcon
            class="h-6 w-6"
            :icon="documentIcon"
          />
        </div>

        <div class="vs-header-info">
          <h3 class="vs-app-name">
            {{ app.trackName }}
          </h3>
          <button
            v-if="app.bundleId && app.bundleId !== 'unknown.bundle'"
            type="button"
            class="vs-bundle font-mono"
            title="点击复制 Bundle ID"
            @click="copyBundleId"
          >
            {{ app.bundleId }}
          </button>
          <p
            v-else
            class="vs-artist"
          >
            {{ (app.artistName && app.artistName !== '未知开发者') ? app.artistName : `App ID: ${appid}` }}
          </p>
          <div class="vs-badges">
            <span
              v-if="app.isDelisted || app.delisted"
              class="vs-pill vs-pill--delisted"
            >已下架</span>
            <span
              v-if="accountRegionLabel"
              class="vs-pill"
            >{{ accountRegionLabel }}</span>
            <button
              v-if="archivedVersionCount > 0 || filterStarOnly"
              type="button"
              class="vs-pill vs-pill--btn"
              :class="{ 'is-active': filterStarOnly }"
              @click="filterStarOnly = !filterStarOnly"
            >
              ★ 已收藏 {{ archivedVersionCount }} 个版本
            </button>
            <button
              v-if="canContribute"
              type="button"
              class="vs-pill vs-pill--btn vs-pill--contribute"
              :disabled="contributing"
              @click="emit('contribute', app)"
            >
              {{ contributing ? '准备中…' : '贡献到社区' }}
            </button>
          </div>
        </div>
      </div>

      <div class="vs-body">
        <!-- Inline Purchase / Claim Gate -->
        <div
          v-if="versionsFetched && !checkingPurchaseStatus && (purchaseRequired || downloadBlockedReason)"
          class="vs-gate"
          :class="claimRequired ? 'vs-gate--accent' : 'vs-gate--warn'"
        >
          <span class="vs-gate__text">{{ downloadBlockedReason || '当前账号尚未拥有此应用' }}</span>
          <button
            v-if="purchaseRequired"
            type="button"
            class="vs-gate__btn"
            :disabled="accountMissing || (claimRequired && claimingSelectedApp)"
            @click="emit('buy-or-claim')"
          >
            {{ claimRequired && claimingSelectedApp ? '领取中…' : purchaseActionLabel }}
          </button>
        </div>

        <VersionPicker
          :key="appid || app?.trackId || 'none'"
          :versions="versions"
          :selected-version="selectedVersion"
          :versions-fetched="versionsFetched"
          :fetching-versions="fetchingVersions"
          :appid="appid"
          :format-file-size="formatFileSize"
          :favorited-version-ids="favoritedVersionIds"
          :version-notes-map="versionNotesMap"
          :downloaded-version-ids="downloadedVersionIds"
          :filter-star-only="filterStarOnly"
          :is-desktop="true"
          @version-selected="(id, ver) => emit('version-selected', id, ver)"
          @manual-version-submit="emit('manual-version-submit', $event)"
          @favorite-version="emit('favorite-version', $event)"
          @save-note="emit('save-note', $event)"
          @unfavorite-version="emit('unfavorite-version', $event)"
        />
      </div>

      <div
        v-if="versionsFetched && versions.length > 0"
        class="vs-footer"
      >
        <button
          v-if="purchaseRequired"
          type="button"
          class="vs-cta vs-cta--primary vs-cta--full"
          :disabled="accountMissing || checkingPurchaseStatus || (claimRequired && claimingSelectedApp)"
          @click="emit('buy-or-claim')"
        >
          {{ claimRequired && claimingSelectedApp ? '领取中…' : purchaseActionLabel }}
        </button>
        <button
          v-else-if="showCurrentVersionProgressCard"
          type="button"
          class="vs-cta vs-cta--primary vs-cta--full is-busy"
          disabled
        >
          {{ currentVersionProgressButtonLabel }}
        </button>
        <template v-else>
          <button
            type="button"
            class="vs-cta vs-cta--secondary"
            :disabled="accountMissing || downloadBlocked"
            @click="isCurrentVersionDownloaded ? emit('download-ipa') : emit('download')"
          >
            <SvgIcon
              v-if="isCurrentVersionDownloaded"
              class="h-4 w-4"
              :icon="checkIcon"
            />
            <span>{{ isCurrentVersionDownloaded ? '下载本地 IPA' : '仅下载 IPA' }}</span>
          </button>
          <button
            type="button"
            class="vs-cta vs-cta--primary"
            :disabled="accountMissing || downloadBlocked"
            @click="isCurrentVersionDownloaded ? emit('install-ipa') : emit('install')"
          >
            <span>{{ isCurrentVersionDownloaded ? '扫码 OTA 安装' : '下载并安装' }}</span>
          </button>
        </template>
      </div>
    </div>
  </div>

  <!-- Mobile Bottom Sheet Mode (variant === 'sheet') -->
  <Teleport
    v-else
    to="body"
  >
    <Transition name="sheet-fade">
      <div
        v-if="app"
        class="vs-overlay"
        @click.self="emit('close')"
      >
        <Transition name="sheet-slide">
          <div
            v-if="app"
            class="vs-panel vs-panel--sheet"
          >
            <div
              class="vs-grabber"
              @click="emit('close')"
            />

            <div class="vs-header">
              <img
                v-if="app.artworkUrl100 || app.artworkUrl60"
                :src="app.artworkUrl100 || app.artworkUrl60"
                :alt="app.trackName"
                class="vs-icon"
              >
              <div
                v-else
                class="vs-icon vs-icon--placeholder"
              >
                <SvgIcon
                  class="h-6 w-6"
                  :icon="documentIcon"
                />
              </div>

              <div class="vs-header-info">
                <h3 class="vs-app-name">
                  {{ app.trackName }}
                </h3>
                <button
                  v-if="app.bundleId && app.bundleId !== 'unknown.bundle'"
                  type="button"
                  class="vs-bundle font-mono"
                  @click="copyBundleId"
                >
                  {{ app.bundleId }}
                </button>
                <p
                  v-else
                  class="vs-artist"
                >
                  {{ (app.artistName && app.artistName !== '未知开发者') ? app.artistName : `App ID: ${appid}` }}
                </p>
                <div class="vs-badges">
                  <span
                    v-if="app.isDelisted || app.delisted"
                    class="vs-pill vs-pill--delisted"
                  >已下架</span>
                  <span
                    v-if="accountRegionLabel"
                    class="vs-pill"
                  >{{ accountRegionLabel }}</span>
                  <button
                    v-if="archivedVersionCount > 0 || filterStarOnly"
                    type="button"
                    class="vs-pill vs-pill--btn"
                    :class="{ 'is-active': filterStarOnly }"
                    @click="filterStarOnly = !filterStarOnly"
                  >
                    ★ 已收藏 {{ archivedVersionCount }} 个版本
                  </button>
                  <button
                    v-if="canContribute"
                    type="button"
                    class="vs-pill vs-pill--btn vs-pill--contribute"
                    :disabled="contributing"
                    @click="emit('contribute', app)"
                  >
                    {{ contributing ? '准备中…' : '贡献到社区' }}
                  </button>
                </div>
              </div>

              <button
                type="button"
                class="vs-close"
                aria-label="关闭"
                @click="emit('close')"
              >
                <SvgIcon
                  class="h-4 w-4"
                  :icon="closeIcon"
                />
              </button>
            </div>

            <div class="vs-body">
              <div
                v-if="versionsFetched && !checkingPurchaseStatus && (purchaseRequired || downloadBlockedReason)"
                class="vs-gate"
                :class="claimRequired ? 'vs-gate--accent' : 'vs-gate--warn'"
              >
                <span class="vs-gate__text">{{ downloadBlockedReason || '当前账号尚未拥有此应用' }}</span>
                <button
                  v-if="purchaseRequired"
                  type="button"
                  class="vs-gate__btn"
                  :disabled="accountMissing || (claimRequired && claimingSelectedApp)"
                  @click="emit('buy-or-claim')"
                >
                  {{ claimRequired && claimingSelectedApp ? '领取中…' : purchaseActionLabel }}
                </button>
              </div>

              <VersionPicker
                :key="appid || app?.trackId || 'none'"
                :versions="versions"
                :selected-version="selectedVersion"
                :versions-fetched="versionsFetched"
                :fetching-versions="fetchingVersions"
                :appid="appid"
                :format-file-size="formatFileSize"
                :favorited-version-ids="favoritedVersionIds"
                :version-notes-map="versionNotesMap"
                :downloaded-version-ids="downloadedVersionIds"
                :filter-star-only="filterStarOnly"
                :is-desktop="false"
                @version-selected="(id, ver) => emit('version-selected', id, ver)"
                @manual-version-submit="emit('manual-version-submit', $event)"
                @favorite-version="emit('favorite-version', $event)"
                @save-note="emit('save-note', $event)"
                @unfavorite-version="emit('unfavorite-version', $event)"
              />
            </div>

            <div
              v-if="versionsFetched && versions.length > 0"
              class="vs-footer"
            >
              <button
                v-if="purchaseRequired"
                type="button"
                class="vs-cta vs-cta--primary vs-cta--full"
                :disabled="accountMissing || checkingPurchaseStatus || (claimRequired && claimingSelectedApp)"
                @click="emit('buy-or-claim')"
              >
                {{ claimRequired && claimingSelectedApp ? '领取中…' : purchaseActionLabel }}
              </button>
              <button
                v-else-if="showCurrentVersionProgressCard"
                type="button"
                class="vs-cta vs-cta--primary vs-cta--full is-busy"
                disabled
              >
                {{ currentVersionProgressButtonLabel }}
              </button>
              <template v-else>
                <button
                  type="button"
                  class="vs-cta vs-cta--secondary"
                  :disabled="accountMissing || downloadBlocked"
                  @click="isCurrentVersionDownloaded ? emit('download-ipa') : emit('download')"
                >
                  <SvgIcon
                    v-if="isCurrentVersionDownloaded"
                    class="h-4 w-4"
                    :icon="checkIcon"
                  />
                  <span>{{ isCurrentVersionDownloaded ? '下载 IPA' : '仅下载' }}</span>
                </button>
                <button
                  type="button"
                  class="vs-cta vs-cta--primary"
                  :disabled="accountMissing || downloadBlocked"
                  @click="isCurrentVersionDownloaded ? emit('install-ipa') : emit('install')"
                >
                  <span>{{ isCurrentVersionDownloaded ? '立即安装' : '下载并安装' }}</span>
                </button>
              </template>
            </div>
          </div>
        </Transition>
      </div>
    </Transition>
  </Teleport>
</template>

<script setup>
import { computed, ref, watch } from 'vue'
import SvgIcon from './SvgIcon.vue'
import VersionPicker from './VersionPicker.vue'
import { Toast } from './MobileToast.vue'
import checkIcon from '../assets/icons/check.svg?raw'
import closeIcon from '../assets/icons/close.svg?raw'
import documentIcon from '../assets/icons/document.svg?raw'

const props = defineProps({
  variant: { type: String, default: 'sheet' }, // 'sheet' | 'inline'
  app: { type: Object, default: null },
  versions: { type: Array, default: () => [] },
  selectedVersion: { type: String, default: '' },
  versionsFetched: { type: Boolean, default: false },
  fetchingVersions: { type: Boolean, default: false },
  appid: { type: String, default: '' },
  formatFileSize: { type: Function, required: true },
  purchaseRequired: { type: Boolean, default: false },
  downloadBlockedReason: { type: String, default: '' },
  selectedAccount: { type: [Number, String, null], default: null },
  accountRegionLabel: { type: String, default: '' },
  checkingPurchaseStatus: { type: Boolean, default: false },
  claimRequired: { type: Boolean, default: false },
  claimingSelectedApp: { type: Boolean, default: false },
  purchaseActionLabel: { type: String, default: '获取' },
  showCurrentVersionProgressCard: { type: Boolean, default: false },
  currentVersionProgressButtonLabel: { type: String, default: '' },
  downloadBlocked: { type: Boolean, default: false },
  isCurrentVersionDownloaded: { type: Boolean, default: false },
  favoritedVersionIds: { type: Object, default: () => new Set() },
  versionNotesMap: { type: Object, default: () => ({}) },
  downloadedVersionIds: { type: Object, default: () => new Set() },
  canContribute: { type: Boolean, default: false },
  contributing: { type: Boolean, default: false }
})

const emit = defineEmits([
  'close',
  'version-selected',
  'manual-version-request',
  'manual-version-submit',
  'download-ipa',
  'install-ipa',
  'buy-or-claim',
  'download',
  'install',
  'favorite-version',
  'save-note',
  'unfavorite-version',
  'contribute'
])

const filterStarOnly = ref(false)

const accountMissing = computed(() => !props.selectedAccount && props.selectedAccount !== 0)
const archivedVersionCount = computed(() =>
  props.favoritedVersionIds instanceof Set ? props.favoritedVersionIds.size : 0
)

watch(() => props.app?.trackId, () => {
  filterStarOnly.value = false
})

watch(archivedVersionCount, (count) => {
  if (count === 0) {
    filterStarOnly.value = false
  }
})

async function copyBundleId() {
  if (!props.app?.bundleId) return
  try {
    await navigator.clipboard.writeText(props.app.bundleId)
    Toast.success(`已复制 ${props.app.bundleId}`)
  } catch {
    Toast.info(props.app.bundleId)
  }
}
</script>

<style scoped>
.vs-inline {
  flex: 1;
  min-width: 0;
  min-height: 0;
  height: 100%;
  background: var(--bg-surface);
  display: flex;
  flex-direction: column;
}

.vs-inline-empty {
  flex: 1;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  text-align: center;
  padding: 32px;
  gap: 8px;
}

.vs-inline-empty__icon {
  width: 52px;
  height: 52px;
  border-radius: 14px;
  background: var(--fill-4);
  color: var(--label-3);
  display: grid;
  place-items: center;
  margin-bottom: 4px;
}

.vs-inline-empty__title {
  font-size: 15px;
  font-weight: 600;
  color: var(--label-1);
}

.vs-inline-empty__desc {
  max-width: 300px;
  font-size: 12.5px;
  color: var(--label-2);
  line-height: 1.5;
}

.vs-overlay {
  position: fixed;
  inset: 0;
  background: var(--overlay-sheet);
  z-index: 1000;
  display: flex;
  align-items: flex-end;
  justify-content: center;
}

.vs-panel {
  display: flex;
  flex-direction: column;
  min-height: 0;
  overflow: hidden;
}

.vs-panel--inline {
  flex: 1;
  height: 100%;
  background: var(--bg-surface);
}

.vs-panel--sheet {
  width: min(100%, 640px);
  max-height: min(88dvh, calc(100dvh - 16px));
  background: var(--bg-canvas);
  border-radius: 20px 20px 0 0;
  box-shadow: var(--shadow-sheet);
}

.vs-grabber {
  width: 36px;
  height: 4px;
  border-radius: 99px;
  background: var(--label-3);
  margin: 9px auto 4px;
  cursor: pointer;
  flex-shrink: 0;
}

.vs-header {
  display: flex;
  align-items: flex-start;
  gap: 12px;
  padding: 12px 18px 14px;
  border-bottom: 0.5px solid var(--separator-hairline);
  background: var(--bg-surface);
  flex-shrink: 0;
}

.vs-panel--sheet .vs-header {
  background: transparent;
}

.vs-icon {
  width: 54px;
  height: 54px;
  border-radius: 13px;
  object-fit: cover;
  flex-shrink: 0;
  box-shadow: inset 0 0 0 0.5px var(--separator-hairline);
}

.vs-icon--placeholder {
  background: var(--fill-3);
  color: var(--label-2);
  display: grid;
  place-items: center;
}

.vs-header-info {
  flex: 1;
  min-width: 0;
}

.vs-app-name {
  font-size: 17px;
  font-weight: 700;
  color: var(--label-1);
  line-height: 1.25;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.vs-bundle,
.vs-artist {
  display: block;
  max-width: 100%;
  border: none;
  background: transparent;
  padding: 0;
  margin-top: 2px;
  font-size: 11.5px;
  color: var(--label-2);
  text-align: left;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.vs-bundle {
  cursor: pointer;
}

.vs-bundle:hover {
  color: var(--accent-ink);
}

.vs-badges {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  margin-top: 6px;
}

.vs-pill {
  display: inline-flex;
  align-items: center;
  font-size: 11px;
  font-weight: 600;
  padding: 2px 8px;
  border-radius: 6px;
  background: var(--fill-3);
  color: var(--label-2);
}

.vs-pill--btn {
  border: none;
  cursor: pointer;
}

.vs-pill--btn.is-active {
  background: var(--accent-tint);
  color: var(--accent-ink);
}

.vs-pill--delisted {
  background: var(--warning-tint);
  color: var(--warning-ink);
}

.vs-pill--contribute {
  background: var(--accent-tint);
  color: var(--accent-ink);
}

.vs-pill--contribute:disabled {
  opacity: 0.6;
  cursor: default;
}

.vs-close {
  width: 30px;
  height: 30px;
  border: none;
  border-radius: var(--r-pill);
  background: var(--fill-3);
  color: var(--label-2);
  display: grid;
  place-items: center;
  cursor: pointer;
  flex-shrink: 0;
}

.vs-body {
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  overscroll-behavior: contain;
  padding: 12px 16px 18px;
}

.vs-gate {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  border-radius: var(--r-md);
  padding: 10px 12px;
  margin-bottom: 12px;
  font-size: 12.5px;
  line-height: 1.4;
}

.vs-gate--accent {
  background: var(--accent-tint);
  color: var(--accent-ink);
}

.vs-gate--warn {
  background: var(--warning-tint);
  color: var(--warning-ink);
}

.vs-gate__text {
  flex: 1;
  min-width: 0;
}

.vs-gate__btn {
  border: none;
  height: 30px;
  padding: 0 12px;
  border-radius: var(--r-pill);
  background: var(--accent);
  color: var(--on-accent);
  font-size: 12px;
  font-weight: 600;
  cursor: pointer;
  flex-shrink: 0;
}

.vs-footer {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 12px 16px calc(12px + env(safe-area-inset-bottom, 0px));
  background: var(--material-bar);
  -webkit-backdrop-filter: var(--blur-bar);
  backdrop-filter: var(--blur-bar);
  border-top: 0.5px solid var(--separator-hairline);
  flex-shrink: 0;
}

.vs-panel--inline .vs-footer {
  padding-bottom: 14px;
  background: var(--bg-surface);
}

.vs-cta {
  flex: 1;
  height: 46px;
  border: none;
  border-radius: var(--r-sm);
  font-size: 15px;
  font-weight: 600;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
  cursor: pointer;
  transition: transform var(--dur-fast) var(--ease-ios), opacity var(--dur-fast) ease;
}

.vs-cta:active:not(:disabled) {
  transform: scale(0.98);
}

.vs-cta:disabled {
  opacity: 0.45;
  cursor: not-allowed;
}

.vs-cta--secondary {
  background: var(--fill-3);
  color: var(--accent-ink);
}

.vs-cta--primary {
  background: var(--accent);
  color: var(--on-accent);
  flex: 1.15;
}

.vs-cta--full {
  width: 100%;
}

.sheet-fade-enter-active,
.sheet-fade-leave-active {
  transition: opacity 0.22s ease;
}

.sheet-fade-enter-from,
.sheet-fade-leave-to {
  opacity: 0;
}

.sheet-slide-enter-active,
.sheet-slide-leave-active {
  transition: transform var(--dur-sheet) var(--ease-ios);
}

.sheet-slide-enter-from,
.sheet-slide-leave-to {
  transform: translateY(100%);
}
</style>
