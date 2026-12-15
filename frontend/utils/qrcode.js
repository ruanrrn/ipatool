// Standards-compliant ISO/IEC 18004 QR Code generator (Byte mode, ECC-L, Versions 1..40, up to 2,953 bytes)
// Produces an SVG path string so Desktop OTA Install sheets render crisp scannable QR codes without truncation.

const GF_EXP = new Uint8Array(512)
const GF_LOG = new Uint8Array(256)
{
  let x = 1
  for (let i = 0; i < 255; i += 1) {
    GF_EXP[i] = x
    GF_LOG[x] = i
    x <<= 1
    if (x & 0x100) x ^= 0x11d
  }
  for (let i = 255; i < 512; i += 1) GF_EXP[i] = GF_EXP[i - 255]
}

const gfMul = (a, b) => (a === 0 || b === 0 ? 0 : GF_EXP[GF_LOG[a] + GF_LOG[b]])

function rsGenerator(degree) {
  let poly = [1]
  for (let i = 0; i < degree; i += 1) {
    const next = new Array(poly.length + 1).fill(0)
    for (let j = 0; j < poly.length; j += 1) {
      next[j] ^= poly[j]
      next[j + 1] ^= gfMul(poly[j], GF_EXP[i])
    }
    poly = next
  }
  return poly
}

function rsRemainder(data, ecCount) {
  const gen = rsGenerator(ecCount)
  const buf = new Uint8Array(data.length + ecCount)
  buf.set(data)
  for (let i = 0; i < data.length; i += 1) {
    const factor = buf[i]
    if (factor !== 0) {
      for (let j = 1; j < gen.length; j += 1) {
        buf[i + j] ^= gfMul(gen[j], factor)
      }
    }
  }
  return buf.slice(data.length)
}

// ISO/IEC 18004 Table 9 — ECC Level L (1-indexed for Versions 1..40)
const ECC_CODEWORDS_PER_BLOCK_L = [
  -1,
  7, 10, 15, 20, 26, 18, 20, 24, 30, 18,
  20, 24, 26, 30, 22, 24, 28, 30, 28, 28,
  28, 28, 30, 30, 26, 28, 30, 30, 30, 30,
  30, 30, 30, 30, 30, 30, 30, 30, 30, 30
]

const NUM_ERROR_CORRECTION_BLOCKS_L = [
  -1,
  1, 1, 1, 1, 1, 2, 2, 2, 2, 4,
  4, 4, 4, 4, 6, 6, 6, 6, 7, 8,
  8, 9, 9, 10, 12, 12, 12, 13, 14, 15,
  16, 17, 18, 19, 19, 20, 21, 22, 24, 25
]

// Format bits for ECC-L (01) and Mask 0..7, pre-masked with 101010000010010
const FORMAT_BITS_L = [
  0x77c4, 0x72f3, 0x7daa, 0x789d, 0x662f, 0x6318, 0x6c41, 0x6976
]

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

function numRawDataModules(version) {
  let result = (16 * version + 128) * version + 64
  if (version >= 2) {
    const numAlign = Math.floor(version / 7) + 2
    result -= (25 * numAlign - 10) * numAlign - 55
    if (version >= 7) result -= 36
  }
  return result
}

function getAlignmentCoords(version) {
  if (version === 1) return []
  const numAlign = Math.floor(version / 7) + 2
  const size = version * 4 + 17
  const step = version === 32
    ? 26
    : Math.ceil((size - 13) / (numAlign * 2 - 2)) * 2
  const coords = [6]
  for (let pos = size - 7; coords.length < numAlign; pos -= step) {
    coords.splice(1, 0, pos)
  }
  return coords
}

function getVersionInfoBits(version) {
  let rem = version
  for (let i = 0; i < 12; i += 1) {
    rem = (rem << 1) ^ ((rem >>> 11) * 0x1f25)
  }
  return (version << 12) | rem
}

