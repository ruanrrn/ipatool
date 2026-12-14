// Minimal, standards-compliant QR Code generator (Byte mode, ECC-L, Versions 1..10)
// Produces an SVG path string so Desktop OTA Install sheets render crisp scannable QR codes.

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

// [version, totalCodewords, ecPerBlock, numBlocksGroup1, dataPerBlock1, numBlocksGroup2, dataPerBlock2, alignCoords]
const VERSION_TABLE = [
  null,
  [1, 26, 7, 1, 19, 0, 0, []],
  [2, 44, 10, 1, 34, 0, 0, [6, 18]],
  [3, 70, 15, 1, 55, 0, 0, [6, 22]],
  [4, 100, 20, 1, 80, 0, 0, [6, 26]],
  [5, 134, 26, 1, 108, 0, 0, [6, 30]],
  [6, 172, 18, 2, 68, 0, 0, [6, 34]],
  [7, 196, 20, 2, 78, 0, 0, [6, 22, 38]],
  [8, 242, 24, 2, 97, 0, 0, [6, 24, 42]],
  [9, 292, 30, 2, 116, 0, 0, [6, 26, 46]],
  [10, 346, 18, 2, 68, 2, 69, [6, 28, 50]],
  [11, 404, 20, 4, 81, 0, 0, [6, 30, 54]],
  [12, 466, 24, 2, 92, 2, 93, [6, 32, 58]]
]

// Format bits for ECC-L (01) and Mask 0..7, pre-masked with 101010000010010
const FORMAT_BITS_L = [
  0x77c4, 0x72f3, 0x7daa, 0x789d, 0x662f, 0x6318, 0x6c41, 0x6976
]

const VERSION_INFO_BITS = {
  7: 0x07c94,
  8: 0x085bc,
  9: 0x09a99,
  10: 0x0a4d3,
  11: 0x0bbf6,
  12: 0x0c762
}

export function generateQrMatrix(text) {
  const bytes = new TextEncoder().encode(String(text || ''))
  let spec = null
  for (let v = 1; v < VERSION_TABLE.length; v += 1) {
    const row = VERSION_TABLE[v]
    const dataCap = row[3] * row[4] + row[5] * row[6]
    const lenBits = v < 10 ? 8 : 16
    const neededBytes = Math.ceil((4 + lenBits + bytes.length * 8) / 8)
    if (neededBytes <= dataCap) {
      spec = row
      break
    }
  }
  if (!spec) {
    // Truncate extremely long URLs gracefully to max v12 capacity
    return generateQrMatrix(String(text || '').slice(0, 320))
  }

  const [version, , ecPerBlock, b1, d1, b2, d2, alignCoords] = spec
  const totalData = b1 * d1 + b2 * d2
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
  const grid = Array.from({ length: size }, () => new Int8Array(size).fill(-1))
  const isFunc = Array.from({ length: size }, () => new Uint8Array(size))

  const setFunc = (r, c, v) => {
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
        setFunc(r0 + dr, c0 + dc, inside && (border || center))
      }
    }
  }

  drawFinder(0, 0)
  drawFinder(0, size - 7)
  drawFinder(size - 7, 0)

  for (let i = 8; i < size - 8; i += 1) {
    setFunc(6, i, i % 2 === 0)
    setFunc(i, 6, i % 2 === 0)
  }

  for (const ar of alignCoords) {
    for (const ac of alignCoords) {
      if ((ar === 6 && ac === 6) || (ar === 6 && ac === size - 7) || (ar === size - 7 && ac === 6)) continue
      for (let dr = -2; dr <= 2; dr += 1) {
        for (let dc = -2; dc <= 2; dc += 1) {
          const on = Math.max(Math.abs(dr), Math.abs(dc)) !== 1
          setFunc(ar + dr, ac + dc, on)
        }
      }
    }
  }

  // Reserve format & version areas
  for (let i = 0; i < 9; i += 1) {
    if (i !== 6) { setFunc(8, i, 0); setFunc(i, 8, 0) }
  }
  for (let i = 0; i < 8; i += 1) {
    setFunc(8, size - 1 - i, 0)
    setFunc(size - 1 - i, 8, 0)
  }
  setFunc(size - 8, 8, 1) // Dark module

  if (version >= 7 && VERSION_INFO_BITS[version]) {
    const vbits = VERSION_INFO_BITS[version]
    for (let i = 0; i < 18; i += 1) {
      const bit = (vbits >>> i) & 1
      const r = Math.floor(i / 3)
      const c = size - 11 + (i % 3)
      setFunc(r, c, bit)
      setFunc(c, r, bit)
    }
  }

  // Place data bits with mask 0 ((r + c) % 2 === 0)
  const maskId = 0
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
        const masked = ((row + c) % 2 === 0) ? (bit ^ 1) : bit
        grid[row][c] = masked
      }
    }
  }

  // Write format bits
  const fmt = FORMAT_BITS_L[maskId]
  for (let i = 0; i < 6; i += 1) setFunc(8, i, (fmt >>> (14 - i)) & 1)
  setFunc(8, 7, (fmt >>> 8) & 1)
  setFunc(8, 8, (fmt >>> 7) & 1)
  setFunc(7, 8, (fmt >>> 6) & 1)
  for (let i = 0; i < 6; i += 1) setFunc(5 - i, 8, (fmt >>> (5 - i)) & 1)

  for (let i = 0; i < 7; i += 1) setFunc(size - 1 - i, 8, (fmt >>> (14 - i)) & 1)
  for (let i = 0; i < 8; i += 1) setFunc(8, size - 8 + i, (fmt >>> (7 - i)) & 1)

  return { size, grid }
}

export function buildQrSvgPath(text) {
  const { size, grid } = generateQrMatrix(text)
  const parts = []
  for (let r = 0; r < size; r += 1) {
    for (let c = 0; c < size; c += 1) {
      if (grid[r][c] === 1) {
        parts.push(`M${c},${r}h1v1h-1z`)
      }
    }
  }
  return { size, path: parts.join('') }
}
