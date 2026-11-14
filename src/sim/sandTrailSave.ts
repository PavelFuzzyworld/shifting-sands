// Saves the sand trails of a world seed (Q285, free sailing only): a coarse, versioned text that a reload brings back. Pure (no storage here: src/mapStore.ts does that).
// Each 128 x 128 chunk goes down to 64 x 64 (the mean of each 2 x 2 block, so a furrow keeps its width and its strength), 4 bits per pixel (16 levels on a square-root
// scale: faint furrows keep their steps, full strength is 33 units from its neighbour), packed and base64 coded: 2 048 bytes = 2 732 characters per chunk, so 64 chunks stay near 180 KB whatever the sand looks like.
// Age carries across a reload: the chunks are aged to the save moment first, and the part of the next fading step already owed (`r`, seconds) is stored,
// so the play clock restarting at 0 on load fades the furrow at the same moment it would have without the reload.
import { ageChunk, resetTrails, TRAIL_RES, type TrailChunk, type Trails } from './sandTrails.ts'
import { TUNING } from './tuning.ts'

const VERSION = 1
/** The packed text of a chunk, by the chunk's version: only a chunk that changed is packed and coded again. */
const packedCache = new WeakMap<TrailChunk, { version: number; d: string }>()
const packedOf = (c: TrailChunk): string => {
  const hit = packedCache.get(c)
  if (hit && hit.version === c.version) return hit.d
  const d = packChunk(c.v)
  packedCache.set(c, { version: c.version, d })
  return d
}
/** Pixels per side of a saved chunk. */
export const SAVE_RES = 64
/** The furrow value of each saved level: a square-root scale (0 and full strength are exact), so a faint furrow is not rounded away. */
const LEVELS = Array.from({ length: 16 }, (_, q) => Math.round((q / 15) ** 2 * 255))
/** Packed bytes per chunk (two pixels a byte). */
const PACKED = (SAVE_RES * SAVE_RES) / 2
/** Base64 characters of one packed chunk. */
const B64 = Math.ceil(PACKED / 3) * 4

export const trailsKey = (seed: number): string => `shifting-sands:trails:v1:seed${seed}`

/** The most a saved text can be for `maxChunks` chunks (with JSON around them): a junk or oversized value is refused before it is parsed. */
export const maxTrailsText = (maxChunks: number = TUNING.fx.trailChunks): number => maxChunks * (B64 + 96) + 64

/** Encodes the trails: ages them to the trail clock first (a fully faded chunk is dropped), then keeps the `maxChunks` most recently painted. */
export function encodeTrails(t: Trails, maxChunks: number = TUNING.fx.trailChunks): string {
  for (const c of [...t.chunks.values()]) ageChunk(t, c)
  const list = [...t.chunks.values()].sort((a, b) => b.lastPaint - a.lastPaint).slice(0, Math.max(0, maxChunks))
  return JSON.stringify({
    v: VERSION,
    chunks: list.map((c) => {
      const rest = Math.max(0, Math.min(TUNING.fx.trailLife / 255, t.time - c.agedAt)) // the owed part of the next fading step
      return { x: c.cx, z: c.cz, r: Math.round(rest * 1000) / 1000, d: packedOf(c) }
    }),
  })
}

/** The chunks in a saved text, as they are to be held: upsampled to the full grid, `agedAt` set so the furrow keeps its phase on the clock of a fresh load
 * (trail time 0). Empty for nothing, junk, another version, a wrong size or too many chunks: never throws. */