function getVersionSpec(version) {
  const totalCodewords = Math.floor(numRawDataModules(version) / 8)
  const ecPerBlock = ECC_CODEWORDS_PER_BLOCK_L[version]
  const numBlocks = NUM_ERROR_CORRECTION_BLOCKS_L[version]
  const totalData = totalCodewords - ecPerBlock * numBlocks
  const b2 = totalCodewords % numBlocks
  const b1 = numBlocks - b2
  const d1 = Math.floor(totalData / numBlocks)
  const d2 = b2 > 0 ? d1 + 1 : 0
  return { version, totalCodewords, totalData, ecPerBlock, b1, d1, b2, d2 }
}

function evaluatePenalty(grid, size) {
  let penalty = 0
  let darkCount = 0

  // Rule 1 (adjacent same-color runs >= 5) + Rule 3 (finder-like 1:1:3:1:1 patterns)
  for (let r = 0; r < size; r += 1) {
    let runColor = -1
    let runLen = 0
    for (let c = 0; c < size; c += 1) {
      const cell = grid[r][c]
      if (cell === 1) darkCount += 1
      if (cell === runColor) {
        runLen += 1
      } else {
        if (runLen >= 5) penalty += 3 + (runLen - 5)
        runColor = cell
        runLen = 1
      }
      if (c + 10 < size) {
        const a = grid[r][c] === 1 && grid[r][c + 1] === 0 && grid[r][c + 2] === 1 && grid[r][c + 3] === 1 &&
          grid[r][c + 4] === 1 && grid[r][c + 5] === 0 && grid[r][c + 6] === 1 &&
          grid[r][c + 7] === 0 && grid[r][c + 8] === 0 && grid[r][c + 9] === 0 && grid[r][c + 10] === 0
        const b = grid[r][c] === 0 && grid[r][c + 1] === 0 && grid[r][c + 2] === 0 && grid[r][c + 3] === 0 &&
          grid[r][c + 4] === 1 && grid[r][c + 5] === 0 && grid[r][c + 6] === 1 && grid[r][c + 7] === 1 &&
          grid[r][c + 8] === 1 && grid[r][c + 9] === 0 && grid[r][c + 10] === 1
        if (a || b) penalty += 40
      }
    }
    if (runLen >= 5) penalty += 3 + (runLen - 5)
  }

  for (let c = 0; c < size; c += 1) {
    let runColor = -1
    let runLen = 0
    for (let r = 0; r < size; r += 1) {
      const cell = grid[r][c]
      if (cell === runColor) {
        runLen += 1
      } else {
        if (runLen >= 5) penalty += 3 + (runLen - 5)
        runColor = cell
        runLen = 1
      }
      if (r + 10 < size) {
        const a = grid[r][c] === 1 && grid[r + 1][c] === 0 && grid[r + 2][c] === 1 && grid[r + 3][c] === 1 &&
          grid[r + 4][c] === 1 && grid[r + 5][c] === 0 && grid[r + 6][c] === 1 &&
          grid[r + 7][c] === 0 && grid[r + 8][c] === 0 && grid[r + 9][c] === 0 && grid[r + 10][c] === 0
        const b = grid[r][c] === 0 && grid[r + 1][c] === 0 && grid[r + 2][c] === 0 && grid[r + 3][c] === 0 &&
          grid[r + 4][c] === 1 && grid[r + 5][c] === 0 && grid[r + 6][c] === 1 && grid[r + 7][c] === 1 &&
          grid[r + 8][c] === 1 && grid[r + 9][c] === 0 && grid[r + 10][c] === 1
        if (a || b) penalty += 40
      }
    }
    if (runLen >= 5) penalty += 3 + (runLen - 5)
  }

  // Rule 2 (2x2 monochrome blocks)
  for (let r = 0; r < size - 1; r += 1) {
    for (let c = 0; c < size - 1; c += 1) {
      const v = grid[r][c]
      if (v === grid[r][c + 1] && v === grid[r + 1][c] && v === grid[r + 1][c + 1]) {
        penalty += 3
      }
    }
  }

  // Rule 4 (dark module balance around 50%)
  const total = size * size
  const k = Math.floor(Math.abs(darkCount * 20 - total * 10) / total)
  penalty += k * 10
  return penalty
}

