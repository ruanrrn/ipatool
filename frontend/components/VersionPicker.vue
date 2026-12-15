<template>
  <div
    class="vp-root"
    :class="{ 'vp-root--desktop': isDesktop }"
    @click="closeStarMenu"
  >
    <!-- Loading -->
    <div
      v-if="fetchingVersions"
      class="vp-loading"
    >
      <div class="vp-spinner" />
      <span>正在查询历史版本…</span>
    </div>

    <!-- Version List -->
    <div
      v-else-if="versionsFetched"
      class="vp-content"
    >
      <!-- Search filter (auto-appears when > 12 versions or while a filter query is active) -->
      <div
        v-if="versions.length > 12 || versionFilter.trim()"
        class="vp-search-wrap"
      >
        <input
          v-model="versionFilter"
          type="search"
          class="vp-search-input"
          placeholder="筛选版本号或版本 ID…"
        >
      </div>

      <div class="vp-section-head">
        <span>{{ filterStarOnly ? '已收藏版本' : '历史版本' }}</span>
        <span class="vp-count tnum">共 {{ displayedVersions.length }} 个</span>
      </div>

      <div
        v-if="displayedVersions.length === 0"
        class="vp-empty"
      >
        <p class="vp-empty__title">
          {{ filterStarOnly ? '暂无已收藏版本' : (versionFilter ? '未找到匹配版本' : '未查询到可用版本') }}
        </p>
        <p
          v-if="appid && !filterStarOnly"
          class="vp-empty__sub font-mono"
        >
          App ID: {{ appid }}
        </p>
      </div>

      <!-- Opus 5.5 Apple Reminders-style Version List -->
      <div
        v-else
        class="vp-card"
      >
        <ul class="vlist">
          <li
            v-for="item in displayedVersions"
            :key="item.verId"
            :class="[
              isDesktop ? 'irow' : 'vrow',
              {
                'is-selected': selectedVersion === item.verId,
                'is-fav': item.isFav,
                'is-fresh': freshVersionId === item.verId
              }
            ]"
            @click="selectVersionRadio(item.ver)"
          >
            <!-- Radio Indicator -->
            <span
              class="vrow__radio"
              :class="{ 'is-checked': selectedVersion === item.verId }"
            >
              <svg
                v-if="selectedVersion === item.verId"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                stroke-width="3.2"
                stroke-linecap="round"
                stroke-linejoin="round"
              >
                <path d="M20 6 9 17l-5-5" />
              </svg>
            </span>

            <!-- Content Body: Version Title -> Frameless Note -> Meta -->
            <div class="vrow__body">
              <div class="vrow__title">
                <span class="tnum">{{ item.label }}</span>
                <span
                  v-if="item.isLatest"
                  class="vrow__tag is-accent"
                >最新</span>
                <span
                  v-else-if="item.isLocal"
                  class="vrow__tag"
                >本地</span>
                <span
                  v-if="isDesktop"
                  class="vrow__meta-inline tnum"
                >{{ item.metaLine }}</span>
              </div>

              <!-- Frameless Inline Note (same element for display & edit, zero shift) -->
              <input
                v-if="item.isFav"
                :ref="(el) => setNoteInputRef(item.verId, el)"
                :value="item.note"
                type="text"
                maxlength="40"
                enterkeyhint="done"
                placeholder="添加备注"
                :class="['opus-note', { 'opus-note--mac': isDesktop }]"
                @click.stop="selectVersionRadio(item.ver)"
                @keydown="handleNoteKeydown($event, item)"
                @blur="handleNoteBlur(item, $event.target.value)"
              >

              <div
                v-if="!isDesktop"
                class="vrow__meta tnum"
              >
                {{ item.metaLine }}
              </div>
            </div>

            <!-- Minimal Star Glyph (ONLY place warning color appears) -->
            <button
              type="button"
              :class="[
                'opus-star',
                {
                  'opus-star--mac': isDesktop,
                  'is-pop': poppedVersionId === item.verId
                }
              ]"
              :aria-pressed="item.isFav ? 'true' : 'false'"
              :aria-haspopup="item.isFav ? 'menu' : undefined"
              :aria-label="item.isFav ? '收藏选项' : '收藏此版本'"
              @click.stop="handleStarClick(item)"
            >
              <svg viewBox="0 0 24 24">
                <path
                  d="M12 3.6l2.55 5.17 5.7.83-4.13 4.02.98 5.68L12 16.62l-5.1 2.68.98-5.68L3.75 9.6l5.7-.83z"
                  stroke-linejoin="round"
                />
              </svg>
            </button>

            <!-- Frosted Apple UIMenu / macOS NSMenu (anti-accidental-unfavorite) -->
            <div
              v-if="openMenuVersionId === item.verId"
              :class="['opus-uimenu', { 'opus-uimenu--mac': isDesktop }]"
              role="menu"
              @click.stop
            >
              <button
                type="button"
                role="menuitem"
                @click="handleMenuEditNote(item)"
              >
                <span>{{ item.note ? '编辑备注' : '添加备注' }}</span>
                <svg
                  v-if="!isDesktop"
                  viewBox="0 0 24 24"
                >
                  <path
                    d="M4 20h4L19 9l-4-4L4 16z"
                    stroke-linejoin="round"
                  />
                </svg>
              </button>
              <hr>
              <button
                type="button"
                role="menuitem"
                class="is-destructive"
                @click="handleMenuUnfavorite(item)"
              >
                <span>取消收藏</span>
                <svg
                  v-if="!isDesktop"
                  viewBox="0 0 24 24"
                >
                  <path
                    d="M12 3.6l2.55 5.17 5.7.83-4.13 4.02.98 5.68L12 16.62l-5.1 2.68.98-5.68L3.75 9.6l5.7-.83z"
                    stroke-linejoin="round"
                  />
                </svg>
              </button>
            </div>
          </li>
        </ul>

        <!-- Inline Manual Version ID Row (no stacked modal dialog!) -->
        <div class="vp-manual-wrap">
          <div
            v-if="showManualInline"
            class="vp-manual-form"
            @click.stop
          >
            <input
              ref="manualInputRef"
              v-model="manualIdText"
              type="text"
              inputmode="numeric"
              class="vp-manual-input font-mono"
              placeholder="输入 External Version ID（纯数字）"
              @keyup.enter="submitManualId"
              @keyup.esc="showManualInline = false"
            >
            <button
              type="button"
              class="vp-manual-submit"
              :disabled="!manualIdValid"
              @click="submitManualId"
            >
              确定
            </button>
            <button
              type="button"
              class="vp-manual-cancel"
              @click="showManualInline = false"
            >
              取消
            </button>
          </div>
          <button
            v-else
            type="button"
            class="vp-manual-trigger"
            @click.stop="openManualInline"
          >
            + 手动输入版本 ID
          </button>
        </div>
      </div>
    </div>

    <!-- Initial hint before fetch -->
    <div
      v-else-if="appid"
      class="vp-empty"
    >
      <p class="vp-empty__sub font-mono">
        App ID: {{ appid }}
      </p>
    </div>
  </div>
