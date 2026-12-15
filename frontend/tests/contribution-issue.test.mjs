import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  DEFAULT_COMMUNITY_REPO,
  buildContributionIssueSubmission,
  buildContributionPayload
} from '../utils/contributionIssue.js'

test('buildContributionPayload strips secrets, merges notes, and keeps only https icon_url', () => {
  const payload = buildContributionPayload({
    app: {
      id: '1210562295',
      name: 'Thor',
      bundle_id: 'com.pixelcyber.thor',
      artist_name: 'PixelCyber',
      countries: ['cn', 'US', 'CN'],
      token: 'secret-token-must-not-leak',
      apple_id: 'user@example.com',
      password: 'secret-password',
      icon_url: 'data:image/png;base64,AAA',
      versions: [
        {
          version_id: '833679039',
          version: '1.3.7',
          size_bytes: 28000000,
          source: 'local',
          cookie: 'must-strip'
        },
        {
          version_id: '833679039',
          version: '1.3.7',
          source: 'local'
        }
      ]
    },
    notesText: '无开屏广告\n\n支持 iOS 15\n无开屏广告',
    iconUrl: 'https://is1-ssl.mzstatic.com/image/thumb/thor.png'
  })

  assert.equal(payload.id, '1210562295')
  assert.equal(payload.name, 'Thor')
  assert.equal(payload.bundle_id, 'com.pixelcyber.thor')
  assert.equal(payload.artist_name, 'PixelCyber')
  assert.deepEqual(payload.countries, ['CN', 'US'])
  assert.deepEqual(payload.notes, ['无开屏广告', '支持 iOS 15'])
  assert.equal(payload.icon_url, 'https://is1-ssl.mzstatic.com/image/thumb/thor.png')
  assert.equal(payload.versions.length, 1)
  assert.deepEqual(payload.versions[0], {
    version_id: '833679039',
    version: '1.3.7',
    size_bytes: 28000000,
    source: 'local'
  })
  assert.equal('token' in payload, false)
  assert.equal('apple_id' in payload, false)
  assert.equal('password' in payload, false)
  assert.equal('cookie' in payload.versions[0], false)
})

test('buildContributionIssueSubmission produces pre-filled GitHub Issue URL with fenced JSON', () => {
  const result = buildContributionIssueSubmission({
    repoSlug: DEFAULT_COMMUNITY_REPO,
    issueTitle: '[Contribution] 爱阅书香 (1453686961)',
    app: {
      id: '1453686961',
      name: '爱阅书香',
      bundle_id: 'com.iyueshuxiang.app',
      countries: ['CN'],
      versions: [{ version_id: '842312345', version: '2.1.0', source: 'local' }]
    },
    notesText: '经典阅读器',
    hasDownloadableIcon: true
  })

  assert.equal(result.truncated, false)
  assert.equal(result.compactUsed, false)
  const parsedUrl = new URL(result.url)
  assert.equal(parsedUrl.origin, 'https://github.com')
  assert.equal(parsedUrl.pathname, '/ruanrrn/ipa-archive/issues/new')
  assert.equal(parsedUrl.searchParams.get('labels'), 'contribution')
  assert.equal(parsedUrl.searchParams.get('title'), '[Contribution] 爱阅书香 (1453686961)')

  const body = parsedUrl.searchParams.get('body') || ''
  assert.match(body, /```json\n\{[\s\S]*\}\n```/)
  assert.match(body, /下载图标 PNG/)
  const jsonMatch = body.match(/```json\n([\s\S]*?)\n```/)
  const embedded = JSON.parse(jsonMatch[1])
  assert.equal(embedded.id, '1453686961')
  assert.equal(embedded.name, '爱阅书香')
  assert.deepEqual(embedded.notes, ['经典阅读器'])
  assert.equal(embedded.versions.length, 1)
})

test('buildContributionIssueSubmission switches to compact JSON then clipboard fallback for huge version lists', () => {
  const versions = Array.from({ length: 120 }, (_, i) => ({
    version_id: String(800000000 + i),
    version: `1.${i}.0`,
    released_at: '2024-01-01T00:00:00Z',
    size_bytes: 1024 * 1024 + i,
    source: 'local'
  }))

  // Compute exact cap strictly between compact and pretty URL lengths
  const mediumVersions = versions.slice(0, 12)
  const prettyProbe = buildContributionIssueSubmission({
    app: { id: '1210562295', name: 'Thor', versions: mediumVersions },
    maxUrlLength: 50000
  })
  const compactCap = prettyProbe.url.length - 100
  const compactResult = buildContributionIssueSubmission({
    app: { id: '1210562295', name: 'Thor', versions: mediumVersions },
    maxUrlLength: compactCap
  })
  assert.equal(compactResult.compactUsed, true)
  assert.equal(compactResult.truncated, false)
  assert.ok(compactResult.url.length <= compactCap)

  // Huge payload falls back cleanly while preserving ALL 120 versions in fullBody
  const hugeResult = buildContributionIssueSubmission({
    app: { id: '1210562295', name: 'Thor', versions },
    maxUrlLength: 4000
  })
  assert.equal(hugeResult.truncated, true)
  assert.ok(hugeResult.url.length <= 4000)
  const match = hugeResult.fullBody.match(/```json\n([\s\S]*?)\n```/)
  assert.ok(match)
  const embedded = JSON.parse(match[1])
  assert.equal(embedded.versions.length, 120)
})
