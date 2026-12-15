<template>
  <div
    ref="rootRef"
    class="scope-wrap"
  >
    <!-- No Accounts State -->
    <button
      v-if="accounts.length === 0"
      type="button"
      class="scope-btn scope-btn--empty"
      @click="emit('go-to-account')"
    >
      <span class="scope-dot scope-dot--warn" />
      <span>添加账号</span>
    </button>

    <!-- Active Account Scope Button -->
    <button
      v-else
      type="button"
      class="scope-btn"
      :aria-expanded="menuOpen"
      aria-haspopup="menu"
      @click="toggleMenu"
    >
      <span class="scope-dot scope-dot--ok" />
      <span class="scope-flag">{{ regionFlag(currentAccount?.region) }}</span>
      <span class="scope-region">{{ currentRegionCode }}</span>
      <span
        v-if="maskedEmail"
        class="scope-email font-mono"
      >· {{ maskedEmail }}</span>
      <SvgIcon
        v-if="accounts.length > 0"
        class="scope-chev"
        :class="{ 'is-open': menuOpen }"
        :icon="chevronDownIcon"
      />
    </button>

    <!-- Frosted Grouped Context Menu -->
    <Transition name="scope-pop">
      <div
        v-if="menuOpen && accounts.length > 0"
        class="scope-menu"
        role="menu"
      >
        <div
          v-for="group in groupedAccounts"
          :key="group.region"
          class="scope-menu__group"
        >
          <div class="scope-menu__group-head">
            {{ regionFlag(group.region) }} {{ group.regionName }} ({{ group.region }})
          </div>
          <button
            v-for="entry in group.items"
            :key="entry.key"
            type="button"
            role="menuitem"
            class="scope-menu__item"
            :class="{ 'is-active': entry.index === selectedAccount }"
            @click="selectAccount(entry.index)"
          >
            <span class="scope-dot scope-dot--ok" />
            <div class="scope-menu__info">
              <div class="scope-menu__email font-mono">
                {{ entry.account.email || `账号 ${entry.index + 1}` }}
              </div>
              <div class="scope-menu__meta">
                {{ entry.account.memo || (entry.isRegionFirst ? '该区默认账号' : `${group.regionName}账号`) }}
              </div>
            </div>
            <SvgIcon
              v-if="entry.index === selectedAccount"
              class="scope-menu__check"
              :icon="checkIcon"
            />
          </button>
        </div>

        <button
          type="button"
          role="menuitem"
          class="scope-menu__manage"
          @click="handleManageAccounts"
        >
          管理账号…
        </button>
      </div>
    </Transition>
  </div>
</template>

<script setup>
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import SvgIcon from './SvgIcon.vue'
import checkIcon from '../assets/icons/check.svg?raw'
import chevronDownIcon from '../assets/icons/chevron-down.svg?raw'
import { formatRegionName } from '../utils/region.js'

const props = defineProps({
  accounts: { type: Array, default: () => [] },
  selectedAccount: { type: [Number, String, null], default: null }
})

const emit = defineEmits(['update:selectedAccount', 'go-to-account'])

const rootRef = ref(null)
const menuOpen = ref(false)

const REGION_FLAGS = {
  CN: '🇨🇳',
  US: '🇺🇸',
  JP: '🇯🇵',
  HK: '🇭🇰',
  TW: '🇹🇼',
  GB: '🇬🇧',
  UK: '🇬🇧',
  KR: '🇰🇷',
  SG: '🇸🇬',
  CA: '🇨🇦',
  AU: '🇦🇺',
  DE: '🇩🇪',
  FR: '🇫🇷'
}

const regionFlag = (region) => REGION_FLAGS[String(region || 'US').toUpperCase()] || '🌐'

const currentIndex = computed(() => {
  const idx = Number.parseInt(String(props.selectedAccount ?? ''), 10)
  return Number.isInteger(idx) && props.accounts[idx] ? idx : 0
})

const currentAccount = computed(() => props.accounts[currentIndex.value] || null)
const currentRegionCode = computed(() => String(currentAccount.value?.region || 'US').toUpperCase())

const maskedEmail = computed(() => {
  const email = String(currentAccount.value?.email || '').trim()
  if (!email) return ''
  const name = email.split('@')[0] || email
  if (name.length <= 4) return name
  return `${name.slice(0, 4)}…`
})

const groupedAccounts = computed(() => {
  const map = new Map()
  props.accounts.forEach((account, index) => {
    const region = String(account?.region || 'US').toUpperCase()
    if (!map.has(region)) {
      map.set(region, {
        region,
        regionName: formatRegionName(region),
        items: []
      })
    }
    const bucket = map.get(region)
    bucket.items.push({
      account,
      index,
      key: `${region}:${account?.email || account?.token || index}`,
      isRegionFirst: bucket.items.length === 0
    })
  })
  return [...map.values()]
})