</template>

<script setup>
import { computed, nextTick, ref, watch } from 'vue'
import { getVersionId, getVersionLabel, normalizeVersionSize } from '../utils/version.js'

const props = defineProps({
  versions: { type: Array, default: () => [] },
  selectedVersion: { type: String, default: '' },
  versionsFetched: { type: Boolean, default: false },
  fetchingVersions: { type: Boolean, default: false },
  appid: { type: String, default: '' },
  formatFileSize: { type: Function, required: true },
  favoritedVersionIds: { type: Object, default: () => new Set() },
  versionNotesMap: { type: Object, default: () => ({}) },
  downloadedVersionIds: { type: Object, default: () => new Set() },
  filterStarOnly: { type: Boolean, default: false },
  isDesktop: { type: Boolean, default: false }
})

const emit = defineEmits([
  'version-selected',
  'manual-version-request',
  'manual-version-submit',
  'favorite-version',
  'save-note',
  'unfavorite-version'
])

const versionFilter = ref('')
const freshVersionId = ref('')
const poppedVersionId = ref('')
const openMenuVersionId = ref('')
const showManualInline = ref(false)
const manualIdText = ref('')
const manualInputRef = ref(null)
const noteInputRefs = new Map()

watch(() => props.appid, () => {
  versionFilter.value = ''
  freshVersionId.value = ''
  poppedVersionId.value = ''
  openMenuVersionId.value = ''
  showManualInline.value = false
  manualIdText.value = ''
})

const setNoteInputRef = (verId, el) => {
  if (el) noteInputRefs.set(verId, el)
  else noteInputRefs.delete(verId)
}

const manualIdValid = computed(() => /^\d{4,}$/.test(manualIdText.value.trim()))

