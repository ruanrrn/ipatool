/**
 * Shared region utilities for ipaTool
 */

export const REGION_MAP = {
  US: '🇺🇸 US',
  CN: '🇨🇳 CN',
  JP: '🇯🇵 JP',
  GB: '🇬🇧 GB',
  DE: '🇩🇪 DE',
  FR: '🇫🇷 FR',
  CA: '🇨🇦 CA',
  AU: '🇦🇺 AU',
  KR: '🇰🇷 KR',
  IN: '🇮🇳 IN',
  BR: '🇧🇷 BR',
  RU: '🇷🇺 RU',
  SG: '🇸🇬 SG',
  HK: '🇭🇰 HK',
  TW: '🇹🇼 TW',
}

export const REGION_NAMES = {
  CN: '国区',
  US: '美区',
  JP: '日区',
  HK: '港区',
  TW: '台区',
  GB: '英区',
  UK: '英区',
  DE: '德区',
  FR: '法区',
  CA: '加区',
  AU: '澳区',
  KR: '韩区',
  IN: '印区',
  BR: '巴西区',
  RU: '俄区',
  SG: '新加坡',
}

/**
 * Format a region code to a display label with flag emoji.
 * Falls back to the raw region code if unknown.
 */
export function formatRegion(region) {
  return REGION_MAP[region] || region || 'US'
}

/**
 * Format a region code to a clean Chinese store name without flag emoji.
 */
export function formatRegionName(region) {
  const code = String(region || 'US').toUpperCase()
  return REGION_NAMES[code] || code
}
