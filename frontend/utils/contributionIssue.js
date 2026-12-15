export const DEFAULT_COMMUNITY_REPO = 'ruanrrn/ipa-archive'
export const DEFAULT_MAX_ISSUE_URL_LEN = 6200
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
  const lines = ['```json', jsonText, '```']
  if (hasDownloadableIcon && !payload?.icon_url) {
    lines.push('', '<!-- 可在 ipatool 点击「下载 PNG」后直接拖入此处附带应用图标 -->')
  }
  return lines.join('\n')
}

const buildIssueUrl = (repoSlug, title, bodyText) => {
  const pairs = [
    ['labels', 'contribution'],
    ['title', title]
  ]
  if (bodyText) {
    pairs.push(['body', bodyText])
  }
  const query = pairs
    .map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(v)}`)
    .join('&')
  return `https://github.com/${repoSlug}/issues/new?${query}`
}

const isEssentialVersion = (ver) =>
  Boolean(ver && (ver.source === 'local' || ver.size_bytes || ver.description))

const buildSlimBodyForUrl = (payload, slug, title, hasDownloadableIcon, maxUrlLength) => {
  const allVersions = Array.isArray(payload.versions) ? payload.versions : []
  const essential = allVersions.filter(isEssentialVersion)
  const supplemental = allVersions.filter((v) => !isEssentialVersion(v))
  const ordered = [...essential, ...supplemental]
  if (ordered.length === 0) return null

  const makeCandidate = (count) => {
    const slim = {
      ...payload,
      versions: ordered.slice(0, count),
      auto_enrich_versions: true
    }
    const text = formatContributionIssueBody(slim, {
      compact: true,
      hasDownloadableIcon
    })
    const url = buildIssueUrl(slug, title, text)
    return { slim, text, url }
  }

  const minCount = Math.max(1, essential.length)
  if (makeCandidate(minCount).url.length > maxUrlLength) {
    return null
  }

  let lo = minCount
  let hi = ordered.length
  let best = null
  while (lo <= hi) {
    const mid = Math.floor((lo + hi) / 2)
    const cand = makeCandidate(mid)
    if (cand.url.length <= maxUrlLength) {
      best = cand
      lo = mid + 1
    } else {
      hi = mid - 1
    }
  }
  return best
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

  // Tier 1: Pretty JSON fenced block directly pre-filled into standard GitHub Issue body
  const prettyUrl = buildIssueUrl(slug, title, fullBody)
  if (prettyUrl.length <= maxUrlLength) {
    return {
      repoSlug: slug,
      title,
      payload,
      fullBody,
      urlBody: fullBody,
      url: prettyUrl,
      slimmed: false,
      truncated: false,
      compactUsed: false
    }
  }

  // Tier 2: Compact JSON (100% of versions, zero loss)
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
      slimmed: false,
      truncated: false,
      compactUsed: true
    }
  }

  // Tier 3: Keep all local/annotated versions + latest versions fitting URL cap,
  // and signal ipa-archive GitHub Actions bot to auto-enrich remaining public versions!
  const slimmed = buildSlimBodyForUrl(payload, slug, title, hasDownloadableIcon, maxUrlLength)
  if (slimmed) {
    return {
      repoSlug: slug,
      title,
      payload: slimmed.slim,
      fullBody,
      urlBody: slimmed.text,
      url: slimmed.url,
      slimmed: true,
      truncated: false,
      compactUsed: true
    }
  }

  const fallbackUrl = buildIssueUrl(slug, title, '')
  return {
    repoSlug: slug,
    title,
    payload,
    fullBody,
    urlBody: '',
    url: fallbackUrl,
    slimmed: false,
    truncated: true,
    compactUsed: false
  }
}