const normalizedItems = computed(() =>
  props.versions.map((ver, idx) => {
    const verId = getVersionId(ver) || String(idx)
    const label = getVersionLabel(ver, verId)
    const sizeBytes = normalizeVersionSize(ver)
    const sizeText = sizeBytes > 0 ? props.formatFileSize(sizeBytes) : ''
    const dateText = ver.created_at || ver.date || ''
    const metaParts = [dateText, sizeText || `#${verId}`].filter(Boolean)
    const isFav = props.favoritedVersionIds instanceof Set && props.favoritedVersionIds.has(verId)
    const isLocal = props.downloadedVersionIds instanceof Set && props.downloadedVersionIds.has(verId)
    const note = props.versionNotesMap?.[verId] || ''
    return {
      ver,
      verId,
      label,
      isLatest: idx === 0,
      isFav,
      isLocal,
      note,
      metaLine: metaParts.join(' · ')
    }
  })
)

const displayedVersions = computed(() => {
  let list = normalizedItems.value
  if (props.filterStarOnly) {
    list = list.filter(item => item.isFav)
  }
  const q = versionFilter.value.trim().toLowerCase()
  if (q) {
    list = list.filter(
      item =>
        item.label.toLowerCase().includes(q)
        || item.verId.toLowerCase().includes(q)
        || item.note.toLowerCase().includes(q)
    )
  }
  return list
})

const selectVersionRadio = (ver) => {
  openMenuVersionId.value = ''
  const verId = getVersionId(ver)
  emit('version-selected', verId, ver)
}

const closeStarMenu = () => {
  openMenuVersionId.value = ''
}

const handleStarClick = (item) => {
  if (!item.isFav) {
    openMenuVersionId.value = ''
    freshVersionId.value = item.verId
    poppedVersionId.value = item.verId
    if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
      navigator.vibrate(8)
    }
    emit('favorite-version', item.ver)
    setTimeout(() => {
      if (poppedVersionId.value === item.verId) poppedVersionId.value = ''
    }, 360)
    if (props.isDesktop) {
      nextTick(() => {
        setTimeout(() => {
          const input = noteInputRefs.get(item.verId)
          if (input) input.focus()
        }, 40)
      })
    }
    return
  }

  openMenuVersionId.value = openMenuVersionId.value === item.verId ? '' : item.verId
}

const handleMenuEditNote = (item) => {
  openMenuVersionId.value = ''
  freshVersionId.value = item.verId
  nextTick(() => {
    const input = noteInputRefs.get(item.verId)
    if (input) {
      input.focus()
      const len = input.value.length
      input.setSelectionRange(len, len)
    }
  })
}

const handleMenuUnfavorite = (item) => {
  openMenuVersionId.value = ''
  if (freshVersionId.value === item.verId) freshVersionId.value = ''
  emit('unfavorite-version', item.ver)
}

const handleNoteKeydown = (e, item) => {
  if (e.key === 'Enter') {
    e.preventDefault()
    e.target.blur()
  } else if (e.key === 'Escape') {
    e.target.value = item.note || ''
    e.target.blur()
  }
}

const handleNoteBlur = (item, rawValue) => {
  const trimmed = String(rawValue || '').trim()
  if (!trimmed && freshVersionId.value === item.verId) {
    freshVersionId.value = ''
  }
  if (trimmed === (item.note || '')) return
  emit('save-note', { ver: item.ver, note: trimmed })
}

const openManualInline = () => {
  showManualInline.value = true
  nextTick(() => {
    manualInputRef.value?.focus()
  })
}

const submitManualId = () => {
  const val = manualIdText.value.trim()
  if (!/^\d{4,}$/.test(val)) return
  emit('manual-version-submit', val)
  manualIdText.value = ''
  showManualInline.value = false
}
</script>

<style scoped>
.vp-root {
  display: flex;
  flex-direction: column;
}

.vp-loading {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  padding: 36px 16px;
  gap: 10px;
  font-size: 13px;
  color: var(--label-2);
}

.vp-spinner {
  width: 24px;
  height: 24px;
  border: 2.5px solid var(--fill-2);
  border-top-color: var(--accent);
  border-radius: 50%;
  animation: vp-spin 0.75s linear infinite;
}

@keyframes vp-spin {
  to { transform: rotate(360deg); }
}

.vp-search-wrap {
  margin-bottom: 10px;
}

.vp-search-input {
  width: 100%;
  height: 34px;
  border-radius: var(--r-sm);
  border: none;
  background: var(--fill-3);
  color: var(--label-1);
  padding: 0 11px;
  font-size: 13.5px;
  outline: none;
}

.vp-search-input::placeholder {
  color: var(--label-2);
}

.vp-section-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  font-size: 12px;
  font-weight: 600;
  color: var(--label-2);
  margin: 0 4px 7px;
}

.vp-count {
  color: var(--label-3);
  font-weight: 500;
}

.vp-empty {
  background: var(--bg-surface);
  border-radius: var(--r-lg);
  padding: 24px 16px;
  text-align: center;
}

