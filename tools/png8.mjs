// A tiny indexed-PNG writer for the portrait baker: median-cut to at most 256 colours, no dithering (flat backdrop, soft shading), deflate level 9. rgba = Uint8Array of w*h*4.
import { deflateSync, crc32 } from 'node:zlib'

export function encodePng8(rgba, w, h, colours = 256) {
  const hist = new Map() // colours at 5 bits per channel -> count (a smaller space to cut)
  for (let i = 0; i < rgba.length; i += 4) { const k = (rgba[i] >> 3) << 10 | (rgba[i + 1] >> 3) << 5 | rgba[i + 2] >> 3; hist.set(k, (hist.get(k) ?? 0) + 1) }
  const items = [...hist].map(([k, n]) => ({ r: (k >> 10) << 3 | 4, g: (k >> 5 & 31) << 3 | 4, b: (k & 31) << 3 | 4, n, k }))
  const boxes = [items]
  const spread = (b, c) => { let lo = 255, hi = 0; for (const p of b) { lo = Math.min(lo, p[c]); hi = Math.max(hi, p[c]) } return hi - lo }
  while (boxes.length < colours) {
    let bi = -1, best = 0, ch = 'r'
    boxes.forEach((b, i) => { if (b.length < 2) return; for (const c of ['r', 'g', 'b']) { const s = spread(b, c) * Math.sqrt(b.reduce((a, p) => a + p.n, 0)); if (s > best) { best = s; bi = i; ch = c } } })
    if (bi < 0) break
    const b = boxes[bi].sort((p, q) => p[ch] - q[ch]), total = b.reduce((a, p) => a + p.n, 0)
    let acc = 0, cut = 1
    for (let i = 0; i < b.length - 1; i++) { acc += b[i].n; cut = i + 1; if (acc >= total / 2) break }
    boxes.splice(bi, 1, b.slice(0, cut), b.slice(cut))
  }
  const pal = [], index = new Map()
  boxes.forEach((b, i) => { const n = b.reduce((a, p) => a + p.n, 0); pal.push([Math.round(b.reduce((a, p) => a + p.r * p.n, 0) / n), Math.round(b.reduce((a, p) => a + p.g * p.n, 0) / n), Math.round(b.reduce((a, p) => a + p.b * p.n, 0) / n)]); for (const p of b) index.set(p.k, i) })
  const raw = Buffer.alloc((w + 1) * h)
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const i = (y * w + x) * 4; raw[y * (w + 1) + 1 + x] = index.get((rgba[i] >> 3) << 10 | (rgba[i + 1] >> 3) << 5 | rgba[i + 2] >> 3) }
  const chunk = (type, data) => { const len = Buffer.alloc(4); len.writeUInt32BE(data.length); const td = Buffer.concat([Buffer.from(type), data]), crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(td) >>> 0); return Buffer.concat([len, td, crc]) }
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4); ihdr[8] = 8; ihdr[9] = 3
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('PLTE', Buffer.from(pal.flat())), chunk('IDAT', deflateSync(raw, { level: 9 })), chunk('IEND', Buffer.alloc(0))])
}
