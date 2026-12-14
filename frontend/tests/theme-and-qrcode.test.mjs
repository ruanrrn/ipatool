import test from 'node:test'
import assert from 'node:assert/strict'
import { ref } from 'vue'

import { ACCENT_PRESETS, normalizeAccentPreset } from '../utils/theme.js'
import { buildQrSvgPath, generateQrMatrix } from '../utils/qrcode.js'
import { useDownloadArchiveFavorites } from '../composables/useDownloadArchiveFavorites.js'

const FORMAT_BITS_L = [0x77c4, 0x72f3, 0x7daa, 0x789d, 0x662f, 0x6318, 0x6c41, 0x6976]
const MASK_FNS = [
  (r, c) => (r + c) % 2 === 0,
  (r) => r % 2 === 0,
  (_, c) => c % 3 === 0,
  (r, c) => (r + c) % 3 === 0,
  (r, c) => (Math.floor(r / 2) + Math.floor(c / 3)) % 2 === 0,
  (r, c) => ((r * c) % 2) + ((r * c) % 3) === 0,
  (r, c) => (((r * c) % 2) + ((r * c) % 3)) % 2 === 0,
  (r, c) => (((r + c) % 2) + ((r * c) % 3)) % 2 === 0
]
const ECC_L = [
  -1, 7, 10, 15, 20, 26, 18, 20, 24, 30, 18,
  20, 24, 26, 30, 22, 24, 28, 30, 28, 28,
  28, 28, 30, 30, 26, 28, 30, 30, 30, 30,
  30, 30, 30, 30, 30, 30, 30, 30, 30, 30
]
const BLK_L = [
  -1, 1, 1, 1, 1, 1, 2, 2, 2, 2, 4,
  4, 4, 4, 4, 6, 6, 6, 6, 7, 8,
  8, 9, 9, 10, 12, 12, 12, 13, 14, 15,
  16, 17, 18, 19, 19, 20, 21, 22, 24, 25
]