.vp-empty__title {
  font-size: 14px;
  font-weight: 600;
  color: var(--label-1);
}

.vp-empty__sub {
  font-size: 12px;
  color: var(--label-2);
  margin-top: 4px;
}

.vp-card {
  background: var(--bg-surface);
  border-radius: var(--r-lg);
  overflow: visible;
}

.vp-root--desktop .vp-card {
  background: var(--bg-canvas);
  padding: 6px;
}

.vlist {
  list-style: none;
  margin: 0;
  padding: 0;
}

/* Mobile Apple Reminders-style Row */
.vrow {
  position: relative;
  display: grid;
  grid-template-columns: auto 1fr auto;
  align-items: center;
  column-gap: 10px;
  min-height: 48px;
  padding: 11px 12px 11px 14px;
  cursor: pointer;
  transition: background var(--dur-fast) ease;
}

.vrow:first-child {
  border-radius: var(--r-lg) var(--r-lg) 0 0;
}

.vrow.is-selected {
  background: var(--accent-tint);
}

.vrow + .vrow::before {
  content: '';
  position: absolute;
  top: 0;
  left: 42px;
  right: 0;
  height: 0.5px;
  background: var(--separator-hairline);
}

/* Desktop macOS Compact Inspector Row */
.irow {
  position: relative;
  display: grid;
  grid-template-columns: auto 1fr auto;
  align-items: center;
  column-gap: 9px;
  padding: 7px 10px;
  border-radius: 7px;
  cursor: pointer;
  transition: background 110ms ease;
}

.irow:hover {
  background: var(--fill-4);
}

.irow.is-selected {
  background: var(--accent-tint);
}

.vrow__radio {
  width: 18px;
  height: 18px;
  border-radius: 99px;
  border: 1.5px solid var(--separator-opaque);
  display: grid;
  place-items: center;
  color: var(--on-accent);
  flex-shrink: 0;
  transition: border-color var(--dur-fast) ease, background var(--dur-fast) ease;
}

.vrow__radio.is-checked {
  border-color: var(--accent);
  background: var(--accent);
}

.vrow__radio svg {
  width: 10px;
  height: 10px;
}

.vrow__body {
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 1px;
}

.vrow__title {
  font-size: 16px;
  line-height: 21px;
  font-weight: 400;
  letter-spacing: -0.02em;
  color: var(--label-1);
  display: flex;
  align-items: baseline;
  gap: 6px;
}

.vp-root--desktop .vrow__title {
  font-size: 13.5px;
  line-height: 18px;
  font-weight: 500;
}

.vrow__tag {
  font-size: 12px;
  line-height: 16px;
  font-weight: 500;
  letter-spacing: 0;
  color: var(--label-3);
  flex-shrink: 0;
}

.vrow__tag.is-accent {
  color: var(--accent-ink);
}

.vrow__meta {
  font-size: 12.5px;
  line-height: 17px;
  color: var(--label-3);
}

.vrow__meta-inline {
  margin-left: auto;
  font-size: 11px;
  color: var(--label-3);
  font-weight: 400;
}

