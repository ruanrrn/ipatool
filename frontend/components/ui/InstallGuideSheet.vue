<template>
  <Teleport to="body">
    <Transition name="ota-fade">
      <div
        v-if="modelValue"
        class="ota-overlay"
        role="dialog"
        aria-modal="true"
        @click.self="close"
      >
        <div class="ota-sheet">
          <div
            class="ota-grabber"
            @click="close"
          />

          <div class="ota-header">
            <div>
              <h3 class="ota-title">
                {{ isDesktopMode ? '手机扫码 OTA 安装' : 'Safari OTA 安装引导' }}
              </h3>
              <p class="ota-sub">
                {{ appName || '应用' }}<span v-if="version"> · v{{ version }}</span>
              </p>
            </div>
            <button
              type="button"
              class="ota-close"
              aria-label="关闭"
              @click="close"
            >
              <SvgIcon
                class="h-4 w-4"
                :icon="closeIcon"
              />
            </button>
          </div>

          <!-- Pre-check: Non-HTTPS Warning -->
          <div
            v-if="!isHttps && !isLocalhost"
            class="ota-alert ota-alert--danger"
          >
            <strong>当前非 HTTPS 环境</strong>
            <p>iOS 系统要求 OTA 安装必须通过受信任的 HTTPS 域名访问。请切换 HTTPS 地址，或先直接下载 IPA 文件。</p>
          </div>

          <!-- Pre-check: In-App Browser Warning -->
          <div
            v-else-if="isInAppBrowser"
            class="ota-alert ota-alert--warn"
          >
            <strong>请在 Safari 中打开</strong>
            <p>微信 / Telegram 等内置浏览器会拦截安装协议。请复制链接后粘贴到系统 Safari 打开。</p>
          </div>

          <!-- Desktop QR Code Flow -->
          <div
            v-if="isDesktopMode"
            class="ota-qr-section"
          >
            <div
              v-if="qrData.path"
              class="ota-qr-frame"
            >
              <svg
                class="ota-qr-svg"
                :viewBox="`0 0 ${qrData.size} ${qrData.size}`"
                shape-rendering="crispEdges"
                aria-label="OTA 安装二维码"
              >
                <path
                  :d="qrData.path"
                  fill="currentColor"
                />
              </svg>
            </div>
            <div
              v-else
              class="ota-alert ota-alert--warn"
            >
              <strong>安装链接过长，无法生成二维码</strong>
              <p>请点击下方「复制安装链接」发送到手机 Safari 打开，或直接下载 IPA 文件。</p>
            </div>
            <p class="ota-qr-hint">
              {{ qrData.path ? '用 iPhone 相机扫码，在 Safari 中点击确认即可安装到设备' : '将安装链接发送至 iPhone Safari 打开即可完成 OTA 安装' }}
            </p>
            <div class="ota-actions">
              <button
                type="button"
                class="ota-btn ota-btn--secondary"
                @click="copyLink"
              >
                复制安装链接
              </button>
              <button
                v-if="downloadUrl"
                type="button"
                class="ota-btn ota-btn--primary"
                @click="emit('download-ipa')"
              >
                直接下载 IPA
              </button>
            </div>
          </div>

          <!-- iOS Safari 3-Step Closure Guide -->
          <div
            v-else
            class="ota-steps-wrap"
          >
            <div class="ota-status-pill">
              <span class="ota-pulse-dot" />
              <span>已向系统发起安装请求，等待在弹窗确认</span>
            </div>

            <div class="ota-steps">
              <div class="ota-step">
                <span class="ota-step-num">1</span>
                <div>
                  <div class="ota-step-title">
                    在系统弹窗中点「安装」
                  </div>
                  <div class="ota-step-desc">
                    Safari 唤起安装协议后请点击确认
                  </div>
                </div>
              </div>
              <div class="ota-step">
                <span class="ota-step-num">2</span>
                <div>
                  <div class="ota-step-title">
                    返回主屏幕查看图标进度
                  </div>
                  <div class="ota-step-desc">
                    iOS 不会在网页内显示安装进度，请回桌面查看
                  </div>
                </div>
              </div>
              <div class="ota-step">
                <span class="ota-step-num">3</span>
                <div>
                  <div class="ota-step-title">
                    首次打开若提示登录 Apple ID
                  </div>
                  <div class="ota-step-desc">
                    输入下载此 IPA 所用的对应区服账号即可验证通过
                  </div>
                </div>
              </div>
            </div>

            <div
              v-if="showTroubleshoot"
              class="ota-troubleshoot"
            >
              <strong>排障清单：</strong>
              <ul>
                <li>确认使用 iOS 系统原生 Safari（非微信 / Telegram / Chrome）</li>
                <li>确认当前域名为受信任 HTTPS 证书（自签证书需先信任根证书）</li>
                <li>若此前点击了取消，可点击下方「重新唤起安装」再试一次</li>
              </ul>
            </div>

            <div class="ota-actions">
              <button
                type="button"
                class="ota-btn ota-btn--secondary"
                @click="showTroubleshoot = !showTroubleshoot"
              >
                {{ showTroubleshoot ? '收起排障' : '没看到弹窗？' }}
              </button>
              <button
                type="button"
                class="ota-btn ota-btn--primary"
                @click="triggerInstall"
              >
                重新唤起安装
              </button>
            </div>

            <div
              v-if="downloadUrl"
              class="ota-secondary-row"
            >
              <button
                type="button"
                class="ota-link-btn"
                @click="copyLink"
              >
                复制链接
              </button>
              <span class="ota-sep">·</span>
              <button
                type="button"
                class="ota-link-btn"
                @click="emit('download-ipa')"
              >
                改为直接下载 IPA
              </button>
            </div>
          </div>
        </div>
      </div>
    </Transition>
  </Teleport>
