import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  DEFAULT_COMMUNITY_REPO,
  buildContributionIssueSubmission,
  buildContributionPayload
} from '../utils/contributionIssue.js'

test('buildContributionPayload strips secrets, placeholder artist_name, merges notes, and keeps only https icon_url', () => {
  const payload = buildContributionPayload({
    app: {
      id: '1210562295',
      name: 'Thor',
      bundle_id: 'com.pixelcyber.thor',
      artist_name: 'local-download-records',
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
  assert.equal('artist_name' in payload, false)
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

test('buildContributionIssueSubmission produces direct GitHub Issue URL with pre-filled title + fenced JSON body', () => {
  const result = buildContributionIssueSubmission({
    repoSlug: DEFAULT_COMMUNITY_REPO,
    issueTitle: '[Contribution] 爱阅书香 (1137819437)',
    app: {
      id: '1137819437',
      name: '爱阅书香',
      bundle_id: 'one.icc.iFreeTime',
      countries: ['CN'],
      versions: [{ version_id: '842312345', version: '6.8.5', source: 'local' }]
    },
    notesText: '经典阅读器',
    hasDownloadableIcon: true
  })

  assert.equal(result.truncated, false)
  assert.equal(result.slimmed, false)
  assert.equal(result.compactUsed, false)
  const parsedUrl = new URL(result.url)
  assert.equal(parsedUrl.origin, 'https://github.com')
  assert.equal(parsedUrl.pathname, '/ruanrrn/ipa-archive/issues/new')
  assert.equal(parsedUrl.searchParams.get('template'), null)
  assert.equal(parsedUrl.searchParams.get('labels'), 'contribution')
  assert.equal(parsedUrl.searchParams.get('title'), '[Contribution] 爱阅书香 (1137819437)')

  const body = parsedUrl.searchParams.get('body') || ''
  assert.match(body, /```json\n\{[\s\S]*\}\n```/)
  assert.match(body, /下载 PNG/)
  const match = body.match(/```json\n([\s\S]*?)\n```/)
  const embedded = JSON.parse(match[1])
  assert.equal(embedded.id, '1137819437')
  assert.equal(embedded.name, '爱阅书香')
  assert.deepEqual(embedded.notes, ['经典阅读器'])
  assert.equal(embedded.versions.length, 1)
})

test('buildContributionIssueSubmission uses compact JSON then auto-enrich slimmed body without dropping local versions', () => {
  const localVersion = {
    version_id: '846781054',
    version: '6.8.5',
    size_bytes: 12345678,
    description: '本地实测可用',
    source: 'local'
  }
  const externalVersions = Array.from({ length: 120 }, (_, i) => ({
    version_id: String(800000000 + i),
    version: `1.${i}.0`,
    released_at: '2024-01-01 00:00:00',
    source: 'timbrd'
  }))

  // Tier 2: Compact JSON when pretty slightly exceeds cap
  const mediumVersions = [localVersion, ...externalVersions.slice(0, 12)]
  const prettyProbe = buildContributionIssueSubmission({
    app: { id: '1137819437', name: '爱阅书香', versions: mediumVersions },
    maxUrlLength: 50000
  })
  const compactCap = prettyProbe.url.length - 100
  const compactResult = buildContributionIssueSubmission({
    app: { id: '1137819437', name: '爱阅书香', versions: mediumVersions },
    maxUrlLength: compactCap
  })
  assert.equal(compactResult.compactUsed, true)
  assert.equal(compactResult.slimmed, false)
  assert.equal(compactResult.truncated, false)
  assert.ok(compactResult.url.length <= compactCap)

  // Tier 3: 121-version payload slims cleanly into URL <= 6200, keeps local version + auto_enrich_versions: true!
  const hugeResult = buildContributionIssueSubmission({
    app: { id: '1137819437', name: '爱阅书香', versions: [...externalVersions, localVersion] },
    maxUrlLength: 6200
  })
  assert.equal(hugeResult.slimmed, true)
  assert.equal(hugeResult.truncated, false)
  assert.ok(hugeResult.url.length <= 6200)
  const parsed = new URL(hugeResult.url)
  assert.equal(parsed.searchParams.get('template'), null)
  const body = parsed.searchParams.get('body') || ''
  const match = body.match(/```json\n([\s\S]*?)\n```/)
  assert.ok(match)
  const slimObj = JSON.parse(match[1])
  assert.equal(slimObj.auto_enrich_versions, true)
  assert.equal(slimObj.versions[0].version, '6.8.5')
  assert.equal(slimObj.versions[0].source, 'local')
  assert.equal(slimObj.versions[0].size_bytes, 12345678)
  assert.ok(slimObj.versions.length > 1 && slimObj.versions.length < 121)

  // Full body for manual copy still preserves ALL 121 versions
  const fullMatch = hugeResult.fullBody.match(/```json\n([\s\S]*?)\n```/)
  const fullObj = JSON.parse(fullMatch[1])
  assert.equal(fullObj.versions.length, 121)
})

test('buildContributionIssueSubmission falls back to full clipboard flow when essential versions alone exceed URL cap', () => {
  const manyLocalVersions = Array.from({ length: 50 }, (_, i) => ({
    version_id: String(850000000 + i),
    version: `2.${i}.0`,
    size_bytes: 20_000_000 + i,
    description: `本地验证版本 ${i} 无开屏广告`,
    source: 'local'
  }))

  const result = buildContributionIssueSubmission({
    app: { id: '1137819437', name: '爱阅书香', versions: manyLocalVersions },
    maxUrlLength: 6200
  })

  assert.equal(result.slimmed, false)
  assert.equal(result.truncated, true)
  assert.equal(result.urlBody, '')
  assert.ok(result.url.length <= 6200)
  const fullMatch = result.fullBody.match(/```json\n([\s\S]*?)\n```/)
  assert.ok(fullMatch)
  const fullObj = JSON.parse(fullMatch[1])
  assert.equal(fullObj.versions.length, 50)
})
