<template>
  <MobileDialog
    :model-value="visible"
    title="贡献社区下架归档"
    @update:model-value="emit('update:visible', $event)"
  >
    <div class="pub-body">
      <p class="pub-desc">
        即将提交 <strong class="pub-strong">{{ appName }}</strong>
        <span
          v-if="versionCount > 0"
          class="tnum"
        >（{{ versionCount }} 个版本）</span>
        的公开元数据至 <span class="pub-repo font-mono">{{ repoSlug }}</span>（不含任何账号凭证）。免配置 PAT，跳转 GitHub 提交 Issue 后机器人将自动校验并创建 PR。
      </p>

      <pre
        v-if="previewJson"
        class="pub-diff font-mono"
      >{{ previewJson }}</pre>

      <div
        v-if="hasDownloadableIcon"
        class="pub-icon-row"
      >
        <img
          v-if="iconDataUrl"
          :src="iconDataUrl"
          :alt="appName"
          class="pub-icon-thumb"
        >
        <div class="pub-icon-copy">
          <div class="pub-icon-title">
            附带本地图标（可选）
          </div>
          <div class="pub-icon-sub">
            下载 PNG 后直接拖入 GitHub Issue 正文，机器人会自动归档图标
          </div>
        </div>
        <button
          type="button"
          class="pub-icon-btn"
          @click="emit('download-icon')"
        >
          下载 PNG
        </button>
      </div>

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
        <div>{{ result.msg }}</div>
        <a
          v-if="result.url"
          :href="result.url"
          target="_blank"
          rel="noopener noreferrer"
          class="pub-result-link"
        >
          打开 GitHub 链接 ↗
        </a>
      </div>
    </div>

    <template #footer>
      <div class="pub-footer">
        <div class="pub-footer__secondary">
          <MobileButton
            size="small"
            @click="emit('copy-payload')"
          >
            复制内容
          </MobileButton>
          <MobileButton
            v-if="githubTokenConfigured"
            size="small"
            :loading="loading"
            @click="emit('publish')"
          >
            PAT 直提 PR
          </MobileButton>
        </div>
        <MobileButton
          type="primary"
          size="small"
          @click="emit('open-issue')"
        >
          前往 GitHub 提交 ↗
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
  repoSlug: { type: String, default: 'ruanrrn/ipa-archive' },
  versionCount: { type: Number, default: 0 },
  notes: { type: String, default: '' },
  previewJson: { type: String, default: '' },
  iconDataUrl: { type: String, default: '' },
  hasDownloadableIcon: { type: Boolean, default: false },
  githubTokenConfigured: { type: Boolean, default: false },
  warnings: { type: Array, default: () => [] },
  loading: { type: Boolean, default: false },
  result: { type: Object, default: null }
})

const emit = defineEmits([
  'update:visible',
  'update:notes',
  'open-issue',
  'copy-payload',
  'download-icon',
  'publish'
])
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
  margin: 0;
}

.pub-strong {
  color: var(--label-1);
}

.pub-repo {
  color: var(--label-1);
  font-size: 12px;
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

.pub-icon-row {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 9px 11px;
  border-radius: var(--r-md);
  background: var(--bg-surface-2);
}

.pub-icon-thumb {
  width: 34px;
  height: 34px;
  border-radius: var(--r-sm);
  object-fit: cover;
  flex-shrink: 0;
}

.pub-icon-copy {
  flex: 1;
  min-width: 0;
}

.pub-icon-title {
  font-size: 12.5px;
  font-weight: 600;
  color: var(--label-1);
}

.pub-icon-sub {
  font-size: 11.5px;
  color: var(--label-3);
  line-height: 1.35;
  margin-top: 2px;
}

.pub-icon-btn {
  flex-shrink: 0;
  height: 30px;
  padding: 0 10px;
  border: none;
  border-radius: var(--r-pill);
  background: var(--fill-3);
  color: var(--accent-ink);
  font-size: 12px;
  font-weight: 600;
  cursor: pointer;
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
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.pub-result.is-ok {
  background: var(--success-tint);
  color: var(--success-ink);
}

.pub-result.is-err {
  background: var(--danger-tint);
  color: var(--danger-ink);
}

.pub-result-link {
  color: var(--accent-ink);
  font-weight: 600;
  text-decoration: underline;
  align-self: flex-start;
}

.pub-footer {
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 8px;
}

.pub-footer__secondary {
  display: flex;
  align-items: center;
  gap: 6px;
}
</style>