</template>

<script setup>
import { computed, ref, watch } from 'vue'
import SvgIcon from '../SvgIcon.vue'
import closeIcon from '../../assets/icons/close.svg?raw'
import { buildQrSvgPath } from '../../utils/qrcode.js'
import { Toast } from '../MobileToast.vue'

const props = defineProps({
  modelValue: { type: Boolean, default: false },
  appName: { type: String, default: '' },
  version: { type: String, default: '' },
  installUrl: { type: String, default: '' },
  downloadUrl: { type: String, default: '' },
  autoTrigger: { type: Boolean, default: true }
})

const emit = defineEmits(['update:modelValue', 'download-ipa', 'trigger-install'])

const showTroubleshoot = ref(false)

const ua = typeof navigator !== 'undefined' ? navigator.userAgent : ''
const isIOS = computed(() => /iPad|iPhone|iPod/i.test(ua) || (typeof navigator !== 'undefined' && navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1))
const isInAppBrowser = computed(() => /MicroMessenger|QQ\/|Weibo|Telegram|CriOS|FxiOS/i.test(ua))
const isHttps = computed(() => typeof window !== 'undefined' && window.location.protocol === 'https:')
const isLocalhost = computed(() => typeof window !== 'undefined' && ['localhost', '127.0.0.1'].includes(window.location.hostname))
const isDesktopMode = computed(() => !isIOS.value)

const shareableInstallUrl = computed(() => {
  if (!props.installUrl) return typeof window !== 'undefined' ? window.location.href : ''
  if (props.installUrl.startsWith('http://') || props.installUrl.startsWith('https://')) {
    return props.installUrl
  }
  if (props.installUrl.startsWith('itms-services://')) {
    const match = props.installUrl.match(/url=(.+)$/)
    if (match && typeof window !== 'undefined') {
      const manifest = decodeURIComponent(match[1])
      return `${window.location.origin}/api/public/install?manifest=${encodeURIComponent(manifest)}`
    }
  }
  return typeof window !== 'undefined'
    ? new URL(props.installUrl, window.location.origin).toString()
    : props.installUrl
})

