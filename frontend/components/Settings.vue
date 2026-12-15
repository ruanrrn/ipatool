<template>
  <div class="settings-page">
    <div class="settings-nav">
      <div class="settings-nav__inner">
        <h1 class="settings-title">
          设置
        </h1>
      </div>
    </div>

    <div class="settings-scroll">
      <div class="settings-inner">
        <!-- Section 1: Apple Accounts Pool -->
        <section class="set-sec">
          <div class="aplus-section-title">
            <span>Apple 账号 ({{ accounts.length }})</span>
          </div>
          <div class="aplus-group">
            <div
              v-for="(account, idx) in accounts"
              :key="getAccountKey(account, idx)"
              class="set-row"
            >
              <span class="set-flag">{{ regionFlag(account.region) }}</span>
              <div class="set-row__body">
                <div class="set-row__title font-mono">
                  {{ account.email || '未知账号' }}
                </div>
                <div class="set-row__sub">
                  {{ formatRegionName(account.region) }}<span v-if="getLoginLabel(account.loggedInAt)"> · {{ getLoginLabel(account.loggedInAt) }}</span>
                </div>
              </div>
              <div class="set-row__actions">
                <button
                  type="button"
                  class="set-icon-btn"
                  title="重新登录"
                  aria-label="重新登录"
                  @click="emit('navigate-to-account', account.email)"
                >
                  <SvgIcon
                    class="h-4 w-4"
                    :icon="refreshIcon"
                  />
                </button>
                <button
                  type="button"
                  class="set-icon-btn is-danger"
                  title="删除账号"
                  aria-label="删除账号"
                  @click="handleDeleteAccount(account)"
                >
                  <SvgIcon
                    class="h-4 w-4"
                    :icon="trashIcon"
                  />
                </button>
              </div>
            </div>

            <button
              type="button"
              class="set-row set-row--btn set-row--add"
              @click="emit('navigate-to-account')"
            >
              + 添加 Apple 账号
            </button>
          </div>
        </section>

        <!-- Section 2: Backup & Integrations (Push Subpages — no giant forms on root!) -->
        <section class="set-sec">
          <div class="aplus-section-title">
            <span>备份与集成</span>
          </div>
          <div class="aplus-group">
            <button
              type="button"
              class="set-row set-row--btn"
              @click="emit('navigate-to-webdav')"
            >
              <span class="set-badge-ico is-green">
                <SvgIcon
                  class="h-4 w-4"
                  :icon="cloudUploadIcon"
                />
              </span>
              <div class="set-row__body">
                <div class="set-row__title">
                  WebDAV 备份
                </div>
                <div class="set-row__sub font-mono">
                  {{ webdavSummary }}
                </div>
              </div>
              <SvgIcon
                class="set-chev"
                :icon="chevronRightIcon"
              />
            </button>

            <button
              type="button"
              class="set-row set-row--btn"
              @click="emit('navigate-to-github')"
            >
              <span class="set-badge-ico is-neutral font-mono">GH</span>
              <div class="set-row__body">
                <div class="set-row__title">
                  GitHub 社区归档
                </div>
                <div class="set-row__sub">
                  {{ githubSummary }}
                </div>
              </div>
              <SvgIcon
                class="set-chev"
                :icon="chevronRightIcon"
              />
            </button>
          </div>
        </section>

        <!-- Section 3: Appearance & Security -->
        <section class="set-sec">
          <div class="aplus-section-title">
            <span>偏好与安全</span>
          </div>
          <div class="aplus-group">
            <button
              type="button"
              class="set-row set-row--btn"
              @click="emit('navigate-to-appearance')"
            >
              <span class="set-badge-ico is-accent">Aa</span>
              <div class="set-row__body">
                <div class="set-row__title">
                  外观与主题色
                </div>
                <div class="set-row__sub">
                  {{ darkModeLabel }}
                </div>
              </div>
              <SvgIcon
                class="set-chev"
                :icon="chevronRightIcon"
              />
            </button>

            <button
              type="button"
              class="set-row set-row--btn"
              @click="emit('navigate-to-changepassword')"
            >
              <span class="set-badge-ico is-warn">
                <SvgIcon
                  class="h-4 w-4"
                  :icon="lockIcon"
                />
              </span>
              <div class="set-row__body">
                <div class="set-row__title">
                  修改管理员密码
                </div>
              </div>
              <SvgIcon
                class="set-chev"
                :icon="chevronRightIcon"
              />
            </button>

            <button
              type="button"
              class="set-row set-row--btn set-row--danger"
              @click="confirmLogout"
            >
              退出登录
            </button>
          </div>
        </section>

        <!-- Section 4: About -->
        <section class="set-sec">
          <div class="aplus-section-title">
            <span>关于</span>
          </div>
          <div class="aplus-group">
            <div class="set-row">
              <div class="set-row__body">
                <div class="set-row__title">
                  ipaTool 版本
                </div>
              </div>
              <span class="set-about-val font-mono">v{{ appVersion }} ({{ buildId }})</span>
            </div>
          </div>
        </section>
      </div>
    </div>
  </div>