const toggleMenu = () => {
  menuOpen.value = !menuOpen.value
}

const selectAccount = (index) => {
  menuOpen.value = false
  emit('update:selectedAccount', index)
}

const handleManageAccounts = () => {
  menuOpen.value = false
  emit('go-to-account')
}

const handleOutsideClick = (event) => {
  if (!menuOpen.value) return
  if (rootRef.value && !rootRef.value.contains(event.target)) {
    menuOpen.value = false
  }
}

const handleKeydown = (event) => {
  if (event.key === 'Escape' && menuOpen.value) {
    menuOpen.value = false
  }
}

onMounted(() => {
  document.addEventListener('click', handleOutsideClick)
  window.addEventListener('keydown', handleKeydown)
})

onBeforeUnmount(() => {
  document.removeEventListener('click', handleOutsideClick)
  window.removeEventListener('keydown', handleKeydown)
})
</script>

<style scoped>
.scope-wrap {
  position: relative;
  display: inline-flex;
  align-items: center;
  flex-shrink: 0;
}

.scope-btn {
  position: relative;
  height: 32px;
  max-width: 172px;
  padding: 0 10px;
  border: none;
  border-radius: var(--r-pill);
  background: var(--fill-3);
  color: var(--label-1);
  font-size: 12.5px;
  font-weight: 600;
  display: inline-flex;
  align-items: center;
  gap: 5px;
  cursor: pointer;
  transition: transform var(--dur-fast) var(--ease-ios), background var(--dur-fast) ease;
}

/* Expand invisible touch target to >= 44pt per Apple HIG */
.scope-btn::before {
  content: '';
  position: absolute;
  inset: -6px -4px;
}

.scope-btn:active {
  transform: scale(0.96);
  background: var(--fill-2);
}

.scope-btn--empty {
  color: var(--accent-ink);
  background: var(--accent-tint);
}

.scope-dot {
  width: 7px;
  height: 7px;
  border-radius: 99px;
  flex-shrink: 0;
}

.scope-dot--ok {
  background: var(--success);
}

.scope-dot--warn {
  background: var(--warning);
}

.scope-flag {
  font-size: 13px;
  line-height: 1;
}

.scope-region {
  flex-shrink: 0;
}

.scope-email {
  color: var(--label-2);
  font-weight: 500;
  font-size: 11.5px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.scope-chev {
  width: 13px;
  height: 13px;
  color: var(--label-2);
  flex-shrink: 0;
  transition: transform var(--dur-fast) var(--ease-out);
}

.scope-chev.is-open {
  transform: rotate(180deg);
}

.scope-menu {
  position: absolute;
  top: calc(100% + 8px);
  right: 0;
  width: 264px;
  max-height: min(64vh, 380px);
  overflow-y: auto;
  z-index: 95;
  border-radius: 14px;
  background: var(--material-menu);
  -webkit-backdrop-filter: var(--blur-menu);
  backdrop-filter: var(--blur-menu);
  box-shadow: var(--shadow-pop);
  border: 0.5px solid var(--separator-hairline);
}

.scope-menu__group-head {
  padding: 7px 14px 5px;
  font-size: 11px;
  font-weight: 600;
  color: var(--label-2);
  background: var(--fill-4);
  letter-spacing: 0.02em;
}

.scope-menu__item {
  width: 100%;
  min-height: 44px;
  border: none;
  border-bottom: 0.5px solid var(--separator-hairline);
  background: transparent;
  padding: 9px 14px;
  display: flex;
  align-items: center;
  gap: 10px;
  text-align: left;
  cursor: pointer;
  color: var(--label-1);
}

.scope-menu__item:hover {
  background: var(--fill-4);
}

.scope-menu__info {
  flex: 1;
  min-width: 0;
}

.scope-menu__email {
  font-size: 12.5px;
  font-weight: 500;
  color: var(--label-1);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.scope-menu__item.is-active .scope-menu__email {
  font-weight: 600;
}

.scope-menu__meta {
  font-size: 11px;
  color: var(--label-2);
  margin-top: 1px;
}

.scope-menu__check {
  width: 16px;
  height: 16px;
  color: var(--accent-ink);
  flex-shrink: 0;
}

.scope-menu__manage {
  width: 100%;
  height: 44px;
  border: none;
  background: transparent;
  color: var(--accent-ink);
  font-size: 14px;
  font-weight: 600;
  text-align: center;
  cursor: pointer;
}

.scope-menu__manage:hover {
  background: var(--fill-4);
}

.scope-pop-enter-active,
.scope-pop-leave-active {
  transition: opacity 0.16s ease, transform 0.18s var(--ease-ios);
  transform-origin: top right;
}

.scope-pop-enter-from,
.scope-pop-leave-to {
  opacity: 0;
  transform: scale(0.94) translateY(-4px);
}
</style>
