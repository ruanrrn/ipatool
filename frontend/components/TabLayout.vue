<template>
  <div
    class="aplus-shell"
    :class="isDesktop ? 'aplus-shell--desktop' : 'aplus-shell--mobile'"
  >
    <!-- Desktop macOS / iPadOS Frosted Sidebar (>= 1024px) -->
    <aside
      v-if="isDesktop"
      class="aplus-sidebar"
      aria-label="主导航"
    >
      <div class="aplus-sidebar__brand">
        <span class="aplus-sidebar__mark">iP</span>
        <span class="aplus-sidebar__name">ipaTool</span>
        <span class="aplus-sidebar__ver font-mono">v{{ appVersion }}</span>
      </div>

      <nav class="aplus-sidebar__nav">
        <button
          v-for="(tab, idx) in tabs"
          :key="tab.id"
          type="button"
          :class="['aplus-sb-item', { 'is-active': !subPage && appStore.activeTab === tab.id }]"
          @click="selectTab(tab.id)"
        >
          <span class="aplus-sb-item__left">
            <SvgIcon
              class="aplus-sb-item__icon"
              :icon="tab.icon"
            />
            <span>{{ tab.label }}</span>
          </span>
          <span
            v-if="tab.badge"
            class="aplus-sb-item__badge tnum"
          >{{ tab.badge }}</span>
          <span
            v-else
            class="aplus-sb-item__kbd font-mono"
          >⌘{{ idx + 1 }}</span>
        </button>
      </nav>

      <!-- Desktop Sidebar Bottom: Account Scope Pool -->
      <div class="aplus-sidebar__footer">
        <div class="aplus-sb-card">
          <div class="aplus-sb-card__head">
            <span>账号作用域</span>
            <button
              type="button"
              class="aplus-sb-card__link"
              @click="openAccountPage('')"
            >
              管理
            </button>
          </div>
          <div
            v-if="accounts.length === 0"
            class="aplus-sb-empty"
          >
            暂未登录 Apple ID
          </div>
          <div
            v-else
            class="aplus-sb-accounts"
          >
            <button
              v-for="(acc, idx) in accounts"
              :key="acc.email || acc.token || idx"
              type="button"
              :class="['aplus-sb-acc', { 'is-active': selectedSidebarAccountIdx === idx }]"
              @click="selectSidebarAccount(idx)"
            >
              <span class="aplus-sb-acc__dot" />
              <span class="aplus-sb-acc__region">{{ acc.region || 'US' }}</span>
              <span class="aplus-sb-acc__email font-mono">{{ maskShortEmail(acc.email) }}</span>
            </button>
          </div>
        </div>
      </div>
    </aside>

    <!-- Main Stage -->
    <div
      class="aplus-main"
      :class="{ 'with-mobile-tabs': !isDesktop && !subPage }"
    >
      <div class="subpage-host">
        <Appearance
          v-if="subPage === 'appearance'"
          key="appearance"
          @back="subPage = null"
        />

        <AccountManager
          v-else-if="subPage === 'account'"
          key="account"
          :relogin-email="reloginEmail"
          @close="subPage = null"
          @accounts-updated="handleAccountsUpdated"
        />

        <ChangePassword
          v-else-if="subPage === 'changepassword'"
          key="changepassword"
          @back="subPage = null"
          @success="emit('logout')"
        />

        <SettingsWebdavPage
          v-else-if="subPage === 'webdav'"
          key="webdav"
          @back="subPage = null"
        />

        <SettingsGithubPage
          v-else-if="subPage === 'github'"
          key="github"
          @back="subPage = null"
        />

        <div
          v-else
          key="tabs"
          class="tab-host"
        >
          <KeepAlive>
            <component
              :is="currentTabComponent"
              :key="appStore.activeTab"
              v-bind="currentTabProps"
              @app-selected="handleAppSelected"
              @download-started="handleDownloadStarted"
              @accounts-updated="handleAccountsUpdated"
              @remove-item="emit('remove-item', $event)"
              @clear-all="emit('clear-queue')"
              @logout="emit('logout')"
              @navigate-to-appearance="subPage = 'appearance'"
              @navigate-to-account="openAccountPage"
              @navigate-to-changepassword="subPage = 'changepassword'"
              @navigate-to-webdav="subPage = 'webdav'"
              @navigate-to-github="subPage = 'github'"
            />
          </KeepAlive>
        </div>
      </div>
    </div>

    <!-- Mobile Frosted iOS Bottom Tab Bar (< 1024px, hidden on pushed subpages) -->
    <nav
      v-if="!isDesktop && !subPage"
      class="mobile-tabs-wrap"
      aria-label="底部导航"
    >
      <div class="mobile-tabs">
        <button
          v-for="tab in tabs"
          :key="tab.id"
          type="button"
          :class="['mobile-tab', appStore.activeTab === tab.id ? 'is-active' : '']"
          @click="selectTab(tab.id)"
        >
          <div class="mobile-tab__icon-wrap">
            <SvgIcon
              class="tab-layout__icon"
              :icon="tab.icon"
            />
            <span
              v-if="tab.badge"
              class="mobile-tab__badge tnum"
            >{{ tab.badge }}</span>
          </div>
          <span class="mobile-tab__label">{{ tab.label }}</span>
        </button>
      </div>
    </nav>
  </div>
