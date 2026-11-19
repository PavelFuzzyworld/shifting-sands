// Sand trails (Q285; Q438 faster + weather): every moving vessel presses a furrow into the sand that fades over TUNING.fx.shipTrailLife play seconds in calm air, faster in dust and storms.
// One 256 x 256 byte grid (0.375 m per pixel) per terrain chunk, laid down only where a vessel went; pure, the view (src/render/sandTrails.ts) puts it on the ground.
import { TUNING } from './tuning.ts'
import { HULL_HALF_WIDTH, wakeStrength } from './shipFx.ts'

/** Terrain chunk size (m), the same as CHUNK in src/main.ts. */
export const TRAIL_CHUNK = 96
/** Pixels per chunk side. */
export const TRAIL_RES = 256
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
  /** Where each animal was when it last stamped (`seen` = the animal tick it was last offered, for dropping the gone). */
  alast: Map<string, { x: number; z: number; seen: number }>
  /** Animal-tick counter. */
  atick: number
}

export const newTrails = (): Trails => ({ time: 0, chunks: new Map(), last: new Map(), alast: new Map(), atick: 0 })

export function resetTrails(t: Trails): void {
  t.time = 0
  t.chunks.clear()
  t.last.clear()
  t.alast.clear()
}

export const advanceTrails = (t: Trails, dt: number): void => { if (dt > 0) t.time += dt }

/** How fast furrows fade where the air is like this (Q438): 1 in calm, clear air; more in dust (`trailErosionDust` x the dust 0..1) and much more inside a dust storm
 *  (`trailErosionStorm` x the storm's strength 0..1 there, Q439). A furrow lasts shipTrailLife / erosion play seconds. */
export const trailErosion = (dust: number, storm = 0): number =>
  1 + TUNING.fx.trailErosionDust * Math.max(0, Math.min(1, dust)) + TUNING.fx.trailErosionStorm * Math.max(0, Math.min(1, storm))

/** Weather wear (Q438): each chunk fades `erosion(centre x, z)` times as fast as calm air for these `dt` play seconds. It moves the chunk's fading
 *  clock back by dt x (erosion - 1), so the lazy fading (ageChunk), trailAt and the save (which stores the owed part of the next step) all follow
 *  without knowing about weather. Call once per tick next to paintTrails, with the same dt. */
export function erodeTrails(t: Trails, dt: number, erosion: (x: number, z: number) => number): void {
  if (!(dt > 0)) return
  for (const c of t.chunks.values()) {
    const e = erosion((c.cx + 0.5) * TRAIL_CHUNK, (c.cz + 0.5) * TRAIL_CHUNK)
    if (e > 1) c.agedAt -= dt * (e - 1)
  }
}

