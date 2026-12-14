import test from 'node:test'
import assert from 'node:assert/strict'

import { ACCENT_PRESETS, normalizeAccentPreset } from '../utils/theme.js'
import { buildQrSvgPath, generateQrMatrix } from '../utils/qrcode.js'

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

test('generateQrMatrix produces valid square matrix with finder patterns for OTA install URLs', () => {
  const url = 'https://ipa.example.com/api/public/install?manifest=https%3A%2F%2Fipa.example.com%2Fmanifest.plist'
  const { size, grid } = generateQrMatrix(url)
  assert.ok(size >= 21 && (size - 17) % 4 === 0, `unexpected QR size ${size}`)
  assert.equal(grid.length, size)
  assert.equal(grid[0].length, size)

  // Top-left finder pattern outer border & center must be dark (1)
  assert.equal(grid[0][0], 1)
  assert.equal(grid[3][3], 1)
  assert.equal(grid[1][1], 0)
  // Dark module at (size - 8, 8)
  assert.equal(grid[size - 8][8], 1)
})

test('buildQrSvgPath outputs non-empty crisp SVG path commands', () => {
  const { size, path } = buildQrSvgPath('https://ipa.ruanrn.top/api/public/install?token=abc')
  assert.ok(size >= 21)
  assert.ok(path.startsWith('M0,0h1v1h-1z'))
  assert.ok(path.length > 200)
})