// Independent GF(256) syndrome verifier + Byte-mode payload decoder for QR ECC-L matrices
function decodeQrBytePayload(matrix) {
  const { size, grid } = matrix
  const version = (size - 17) / 4
  assert.equal(Number.isInteger(version) && version >= 1 && version <= 40, true)

  // Read top-left format bits and identify mask
  let fmt = 0
  for (let i = 0; i < 6; i += 1) fmt = (fmt << 1) | grid[8][i]
  fmt = (fmt << 1) | grid[8][7]
  fmt = (fmt << 1) | grid[8][8]
  fmt = (fmt << 1) | grid[7][8]
  for (let i = 5; i >= 0; i -= 1) fmt = (fmt << 1) | grid[i][8]
  const maskId = FORMAT_BITS_L.indexOf(fmt)
  assert.ok(maskId >= 0 && maskId <= 7, `invalid format bits 0x${fmt.toString(16)}`)

  // Reconstruct function-module mask
  const isFunc = Array.from({ length: size }, () => new Uint8Array(size))
  const mark = (r, c) => { if (r >= 0 && r < size && c >= 0 && c < size) isFunc[r][c] = 1 }
  for (const [r0, c0] of [[0, 0], [0, size - 7], [size - 7, 0]]) {
    for (let dr = -1; dr <= 7; dr += 1) {
      for (let dc = -1; dc <= 7; dc += 1) mark(r0 + dr, c0 + dc)
    }
  }
  for (let i = 8; i < size - 8; i += 1) { mark(6, i); mark(i, 6) }
  if (version >= 2) {
    const numAlign = Math.floor(version / 7) + 2
    const step = version === 32 ? 26 : Math.ceil((size - 13) / (numAlign * 2 - 2)) * 2
    const coords = [6]
    for (let pos = size - 7; coords.length < numAlign; pos -= step) coords.splice(1, 0, pos)
    for (const ar of coords) {
      for (const ac of coords) {
        if ((ar === 6 && ac === 6) || (ar === 6 && ac === size - 7) || (ar === size - 7 && ac === 6)) continue
        for (let dr = -2; dr <= 2; dr += 1) {
          for (let dc = -2; dc <= 2; dc += 1) mark(ar + dr, ac + dc)
        }
      }
    }
  }
  for (let i = 0; i < 9; i += 1) { mark(8, i); mark(i, 8) }
  for (let i = 0; i < 8; i += 1) { mark(8, size - 1 - i); mark(size - 1 - i, 8) }
  mark(size - 8, 8)
  if (version >= 7) {
    for (let i = 0; i < 18; i += 1) {
      const r = Math.floor(i / 3)
      const c = size - 11 + (i % 3)
      mark(r, c)
      mark(c, r)
    }
  }

  // Extract unmasked interleaved codeword stream
  const rawBits = []
  const maskFn = MASK_FNS[maskId]
  for (let col = size - 1; col >= 1; col -= 2) {
    if (col === 6) col -= 1
    const upward = ((size - 1 - col) >> 1) % 2 === 0
    for (let i = 0; i < size; i += 1) {
      const row = upward ? size - 1 - i : i
      for (let dc = 0; dc < 2; dc += 1) {
        const c = col - dc
        if (isFunc[row][c]) continue
        rawBits.push(maskFn(row, c) ? (grid[row][c] ^ 1) : grid[row][c])
      }
    }
  }

  const totalCw = Math.floor(rawBits.length / 8)
  const cw = new Uint8Array(totalCw)
  for (let i = 0; i < totalCw; i += 1) {
    let v = 0
    for (let b = 0; b < 8; b += 1) v = (v << 1) | rawBits[i * 8 + b]
    cw[i] = v
  }

  const ec = ECC_L[version]
  const numBlocks = BLK_L[version]
  const totalData = totalCw - ec * numBlocks
  const b2 = totalCw % numBlocks
  const b1 = numBlocks - b2
  const d1 = Math.floor(totalData / numBlocks)
  const d2 = b2 > 0 ? d1 + 1 : 0

  const dataBlocks = Array.from({ length: numBlocks }, (_, i) => new Uint8Array(i < b1 ? d1 : d2))
  let ptr = 0
  const maxD = Math.max(d1, d2)
  for (let i = 0; i < maxD; i += 1) {
    for (const blk of dataBlocks) {
      if (i < blk.length) blk[i] = cw[ptr++]
    }
  }
  const ecBlocks = Array.from({ length: numBlocks }, () => new Uint8Array(ec))
  for (let i = 0; i < ec; i += 1) {
    for (const blk of ecBlocks) blk[i] = cw[ptr++]
  }

  // Verify Reed-Solomon syndromes == 0 for every block (proves valid EC codewords)
  const gfExp = new Uint8Array(512)
  const gfLog = new Uint8Array(256)
  let x = 1
  for (let i = 0; i < 255; i += 1) {
    gfExp[i] = x
    gfLog[x] = i
    x <<= 1
    if (x & 0x100) x ^= 0x11d
  }
  for (let i = 255; i < 512; i += 1) gfExp[i] = gfExp[i - 255]
  const gfMul = (a, b) => (a === 0 || b === 0 ? 0 : gfExp[gfLog[a] + gfLog[b]])

  for (let bi = 0; bi < numBlocks; bi += 1) {
    const combined = new Uint8Array(dataBlocks[bi].length + ec)
    combined.set(dataBlocks[bi])
    combined.set(ecBlocks[bi], dataBlocks[bi].length)
    for (let root = 0; root < ec; root += 1) {
      let acc = 0
      const alpha = gfExp[root]
      for (const byte of combined) acc = gfMul(acc, alpha) ^ byte
      assert.equal(acc, 0, `RS syndrome failed on v${version} block ${bi} root ${root}`)
    }
  }

  // Reconstruct linear data stream and parse Byte mode payload
  const stream = []
  for (const blk of dataBlocks) {
    for (const byte of blk) {
      for (let b = 7; b >= 0; b -= 1) stream.push((byte >>> b) & 1)
    }
  }
  let sIdx = 0
  const readBits = (n) => {
    let v = 0
    for (let i = 0; i < n; i += 1) v = (v << 1) | stream[sIdx++]
    return v
  }
  assert.equal(readBits(4), 0b0100, 'expected Byte mode indicator')
  const len = readBits(version < 10 ? 8 : 16)
  const out = new Uint8Array(len)
  for (let i = 0; i < len; i += 1) out[i] = readBits(8)
  return new TextDecoder().decode(out)
}

test('normalizeAccentPreset preserves valid A+ presets and migrates legacy hex values', () => {
  assert.equal(normalizeAccentPreset('blue'), 'blue')
  assert.equal(normalizeAccentPreset('emerald'), 'emerald')
  assert.equal(normalizeAccentPreset('indigo'), 'indigo')
  assert.equal(normalizeAccentPreset('mint'), 'mint')
  assert.equal(normalizeAccentPreset('pink'), 'pink')

  assert.equal(normalizeAccentPreset('#10a37f'), 'emerald') // color-literal-ok: legacy hex migration test
  assert.equal(normalizeAccentPreset('#3b82f6'), 'blue') // color-literal-ok: legacy hex migration test
  assert.equal(normalizeAccentPreset('#8b5cf6'), 'indigo') // color-literal-ok: legacy hex migration test
  assert.equal(normalizeAccentPreset('#ef4444'), 'pink') // color-literal-ok: legacy hex migration test
  assert.equal(normalizeAccentPreset(''), 'blue')
  assert.equal(normalizeAccentPreset('unknown'), 'blue')
  assert.equal(ACCENT_PRESETS.length, 5)
})