</template>

<script setup>
/* global __APP_VERSION__ */
import { computed, defineAsyncComponent, onMounted, onUnmounted, ref, watch } from 'vue'
import SvgIcon from './SvgIcon.vue'
import { useAppStore } from '../stores/app'
import { useAccounts, accountIdentityKey } from '../composables/useAccounts'
import { STORAGE_KEYS } from '../utils/storage.js'
import DownloadManager from './DownloadManager.vue'
import ChangePassword from './ChangePassword.vue'
import homeIcon from '../assets/icons/home.svg?raw'
import clockIcon from '../assets/icons/clock.svg?raw'
import bookmarkIcon from '../assets/icons/bookmark.svg?raw'
import settingsIcon from '../assets/icons/settings.svg?raw'

const Appearance = defineAsyncComponent(() => import('./Appearance.vue'))
const AccountManager = defineAsyncComponent(() => import('./AccountManager.vue'))
const SettingsWebdavPage = defineAsyncComponent(() => import('./SettingsWebdavPage.vue'))
const SettingsGithubPage = defineAsyncComponent(() => import('./SettingsGithubPage.vue'))
const IpaManager = defineAsyncComponent(() => import('./IpaManager.vue'))
const ArchiveApp = defineAsyncComponent(() => import('./ArchiveApp.vue'))
const Settings = defineAsyncComponent(() => import('./Settings.vue'))

const appStore = useAppStore()
const { accounts, loadAccounts } = useAccounts()
const appVersion = typeof __APP_VERSION__ !== 'undefined' ? __APP_VERSION__ : '2.5.1'

const emit = defineEmits([
  'app-selected',
  'download-started',
  'accounts-updated',
  'remove-item',
  'clear-queue',
  'logout'
])

const isDesktop = ref(typeof window !== 'undefined' ? window.innerWidth >= 1024 : false)
const subPage = ref(null) // null | 'appearance' | 'account' | 'changepassword' | 'webdav' | 'github'
const reloginEmail = ref('')

function openAccountPage(email) {
  reloginEmail.value = typeof email === 'string' ? email : ''
  subPage.value = 'account'
}

const checkViewport = () => {
  isDesktop.value = window.innerWidth >= 1024
}

const handleAccountsUpdated = (v) => {
  loadAccounts().catch(() => {})
  emit('accounts-updated', v)
}
const handleAppSelected = (app) => emit('app-selected', app)
const handleDownloadStarted = (task) => emit('download-started', task)
const closeSubPage = () => {
  subPage.value = null
}
const selectTab = (tabId) => {
  closeSubPage()
  appStore.activeTab = tabId
}

const selectedSidebarAccountIdx = computed(() => {
  const idx = Number.parseInt(String(appStore.downloadState.selectedAccountIndex ?? ''), 10)
  return Number.isInteger(idx) && accounts.value[idx] ? idx : 0
})

function selectSidebarAccount(idx) {
  const acc = accounts.value[idx]
  if (!acc) return
  appStore.updateDownloadState('selectedAccountIndex', idx)
  localStorage.setItem(STORAGE_KEYS.SELECTED_ACCOUNT_INDEX, String(idx))
  const key = accountIdentityKey(acc)
  if (key) localStorage.setItem(STORAGE_KEYS.SELECTED_ACCOUNT_KEY, key)
}

function maskShortEmail(email) {
  const raw = String(email || '').trim()
  if (!raw) return '未命名'
  const [user] = raw.split('@')
  return user.length > 8 ? `${user.slice(0, 7)}…` : user
}

const activeQueueCount = computed(() =>
  appStore.taskQueue.filter(task => !['completed', 'ready'].includes(task?.status)).length
)

const tabs = computed(() => [
  {
    id: 'download',
    label: '探索',
    icon: homeIcon,
    badge: null
  },
  {
    id: 'ipa',
    label: '队列',
    icon: clockIcon,
    badge: activeQueueCount.value > 0 ? String(activeQueueCount.value) : null
  },
  {
    id: 'archive',
    label: '收藏',
    icon: bookmarkIcon,
    badge: null
  },
  {
    id: 'settings',
    label: '设置',
    icon: settingsIcon,
    badge: null
  }
])

