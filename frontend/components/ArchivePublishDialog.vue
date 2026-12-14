<template>
  <MobileDialog
    :model-value="visible"
    title="预览并贡献社区归档 PR"
    @update:model-value="emit('update:visible', $event)"
  >
    <div class="pub-body">
      <p class="pub-desc">
        对外发布前请确认将提交至社区仓库的 <strong class="pub-strong">{{ appName }}</strong> 元数据（不含任何账号凭证）：
      </p>

      <pre
        v-if="previewJson"
        class="pub-diff font-mono"
      >{{ previewJson }}</pre>

      <div
        v-if="warnings.length"
        class="pub-warnings"
      >
        <div
          v-for="(w, i) in warnings"
          :key="i"
          class="pub-warning-item"
        >
          {{ w }}
        </div>
      </div>

      <div class="pub-field">
        <label class="pub-label">补充说明（可选，每行一条）</label>
        <textarea
          :value="notes"
          rows="3"
          class="pub-textarea"
          placeholder="例如：该版本无开屏广告、适配 iOS 15…"
          @input="emit('update:notes', $event.target.value)"
        />
      </div>

      <div
        v-if="result"
        class="pub-result"
        :class="result.ok ? 'is-ok' : 'is-err'"
      >
        {{ result.msg }}
      </div>
    </div>

    <template #footer>
      <div class="pub-footer">
        <MobileButton
          size="small"
          @click="emit('update:visible', false)"
        >
          取消
        </MobileButton>
        <MobileButton
          type="primary"
          size="small"
          :loading="loading"
          @click="emit('publish')"
        >
          确认发起 PR
        </MobileButton>
      </div>
    </template>
  </MobileDialog>
</template>

<script setup>
import MobileButton from './MobileButton.vue'
import MobileDialog from './MobileDialog.vue'

defineProps({
  visible: { type: Boolean, default: false },
  appName: { type: String, default: '' },
  notes: { type: String, default: '' },
  previewJson: { type: String, default: '' },
  warnings: { type: Array, default: () => [] },
  loading: { type: Boolean, default: false },
  result: { type: Object, default: null }
})

const emit = defineEmits(['update:visible', 'update:notes', 'publish'])
</script>

<style scoped>
.pub-body {
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.pub-desc {
  font-size: 13px;
  color: var(--label-2);
  line-height: 1.5;
}

.pub-strong {
  color: var(--label-1);
}

.pub-diff {
  margin: 0;
  padding: 10px 12px;
  border-radius: var(--r-md);
  background: var(--bg-surface-2);
  color: var(--label-1);
  font-size: 11.5px;
  line-height: 1.5;
  max-height: 160px;
  overflow: auto;
}

.pub-warnings {
  border-radius: var(--r-md);
  background: var(--warning-tint);
  color: var(--warning-ink);
  padding: 9px 12px;
  font-size: 12px;
  display: flex;
  flex-direction: column;
  gap: 4px;
}

.pub-field {
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.pub-label {
  font-size: 12.5px;
  font-weight: 600;
  color: var(--label-2);
}

.pub-textarea {
  width: 100%;
  border-radius: var(--r-sm);
  border: 0.5px solid var(--separator-opaque);
  background: var(--bg-surface-2);
  color: var(--label-1);
  padding: 9px 11px;
  font-size: 14px;
  outline: none;
  resize: vertical;
}

.pub-textarea:focus {
  border-color: var(--accent);
}

.pub-result {
  font-size: 12.5px;
  line-height: 1.5;
  white-space: pre-line;
  padding: 9px 11px;
  border-radius: var(--r-sm);
}

.pub-result.is-ok {
  background: var(--success-tint);
  color: var(--success-ink);
}

.pub-result.is-err {
  background: var(--danger-tint);
  color: var(--danger-ink);
}

.pub-footer {
  display: flex;
  justify-content: flex-end;
  gap: 8px;
}
</style>