/* Frameless Inline Note (zero box, zero border, zero layout shift) */
.opus-note {
  all: unset;
  box-sizing: border-box;
  display: block;
  width: 100%;
  font-size: 14.5px;
  line-height: 20px;
  font-weight: 400;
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

.vrow:not(.is-fresh) .opus-note:placeholder-shown:not(:focus) {
  display: none;
}

.vrow.is-fresh .opus-note {
  animation: opus-fade 200ms ease-out;
}

/* macOS Desktop inline note focus ring (negative margin = zero pixel shift) */
.opus-note--mac {
  font-size: 12px;
  line-height: 16px;
  padding: 1px 6px;
  margin: 1px -6px;
  border-radius: 5px;
  width: calc(100% + 12px);
}

.opus-note--mac:focus {
  background: var(--bg-surface);
  box-shadow: 0 0 0 1px var(--accent), 0 0 0 3.5px var(--accent-tint);
}

.irow .opus-note:placeholder-shown:not(:focus) {
  display: none;
}

.irow.is-fav:hover .opus-note:placeholder-shown,
.irow.is-fresh .opus-note:placeholder-shown {
  display: block;
}

/* Minimal Star Glyph (ONLY place warning color appears on the row) */
.opus-star {
  all: unset;
  display: grid;
  place-items: center;
  width: 40px;
  height: 40px;
  margin: -6px -4px -6px 0;
  cursor: pointer;
  color: var(--label-3);
  position: relative;
  flex-shrink: 0;
}

.opus-star::before {
  content: '';
  position: absolute;
  inset: -2px;
}

.opus-star svg {
  width: 20px;
  height: 20px;
  fill: none;
  stroke: currentColor;
  stroke-width: 1.5;
}

.opus-star[aria-pressed='true'] {
  color: var(--warning);
}

.opus-star[aria-pressed='true'] svg {
  fill: currentColor;
  stroke: currentColor;
}

.opus-star.is-pop svg {
  animation: opus-pop 320ms cubic-bezier(0.34, 1.56, 0.64, 1);
}

.opus-star--mac {
  width: 26px;
  height: 26px;
  margin: 0;
  opacity: 0;
  transition: opacity 120ms ease;
}

.opus-star--mac svg {
  width: 15px;
  height: 15px;
}

.irow:hover .opus-star--mac,
.irow:focus-within .opus-star--mac,
.opus-star--mac[aria-pressed='true'] {
  opacity: 1;
}

/* Native Frosted UIMenu / macOS NSMenu */
.opus-uimenu {
  position: absolute;
  right: 12px;
  top: calc(100% - 4px);
  width: 214px;
  z-index: 95;
  border-radius: 13px;
  overflow: hidden;
  background: var(--material-menu);
  -webkit-backdrop-filter: var(--blur-menu);
  backdrop-filter: var(--blur-menu);
  box-shadow: var(--shadow-pop);
  border: 0.5px solid var(--separator-hairline);
  transform-origin: top right;
  animation: opus-menu-in 200ms cubic-bezier(0.2, 0.9, 0.3, 1.15);
}

.opus-uimenu button {
  all: unset;
  box-sizing: border-box;
  display: flex;
  align-items: center;
  justify-content: space-between;
  width: 100%;
  height: 44px;
  padding: 0 15px;
  font-size: 15px;
  color: var(--label-1);
  cursor: pointer;
}

.opus-uimenu button:active,
.opus-uimenu button:hover {
  background: var(--fill-4);
}

.opus-uimenu hr {
  margin: 0;
  border: 0;
  height: 6px;
  background: var(--fill-4);
}

.opus-uimenu .is-destructive {
  color: var(--danger-ink);
}

.opus-uimenu svg {
  width: 17px;
  height: 17px;
  fill: none;
  stroke: currentColor;
  stroke-width: 1.5;
}

.opus-uimenu--mac {
  width: 168px;
  padding: 4px;
  border-radius: 9px;
  right: 6px;
}

.opus-uimenu--mac button {
  height: 26px;
  padding: 0 9px;
  font-size: 12.5px;
  border-radius: 5px;
}

.opus-uimenu--mac button:hover {
  background: var(--accent);
  color: var(--on-accent);
}

.opus-uimenu--mac button.is-destructive:hover {
  background: var(--danger);
  color: var(--color-white);
}

.opus-uimenu--mac hr {
  height: 0.5px;
  margin: 4px 6px;
  background: var(--separator-hairline);
}

/* Inline Manual Version ID Row */
.vp-manual-wrap {
  border-top: 0.5px solid var(--separator-hairline);
}

.vp-manual-trigger {
  width: 100%;
  min-height: 44px;
  border: none;
  background: transparent;
  color: var(--accent-ink);
  font-size: 13.5px;
  font-weight: 600;
  cursor: pointer;
  padding: 10px 14px;
}

.vp-manual-form {
  display: flex;
  align-items: center;
  gap: 6px;
  padding: 9px 12px;
}

.vp-manual-input {
  flex: 1;
  min-width: 0;
  height: 36px;
  border-radius: 8px;
  border: 0.5px solid var(--separator-opaque);
  background: var(--bg-surface-2);
  color: var(--label-1);
  padding: 0 10px;
  font-size: 13px;
  outline: none;
}

.vp-manual-input:focus {
  border-color: var(--accent);
}

.vp-manual-submit,
.vp-manual-cancel {
  height: 36px;
  padding: 0 12px;
  border-radius: 8px;
  border: none;
  font-size: 12.5px;
  font-weight: 600;
  cursor: pointer;
}

.vp-manual-submit {
  background: var(--accent);
  color: var(--on-accent);
}

.vp-manual-submit:disabled {
  opacity: 0.45;
  cursor: not-allowed;
}

.vp-manual-cancel {
  background: var(--fill-3);
  color: var(--label-2);
}

@keyframes opus-pop {
  50% { transform: scale(1.25); }
}

@keyframes opus-fade {
  from { opacity: 0; }
  to { opacity: 1; }
}

@keyframes opus-menu-in {
  from { opacity: 0; transform: scale(0.92); }
  to { opacity: 1; transform: scale(1); }
}
</style>