const qrData = computed(() => {
  if (!props.modelValue || !isDesktopMode.value || !shareableInstallUrl.value) {
    return { size: 21, path: '' }
  }
  try {
    return buildQrSvgPath(shareableInstallUrl.value)
  } catch {
    return { size: 21, path: '' }
  }
})

const close = () => {
  showTroubleshoot.value = false
  emit('update:modelValue', false)
}

const rewriteToCurrentOrigin = (rawUrl) => {
  if (typeof window === 'undefined') return rawUrl
  try {
    const url = new URL(rawUrl, window.location.origin)
    url.protocol = window.location.protocol
    url.host = window.location.host
    return url.toString()
  } catch {
    return rawUrl
  }
}

const itmsInstallUrl = computed(() => {
  if (!props.installUrl) return ''
  try {
    if (props.installUrl.startsWith('itms-services://')) {
      const match = props.installUrl.match(/itms-services:\/\/\?action=download-manifest&url=(.+)/)
      if (!match) return props.installUrl
      const rewritten = rewriteToCurrentOrigin(decodeURIComponent(match[1]))
      return `itms-services://?action=download-manifest&url=${encodeURIComponent(rewritten)}`
    }
    if (typeof window !== 'undefined') {
      const url = new URL(props.installUrl, window.location.origin)
      if (url.pathname === '/api/public/install' || url.pathname === '/api/install') {
        const manifest = url.searchParams.get('manifest')
        if (manifest) {
          const rewritten = rewriteToCurrentOrigin(manifest)
          return `itms-services://?action=download-manifest&url=${encodeURIComponent(rewritten)}`
        }
      }
    }
  } catch {}
  return props.installUrl
})

const triggerInstall = () => {
  emit('trigger-install', itmsInstallUrl.value || props.installUrl)
}

const copyLink = async () => {
  const target = shareableInstallUrl.value || props.installUrl
  if (!target) return
  try {
    await navigator.clipboard.writeText(target)
    Toast.success('已复制安装链接')
  } catch {
    Toast.info('请手动复制浏览器地址栏链接')
  }
}

watch(() => props.modelValue, (open) => {
  if (!open) return
  showTroubleshoot.value = false
  // Auto-trigger itms-services:// only on real HTTPS iOS Safari (never navigates SPA away on HTTP localhost)
  if (props.autoTrigger && isIOS.value && !isInAppBrowser.value && isHttps.value && itmsInstallUrl.value) {
    triggerInstall()
  }
})
</script>

<style scoped>
.ota-overlay {
  position: fixed;
  inset: 0;
  z-index: 1200;
  background: var(--overlay-sheet);
  display: flex;
  align-items: flex-end;
  justify-content: center;
}

@media (min-width: 768px) {
  .ota-overlay {
    align-items: center;
    padding: 20px;
  }
}

.ota-sheet {
  width: min(100%, 440px);
  max-height: 86dvh;
  overflow-y: auto;
  background: var(--bg-elevated);
  border-radius: 20px 20px 0 0;
  padding: 10px 20px calc(20px + env(safe-area-inset-bottom, 0px));
  box-shadow: var(--shadow-sheet);
}

@media (min-width: 768px) {
  .ota-sheet {
    border-radius: 20px;
    padding: 18px 22px 22px;
    box-shadow: var(--shadow-pop);
  }
}

.ota-grabber {
  width: 36px;
  height: 4px;
  border-radius: 99px;
  background: var(--label-3);
  margin: 0 auto 12px;
  cursor: pointer;
}

@media (min-width: 768px) {
  .ota-grabber {
    display: none;
  }
}

.ota-header {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 12px;
  margin-bottom: 14px;
}

.ota-title {
  font-size: 17px;
  font-weight: 700;
  color: var(--label-1);
}

.ota-sub {
  font-size: 13px;
  color: var(--label-2);
  margin-top: 2px;
}

