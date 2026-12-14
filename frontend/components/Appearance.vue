<template>
  <div class="ap-page">
    <div class="ap-nav">
      <button
        type="button"
        class="ap-nav__back"
        @click="emit('back')"
      >
        <SvgIcon
          class="ap-nav__back-icon"
          :icon="arrowLeftIcon"
        />
        <span>设置</span>
      </button>
      <div class="ap-nav__title">
        外观与主题色
      </div>
      <div class="ap-nav__spacer" />
    </div>

    <div class="ap-body">
      <div class="ap-inner">
        <!-- Theme Mode Cards -->
        <section class="ap-section">
          <div class="aplus-section-title">
            外观模式
          </div>
          <div class="ap-mode-grid">
            <button
              v-for="mode in darkModes"
              :key="mode.value"
              type="button"
              :class="['ap-mode-card', { 'is-selected': darkMode === mode.value }]"
              @click="setDarkMode(mode.value)"
            >
              <div
                class="ap-mode-thumb"
                :class="`ap-mode-thumb--${mode.value}`"
              >
                <span class="ap-mode-thumb__bar" />
                <span class="ap-mode-thumb__card" />
              </div>
              <span class="ap-mode-label">{{ mode.label }}</span>
            </button>
          </div>
        </section>

        <!-- Accent Color Swatches (WCAG AA paired, zero hardcoded hex) -->
        <section class="ap-section">
          <div class="aplus-section-title">
            <span>主题色</span>
            <span class="ap-section-hint">状态色独立，避免与删除/警告撞色</span>
          </div>
          <div class="aplus-group ap-swatches-card">
            <div class="ap-swatches">
              <button
                v-for="preset in ACCENT_PRESETS"
                :key="preset.id"
                type="button"
                class="ap-swatch-item"
                :aria-label="preset.label"
                :aria-pressed="accentPreset === preset.id"
                @click="setAccentPreset(preset.id)"
              >
                <span
                  :class="['ap-swatch-circle', { 'is-active': accentPreset === preset.id }]"
                  :style="{ background: preset.swatchVar }"
                >
                  <SvgIcon
                    v-if="accentPreset === preset.id"
                    class="ap-swatch-check"
                    :icon="checkIcon"
                  />
                </span>
                <span class="ap-swatch-name">{{ preset.label }}</span>
              </button>
            </div>
          </div>
        </section>

        <!-- Live Contrast Preview -->
        <section class="ap-section">
          <div class="aplus-section-title">
            实时对比度预览
          </div>
          <div class="aplus-group ap-preview">
            <div class="ap-preview__row">
              <div class="ap-preview__info">
                <div class="ap-preview__title">
                  小字链接与操作文字
                </div>
                <div class="ap-preview__sub">
                  自动匹配高对比度 --accent-ink（{{ darkModeLabel }}）
                </div>
              </div>
              <span class="ap-preview__link">查看版本</span>
            </div>
            <div class="ap-preview__row">
              <div class="ap-preview__info">
                <div class="ap-preview__title">
                  主操作按钮
                </div>
                <div class="ap-preview__sub">
                  按钮字色自动适配 --on-accent
                </div>
              </div>
              <button
                type="button"
                class="ap-preview__cta"
              >
                安装
              </button>
            </div>
          </div>
        </section>
      </div>
    </div>
  </div>
</template>

<script setup>
import { computed, onMounted, ref } from 'vue'
import SvgIcon from './SvgIcon.vue'
import arrowLeftIcon from '../assets/icons/arrow-left.svg?raw'
import checkIcon from '../assets/icons/check.svg?raw'
import { useDark } from '../composables/useDark'
import { ACCENT_PRESETS, applyAccentColor, normalizeAccentPreset } from '../utils/theme'
import { STORAGE_KEYS } from '../utils/storage.js'
import { Toast } from './MobileToast.vue'

const emit = defineEmits(['back'])

const { darkMode, setDarkMode: applyDarkModePreference } = useDark()

const darkModes = [
  { value: 'system', label: '跟随系统' },
  { value: 'light', label: '浅色' },
  { value: 'dark', label: '深色' }
]

const darkModeLabel = computed(() => {
  const found = darkModes.find(m => m.value === darkMode.value)
  return found ? found.label : '跟随系统'
})

const accentPreset = ref('blue')

onMounted(() => {
  const saved = localStorage.getItem(STORAGE_KEYS.ACCENT_COLOR)
  accentPreset.value = applyAccentColor(saved || 'blue')
})

function setDarkMode(mode) {
  applyDarkModePreference(mode)
}

function setAccentPreset(id) {
  const normalized = normalizeAccentPreset(id)
  accentPreset.value = normalized
  localStorage.setItem(STORAGE_KEYS.ACCENT_COLOR, normalized)
  applyAccentColor(normalized)
  Toast.success('主题色已更新')
}
</script>

