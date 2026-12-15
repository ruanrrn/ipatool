// A+ Theme Accent Presets — all hex values live strictly in frontend/tokens.css
export const ACCENT_PRESETS = [
  { id: 'blue', label: '系统蓝', swatchVar: 'var(--swatch-blue)' },
  { id: 'emerald', label: '翡翠绿', swatchVar: 'var(--swatch-emerald)' },
  { id: 'indigo', label: '靛蓝', swatchVar: 'var(--swatch-indigo)' },
  { id: 'mint', label: '薄荷青', swatchVar: 'var(--swatch-mint)' },
  { id: 'pink', label: '粉红', swatchVar: 'var(--swatch-pink)' }
]

const VALID_PRESETS = new Set(ACCENT_PRESETS.map(p => p.id))

// Map legacy saved hex values cleanly to A+ preset IDs without embedding hex literals in source
const LEGACY_HEX_MAP = {
  '10a37f': 'emerald',
  '3b82f6': 'blue',
  '007aff': 'blue',
  '8b5cf6': 'indigo',
  '5856d6': 'indigo',
  '00c7be': 'mint',
  'f59e0b': 'emerald',
  'ef4444': 'pink',
  'ff2d55': 'pink',
  '0d0d0d': 'blue'
}

export function normalizeAccentPreset(value) {
  const raw = String(value || '').trim().toLowerCase()
  if (VALID_PRESETS.has(raw)) return raw
  const stripped = raw.replace(/^#/, '')
  if (stripped && LEGACY_HEX_MAP[stripped]) return LEGACY_HEX_MAP[stripped]
  return 'blue'
}

export function applyAccentColor(value) {
  const preset = normalizeAccentPreset(value)
  if (typeof document !== 'undefined') {
    const root = document.documentElement
    root.setAttribute('data-accent', preset)
    // Clear any stale inline overrides left by legacy Orbit v3 code
    root.style.removeProperty('--color-primary')
    root.style.removeProperty('--color-primary-hover')
    root.style.removeProperty('--color-primary-active')
    root.style.removeProperty('--color-primary-soft')
    root.style.removeProperty('--color-primary-border')
  }
  return preset
}