</template>

<script setup>
/* global __APP_VERSION__, __APP_BUILD_ID__ */
import { computed, onActivated, onMounted, ref } from 'vue'
import { useAppStore } from '../stores/app'
import { useAccounts, accountIdentityKey } from '../composables/useAccounts'
import { useDark } from '../composables/useDark'
import { formatRegionName } from '../utils/region.js'
import { API_BASE } from '../config.js'
import { apiFetch } from '../utils/api.js'
import { Confirm } from './MobileConfirm.vue'
import { Toast } from './MobileToast.vue'
import SvgIcon from './SvgIcon.vue'
import chevronRightIcon from '../assets/icons/chevron-right.svg?raw'
import cloudUploadIcon from '../assets/icons/cloud-upload.svg?raw'
import lockIcon from '../assets/icons/lock.svg?raw'
import refreshIcon from '../assets/icons/refresh.svg?raw'
import trashIcon from '../assets/icons/trash.svg?raw'

const emit = defineEmits([
  'logout',
  'navigate-to-appearance',
  'navigate-to-account',
  'navigate-to-changepassword',
  'navigate-to-webdav',
  'navigate-to-github'
])

const appStore = useAppStore()
const { accounts, loadAccounts } = useAccounts()
const { darkModeLabel } = useDark()

const appVersion = __APP_VERSION__
const buildId = __APP_BUILD_ID__

const webdavState = ref({ configured: false, enabled: false, remotePath: '/' })

const REGION_FLAGS = {
  CN: '🇨🇳', US: '🇺🇸', JP: '🇯🇵', HK: '🇭🇰', TW: '🇹🇼', GB: '🇬🇧', UK: '🇬🇧', KR: '🇰🇷', SG: '🇸🇬'
}
const regionFlag = (region) => REGION_FLAGS[String(region || 'US').toUpperCase()] || '🌐'
const getAccountKey = (account, idx = '') =>
  accountIdentityKey(account) || account?.email || account?.token || `account-${idx}`

function getLoginLabel(loggedInAt) {
  if (!loggedInAt) return ''
  const secs = Math.max(0, Math.floor(Date.now() / 1000) - loggedInAt)
  if (secs < 60) return '刚刚登录'
  if (secs < 3600) return `${Math.floor(secs / 60)} 分钟前登录`
  if (secs < 86400) return `${Math.floor(secs / 3600)} 小时前登录`
  return `${Math.floor(secs / 86400)} 天前登录`
}

const webdavSummary = computed(() => {
  if (!webdavState.value.configured) return '未配置'
  const mode = webdavState.value.enabled ? '自动上传已开启' : '已配置（手动上传）'
  return `${mode} · ${webdavState.value.remotePath || '/'}`
})

const githubSummary = computed(() => {
  if (!appStore.githubTokenStatus.configured) return '免 PAT 贡献已就绪（PAT 可选）'
  return appStore.githubTokenStatus.username
    ? `已连接 @${appStore.githubTokenStatus.username}`
    : '已配置 PAT'
})

async function loadWebdavSummary() {
  try {
    const { response, data } = await apiFetch(`${API_BASE}/webdav/config`)
    if (response.ok && data?.ok && data.data) {
      webdavState.value = {
        configured: Boolean(String(data.data.url || '').trim()),
        enabled: Boolean(data.data.enabled),
        remotePath: data.data.remote_path || '/'
      }
    }
  } catch {}
}

async function confirmLogout() {
  const confirmed = await Confirm.show({
    title: '确认退出登录？',
    message: '退出后需要重新输入用户名和密码登录。已下载的 IPA 文件不会删除。',
    confirmText: '退出登录',
    cancelText: '取消',
    type: 'danger'
  })
  if (!confirmed) return
  await appStore.logoutAdmin()
  Toast.success('已退出登录')
  emit('logout', { confirm: false, performLogout: false, toast: false })
}

