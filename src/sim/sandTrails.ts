// Long-lasting sand trails (Q285): every moving vessel presses a furrow into the sand that takes days of play time to fade.
// One 128 x 128 byte grid (0.75 m per pixel) per terrain chunk, laid down only where a vessel went; pure, the view (src/render/sandTrails.ts) puts it on the ground.
import { TUNING } from './tuning.ts'
import { HULL_HALF_WIDTH, wakeStrength } from './shipFx.ts'

/** Terrain chunk size (m), the same as CHUNK in src/main.ts. */
export const TRAIL_CHUNK = 96
/** Pixels per chunk side. */
export const TRAIL_RES = 128
const PIXEL = TRAIL_CHUNK / TRAIL_RES
/** A move longer than this in one tick is a teleport: no furrow across the world. */
const TELEPORT = 15
/** Moves shorter than this wait for the next tick (keeps the stamps from piling up when slow). */
const MIN_STEP = 0.75

export interface TrailChunk {
  cx: number
  cz: number
  /** Furrow strength 0..255, [row z][column x]; 0 = untouched. */
  v: Uint8Array
  /** Trail time the fading was last applied up to (s). */
  agedAt: number
  /** Trail time of the last stamp (eviction order). */
  lastPaint: number
  /** Bumped on every change, so the view knows when to upload. */
  version: number
}

export interface Trails {
  /** Play time (s): the clock the fading follows (paused and map time do not count, a forward time scrub does). */
  time: number
  chunks: Map<string, TrailChunk>
  /** Where each vessel was at the last tick. */
  last: Map<string | number, { x: number; z: number }>
}

export const newTrails = (): Trails => ({ time: 0, chunks: new Map(), last: new Map() })

export function resetTrails(t: Trails): void {
  t.time = 0
  t.chunks.clear()
  t.last.clear()
}

export const advanceTrails = (t: Trails, dt: number): void => { if (dt > 0) t.time += dt }

/** Apply the fading owed so far: whole units off every pixel; removes the chunk when nothing is left. */
export function ageChunk(t: Trails, c: TrailChunk): void {
  const per = TUNING.fx.trailLife / 255 // seconds per unit
  const whole = Math.floor((t.time - c.agedAt) / per)
  if (whole < 1) return
  c.agedAt += whole * per
  let any = false
  const v = c.v
  for (let i = 0; i < v.length; i++) {
    const n = v[i]! - whole
    v[i] = n > 0 ? n : 0
    if (n > 0) any = true
  }
  c.version++
  if (!any) t.chunks.delete(`${c.cx},${c.cz}`)
}

function chunkFor(t: Trails, cx: number, cz: number): TrailChunk {
  const key = `${cx},${cz}`
  let c = t.chunks.get(key)
  if (!c) {
    if (t.chunks.size >= TUNING.fx.trailChunks) { // full: drop the one painted longest ago
      let old: TrailChunk | undefined
      for (const k of t.chunks.values()) if (!old || k.lastPaint < old.lastPaint) old = k
      if (old) t.chunks.delete(`${old.cx},${old.cz}`)
    }
    c = { cx, cz, v: new Uint8Array(TRAIL_RES * TRAIL_RES), agedAt: t.time, lastPaint: t.time, version: 0 }
    t.chunks.set(key, c)
  }
  return c
}