const currentTabComponent = computed(() => {
  const map = {
    download: DownloadManager,
    ipa: IpaManager,
    archive: ArchiveApp,
    settings: Settings
  }
  return map[appStore.activeTab] || DownloadManager
})

const currentTabProps = computed(() => {
  if (appStore.activeTab === 'download') {
    return {
      selectedApp: appStore.downloadState.selectedApp,
      accountsUpdated: appStore.accountsUpdateCounter,
      isDesktop: isDesktop.value
    }
  }
  if (appStore.activeTab === 'ipa') {
    return {
      queue: appStore.taskQueue,
      isDesktop: isDesktop.value
    }
  }
  return {
    isDesktop: isDesktop.value
  }
})

// Keyboard shortcuts for Desktop power flow: Cmd/Ctrl + 1..4 & Cmd/Ctrl + K
const handleGlobalKeydown = (e) => {
  if (!(e.metaKey || e.ctrlKey) || e.altKey || e.shiftKey) return
  const key = e.key.toLowerCase()
  if (key === '1') { e.preventDefault(); selectTab('download') }
  else if (key === '2') { e.preventDefault(); selectTab('ipa') }
  else if (key === '3') { e.preventDefault(); selectTab('archive') }
  else if (key === '4') { e.preventDefault(); selectTab('settings') }
  else if (key === 'k') {
    e.preventDefault()
    selectTab('download')
    setTimeout(() => {
      const el = document.querySelector('[data-home-search-input]')
      if (el && typeof el.focus === 'function') el.focus()
    }, 30)
  }
}

function prefetchAsyncChunks() {
  const tasks = [
    () => import('./IpaManager.vue'),
    () => import('./ArchiveApp.vue'),
    () => import('./Settings.vue'),
    () => import('./Appearance.vue'),
    () => import('./AccountManager.vue'),
    () => import('./SettingsWebdavPage.vue'),
    () => import('./SettingsGithubPage.vue')
  ]
  for (const task of tasks) {
    try { task().catch(() => {}) } catch {}
  }
}

onMounted(() => {
  checkViewport()
  window.addEventListener('resize', checkViewport)
  window.addEventListener('keydown', handleGlobalKeydown)
  loadAccounts().catch(() => {})
  if (typeof window !== 'undefined') {
    setTimeout(prefetchAsyncChunks, 300)
  }
})

onUnmounted(() => {
  window.removeEventListener('resize', checkViewport)
  window.removeEventListener('keydown', handleGlobalKeydown)
})

watch(() => appStore.activeTab, () => {
  closeSubPage()
})
</script>

<style scoped>
.aplus-shell {
  display: flex;
  height: 100%;
  width: 100%;
  min-height: 0;
  overflow: hidden;
  background: var(--bg-canvas);
}

.aplus-shell--mobile {
  flex-direction: column;
}

.aplus-shell--desktop {
  flex-direction: row;
}

/* ===== macOS / iPadOS Translucent Sidebar ===== */
.aplus-sidebar {
  width: 224px;
  flex-shrink: 0;
  background: var(--bg-sidebar);
  -webkit-backdrop-filter: var(--blur-bar);
  backdrop-filter: var(--blur-bar);
  border-right: 0.5px solid var(--separator-hairline);
  padding: 16px 10px 14px;
  display: flex;
  flex-direction: column;
  gap: 14px;
}

.aplus-sidebar__brand {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 2px 8px 6px;
}

.aplus-sidebar__mark {
  width: 26px;
  height: 26px;
  border-radius: 7px;
  background: var(--accent);
  color: var(--on-accent);
  font-size: 11.5px;
  font-weight: 700;
  display: grid;
  place-items: center;
  flex-shrink: 0;
}

.aplus-sidebar__name {
  font-size: 15px;
  font-weight: 700;
  color: var(--label-1);
  letter-spacing: -0.02em;
}

.aplus-sidebar__ver {
  margin-left: auto;
  font-size: 10.5px;
  color: var(--label-3);
}

.aplus-sidebar__nav {
  display: flex;
  flex-direction: column;
  gap: 3px;
}

.aplus-sb-item {
  width: 100%;
  height: 36px;
  border: none;
  border-radius: 9px;
  background: transparent;
  color: var(--label-1);
  padding: 0 10px;
  display: flex;
  align-items: center;
  justify-content: space-between;
  font-size: 13.5px;
  font-weight: 500;
  cursor: pointer;
  transition: background var(--dur-fast) ease, color var(--dur-fast) ease;
}