<style scoped>
.ap-page {
  display: flex;
  flex-direction: column;
  height: 100%;
  min-height: 0;
  background: var(--bg-canvas);
}

.ap-nav {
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

.ap-nav__back {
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

.ap-nav__back-icon {
  width: 18px;
  height: 18px;
}

.ap-nav__title {
  font-size: 16px;
  font-weight: 600;
  color: var(--label-1);
}

.ap-nav__spacer {
  min-width: 64px;
}

.ap-body {
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  padding: 18px 16px 40px;
}

.ap-inner {
  max-width: 640px;
  margin: 0 auto;
  display: flex;
  flex-direction: column;
  gap: 22px;
}

.ap-section-hint {
  font-size: 11px;
  font-weight: 400;
  color: var(--label-3);
}

.ap-mode-grid {
  display: grid;
  grid-template-columns: repeat(3, 1fr);
  gap: 10px;
}

.ap-mode-card {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 8px;
  padding: 12px 10px;
  border-radius: var(--r-lg);
  border: 1.5px solid transparent;
  background: var(--bg-surface);
  cursor: pointer;
  transition: border-color var(--dur-fast) var(--ease-out), transform var(--dur-fast) var(--ease-ios);
}

.ap-mode-card:active {
  transform: scale(0.97);
}

.ap-mode-card.is-selected {
  border-color: var(--accent);
}

.ap-mode-thumb {
  width: 100%;
  height: 48px;
  border-radius: 9px;
  padding: 6px;
  display: flex;
  flex-direction: column;
  gap: 5px;
  border: 0.5px solid var(--separator-hairline);
  overflow: hidden;
}

.ap-mode-thumb--light {
  background: var(--preview-light-canvas);
}

.ap-mode-thumb--dark {
  background: var(--preview-dark-canvas);
}

.ap-mode-thumb--system {
  background: linear-gradient(135deg, var(--preview-light-canvas) 50%, var(--preview-dark-canvas) 50%);
}

.ap-mode-thumb__bar {
  width: 45%;
  height: 6px;
  border-radius: 3px;
  background: var(--accent);
  opacity: 0.9;
}

.ap-mode-thumb__card {
  flex: 1;
  border-radius: 5px;
  background: var(--preview-light-surface);
  opacity: 0.92;
}

.ap-mode-thumb--dark .ap-mode-thumb__card {
  background: var(--preview-dark-surface);
}

.ap-mode-thumb--system .ap-mode-thumb__card {
  background: linear-gradient(135deg, var(--preview-light-surface) 50%, var(--preview-dark-surface) 50%);
}

.ap-mode-label {
  font-size: 13px;
  font-weight: 600;
  color: var(--label-1);
}

.ap-swatches-card {
  padding: 16px 12px;
}

.ap-swatches {
  display: grid;
  grid-template-columns: repeat(5, 1fr);
  gap: 8px;
}

.ap-swatch-item {
  border: none;
  background: transparent;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 7px;
  padding: 4px 0;
  cursor: pointer;
}

.ap-swatch-circle {
  width: 38px;
  height: 38px;
  border-radius: var(--r-pill);
  display: grid;
  place-items: center;
  color: var(--color-white);
  transition: transform var(--dur-fast) var(--ease-ios), box-shadow var(--dur-fast) var(--ease-out);
}

.ap-swatch-item:active .ap-swatch-circle {
  transform: scale(0.92);
}

.ap-swatch-circle.is-active {
  box-shadow: 0 0 0 2.5px var(--bg-surface), 0 0 0 4.5px var(--accent);
}

.ap-swatch-check {
  width: 17px;
  height: 17px;
}

.ap-swatch-name {
  font-size: 11.5px;
  font-weight: 500;
  color: var(--label-2);
}

.ap-preview__row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding: 13px 16px;
  position: relative;
}

.ap-preview__row + .ap-preview__row::before {
  content: '';
  position: absolute;
  top: 0;
  left: 16px;
  right: 0;
  height: 0.5px;
  background: var(--separator-hairline);
}

.ap-preview__info {
  min-width: 0;
}

.ap-preview__title {
  font-size: 14.5px;
  font-weight: 500;
  color: var(--label-1);
}

.ap-preview__sub {
  font-size: 12px;
  color: var(--label-2);
  margin-top: 2px;
}

.ap-preview__link {
  font-size: 14px;
  font-weight: 600;
  color: var(--accent-ink);
  flex-shrink: 0;
}

.ap-preview__cta {
  border: none;
  height: 30px;
  padding: 0 16px;
  border-radius: var(--r-pill);
  background: var(--accent);
  color: var(--on-accent);
  font-size: 13px;
  font-weight: 600;
  flex-shrink: 0;
}
</style>
