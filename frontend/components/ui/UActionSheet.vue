<template>
  <Teleport to="body">
    <Transition name="as-fade">
      <div
        v-if="modelValue"
        class="u-as-overlay"
        role="dialog"
        aria-modal="true"
        @click.self="close"
      >
        <Transition name="as-slide">
          <div
            v-if="modelValue"
            class="u-as-wrap"
          >
            <div class="u-as-group">
              <div
                v-if="title || subtitle"
                class="u-as-header"
              >
                <div
                  v-if="title"
                  class="u-as-title"
                >
                  {{ title }}
                </div>
                <div
                  v-if="subtitle"
                  class="u-as-subtitle"
                >
                  {{ subtitle }}
                </div>
              </div>
              <button
                v-for="act in actions"
                :key="act.id || act.label"
                type="button"
                class="u-as-btn"
                :class="{
                  'is-destructive': act.destructive,
                  'is-disabled': act.disabled
                }"
                :disabled="act.disabled"
                @click="handleAction(act)"
              >
                {{ act.label }}
              </button>
            </div>

            <div class="u-as-group">
              <button
                type="button"
                class="u-as-btn u-as-btn--cancel"
                @click="close"
              >
                {{ cancelText }}
              </button>
            </div>
          </div>
        </Transition>
      </div>
    </Transition>
  </Teleport>
</template>

<script setup>
import { onBeforeUnmount, watch } from 'vue'

const props = defineProps({
  modelValue: { type: Boolean, default: false },
  title: { type: String, default: '' },
  subtitle: { type: String, default: '' },
  actions: { type: Array, default: () => [] },
  cancelText: { type: String, default: '取消' }
})

const emit = defineEmits(['update:modelValue', 'select'])

const close = () => emit('update:modelValue', false)

const handleAction = (act) => {
  if (act.disabled) return
  close()
  emit('select', act)
}

const onKeydown = (e) => {
  if (e.key === 'Escape' && props.modelValue) {
    close()
  }
}

watch(() => props.modelValue, (open) => {
  if (typeof window === 'undefined') return
  if (open) window.addEventListener('keydown', onKeydown)
  else window.removeEventListener('keydown', onKeydown)
}, { immediate: true })

onBeforeUnmount(() => {
  if (typeof window !== 'undefined') {
    window.removeEventListener('keydown', onKeydown)
  }
})
</script>

<style scoped>
.u-as-overlay {
  position: fixed;
  inset: 0;
  z-index: 1200;
  background: var(--overlay-sheet);
  display: flex;
  align-items: flex-end;
  justify-content: center;
  padding: 0 10px calc(10px + env(safe-area-inset-bottom, 0px));
}

.u-as-wrap {
  width: min(100%, 420px);
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.u-as-group {
  background: var(--material-sheet);
  -webkit-backdrop-filter: var(--blur-menu);
  backdrop-filter: var(--blur-menu);
  border-radius: 14px;
  overflow: hidden;
  box-shadow: var(--shadow-pop);
}

.u-as-header {
  padding: 13px 16px;
  text-align: center;
  border-bottom: 0.5px solid var(--separator-hairline);
}

.u-as-title {
  font-size: 13px;
  font-weight: 600;
  color: var(--label-2);
}

.u-as-subtitle {
  font-size: 12px;
  color: var(--label-3);
  margin-top: 2px;
}

.u-as-btn {
  width: 100%;
  min-height: 52px;
  border: none;
  border-bottom: 0.5px solid var(--separator-hairline);
  background: transparent;
  color: var(--accent-ink);
  font-size: 17px;
  font-weight: 400;
  cursor: pointer;
  padding: 12px 16px;
  transition: background var(--dur-fast) ease;
}

.u-as-btn:last-child {
  border-bottom: none;
}

.u-as-btn:active:not(:disabled) {
  background: var(--fill-4);
}

.u-as-btn.is-destructive {
  color: var(--danger-ink);
}

.u-as-btn.is-disabled {
  opacity: 0.4;
  cursor: not-allowed;
}

.u-as-btn--cancel {
  font-weight: 600;
}

.as-fade-enter-active,
.as-fade-leave-active {
  transition: opacity 0.2s ease;
}

.as-fade-enter-from,
.as-fade-leave-to {
  opacity: 0;
}

.as-slide-enter-active,
.as-slide-leave-active {
  transition: transform 0.28s var(--ease-ios);
}

.as-slide-enter-from,
.as-slide-leave-to {
  transform: translateY(100%);
}
</style>