/** One soft band from a to b, half width `hw` m, peak `strength` 0..1 (crossing an old furrow keeps the stronger). */
export function stampSegment(t: Trails, ax: number, az: number, bx: number, bz: number, hw: number, strength: number): void {
  if (strength <= 0 || hw <= 0) return
  const minX = Math.min(ax, bx) - hw, maxX = Math.max(ax, bx) + hw, minZ = Math.min(az, bz) - hw, maxZ = Math.max(az, bz) + hw
  const dx = bx - ax, dz = bz - az, len2 = dx * dx + dz * dz
  for (let cz = Math.floor(minZ / TRAIL_CHUNK); cz <= Math.floor(maxZ / TRAIL_CHUNK); cz++)
    for (let cx = Math.floor(minX / TRAIL_CHUNK); cx <= Math.floor(maxX / TRAIL_CHUNK); cx++) {
      const key = `${cx},${cz}`
      let c = t.chunks.get(key)
      if (c) { ageChunk(t, c); c = t.chunks.get(key) } // (ageing may have deleted an empty chunk)
      const x0 = cx * TRAIL_CHUNK, z0 = cz * TRAIL_CHUNK
      const i0 = Math.max(0, Math.floor((minX - x0) / PIXEL)), i1 = Math.min(TRAIL_RES - 1, Math.floor((maxX - x0) / PIXEL))
      const j0 = Math.max(0, Math.floor((minZ - z0) / PIXEL)), j1 = Math.min(TRAIL_RES - 1, Math.floor((maxZ - z0) / PIXEL))
      let changed = false
      for (let j = j0; j <= j1; j++)
        for (let i = i0; i <= i1; i++) {
          const px = x0 + (i + 0.5) * PIXEL, pz = z0 + (j + 0.5) * PIXEL
          const u = len2 > 0 ? Math.max(0, Math.min(1, ((px - ax) * dx + (pz - az) * dz) / len2)) : 0
          const d = Math.hypot(px - (ax + u * dx), pz - (az + u * dz))
          if (d >= hw) continue
          const val = Math.round(255 * strength * (1 - (d / hw) ** 2)), k = j * TRAIL_RES + i
          if (val > (c?.v[k] ?? 0)) { c ??= chunkFor(t, cx, cz); c.v[k] = val; changed = true } // a chunk exists only once a pixel of it changes
        }
      if (c && changed) { c.version++; c.lastPaint = t.time }
    }
}

export interface TrailVessel { id?: string | number; x: number; z: number; vx: number; vz: number; halfWidth?: number }

/** One tick: advance the clock and lay a furrow behind every vessel that moved. Returns true when a furrow was laid (the saved trails are then stale, Q285). */
export function paintTrails(t: Trails, vessels: readonly TrailVessel[], dt: number): boolean {
  advanceTrails(t, dt)
  const F = TUNING.fx
  if (!F.trailEnabled || !F.enabled) { t.last.clear(); return false }
  let painted = false
  const seen = new Set<string | number>()
  for (const v of vessels) {
    const id = v.id ?? 'player'
    seen.add(id)
    const p = t.last.get(id)
    if (!p) { t.last.set(id, { x: v.x, z: v.z }); continue }
    const moved = Math.hypot(v.x - p.x, v.z - p.z)
    if (moved > TELEPORT) { p.x = v.x; p.z = v.z; continue }
    if (moved < MIN_STEP) continue
    const s = wakeStrength(Math.hypot(v.vx, v.vz))
    if (s > 0) { stampSegment(t, p.x, p.z, v.x, v.z, (v.halfWidth ?? HULL_HALF_WIDTH) * F.trailWidth, s); painted = true }
    p.x = v.x; p.z = v.z
  }
  for (const id of t.last.keys()) if (!seen.has(id)) t.last.delete(id)
  return painted
}

/** Furrow strength 0..1 at a world position (nearest pixel; fading not applied until the chunk is next touched). */
export function trailAt(t: Trails, x: number, z: number): number {
  const cx = Math.floor(x / TRAIL_CHUNK), cz = Math.floor(z / TRAIL_CHUNK)
  const c = t.chunks.get(`${cx},${cz}`)
  if (!c) return 0
  const i = Math.min(TRAIL_RES - 1, Math.floor((x - cx * TRAIL_CHUNK) / PIXEL)), j = Math.min(TRAIL_RES - 1, Math.floor((z - cz * TRAIL_CHUNK) / PIXEL))
  const dec = Math.floor((t.time - c.agedAt) * 255 / TUNING.fx.trailLife)
  return Math.max(0, c.v[j * TRAIL_RES + i]! - dec) / 255
}

/** The chunk as RGBA bytes for the texture: white where untouched, darker grey in the furrow (it multiplies the ground colour). */
export function trailBytes(c: TrailChunk, out: Uint8Array = new Uint8Array(TRAIL_RES * TRAIL_RES * 4)): Uint8Array {
  const dark = TUNING.fx.trailDark
  for (let k = 0; k < c.v.length; k++) {
    const g = Math.round(255 * (1 - dark * c.v[k]! / 255))
    out[k * 4] = g; out[k * 4 + 1] = g; out[k * 4 + 2] = g; out[k * 4 + 3] = 255
  }
  return out
}