.ota-close {
  width: 30px;
  height: 30px;
  border: none;
  border-radius: var(--r-pill);
  background: var(--fill-3);
  color: var(--label-2);
  display: grid;
  place-items: center;
  cursor: pointer;
  flex-shrink: 0;
}

.ota-alert {
  border-radius: var(--r-md);
  padding: 10px 12px;
  font-size: 12.5px;
  line-height: 1.5;
  margin-bottom: 14px;
}

.ota-alert p {
  margin-top: 3px;
}

.ota-alert--danger {
  background: var(--danger-tint);
  color: var(--danger-ink);
}

.ota-alert--warn {
  background: var(--warning-tint);
  color: var(--warning-ink);
}

.ota-qr-section {
  display: flex;
  flex-direction: column;
  align-items: center;
  text-align: center;
}

.ota-qr-frame {
  width: 216px;
  height: 216px;
  padding: 14px;
  border-radius: 16px;
  background: var(--color-white);
  color: var(--palette-accent-black);
  box-shadow: var(--shadow-annotation);
  margin: 6px 0 12px;
}

.ota-qr-svg {
  width: 100%;
  height: 100%;
  display: block;
}

.ota-qr-hint {
  font-size: 13px;
  color: var(--label-2);
  margin-bottom: 16px;
}

.ota-status-pill {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 9px 12px;
  border-radius: var(--r-md);
  background: var(--accent-tint);
  color: var(--accent-ink);
  font-size: 12.5px;
  font-weight: 500;
  margin-bottom: 12px;
}

.ota-pulse-dot {
  width: 8px;
  height: 8px;
  border-radius: 99px;
  background: var(--accent);
  flex-shrink: 0;
}

.ota-steps {
  background: var(--bg-surface-2);
  border-radius: var(--r-md);
  overflow: hidden;
  margin-bottom: 14px;
}

.ota-step {
  display: flex;
  align-items: flex-start;
  gap: 10px;
  padding: 11px 12px;
  border-bottom: 0.5px solid var(--separator-hairline);
}

.ota-step:last-child {
  border-bottom: none;
}

.ota-step-num {
  width: 22px;
  height: 22px;
  border-radius: var(--r-pill);
  background: var(--accent);
  color: var(--on-accent);
  font-size: 12px;
  font-weight: 700;
  display: grid;
  place-items: center;
  flex-shrink: 0;
  margin-top: 1px;
}

.ota-step-title {
  font-size: 13.5px;
  font-weight: 600;
  color: var(--label-1);
}

.ota-step-desc {
  font-size: 12px;
  color: var(--label-2);
  margin-top: 2px;
}

.ota-troubleshoot {
  background: var(--warning-tint);
  color: var(--warning-ink);
  border-radius: var(--r-md);
  padding: 10px 12px;
  font-size: 12px;
  line-height: 1.55;
  margin-bottom: 14px;
}

.ota-troubleshoot ul {
  margin: 4px 0 0 16px;
  padding: 0;
}

.ota-actions {
  width: 100%;
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 8px;
}

.ota-btn {
  height: 44px;
  border-radius: var(--r-sm);
  border: none;
  font-size: 14px;
  font-weight: 600;
  cursor: pointer;
  padding: 0 12px;
  transition: transform var(--dur-fast) var(--ease-ios);
}

.ota-btn:active {
  transform: scale(0.97);
}

.ota-btn--secondary {
  background: var(--fill-3);
  color: var(--accent-ink);
}

.ota-btn--primary {
  background: var(--accent);
  color: var(--on-accent);
}

.ota-secondary-row {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 8px;
  margin-top: 12px;
}

.ota-link-btn {
  border: none;
  background: transparent;
  color: var(--accent-ink);
  font-size: 12.5px;
  font-weight: 500;
  cursor: pointer;
  padding: 4px 2px;
}

.ota-sep {
  color: var(--label-3);
}

.ota-fade-enter-active,
.ota-fade-leave-active {
  transition: opacity 0.2s ease;
}

.ota-fade-enter-from,
.ota-fade-leave-to {
  opacity: 0;
}
</style>
