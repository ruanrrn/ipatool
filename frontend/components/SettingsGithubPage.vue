<template>
  <div class="subpage-view">
    <div class="subpage-nav">
      <button
        type="button"
        class="subpage-nav__back"
        @click="emit('back')"
      >
        <SvgIcon
          class="subpage-nav__back-icon"
          :icon="arrowLeftIcon"
        />
        <span>设置</span>
      </button>
      <div class="subpage-nav__title">
        GitHub 社区归档
      </div>
      <div class="subpage-nav__spacer" />
    </div>

    <div class="subpage-body">
      <div class="subpage-inner">
        <div class="aplus-section-title">
          免配置社区贡献（推荐）
        </div>
        <div class="aplus-group gh-card gh-card--spaced">
          <div class="gh-row">
            <div class="gh-status-line">
              <span class="gh-label">GitHub Issue 自动转 PR</span>
              <span class="gh-badge is-ok">默认已启用</span>
            </div>
            <p class="gh-desc">
              所有用户无需配置 PAT，即可在「队列 / 收藏 / 待贡献」点击「贡献」按钮预填元数据并跳转 GitHub 提交 Issue；仓库机器人会自动校验下架状态并创建 PR。
            </p>
          </div>
        </div>

        <div class="aplus-section-title">
          Personal Access Token（可选高级配置）
        </div>
        <div class="aplus-group gh-card">
          <div class="gh-row">
            <div class="gh-status-line">
              <span class="gh-label">当前状态</span>
              <span
                class="gh-badge"
                :class="configured ? 'is-ok' : 'is-empty'"
              >
                {{ configured ? (username ? `已连接 @${username}` : '已配置') : '未配置（可选）' }}
              </span>
            </div>
            <p class="gh-desc">
              仅用于有仓库写权限的维护者在应用内直提 PR。如使用 Fine-Grained PAT，请仅对 ruanrrn/ipa-archive 仓库开启 Contents (Read and write) 与 Pull requests (Read and write) 权限。PAT 仅加密存储于后端，前端不回显明文。
            </p>
            <div
              v-if="configured && (maskedToken || updatedAt)"
              class="gh-meta font-mono"
            >
              <span v-if="maskedToken">{{ maskedToken }}</span>
              <span v-if="updatedAt">更新于 {{ updatedAt }}</span>
            </div>
          </div>

          <div class="gh-row">
            <label
              class="gh-field-label"
              for="gh-pat-input"
            >
              {{ configured ? '更换 GitHub PAT' : '粘贴 GitHub Fine-Grained PAT' }}
            </label>
            <input
              id="gh-pat-input"
              v-model="tokenInput"
              type="password"
              class="gh-input font-mono"
              autocomplete="new-password"
              spellcheck="false"
              placeholder="github_pat_..."
            >
            <div class="gh-actions">
              <button
                type="button"
                class="gh-btn gh-btn--primary"
                :disabled="saving || !tokenInput.trim()"
                @click="handleSave"
              >
                {{ saving ? '保存中…' : '保存 PAT' }}
              </button>
              <button
                v-if="configured"
                type="button"
                class="gh-btn gh-btn--danger"
                :disabled="deleting"
                @click="handleDelete"
              >
                {{ deleting ? '删除中…' : '删除配置' }}
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  </div>
</template>

<script setup>
import { computed, onMounted, ref } from 'vue'
import { useAppStore } from '../stores/app'
import SvgIcon from './SvgIcon.vue'
import arrowLeftIcon from '../assets/icons/arrow-left.svg?raw'
import { Confirm } from './MobileConfirm.vue'
import { Toast } from './MobileToast.vue'

const emit = defineEmits(['back'])
const appStore = useAppStore()

const tokenInput = ref('')
const saving = ref(false)
const deleting = ref(false)

const configured = computed(() => appStore.githubTokenStatus.configured)
const username = computed(() => appStore.githubTokenStatus.username)
const maskedToken = computed(() => appStore.githubTokenStatus.maskedToken)
const updatedAt = computed(() => {
  const val = appStore.githubTokenStatus.updatedAt
  if (!val) return ''
  const d = new Date(val)
  return Number.isNaN(d.getTime()) ? val : d.toLocaleString()
})

async function handleSave() {
  const token = tokenInput.value.trim()
  if (!token) return
  saving.value = true
  try {
    await appStore.saveGithubToken(token)
    tokenInput.value = ''
    Toast.success('GitHub PAT 已保存')
  } catch (error) {
    Toast.error(error.message || '保存 GitHub PAT 失败')
  } finally {
    saving.value = false
  }
}