test('generateQrMatrix encodes & preserves full long signed OTA URLs (v1..v40) without truncation', () => {
  const shortUrl = 'https://ipa.example.com/api/public/install?manifest=https%3A%2F%2Fipa.example.com%2Fmanifest.plist'
  const signed430 = 'https://ipa.example.com/api/public/install?manifest=' + encodeURIComponent(
    'https://ipa.example.com/api/public/manifest?token=' + 'aB3dE6fG9hJ2kL5mN8pQ1rS4tU7vW0xY'.repeat(8) +
    '&app_name=%E5%BE%AE%E4%BF%A1%E8%AF%BB%E4%B9%A6&bundle_id=com.tencent.weread&version=8.3.2'
  )
  assert.ok(signed430.length > 390, `expected >390 char OTA URL, got ${signed430.length}`)

  const long1400 = 'https://ipa.example.com/api/public/install?manifest=' + 'x'.repeat(1350)
  const max2953 = 'https://ipa.example.com/' + 'z'.repeat(2953 - 24)

  for (const payload of [shortUrl, signed430, long1400, max2953]) {
    const matrix = generateQrMatrix(payload)
    assert.equal(matrix.grid[0][0], 1)
    assert.equal(matrix.grid[3][3], 1)
    assert.equal(matrix.grid[1][1], 0)
    assert.equal(matrix.grid[matrix.size - 8][8], 1)
    assert.equal(decodeQrBytePayload(matrix), payload)
  }

  assert.throws(() => generateQrMatrix('a'.repeat(2954)), RangeError)
})

test('buildQrSvgPath outputs non-empty crisp SVG path commands', () => {
  const { size, path } = buildQrSvgPath('https://ipa.ruanrn.top/api/public/install?token=abc')
  assert.ok(size >= 21)
  assert.ok(path.startsWith('M0,0h1v1h-1z'))
  assert.ok(path.length > 200)
})

test('unfavoriteVersion undo restores against original app snapshot even after switching apps or closing sheet', async () => {
  const originalFetch = globalThis.fetch
  const calls = []
  globalThis.fetch = async (url, options = {}) => {
    calls.push({ url: String(url), method: options.method || 'GET', body: options.body ? JSON.parse(options.body) : null })
    return new Response(JSON.stringify({ ok: true, data: {} }), {
      status: 200,
      headers: { 'Content-Type': 'application/json' }
    })
  }

  const capturedToasts = []
  const Toast = {
    show: (opts) => capturedToasts.push(opts),
    success: () => {},
    error: (msg) => { throw new Error(`unexpected toast error: ${msg}`) },
    warning: () => {}
  }

  try {
    const appA = {
      trackId: '952059546',
      trackName: '微信读书',
      artworkUrl100: 'https://img.example/weread.png',
      bundleId: 'com.tencent.weread',
      artistName: 'Tencent',
      version: '9.2.1'
    }
    const appB = {
      trackId: '1596063349',
      trackName: 'Stash',
      artworkUrl100: 'https://img.example/stash.png',
      bundleId: 'ws.stash.app.ios',
      artistName: 'Stash Studio',
      version: '2.7.1'
    }
    const verA = { external_identifier: '861042188', bundle_version: '8.3.2' }

    const selectedApp = ref(appA)
    const selectedVersion = ref('861042188')
    const fav = useDownloadArchiveFavorites({
      accounts: ref([]),
      selectedAccount: ref(0),
      selectedApp,
      versions: ref([verA]),
      selectedVersion,
      appVerId: ref('861042188'),
      Toast
    })

    // Seed App A favorite with note
    assert.equal(await fav.upsertFavoriteVersion(verA, '排版最清爽'), true)
    assert.equal(fav.getArchivedVersionSet('952059546').has('861042188'), true)

    // Case 1: Unfavorite App A, switch to App B, click Undo -> must restore to App A, NOT App B
    assert.equal(await fav.unfavoriteVersion(verA), true)
    assert.equal(fav.getArchivedVersionSet('952059546').has('861042188'), false)

    selectedApp.value = appB
    selectedVersion.value = '999999999'

    const undo1 = capturedToasts.at(-1)?.action?.onClick
    assert.equal(typeof undo1, 'function')
    undo1()
    await new Promise(resolve => setTimeout(resolve, 20))

    const restoreCall1 = calls.at(-1)
    assert.equal(restoreCall1.method, 'POST')
    assert.equal(restoreCall1.body.app_id, '952059546')
    assert.equal(restoreCall1.body.app_name, '微信读书')
    assert.equal(restoreCall1.body.bundle_id, 'com.tencent.weread')
    assert.equal(restoreCall1.body.versions[0].version_id, '861042188')
    assert.equal(restoreCall1.body.versions[0].description, '排版最清爽')
    assert.equal(fav.getArchivedVersionSet('952059546').has('861042188'), true)
    assert.equal(fav.getArchivedVersionSet('1596063349').has('861042188'), false)

    // Case 2: Unfavorite App A, close detail sheet (selectedApp = null), click Undo -> must still restore to App A
    selectedApp.value = appA
    assert.equal(await fav.unfavoriteVersion(verA), true)
    selectedApp.value = null

    const undo2 = capturedToasts.at(-1)?.action?.onClick
    assert.equal(typeof undo2, 'function')
    undo2()
    await new Promise(resolve => setTimeout(resolve, 20))

    const restoreCall2 = calls.at(-1)
    assert.equal(restoreCall2.method, 'POST')
    assert.equal(restoreCall2.body.app_id, '952059546')
    assert.equal(restoreCall2.body.versions[0].description, '排版最清爽')
    assert.equal(fav.getArchivedVersionSet('952059546').has('861042188'), true)
  } finally {
    globalThis.fetch = originalFetch
  }
})
