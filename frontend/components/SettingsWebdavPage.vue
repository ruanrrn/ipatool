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
        WebDAV 备份
      </div>
      <div class="subpage-nav__spacer" />
    </div>

    <div class="subpage-body">
      <div class="subpage-inner">
        <SettingsWebDAVSection />
      </div>
    </div>
  </div>
</template>

<script setup>
import SvgIcon from './SvgIcon.vue'
import SettingsWebDAVSection from './SettingsWebDAVSection.vue'
import arrowLeftIcon from '../assets/icons/arrow-left.svg?raw'

const emit = defineEmits(['back'])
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
</style>