/** Apply the fading owed so far: whole units off every pixel; removes the chunk when nothing is left. */
export function ageChunk(t: Trails, c: TrailChunk): void {
  const per = TUNING.fx.shipTrailLife / 255 // seconds per unit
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

/** Sub-sample offsets (m) inside a pixel for the antialiasing: 2 x 2, the pixel's value is the mean of the soft profile at the four. */
const SUB = [-PIXEL / 4, PIXEL / 4]
/** A furrow is never narrower than this half width (m): about one pixel each side of the line, so a thin one stays a smooth line instead of dots. */
const MIN_HALF = PIXEL

/** One soft band from a to b, half width `hw` m (at least one pixel), peak `strength` 0..1 (crossing an old furrow keeps the stronger). Antialiased: each pixel is the mean of 2 x 2 samples of the profile. */
export function stampSegment(t: Trails, ax: number, az: number, bx: number, bz: number, hwIn: number, strength: number): void {
  if (strength <= 0 || hwIn <= 0) return
  const hw = Math.max(hwIn, MIN_HALF)
  const reach = hw + PIXEL // the samples of an edge pixel reach a little past the band
  const minX = Math.min(ax, bx) - reach, maxX = Math.max(ax, bx) + reach, minZ = Math.min(az, bz) - reach, maxZ = Math.max(az, bz) + reach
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
          let sum = 0
          for (const oz of SUB)
            for (const ox of SUB) {
              const px = x0 + (i + 0.5) * PIXEL + ox, pz = z0 + (j + 0.5) * PIXEL + oz
              const u = len2 > 0 ? Math.max(0, Math.min(1, ((px - ax) * dx + (pz - az) * dz) / len2)) : 0
              const d = Math.hypot(px - (ax + u * dx), pz - (az + u * dz))
              if (d < hw) sum += 1 - (d / hw) ** 2
            }
          if (sum <= 0) continue
          const val = Math.round(255 * strength * sum / 4), k = j * TRAIL_RES + i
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

/** A walking animal (a sand fish on the sand, a herd's or pride's centre): `id` is unique across kinds ('f3', 'h1', 'c2'). */
export interface TrailAnimal { id: string; x: number; z: number }
/** Animals within range never stamp more than this many segments in one tick (the rest wait for the next: their `alast` is not moved, so nothing is lost). */
export const ANIMAL_STAMP_CAP = 24
/** A step shorter than this (m) waits (a furrow is a line of at least a pixel or two). */
const ANIMAL_STEP = 0.5

/** Can an animal at (x, z) leave a furrow: not on a solid, in a rift, or on a village's pad (`pads`: the pad centres with their radii)? The pure part of main.ts's `animalTrailOk`. */
export function trailSpotOk(x: number, z: number, solid: boolean, inRift: boolean, pads: readonly { cx: number; cz: number; r: number }[]): boolean {
  if (solid || inRift) return false
  for (const p of pads) if ((p.cx - x) ** 2 + (p.cz - z) ** 2 < p.r * p.r) return false
  return true
}

/**
 * Animals leave small faint furrows too: a narrow band (`animalTrailWidth` m across) at `animalTrailStrength` of a ship's strength, so the same linear fade takes it away sooner.
 * Call once per tick after `paintTrails` (that advances the clock) with the player's position: only animals within `animalTrailRange` m are looked at, at most ANIMAL_STAMP_CAP stamp per tick,
 * and `ok(x, z)` (optional) says whether the animal is on ground that takes a furrow (not a rift, a village or a solid). `n` = how many of `animals` count (a reused pool). No allocation per call. Returns true when a furrow was laid.
 */
export function paintAnimalTrails(t: Trails, animals: readonly TrailAnimal[], px: number, pz: number, ok?: (x: number, z: number) => boolean, n = animals.length): boolean {
  const F = TUNING.fx
  const tick = ++t.atick
  if (!F.trailEnabled || !F.enabled || F.animalTrailStrength <= 0) { t.alast.clear(); return false }
  const r2 = F.animalTrailRange * F.animalTrailRange, hw = F.animalTrailWidth / 2
  let stamps = 0, kept = 0
  for (let i = 0; i < n; i++) {
    const a = animals[i]!
    const dxp = a.x - px, dzp = a.z - pz
    if (dxp * dxp + dzp * dzp > r2) continue
    const p = t.alast.get(a.id)
    if (!p) { t.alast.set(a.id, { x: a.x, z: a.z, seen: tick }); kept++; continue }
    p.seen = tick; kept++
    const dx = a.x - p.x, dz = a.z - p.z, d2 = dx * dx + dz * dz
    if (d2 > TELEPORT * TELEPORT) { p.x = a.x; p.z = a.z; continue }
    if (d2 < ANIMAL_STEP * ANIMAL_STEP) continue
    if (stamps >= ANIMAL_STAMP_CAP) continue
    if (ok && !ok(a.x, a.z)) { p.x = a.x; p.z = a.z; continue }
    stampSegment(t, p.x, p.z, a.x, a.z, hw, F.animalTrailStrength)
    stamps++
    p.x = a.x; p.z = a.z
  }
  if (t.alast.size > kept) for (const [k, p] of t.alast) if (p.seen !== tick) t.alast.delete(k) // (out of range or gone: an animal that comes back starts a fresh furrow, no segment from where it was last seen)
  return stamps > 0
}

/** Furrow strength 0..1 at a world position (nearest pixel; fading not applied until the chunk is next touched). */
export function trailAt(t: Trails, x: number, z: number): number {
  const cx = Math.floor(x / TRAIL_CHUNK), cz = Math.floor(z / TRAIL_CHUNK)
  const c = t.chunks.get(`${cx},${cz}`)
  if (!c) return 0
  const i = Math.min(TRAIL_RES - 1, Math.floor((x - cx * TRAIL_CHUNK) / PIXEL)), j = Math.min(TRAIL_RES - 1, Math.floor((z - cz * TRAIL_CHUNK) / PIXEL))
  const dec = Math.floor((t.time - c.agedAt) * 255 / TUNING.fx.shipTrailLife)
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