async function handleDeleteAccount(account) {
  if (!account?.token) return
  const confirmed = await Confirm.show({
    title: '确认删除账号？',
    message: `将删除账号 ${account.email || ''}，该账号正在进行的任务可能会受影响。`,
    confirmText: '删除',
    cancelText: '取消',
    type: 'danger'
  })
  if (!confirmed) return

  try {
    const { response, data } = await apiFetch(`${API_BASE}/accounts/${account.token}`, {
      method: 'DELETE'
    })
    if (response.ok) {
      Toast.success(`${account.email} 已删除`)
      await loadAccounts()
    } else {
      Toast.error(data?.error || '删除失败')
    }
  } catch {
    Toast.error('删除请求失败')
  }
}

const refreshSettings = () => {
  loadAccounts().catch(() => {})
  appStore.loadGithubTokenStatus().catch(() => {})
  loadWebdavSummary()
}

onMounted(refreshSettings)
onActivated(refreshSettings)
</script>

<style scoped>
.settings-page {
  flex: 1;
  min-height: 0;
  height: 100%;
  display: flex;
  flex-direction: column;
  overflow: hidden;
  background: var(--bg-canvas);
}

.settings-nav {
  flex-shrink: 0;
  padding: max(12px, env(safe-area-inset-top, 0px)) 16px 10px;
  background: var(--material-bar);
  -webkit-backdrop-filter: var(--blur-bar);
  backdrop-filter: var(--blur-bar);
  border-bottom: 0.5px solid var(--separator-hairline);
}

.settings-nav__inner {
  max-width: 680px;
  margin: 0 auto;
}

.settings-title {
  font-size: 28px;
  font-weight: 700;
  letter-spacing: -0.025em;
  line-height: 1.15;
  color: var(--label-1);
}

.settings-scroll {
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  overscroll-behavior: contain;
}

.settings-inner {
  max-width: 680px;
  margin: 0 auto;
  padding: 16px 16px 40px;
  display: flex;
  flex-direction: column;
  gap: 20px;
}

.set-row {
  width: 100%;
  min-height: 50px;
  padding: 10px 14px;
  display: flex;
  align-items: center;
  gap: 12px;
  position: relative;
  text-align: left;
  background: transparent;
  border: none;
  color: var(--label-1);
}

.set-row + .set-row::before {
  content: '';
  position: absolute;
  top: 0;
  left: 56px;
  right: 0;
  height: 0.5px;
  background: var(--separator-hairline);
}

.set-row--add::before,
.set-row--danger::before {
  left: 14px !important;
}

.set-row--btn {
  cursor: pointer;
  transition: background var(--dur-fast) ease;
}

.set-row--btn:hover,
.set-row--btn:active {
  background: var(--fill-4);
}

.set-row--add {
  color: var(--accent-ink);
  font-size: 15px;
  font-weight: 600;
}

.set-row--danger {
  color: var(--danger-ink);
  font-size: 15px;
  font-weight: 600;
  justify-content: center;
}

.set-flag {
  width: 30px;
  text-align: center;
  font-size: 19px;
  flex-shrink: 0;
}

.set-badge-ico {
  width: 30px;
  height: 30px;
  border-radius: 8px;
  display: grid;
  place-items: center;
  font-size: 12px;
  font-weight: 700;
  flex-shrink: 0;
}

.set-badge-ico.is-green {
  background: var(--success-tint);
  color: var(--success-ink);
}

.set-badge-ico.is-neutral {
  background: var(--fill-3);
  color: var(--label-1);
}

.set-badge-ico.is-accent {
  background: var(--accent-tint);
  color: var(--accent-ink);
}

.set-badge-ico.is-warn {
  background: var(--warning-tint);
  color: var(--warning-ink);
}

.set-row__body {
  flex: 1;
  min-width: 0;
}

.set-row__title {
  font-size: 15px;
  font-weight: 500;
  color: var(--label-1);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.set-row__sub {
  font-size: 12px;
  color: var(--label-2);
  margin-top: 1px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.set-row__actions {
  display: flex;
  align-items: center;
  gap: 4px;
  flex-shrink: 0;
}

.set-icon-btn {
  width: 32px;
  height: 32px;
  border: none;
  border-radius: 8px;
  background: transparent;
  color: var(--label-2);
  display: grid;
  place-items: center;
  cursor: pointer;
}

.set-icon-btn:hover {
  background: var(--fill-4);
  color: var(--accent-ink);
}

.set-icon-btn.is-danger:hover {
  background: var(--danger-tint);
  color: var(--danger-ink);
}

.set-chev {
  width: 15px;
  height: 15px;
  color: var(--label-3);
  flex-shrink: 0;
}

.set-about-val {
  font-size: 13px;
  color: var(--label-2);
}
</style>
