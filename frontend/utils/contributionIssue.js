export const DEFAULT_COMMUNITY_REPO = 'ruanrrn/ipa-archive'
export const DEFAULT_MAX_ISSUE_URL_LEN = 7000
const MAX_VERSIONS_PER_SUBMISSION = 200

const ALLOWED_SOURCES = new Set(['local', 'external', 'community', 'timbrd', 'bilin'])
const PLACEHOLDER_ARTIST_NAMES = new Set(['local-download-records', 'user', 'unknown', '未知开发者'])

const cleanString = (value) => {
  if (typeof value !== 'string') return ''
  return value.trim()
}

export const sanitizeArtistName = (value) => {
  const cleaned = cleanString(value)
  if (!cleaned || PLACEHOLDER_ARTIST_NAMES.has(cleaned.toLowerCase())) return ''
  return cleaned
}

export const parseNotesText = (notesText, fallbackNotes = []) => {
  if (typeof notesText === 'string') {
    const out = []
    for (const line of notesText.split('\n')) {
      const trimmed = line.trim()
      if (trimmed && !out.includes(trimmed)) out.push(trimmed)
      if (out.length >= 10) break
    }
    return out
  }
  if (Array.isArray(fallbackNotes)) {
    const out = []
    for (const item of fallbackNotes) {
      const trimmed = cleanString(item)
      if (trimmed && !out.includes(trimmed)) out.push(trimmed)
      if (out.length >= 10) break
    }
    return out
  }
  return []
}

const normalizeVersionEntry = (item) => {
  if (!item || typeof item !== 'object') return null
  const version = cleanString(String(item.version ?? ''))
  if (!version) return null

  const versionIdRaw = cleanString(String(item.version_id ?? ''))
  const versionId = /^\d{1,20}$/.test(versionIdRaw) ? versionIdRaw : ''

  const entry = {
    version_id: versionId,
    version
  }

  const releasedAt = cleanString(item.released_at)
  if (releasedAt) entry.released_at = releasedAt

  const sizeBytes = item.size_bytes
  if (typeof sizeBytes === 'number' && Number.isInteger(sizeBytes) && sizeBytes > 0) {
    entry.size_bytes = sizeBytes
  }

  const description = cleanString(item.description)
  if (description) entry.description = description

  const rawSource = cleanString(item.source)
  entry.source = ALLOWED_SOURCES.has(rawSource) ? rawSource : 'community'

  return entry
}

export const buildContributionPayload = ({ app, notesText, iconUrl } = {}) => {
  const id = cleanString(String(app?.id ?? app?.app_id ?? ''))
  const name = cleanString(app?.name)
  const bundleId = cleanString(app?.bundle_id)
  const artistName = sanitizeArtistName(app?.artist_name)

  const countries = []
  if (Array.isArray(app?.countries)) {
    for (const raw of app.countries) {
      const code = cleanString(String(raw ?? '')).toUpperCase()
      if (/^[A-Z]{2,3}$/.test(code) && !countries.includes(code)) {
        countries.push(code)
      }
      if (countries.length >= 10) break
    }
  }
  if (countries.length === 0) countries.push('CN')

  const notes = parseNotesText(notesText, app?.notes)

  const candidateIconUrl = cleanString(iconUrl) || cleanString(app?.icon_url)
  const publicIconUrl = candidateIconUrl.startsWith('https://') ? candidateIconUrl : ''

  const versions = []
  const seenKeys = new Set()
  if (Array.isArray(app?.versions)) {
    for (const rawVer of app.versions) {
      const normalized = normalizeVersionEntry(rawVer)
      if (!normalized) continue
      const key = `${normalized.version}::${normalized.version_id}`
      if (seenKeys.has(key)) continue
      seenKeys.add(key)
      versions.push(normalized)
      if (versions.length >= MAX_VERSIONS_PER_SUBMISSION) break
    }
  }

  const payload = {
    id,
    name,
    countries,
    notes,
    versions
  }

  if (bundleId) payload.bundle_id = bundleId
  if (artistName) payload.artist_name = artistName
  if (publicIconUrl) payload.icon_url = publicIconUrl

  return payload
}

export const formatContributionIssueBody = (
  payload,
  { compact = false, hasDownloadableIcon = false } = {}
) => {
  const jsonText = compact ? JSON.stringify(payload) : JSON.stringify(payload, null, 2)
  const sections = [
    '### 应用元数据',
    '',
    '```json',
    jsonText,
    '```'
  ]

  if (hasDownloadableIcon && !payload?.icon_url) {
    sections.push(
      '',
      '### 图标（可选）',
      '<!-- 如需附带应用图标，可在 ipatool 弹窗点击「下载图标 PNG」后直接拖入此处，机器人会自动归档 -->'
    )
  }

  sections.push(
    '',
    '<!-- 由 ipatool 自动生成，不含任何 Apple ID / Token 凭证。点击 Submit new issue 后，GitHub Actions 将自动校验并创建 PR。 -->'
  )

  return sections.join('\n')
}

const buildIssueUrl = (repoSlug, title, body) => {
  const params = new URLSearchParams()
  params.set('labels', 'contribution')
  params.set('title', title)
  if (body) params.set('body', body)
  return `https://github.com/${repoSlug}/issues/new?${params.toString()}`
}

export const buildContributionIssueSubmission = ({
  repoSlug = DEFAULT_COMMUNITY_REPO,
  issueTitle = '',
  app = {},
  notesText,
  iconUrl = '',
  hasDownloadableIcon = false,
  maxUrlLength = DEFAULT_MAX_ISSUE_URL_LEN
} = {}) => {
  const slug = cleanString(repoSlug) || DEFAULT_COMMUNITY_REPO
  const payload = buildContributionPayload({ app, notesText, iconUrl })
  const title = cleanString(issueTitle) || `[Contribution] ${payload.name || payload.id} (${payload.id})`

  const fullBody = formatContributionIssueBody(payload, {
    compact: false,
    hasDownloadableIcon
  })
  const prettyUrl = buildIssueUrl(slug, title, fullBody)
  if (prettyUrl.length <= maxUrlLength) {
    return {
      repoSlug: slug,
      title,
      payload,
      fullBody,
      urlBody: fullBody,
      url: prettyUrl,
      truncated: false,
      compactUsed: false
    }
  }

  const compactBody = formatContributionIssueBody(payload, {
    compact: true,
    hasDownloadableIcon
  })
  const compactUrl = buildIssueUrl(slug, title, compactBody)
  if (compactUrl.length <= maxUrlLength) {
    return {
      repoSlug: slug,
      title,
      payload,
      fullBody,
      urlBody: compactBody,
      url: compactUrl,
      truncated: false,
      compactUsed: true
    }
  }

  const fallbackBody =
    '<!-- 应用版本较多，完整贡献内容已自动复制到剪贴板，请直接粘贴到此正文框后点击 Submit new issue -->\n'
  const fallbackUrl = buildIssueUrl(slug, title, fallbackBody)

  return {
    repoSlug: slug,
    title,
    payload,
    fullBody,
    urlBody: fallbackBody,
    url: fallbackUrl,
    truncated: true,
    compactUsed: false
  }
}