export function decodeTrails(text: string | null | undefined, maxChunks: number = TUNING.fx.trailChunks): TrailChunk[] {
  try {
    if (!text || text.length > maxTrailsText(Math.max(maxChunks, 256))) return []
    const o: unknown = JSON.parse(text)
    if (!o || typeof o !== 'object' || (o as { v?: unknown }).v !== VERSION) return []
    const list = (o as { chunks?: unknown }).chunks
    if (!Array.isArray(list)) return []
    const out: TrailChunk[] = []
    const seen = new Set<string>()
    // (A save may hold more chunks than a lowered limit: the size guard allows up to 256.) More chunks than the limit (it was lowered since the save): keep the newest ones, which a save lists first (it is sorted by last paint).
    for (const e of (list as unknown[]).slice(0, Math.max(0, maxChunks))) {
      if (!e || typeof e !== 'object') return []
      const { x, z, r, d } = e as { x?: unknown; z?: unknown; r?: unknown; d?: unknown }
      if (typeof x !== 'number' || typeof z !== 'number' || !Number.isInteger(x) || !Number.isInteger(z)) return []
      if (typeof r !== 'number' || !(r >= 0 && r <= TUNING.fx.trailLife / 255) || typeof d !== 'string' || d.length !== B64) return []
      const key = `${x},${z}`
      if (seen.has(key)) return []
      seen.add(key)
      const v = unpackChunk(d)
      if (!v) return []
      out.push({ cx: x, cz: z, v, agedAt: -r, lastPaint: 0, version: 1 })
    }
    return out
  } catch {
    return []
  }
}

/** Puts decoded chunks into the trails, in place of whatever they held (the trail clock starts at 0). */
export function restoreTrails(t: Trails, chunks: readonly TrailChunk[]): void {
  resetTrails(t)
  for (const c of chunks) t.chunks.set(`${c.cx},${c.cz}`, c)
}

/** The 128 grid as 64 x 64 levels (2 x 2 mean: a block maximum would widen every furrow), quantised to 0..15 on the square-root scale and packed two to a byte, high nibble first. */
function packChunk(v: Uint8Array): string {
  const k = TRAIL_RES / SAVE_RES
  const packed = new Uint8Array(PACKED)
  for (let j = 0; j < SAVE_RES; j++)
    for (let i = 0; i < SAVE_RES; i++) {
      let sum = 0
      for (let b = 0; b < k; b++) for (let a = 0; a < k; a++) sum += v[(j * k + b) * TRAIL_RES + i * k + a]!
      const q = Math.min(15, Math.round(Math.sqrt(sum / (k * k) / 255) * 15))
      const n = j * SAVE_RES + i
      packed[n >> 1] = (packed[n >> 1]! | ((n & 1) === 0 ? q << 4 : q))
    }
  return toBase64(packed)
}

/** Unpacks a chunk and upsamples it to the full grid by repeating each level over its 2 x 2 block (nearest neighbour): packing the result gives the same levels back, so a save and a reload repeated any number of times changes nothing (bilinear faded and spread a furrow every time). The texture's linear filtering softens the blocks on screen. Undefined when the text is not one chunk. */
function unpackChunk(d: string): Uint8Array | undefined {
  const bytes = fromBase64(d)
  if (!bytes || bytes.length !== PACKED) return undefined
  const coarse = new Uint8Array(SAVE_RES * SAVE_RES)
  for (let n = 0; n < SAVE_RES * SAVE_RES; n++) {
    const b = bytes[n >> 1]!
    coarse[n] = LEVELS[(n & 1) === 0 ? b >> 4 : b & 15]!
  }
  const out = new Uint8Array(TRAIL_RES * TRAIL_RES)
  const per = TRAIL_RES / SAVE_RES
  for (let j = 0; j < TRAIL_RES; j++) for (let i = 0; i < TRAIL_RES; i++) out[j * TRAIL_RES + i] = coarse[Math.floor(j / per) * SAVE_RES + Math.floor(i / per)]!
  return out
}

function toBase64(bytes: Uint8Array): string {
  let s = ''
  for (const b of bytes) s += String.fromCharCode(b)
  return btoa(s)
}

function fromBase64(text: string): Uint8Array | undefined {
  if (!/^[A-Za-z0-9+/]*={0,2}$/.test(text)) return undefined
  const s = atob(text)
  const out = new Uint8Array(s.length)
  for (let i = 0; i < s.length; i++) out[i] = s.charCodeAt(i)
  return out
}