async function handleDelete() {
  const confirmed = await Confirm.show({
    title: '确认删除 GitHub PAT？',
    message: `将删除当前用于社区归档贡献的 GitHub PAT${maskedToken.value ? `（${maskedToken.value}）` : ''}。`,
    confirmText: '删除',
    cancelText: '取消',
    type: 'danger'
  })
  if (!confirmed) return

  deleting.value = true
  try {
    await appStore.deleteGithubToken()
    tokenInput.value = ''
    Toast.success('GitHub PAT 已删除')
  } catch (error) {
    Toast.error(error.message || '删除 GitHub PAT 失败')
  } finally {
    deleting.value = false
  }
}

onMounted(() => {
  appStore.loadGithubTokenStatus().catch(() => {})
})
</script>

<style scoped>
.subpage-view {
  display: flex;
  flex-direction: column;
  height: 100%;
  min-height: 0;
  background: var(--bg-canvas);
}

.subpage-nav {
  position: sticky;
  top: 0;
  z-index: 10;
  display: flex;
  align-items: center;
  justify-content: space-between;
  min-height: calc(50px + env(safe-area-inset-top, 0px));
  padding: env(safe-area-inset-top, 0px) 16px 0;
  background: var(--material-bar);
  -webkit-backdrop-filter: var(--blur-bar);
  backdrop-filter: var(--blur-bar);
  border-bottom: 0.5px solid var(--separator-hairline);
  flex-shrink: 0;
}

.subpage-nav__back {
  display: inline-flex;
  align-items: center;
  gap: 2px;
  min-width: 64px;
  height: 44px;
  border: none;
  background: transparent;
  padding: 0;
  font-size: 15px;
  font-weight: 500;
  color: var(--accent-ink);
  cursor: pointer;
}

.subpage-nav__back-icon {
  width: 18px;
  height: 18px;
}

.subpage-nav__title {
  font-size: 16px;
  font-weight: 600;
  color: var(--label-1);
}

.subpage-nav__spacer {
  min-width: 64px;
}

.subpage-body {
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  padding: 18px 16px 40px;
}

.subpage-inner {
  max-width: 640px;
  margin: 0 auto;
}

.gh-card--spaced {
  margin-bottom: 18px;
}

.gh-row {
  padding: 14px 16px;
  position: relative;
}

.gh-row + .gh-row::before {
  content: '';
  position: absolute;
  top: 0;
  left: 16px;
  right: 0;
  height: 0.5px;
  background: var(--separator-hairline);
}

.gh-status-line {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  margin-bottom: 8px;
}

.gh-label {
  font-size: 15px;
  font-weight: 600;
  color: var(--label-1);
}

.gh-badge {
  font-size: 12px;
  font-weight: 600;
  padding: 3px 9px;
  border-radius: var(--r-pill);
}

.gh-badge.is-ok {
  background: var(--success-tint);
  color: var(--success-ink);
}

.gh-badge.is-empty {
  background: var(--fill-3);
  color: var(--label-2);
}

.gh-desc {
  font-size: 13px;
  color: var(--label-2);
  line-height: 1.5;
}

.gh-meta {
  display: flex;
  flex-wrap: wrap;
  gap: 10px;
  font-size: 11.5px;
  color: var(--label-3);
  margin-top: 8px;
}

.gh-field-label {
  display: block;
  font-size: 13px;
  font-weight: 500;
  color: var(--label-2);
  margin-bottom: 8px;
}

.gh-input {
  width: 100%;
  height: 44px;
  border-radius: var(--r-sm);
  border: 0.5px solid var(--separator-opaque);
  background: var(--bg-surface-2);
  color: var(--label-1);
  padding: 0 12px;
  outline: none;
  margin-bottom: 12px;
}

.gh-input:focus {
  border-color: var(--accent);
  box-shadow: var(--shadow-search-focus);
}

.gh-actions {
  display: flex;
  gap: 10px;
}

.gh-btn {
  height: 42px;
  padding: 0 16px;
  border-radius: var(--r-sm);
  border: none;
  font-size: 14px;
  font-weight: 600;
  cursor: pointer;
}

.gh-btn:disabled {
  opacity: 0.45;
  cursor: not-allowed;
}

.gh-btn--primary {
  background: var(--accent);
  color: var(--on-accent);
  flex: 1;
}

.gh-btn--danger {
  background: var(--danger-tint);
  color: var(--danger-ink);
}
</style>