export function generateQrMatrix(text) {
  const bytes = new TextEncoder().encode(String(text || ''))
  let spec = null
  for (let v = 1; v <= 40; v += 1) {
    const candidate = getVersionSpec(v)
    const lenBits = v < 10 ? 8 : 16
    const neededBytes = Math.ceil((4 + lenBits + bytes.length * 8) / 8)
    if (neededBytes <= candidate.totalData) {
      spec = candidate
      break
    }
  }
  if (!spec) {
    throw new RangeError(`QR payload exceeds Version 40 capacity (${bytes.length} bytes > 2953 bytes)`)
  }

  const { version, totalData, ecPerBlock, b1, d1, b2, d2 } = spec
  const alignCoords = getAlignmentCoords(version)
  const bits = []
  const pushBits = (val, len) => {
    for (let i = len - 1; i >= 0; i -= 1) bits.push((val >>> i) & 1)
  }

  pushBits(0b0100, 4) // Byte mode
  pushBits(bytes.length, version < 10 ? 8 : 16)
  for (const byte of bytes) pushBits(byte, 8)

  const maxBits = totalData * 8
  pushBits(0, Math.min(4, maxBits - bits.length))
  while (bits.length % 8 !== 0) bits.push(0)
  const pads = [0xec, 0x11]
  let padIdx = 0
  while (bits.length < maxBits) {
    pushBits(pads[padIdx % 2], 8)
    padIdx += 1
  }

  const dataBytes = new Uint8Array(totalData)
  for (let i = 0; i < totalData; i += 1) {
    let val = 0
    for (let b = 0; b < 8; b += 1) val = (val << 1) | bits[i * 8 + b]
    dataBytes[i] = val
  }

  const dataBlocks = []
  const ecBlocks = []
  let offset = 0
  for (let i = 0; i < b1; i += 1) {
    const blk = dataBytes.slice(offset, offset + d1)
    offset += d1
    dataBlocks.push(blk)
    ecBlocks.push(rsRemainder(blk, ecPerBlock))
  }
  for (let i = 0; i < b2; i += 1) {
    const blk = dataBytes.slice(offset, offset + d2)
    offset += d2
    dataBlocks.push(blk)
    ecBlocks.push(rsRemainder(blk, ecPerBlock))
  }

  const interleaved = []
  const maxD = Math.max(d1, d2)
  for (let i = 0; i < maxD; i += 1) {
    for (const blk of dataBlocks) if (i < blk.length) interleaved.push(blk[i])
  }
  for (let i = 0; i < ecPerBlock; i += 1) {
    for (const ec of ecBlocks) interleaved.push(ec[i])
  }

  const size = version * 4 + 17
  const baseGrid = Array.from({ length: size }, () => new Int8Array(size).fill(0))
  const isFunc = Array.from({ length: size }, () => new Uint8Array(size))

  const setFunc = (grid, r, c, v) => {
    if (r >= 0 && r < size && c >= 0 && c < size) {
      grid[r][c] = v ? 1 : 0
      isFunc[r][c] = 1
    }
  }

  const drawFinder = (r0, c0) => {
    for (let dr = -1; dr <= 7; dr += 1) {
      for (let dc = -1; dc <= 7; dc += 1) {
        const inside = dr >= 0 && dr <= 6 && dc >= 0 && dc <= 6
        const border = dr === 0 || dr === 6 || dc === 0 || dc === 6
        const center = dr >= 2 && dr <= 4 && dc >= 2 && dc <= 4
        setFunc(baseGrid, r0 + dr, c0 + dc, inside && (border || center))
      }
    }
  }

  drawFinder(0, 0)
  drawFinder(0, size - 7)
  drawFinder(size - 7, 0)

  for (let i = 8; i < size - 8; i += 1) {
    setFunc(baseGrid, 6, i, i % 2 === 0)
    setFunc(baseGrid, i, 6, i % 2 === 0)
  }

  for (const ar of alignCoords) {
    for (const ac of alignCoords) {
      if ((ar === 6 && ac === 6) || (ar === 6 && ac === size - 7) || (ar === size - 7 && ac === 6)) continue
      for (let dr = -2; dr <= 2; dr += 1) {
        for (let dc = -2; dc <= 2; dc += 1) {
          const on = Math.max(Math.abs(dr), Math.abs(dc)) !== 1
          setFunc(baseGrid, ar + dr, ac + dc, on)
        }
      }
    }
  }

  // Reserve format & version areas
  for (let i = 0; i < 9; i += 1) {
    if (i !== 6) {
      setFunc(baseGrid, 8, i, 0)
      setFunc(baseGrid, i, 8, 0)
    }
  }
  for (let i = 0; i < 8; i += 1) {
    setFunc(baseGrid, 8, size - 1 - i, 0)
    setFunc(baseGrid, size - 1 - i, 8, 0)
  }
  setFunc(baseGrid, size - 8, 8, 1) // Dark module

  if (version >= 7) {
    const vbits = getVersionInfoBits(version)
    for (let i = 0; i < 18; i += 1) {
      const bit = (vbits >>> i) & 1
      const r = Math.floor(i / 3)
      const c = size - 11 + (i % 3)
      setFunc(baseGrid, r, c, bit)
      setFunc(baseGrid, c, r, bit)
    }
  }

  // Place raw unmasked data bits once
  let bitIdx = 0
  const totalBits = interleaved.length * 8
  for (let col = size - 1; col >= 1; col -= 2) {
    if (col === 6) col -= 1
    const upward = ((size - 1 - col) >> 1) % 2 === 0
    for (let i = 0; i < size; i += 1) {
      const row = upward ? size - 1 - i : i
      for (let dc = 0; dc < 2; dc += 1) {
        const c = col - dc
        if (isFunc[row][c]) continue
        const bit = bitIdx < totalBits
          ? (interleaved[bitIdx >> 3] >>> (7 - (bitIdx & 7))) & 1
          : 0
        bitIdx += 1
        baseGrid[row][c] = bit
      }
    }
  }

  const writeFormat = (grid, maskId) => {
    const fmt = FORMAT_BITS_L[maskId]
    for (let i = 0; i < 6; i += 1) grid[8][i] = (fmt >>> (14 - i)) & 1
    grid[8][7] = (fmt >>> 8) & 1
    grid[8][8] = (fmt >>> 7) & 1
    grid[7][8] = (fmt >>> 6) & 1
    for (let i = 0; i < 6; i += 1) grid[5 - i][8] = (fmt >>> (5 - i)) & 1
    for (let i = 0; i < 7; i += 1) grid[size - 1 - i][8] = (fmt >>> (14 - i)) & 1
    for (let i = 0; i < 8; i += 1) grid[8][size - 8 + i] = (fmt >>> (7 - i)) & 1
  }

  // Select optimal mask 0..7 with lowest ISO/IEC 18004 penalty
  let bestGrid = null
  let bestMask = 0
  let bestScore = Infinity

  for (let maskId = 0; maskId < 8; maskId += 1) {
    const maskFn = MASK_FNS[maskId]
    const candidate = baseGrid.map((row, r) => {
      const copy = new Int8Array(row)
      for (let c = 0; c < size; c += 1) {
        if (!isFunc[r][c] && maskFn(r, c)) {
          copy[c] ^= 1
        }
      }
      return copy
    })
    writeFormat(candidate, maskId)
    const score = evaluatePenalty(candidate, size)
    if (score < bestScore) {
      bestScore = score
      bestMask = maskId
      bestGrid = candidate
    }
  }

  return { size, version, mask: bestMask, grid: bestGrid }
}

export function buildQrSvgPath(text) {
  const { size, version, grid } = generateQrMatrix(text)
  const parts = []
  for (let r = 0; r < size; r += 1) {
    for (let c = 0; c < size; c += 1) {
      if (grid[r][c] === 1) {
        parts.push(`M${c},${r}h1v1h-1z`)
      }
    }
  }
  return { size, version, path: parts.join('') }
}
