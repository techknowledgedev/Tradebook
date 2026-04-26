/**
 * Generates a TradeBook app icon (indigo rounded square with "T" lettermark)
 * Outputs: assets/icons/icon.ico (with embedded 256x256 and 48x48 PNGs)
 *          assets/icons/icon.png (512x512 for Linux/macOS)
 * Uses only Node.js built-ins (zlib, fs) — no external packages required.
 */
import { deflateSync } from 'zlib'
import { writeFileSync, mkdirSync } from 'fs'

function crc32(buf) {
  let crc = 0xffffffff
  for (let i = 0; i < buf.length; i++) {
    crc ^= buf[i]
    for (let j = 0; j < 8; j++) crc = (crc >>> 1) ^ (crc & 1 ? 0xedb88320 : 0)
  }
  return (crc ^ 0xffffffff) >>> 0
}

function pngChunk(type, data) {
  const t = Buffer.from(type, 'ascii')
  const len = Buffer.alloc(4); len.writeUInt32BE(data.length)
  const crcInput = Buffer.concat([t, data])
  const crcVal = Buffer.alloc(4); crcVal.writeUInt32BE(crc32(crcInput))
  return Buffer.concat([len, t, data, crcVal])
}

/**
 * Creates a TradeBook RGBA PNG of the given pixel size.
 * Design: deep-indigo rounded square, white "T" lettermark centred.
 */
function buildPNG(size) {
  const w = size, h = size
  const pixels = Buffer.alloc(w * h * 4) // RGBA

  // Background: indigo-500 (#6366f1 = 99,102,241)
  const [bR, bG, bB] = [99, 102, 241]
  for (let i = 0; i < w * h * 4; i += 4) {
    pixels[i] = bR; pixels[i+1] = bG; pixels[i+2] = bB; pixels[i+3] = 255
  }

  // Apply rounded corners (radius = 22% of size)
  const r = size * 0.22
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const dx = Math.max(0, r - x, x - (w - 1 - r))
      const dy = Math.max(0, r - y, y - (h - 1 - r))
      if (dx * dx + dy * dy > r * r) pixels[(y * w + x) * 4 + 3] = 0
    }
  }

  // Draw white "T" lettermark
  // Proportions: horizontal bar spans 60% of width, centred; vertical 10% wide
  const mX = Math.round(size * 0.18) // left margin of horiz bar
  const mY = Math.round(size * 0.22) // top of T
  const bW = Math.round(size * 0.64) // horiz bar width
  const tH = Math.round(size * 0.13) // bar thickness
  const vW = Math.round(size * 0.13) // vertical stem width
  const vH = size - mY - Math.round(size * 0.22) // stem height
  const vX = mX + Math.round((bW - vW) / 2)

  function setWhite(x, y) {
    if (x < 0 || x >= w || y < 0 || y >= h) return
    const i = (y * w + x) * 4
    if (pixels[i + 3] === 0) return // skip transparent (outside rounded rect)
    pixels[i] = 255; pixels[i+1] = 255; pixels[i+2] = 255
  }

  // Horizontal bar
  for (let y = mY; y < mY + tH; y++)
    for (let x = mX; x < mX + bW; x++) setWhite(x, y)

  // Vertical stem
  for (let y = mY; y < mY + vH; y++)
    for (let x = vX; x < vX + vW; x++) setWhite(x, y)

  // Pack scanlines with filter-byte 0
  const stride = 1 + w * 4
  const raw = Buffer.alloc(stride * h)
  for (let y = 0; y < h; y++) {
    raw[y * stride] = 0 // filter: None
    pixels.copy(raw, y * stride + 1, y * w * 4, (y + 1) * w * 4)
  }

  const idat = deflateSync(raw, { level: 6 })

  const ihdr = Buffer.alloc(13)
  ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4)
  ihdr[8] = 8  // bit depth
  ihdr[9] = 6  // RGBA
  // compression=0, filter=0, interlace=0

  const sig = Buffer.from([0x89,0x50,0x4e,0x47,0x0d,0x0a,0x1a,0x0a])
  return Buffer.concat([sig, pngChunk('IHDR', ihdr), pngChunk('IDAT', idat), pngChunk('IEND', Buffer.alloc(0))])
}

/**
 * Wraps one or more PNG buffers into a valid .ico file.
 * Uses the "PNG inside ICO" format supported by Windows Vista+.
 */
function buildICO(pngs) {
  const n = pngs.length
  // Header: reserved(2) + type=1(2) + count(2)
  const hdr = Buffer.alloc(6)
  hdr.writeUInt16LE(0, 0)
  hdr.writeUInt16LE(1, 2)
  hdr.writeUInt16LE(n, 4)

  const dirEntrySize = 16
  const dataOffset = 6 + n * dirEntrySize
  const dirs = []
  let offset = dataOffset

  for (const png of pngs) {
    // Parse width/height from the IHDR chunk (bytes 16-23 of the PNG)
    const icoW = png.readUInt32BE(16) // 256 → stored as 0 in ICO
    const icoH = png.readUInt32BE(20)
    const entry = Buffer.alloc(dirEntrySize)
    entry[0] = icoW >= 256 ? 0 : icoW   // width  (0 = 256)
    entry[1] = icoH >= 256 ? 0 : icoH   // height (0 = 256)
    entry[2] = 0  // colour count (0 = no palette)
    entry[3] = 0  // reserved
    entry.writeUInt16LE(1, 4)            // planes
    entry.writeUInt16LE(32, 6)           // bits per pixel
    entry.writeUInt32LE(png.length, 8)   // data size
    entry.writeUInt32LE(offset, 12)      // data offset
    dirs.push(entry)
    offset += png.length
  }

  return Buffer.concat([hdr, ...dirs, ...pngs])
}

// ── Main ──────────────────────────────────────────────────────────────────────
mkdirSync('assets/icons', { recursive: true })

const png512 = buildPNG(512)
const png256 = buildPNG(256)
const png48  = buildPNG(48)
const png32  = buildPNG(32)
const png16  = buildPNG(16)

// Linux favicon / generic icon
writeFileSync('assets/icons/icon.png', png512)
console.log('✔ assets/icons/icon.png  (512x512)')

// ICO with 256, 48, 32, 16 sizes
const ico = buildICO([png256, png48, png32, png16])
writeFileSync('assets/icons/icon.ico', ico)
console.log('✔ assets/icons/icon.ico  (256/48/32/16 px)')

// macOS ICNS placeholder: just use the 512 PNG renamed (real ICNS requires iconutil)
// electron-builder accepts a PNG for mac.icon too
writeFileSync('assets/icons/icon.icns', png512)
console.log('✔ assets/icons/icon.icns (512px PNG, macOS fallback)')
