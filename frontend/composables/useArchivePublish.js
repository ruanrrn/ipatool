import { reactive, ref, watch } from 'vue'

import { API_BASE } from '../config.js'
import { apiFetch } from '../utils/api.js'
import {
  DEFAULT_COMMUNITY_REPO,
  buildContributionIssueSubmission,
  parseNotesText,
  sanitizeArtistName
} from '../utils/contributionIssue.js'
import { Toast } from '../components/MobileToast.vue'

const copyTextToClipboard = async (text) => {
  if (!text) return false
  if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
    try {
      await navigator.clipboard.writeText(text)
      return true
    } catch {}
  }
  if (typeof document === 'undefined') return false
  const ta = document.createElement('textarea')
  ta.value = text
  ta.setAttribute('readonly', '')
  ta.style.position = 'fixed'
  ta.style.opacity = '0'
  ta.style.pointerEvents = 'none'
  document.body.appendChild(ta)
  ta.select()
  let ok
  try {
    ok = document.execCommand('copy')
  } catch {
    ok = false
  }
  document.body.removeChild(ta)
  return ok
}

export const useArchivePublish = ({ githubTokenConfigured, remoteDelistedIds }) => {
  const contributingAppId = ref('')
  const publishDialog = reactive({
    visible: false,
    appId: '',
    appName: '',
    repoSlug: DEFAULT_COMMUNITY_REPO,
    issueTitle: '',
    rawApp: null,
    notes: '',
    previewJson: '',
    versionCount: 0,
    iconUrl: '',
    iconDataUrl: '',
    hasDownloadableIcon: false,
    tokenConfigured: false,
    warnings: [],
    loading: false,
    result: null,
  })

  const buildPreviewJson = () => {
    const app = publishDialog.rawApp
    if (!app) return ''
    const notes = parseNotesText(publishDialog.notes)
    const versions = Array.isArray(app.versions) ? app.versions : []
    const artistName = sanitizeArtistName(app.artist_name)
    const preview = {
      id: publishDialog.appId || app.id || '',
      name: app.name || '',
      ...(app.bundle_id ? { bundle_id: app.bundle_id } : {}),
      ...(artistName ? { artist_name: artistName } : {}),
      countries: Array.isArray(app.countries) && app.countries.length ? app.countries : ['CN'],
      ...(notes.length ? { notes } : {}),
      versions: versions.slice(0, 5).map((v) => ({
        version: v.version,
        version_id: v.version_id
      })),
      ...(versions.length > 5 ? { more_versions: `... 其余 ${versions.length - 5} 个版本将一并提交` } : {})
    }
    return JSON.stringify(preview, null, 2)
  }

  watch(
    () => publishDialog.notes,
    () => {
      if (publishDialog.rawApp) {
        publishDialog.previewJson = buildPreviewJson()
      }
    }
  )

  const openPublishDialog = (prepared) => {
    const app = prepared.app || {}
    const publicIconUrl = typeof prepared.icon_url === 'string' && prepared.icon_url.startsWith('https://')
      ? prepared.icon_url
      : ''
    const dataUrl = typeof prepared.icon_data_url === 'string' ? prepared.icon_data_url : ''
    const versions = Array.isArray(app.versions) ? app.versions : []

    publishDialog.visible = true
    publishDialog.appId = prepared.app_id || app.id || ''
    publishDialog.appName = app.name || ''
    publishDialog.repoSlug = prepared.repo_slug || DEFAULT_COMMUNITY_REPO
    publishDialog.issueTitle = prepared.issue_title || `[Contribution] ${app.name || publishDialog.appId} (${publishDialog.appId})`
    publishDialog.rawApp = app
    publishDialog.versionCount = versions.length
    publishDialog.warnings = Array.isArray(prepared.warnings) ? prepared.warnings : []
    publishDialog.notes = Array.isArray(app.notes) ? app.notes.join('\n') : ''
    publishDialog.iconUrl = publicIconUrl
    publishDialog.iconDataUrl = dataUrl
    publishDialog.hasDownloadableIcon = Boolean(dataUrl.startsWith('data:image/') && !publicIconUrl)
    publishDialog.tokenConfigured = Boolean(
      prepared.github_token_configured || githubTokenConfigured?.value
    )
    publishDialog.previewJson = buildPreviewJson()
    publishDialog.result = null
  }

  const prepareCandidateContribution = async (app) => {
    if (remoteDelistedIds?.value?.has(String(app.id))) {
      Toast.warning('该应用已存在于社区归档，无需重复贡献')
      return
    }
    contributingAppId.value = app.archive_key || app.id
    try {
      const { response, data: res } = await apiFetch(`${API_BASE}/community/prepare-contribution`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          app_id: app.id,
          notes: [],
        }),
      })
      if (!response.ok || !res.ok) throw new Error(res.error || '生成贡献预览失败')
      const prepared = res.data
      openPublishDialog({
        ...prepared,
        icon_url: prepared.icon_url || (typeof app.icon_url === 'string' && app.icon_url.startsWith('https://') ? app.icon_url : ''),
        icon_data_url: prepared.icon_data_url || (typeof app.icon_url === 'string' && app.icon_url.startsWith('data:image/') ? app.icon_url : ''),
      })
    } catch (error) {
      Toast.error(error.message || '生成贡献预览失败')
    } finally {
      contributingAppId.value = ''
    }
  }

  const getIssueSubmission = () =>
    buildContributionIssueSubmission({
      repoSlug: publishDialog.repoSlug,
      issueTitle: publishDialog.issueTitle,
      app: publishDialog.rawApp || { id: publishDialog.appId, name: publishDialog.appName },
      notesText: publishDialog.notes,
      iconUrl: publishDialog.iconUrl,
      hasDownloadableIcon: publishDialog.hasDownloadableIcon
    })

  const openGithubIssue = async () => {
    const submission = getIssueSubmission()
    let copied = false
    if (submission.truncated) {
      copied = await copyTextToClipboard(submission.fullBody)
    }

    let opened = null
    if (typeof window !== 'undefined') {
      opened = window.open(submission.url, '_blank', 'noopener,noreferrer')
    }

    if (submission.truncated) {
      publishDialog.result = {
        ok: true,
        url: submission.url,
        msg: copied
          ? '内容超长，完整 JSON 已复制到剪贴板。请在打开的 GitHub 表单「应用元数据 JSON」框粘贴后点击 Create，机器人将自动校验并创建 PR。'
          : '内容超长，请先点击「复制内容」再粘贴到 GitHub 表单提交。'
      }
      Toast[copied ? 'info' : 'warning'](
        copied ? '完整内容已复制，请在 GitHub 表单粘贴后提交' : '请先点击「复制内容」再前往 GitHub 粘贴'
      )
      return submission
    }

    if (!opened) {
      publishDialog.result = {
        ok: true,
        url: submission.url,
        msg: '浏览器拦截了新标签页弹窗，请点击下方链接前往 GitHub（已自动预填标题与内容），核对后点击 Create 即可。'
      }
      Toast.info('请点击弹窗中的链接前往 GitHub 提交')
      return submission
    }

    publishDialog.result = {
      ok: true,
      url: submission.url,
      msg: submission.slimmed
        ? '已打开 GitHub 贡献表单并自动预填元数据（其余历史版本将由机器人自动补全）。直接点击 Create 即可自动创建 PR。'
        : '已打开 GitHub 贡献表单并自动预填标题与完整元数据。核对后直接点击 Create，机器人将自动校验并创建 PR。'
    }
    Toast.success('已打开 GitHub 表单并预填内容')
    return submission
  }

  const copyIssuePayload = async () => {
    const submission = getIssueSubmission()
    const copied = await copyTextToClipboard(submission.fullBody)
    if (copied) {
      Toast.success('已复制贡献 JSON 内容')
    } else {
      Toast.error('复制失败，请手动选中预览内容复制')
    }
    return copied
  }

  const downloadIconPng = () => {
    if (!publishDialog.iconDataUrl || typeof document === 'undefined') return
    const link = document.createElement('a')
    link.href = publishDialog.iconDataUrl
    link.download = `${publishDialog.appId || 'app-icon'}.png`
    document.body.appendChild(link)
    link.click()
    document.body.removeChild(link)
    Toast.info('图标已下载，可直接拖入 GitHub Issue 正文框')
  }

  const doPublish = async () => {
    publishDialog.loading = true
    publishDialog.result = null
    try {
      let iconBase64 = null
      if (publishDialog.iconDataUrl) {
        const match = publishDialog.iconDataUrl.match(/^data:[^;]+;base64,(.+)$/)
        if (match) iconBase64 = match[1]
      }
      const notes = parseNotesText(publishDialog.notes)
      const { response, data: res } = await apiFetch(`${API_BASE}/community/publish`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          app_id: publishDialog.appId,
          notes,
          icon_data_base64: iconBase64,
        }),
      })
      if (!response.ok || !res.ok) throw new Error(res.error || '发布失败')
      const data = res.data
      const msg = data.pr_url
        ? `✅ PR 已创建: ${data.pr_url}\n提交文件: ${data.files_committed?.join(', ') || ''}`
        : '✅ 已提交到分支，请手动创建 PR'
      publishDialog.result = { ok: true, msg, url: data.pr_url || '' }
      Toast.success('发布成功')
    } catch (error) {
      publishDialog.result = { ok: false, msg: error.message || '发布失败' }
      Toast.error(error.message || '发布失败')
    } finally {
      publishDialog.loading = false
    }
  }

  return {
    contributingAppId,
    publishDialog,
    prepareCandidateContribution,
    openGithubIssue,
    copyIssuePayload,
    downloadIconPng,
    doPublish
  }
}