.aplus-sb-item:hover:not(.is-active) {
  background: var(--fill-4);
}

.aplus-sb-item.is-active {
  background: var(--accent-tint);
  color: var(--accent-ink);
  font-weight: 600;
}

.aplus-sb-item__left {
  display: flex;
  align-items: center;
  gap: 9px;
}

.aplus-sb-item__icon {
  width: 17px;
  height: 17px;
}

.aplus-sb-item__badge {
  min-width: 18px;
  height: 18px;
  padding: 0 5px;
  border-radius: 99px;
  background: var(--accent);
  color: var(--on-accent);
  font-size: 10.5px;
  font-weight: 700;
  display: grid;
  place-items: center;
}

.aplus-sb-item__kbd {
  font-size: 10.5px;
  color: var(--label-3);
}

.aplus-sidebar__footer {
  margin-top: auto;
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.aplus-sb-card {
  background: var(--bg-surface);
  border-radius: 12px;
  padding: 10px;
  border: 0.5px solid var(--separator-hairline);
}

.aplus-sb-card__head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  font-size: 11px;
  font-weight: 600;
  color: var(--label-2);
  margin-bottom: 6px;
}

.aplus-sb-card__link {
  border: none;
  background: transparent;
  color: var(--accent-ink);
  font-size: 11px;
  font-weight: 600;
  cursor: pointer;
  padding: 0;
}

.aplus-sb-empty {
  font-size: 11.5px;
  color: var(--label-3);
  padding: 4px 2px;
}

.aplus-sb-accounts {
  display: flex;
  flex-direction: column;
  gap: 2px;
  max-height: 140px;
  overflow-y: auto;
}

.aplus-sb-acc {
  width: 100%;
  border: none;
  background: transparent;
  border-radius: 7px;
  padding: 5px 6px;
  display: flex;
  align-items: center;
  gap: 6px;
  font-size: 11.5px;
  color: var(--label-1);
  cursor: pointer;
  text-align: left;
}

.aplus-sb-acc:hover {
  background: var(--fill-4);
}

.aplus-sb-acc.is-active {
  background: var(--accent-tint);
  color: var(--accent-ink);
  font-weight: 600;
}

.aplus-sb-acc__dot {
  width: 6px;
  height: 6px;
  border-radius: 99px;
  background: var(--success);
  flex-shrink: 0;
}

.aplus-sb-acc__region {
  font-weight: 600;
  flex-shrink: 0;
}

.aplus-sb-acc__email {
  margin-left: auto;
  font-size: 10.5px;
  color: var(--label-2);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

/* ===== Main Content Area ===== */
.aplus-main {
  flex: 1;
  min-width: 0;
  min-height: 0;
  display: flex;
  flex-direction: column;
  overflow: hidden;
}

.aplus-main.with-mobile-tabs {
  padding-bottom: calc(54px + env(safe-area-inset-bottom, 0px));
}

.subpage-host,
.tab-host {
  flex: 1;
  min-height: 0;
  display: flex;
  flex-direction: column;
  overflow: hidden;
}

/* ===== Mobile Frosted iOS Bottom Tab Bar ===== */
.mobile-tabs-wrap {
  position: fixed;
  inset-inline: 0;
  bottom: 0;
  z-index: 50;
  background: var(--material-bar);
  -webkit-backdrop-filter: var(--blur-bar);
  backdrop-filter: var(--blur-bar);
  padding-bottom: env(safe-area-inset-bottom, 0px);
  border-top: 0.5px solid var(--separator-hairline);
}

.mobile-tabs {
  display: grid;
  grid-template-columns: repeat(4, 1fr);
  align-items: center;
  height: 54px;
  padding: 0 6px;
}

.mobile-tab {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 2px;
  height: 48px;
  border: none;
  background: transparent;
  cursor: pointer;
  color: var(--label-2);
  transition: color var(--dur-fast) ease;
}

.mobile-tab.is-active {
  color: var(--accent-ink);
}

.mobile-tab__icon-wrap {
  position: relative;
  display: grid;
  place-items: center;
  width: 24px;
  height: 24px;
}

.tab-layout__icon {
  width: 21px;
  height: 21px;
}

.mobile-tab__label {
  font-size: 10.5px;
  font-weight: 500;
  line-height: 1.15;
}

.mobile-tab.is-active .mobile-tab__label {
  font-weight: 600;
}

.mobile-tab__badge {
  position: absolute;
  top: -3px;
  right: -9px;
  min-width: 16px;
  height: 16px;
  border-radius: 99px;
  background: var(--danger);
  color: var(--color-white);
  font-size: 10px;
  font-weight: 700;
  display: grid;
  place-items: center;
  padding: 0 4px;
  line-height: 1;
}
</style>
