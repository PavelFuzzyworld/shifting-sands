// A tiny 8-bit RGBA PNG reader / writer (no dependencies): for tools that recolour a Kenney colormap (tools/copy-assets.mjs: Chubs the cat). Reads colour type 6 (RGBA) and 2 (RGB), 8 bits, not interlaced, every filter; writes RGBA with filter 0.
import { crc32, deflateSync, inflateSync } from 'node:zlib'

export function decodePng(buf) {
  let p = 8, w = 0, h = 0, ct = 6
  const idat = []
  while (p < buf.length) {
    const len = buf.readUInt32BE(p), type = buf.toString('latin1', p + 4, p + 8), d = buf.subarray(p + 8, p + 8 + len)
    if (type === 'IHDR') { w = d.readUInt32BE(0); h = d.readUInt32BE(4); ct = d[9]; if (d[8] !== 8 || d[12] !== 0 || (ct !== 6 && ct !== 2)) throw new Error('png: only 8-bit RGB / RGBA, not interlaced') }
    if (type === 'IDAT') idat.push(d)
    p += 12 + len
  }
  const raw = inflateSync(Buffer.concat(idat)), bpp = ct === 6 ? 4 : 3, st = w * bpp, px = Buffer.alloc(w * h * 4, 255)
  const line = Buffer.alloc(st), prev = Buffer.alloc(st)
  for (let y = 0; y < h; y++) {
    const f = raw[y * (st + 1)]
    for (let x = 0; x < st; x++) {
      const v = raw[y * (st + 1) + 1 + x], a = x >= bpp ? line[x - bpp] : 0, b = prev[x], c = x >= bpp ? prev[x - bpp] : 0
      let r
      if (f === 0) r = v; else if (f === 1) r = v + a; else if (f === 2) r = v + b; else if (f === 3) r = v + ((a + b) >> 1)
      else { const pp = a + b - c, pa = Math.abs(pp - a), pb = Math.abs(pp - b), pc = Math.abs(pp - c); r = v + (pa <= pb && pa <= pc ? a : pb <= pc ? b : c) }
      line[x] = r & 255
    }
    for (let x = 0; x < w; x++) for (let k = 0; k < bpp; k++) px[(y * w + x) * 4 + k] = line[x * bpp + k]
    line.copy(prev)
  }
  return { w, h, px }
}

export function encodePng({ w, h, px }) {
  const raw = Buffer.alloc((w * 4 + 1) * h)
  for (let y = 0; y < h; y++) Buffer.from(px.buffer, px.byteOffset + y * w * 4, w * 4).copy(raw, y * (w * 4 + 1) + 1)
  const chunk = (type, data) => { const len = Buffer.alloc(4); len.writeUInt32BE(data.length); const td = Buffer.concat([Buffer.from(type), data]), crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(td) >>> 0); return Buffer.concat([len, td, crc]) }
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4); ihdr[8] = 8; ihdr[9] = 6
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', deflateSync(raw, { level: 9 })), chunk('IEND', Buffer.alloc(0))])
}
