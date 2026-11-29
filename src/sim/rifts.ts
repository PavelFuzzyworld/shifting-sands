// Rifts (Q258): dark canyons cut into the badlands and flats, fixed by the seed. Slow touches and every NPC ship: a rift behaves like a
// rock (the player's ship that touches the lip fast is swallowed, Q758, src/sim/riftFall.ts): the ship slides along its lip and bounces (a chain of circle colliders, one per 4 m of the centre line). The ground is
// carved (`riftsInto`, called by `heightAt` after the islands): a flat floor, a steep wall, and a low raised lip. Pure; imports no
// terrain (terrain.ts imports this). Placement follows the islands pattern: built once per seed, binned (32 m cells) for the lookups.
import { biomeWeightsAt, BIOMES } from './biomes.ts'
import { getIslands, islandKeepOut } from './islands.ts'
import type { Collider } from './collision.ts'
import { hashString, stream } from './rng.ts'
import { TUNING } from './tuning.ts'
import { placeVillages } from './villagePlacement.ts'

export interface Rift {
  index: number
  /** The centre line, a point every STEP metres; half-width (m) and distance along (m) at each point. */
  x: number[]
  z: number[]
  hw: number[]
  s: number[]
  length: number
}

const STEP = 4
const CELL = 32
/** A bin holds every segment within this many metres (beyond the lip) of the cell: the margin `riftNear` can ask for without scanning more cells. */
const REACH = 48
/** The carve's bins hold the segments within the lip (1.2 half-widths) of the cell, plus this slack. */
const CARVE_PAD = 1
/** Rifts at least this wide (half-width, m) have solid circles on their centre line; the narrower cracks are the only ground a ship can cross. */
export const COLLIDE_HW = 2.5
/** The depth (m) a crack narrower than COLLIDE_HW cuts on its centre line: shallow, so a ship crosses it without a drop. */
const CRACK_DEPTH = 0.5
const smoothstep = (t: number): number => { const c = Math.max(0, Math.min(1, t)); return c * c * (3 - 2 * c) }

/** Is (x, z) inside the part of the world where a rift may lie? (Beyond the rim ramp plus 40 m.) */
const inside = (x: number, z: number): boolean => Math.max(Math.abs(x), Math.abs(z)) <= TUNING.world.size / 2 - TUNING.world.rimWidth - 40

/** Places the rifts: random walks of a wandering heading, tried up to 300 times until `count` are accepted. */
export function placeRifts(seed: number): Rift[] {
  const K = TUNING.rifts, V = TUNING.village, W = TUNING.world
  const rng = stream(seed, 'rifts')
  const villages = placeVillages(seed), islands = getIslands(seed)
  const allowed = K.biomes.map((b) => BIOMES.indexOf(b as (typeof BIOMES)[number])).filter((k) => k >= 0)
  const lim = W.size / 2 - W.rimWidth - 40
  const out: Rift[] = []
  const w4 = [0, 0, 0, 0]
  for (let attempt = 0; attempt < 300 && out.length < K.count; attempt++) {
    const L = K.lenMin + rng() * (K.lenMax - K.lenMin), w0 = K.widthMin + rng() * (K.widthMax - K.widthMin)
    let x = (rng() * 2 - 1) * lim, z = (rng() * 2 - 1) * lim
    const h0 = rng() * Math.PI * 2
    const A1 = rng() * 0.9, L1 = 60 + rng() * 80, p1 = rng() * 6.28, A2 = rng() * 0.4, L2 = 25 + rng() * 30, p2 = rng() * 6.28, pw = rng() * 6.28
    const r: Rift = { index: out.length, x: [], z: [], hw: [], s: [], length: L }
    let ok = true, bio = 0
    for (let s = 0; s <= L + 1e-6; s += STEP) {
      const hw = w0 * (0.75 + 0.25 * Math.sin(s / 50 + pw)) * smoothstep(Math.min(s, L - s) / K.taper)
      r.x.push(x); r.z.push(z); r.hw.push(hw); r.s.push(s)
      const m = hw + 2 // the pinched ends are clear of everything too, by their own width
      if (!inside(x, z)) { ok = false; break }
      if (villages.some((v) => Math.hypot(v.cx - x, v.cz - z) < V.padRadius + V.padBlend + K.villageClear + m)) { ok = false; break }
      if (Math.hypot(W.homeX - x, W.homeZ - z) < K.homeClear + m) { ok = false; break }
      if (islands.some((i) => Math.hypot(i.x - x, i.z - z) < islandKeepOut(i) + K.islandClear + m)) { ok = false; break }
      if (out.some((o) => o.x.some((ox, j) => (j & 3) === 0 && Math.hypot(ox - x, o.z[j]! - z) < K.spacing))) { ok = false; break }
      biomeWeightsAt(seed, x, z, w4)
      for (const k of allowed) bio += w4[k]!
      const hd = h0 + A1 * Math.sin(s / L1 + p1) + A2 * Math.sin(s / L2 + p2)
      x += Math.cos(hd) * STEP; z += Math.sin(hd) * STEP
    }
    if (ok && bio / r.x.length >= K.biomeShare) out.push(r)
  }
  return out
}

interface Seg { x0: number; z0: number; dx: number; dz: number; len2: number; h0: number; h1: number }
type Bins = (Seg[] | undefined)[]
interface RiftSet { key: string; list: Rift[]; bins: Bins; carve: Bins; n: number; half: number }
let cache: { seed: number; set: RiftSet } | undefined

const keyOf = (seed: number): string => JSON.stringify([seed, TUNING.rifts, TUNING.world.size, TUNING.world.rimWidth, TUNING.world.homeX, TUNING.world.homeZ, TUNING.village, TUNING.islands, TUNING.biome])
/** Bins every segment into the cells its box reaches by `reach(seg)` metres. */
function bucket(segs: readonly Seg[], n: number, half: number, reach: (g: Seg) => number): Bins {
  const bins: Bins = new Array(n * n).fill(undefined)
  for (const g of segs) {
    const r = reach(g), x0 = g.x0, x1 = g.x0 + g.dx, z0 = g.z0, z1 = g.z0 + g.dz
    const a = Math.max(0, Math.floor((Math.min(x0, x1) - r + half) / CELL)), b = Math.min(n - 1, Math.floor((Math.max(x0, x1) + r + half) / CELL))
    const c = Math.max(0, Math.floor((Math.min(z0, z1) - r + half) / CELL)), d = Math.min(n - 1, Math.floor((Math.max(z0, z1) + r + half) / CELL))
    for (let tz = c; tz <= d; tz++) for (let tx = a; tx <= b; tx++) (bins[tz * n + tx] ??= []).push(g)
  }
  return bins
}
function build(seed: number, key: string): RiftSet {
  const list = placeRifts(seed), half = TUNING.world.size / 2, n = Math.ceil(TUNING.world.size / CELL) + 1
  const segs: Seg[] = []
  for (const r of list)
    for (let i = 0; i + 1 < r.x.length; i++) {
      const x0 = r.x[i]!, z0 = r.z[i]!, x1 = r.x[i + 1]!, z1 = r.z[i + 1]!
      segs.push({ x0, z0, dx: x1 - x0, dz: z1 - z0, len2: (x1 - x0) ** 2 + (z1 - z0) ** 2, h0: r.hw[i]!, h1: r.hw[i + 1]! })
    }
  // Two binnings of the same segments: `bins` for riftNear (a margin of REACH beyond the lip), `carve` for the ground (only the lip itself is read there).
  const lip = 1 + TUNING.rifts.lipShare
  return {
    key, list, n, half,
    bins: bucket(segs, n, half, (g) => Math.max(g.h0, g.h1) * lip + REACH),
    carve: bucket(segs, n, half, (g) => Math.max(g.h0, g.h1) * lip + CARVE_PAD),
  }
}
function setFor(seed: number): RiftSet {
  // The key is a JSON.stringify: checked once in a while (a tuning change), not on every heightAt call.
  if (!cache || cache.seed !== seed || (++checks & 1023) === 0) {
    const key = keyOf(seed)
    if (!cache || cache.seed !== seed || cache.set.key !== key) cache = { seed, set: build(seed, key) }
  }
  return cache!.set
}
let checks = 0
/** Forget the placement (after changing TUNING values it depends on). */
export const resetRiftCache = (): void => { cache = undefined }

/** The seed's rifts (built once). */
export const getRifts = (seed: number): readonly Rift[] => setFor(seed).list

const binAt = (s: RiftSet, x: number, z: number, bins: Bins): Seg[] | undefined => {
  const tx = Math.floor((x + s.half) / CELL), tz = Math.floor((z + s.half) / CELL)
  return tx < 0 || tz < 0 || tx >= s.n || tz >= s.n ? undefined : bins[tz * s.n + tx]
}

/** The nearest centre-line segment as (t = distance / local half-width, hw), by smallest t; hw < 0.5 (a pinched tip) never counts. */
const nearestT = { t: Infinity, hw: 0 }
function nearest(bin: Seg[], x: number, z: number): typeof nearestT {
  nearestT.t = Infinity; nearestT.hw = 0
  for (const g of bin) {
    const u = Math.max(0, Math.min(1, ((x - g.x0) * g.dx + (z - g.z0) * g.dz) / g.len2))
    const hw = g.h0 + (g.h1 - g.h0) * u
    if (hw < 0.5) continue
    const px = x - g.x0 - g.dx * u, pz = z - g.z0 - g.dz * u // (sqrt, not hypot: hypot is several times slower here and the same to rounding)
    const t = Math.sqrt(px * px + pz * pz) / hw
    if (t < nearestT.t) { nearestT.t = t; nearestT.hw = hw }
  }
  return nearestT
}

/** The depth (m) a rift cuts on its centre line at half-width `hw`: CRACK_DEPTH below COLLIDE_HW (a crack a ship crosses), ramping to the full `depth` over the next 0.5 m (wider than that the circles hold the ship off the floor). */
export function crackDepth(hw: number): number {
  return CRACK_DEPTH + (TUNING.rifts.depth - CRACK_DEPTH) * smoothstep((hw - COLLIDE_HW) / 0.5)
}

const carved = { drop: 0, share: 0 }
/** How far the ground at (x, z) is cut below its surface (m; negative on the raised lip), and the share of the depth (0..1, 1 = floor) for the tint. Returns a shared object (no allocation). */
export function riftCarve(seed: number, x: number, z: number): { drop: number; share: number } {
  carved.drop = 0; carved.share = 0
  const s = setFor(seed), bin = binAt(s, x, z, s.carve)
  if (!bin) return carved
  const K = TUNING.rifts, near = nearest(bin, x, z), t = near.t
  if (t < K.floorShare) { carved.drop = crackDepth(near.hw); carved.share = 1 }
  else if (t < 1) { const u = (t - K.floorShare) / (1 - K.floorShare), f = 1 - u ** K.wallPower; carved.drop = crackDepth(near.hw) * f; carved.share = f }
  else if (t < 1 + K.lipShare) carved.drop = -K.lipHeight * Math.sin(Math.PI * (t - 1) / K.lipShare)
  return carved
}

/** The ground height `h` at (x, z) with any rift cut in (the base part of `riftsInto`; tests). */
export function applyRifts(seed: number, x: number, z: number, h: number): number {
  const p = { base: h, still: 0 }
  riftsInto(seed, x, z, p, false)
  return p.base
}

/** Q681: the ground's parts at (x, z) with any rift cut in (the drop goes to the base); `still` raises the still weight: full inside the lip, easing to 0 over TUNING.sand.stillRamp beyond it. `bins` hold the segments within REACH (48 m) past the lip, so the ramp must stay <= REACH (tuning.ts says so; test/sandDrift.test.ts checks it). */
export function riftsInto(seed: number, x: number, z: number, p: { base: number; still: number }, still: boolean): void {
  p.base -= riftCarve(seed, x, z).drop
  if (!still || p.still >= 1) return
  const s = setFor(seed), bin = binAt(s, x, z, s.bins)
  if (!bin) return
  const lip = 1 + TUNING.rifts.lipShare, ramp = TUNING.sand.stillRamp
  let d = Infinity
  for (const g of bin) {
    const u = Math.max(0, Math.min(1, ((x - g.x0) * g.dx + (z - g.z0) * g.dz) / g.len2))
    const hw = g.h0 + (g.h1 - g.h0) * u
    if (hw < 0.5) continue
    const px = x - g.x0 - g.dx * u, pz = z - g.z0 - g.dz * u
    d = Math.min(d, Math.sqrt(px * px + pz * pz) - hw * lip)
  }
  if (d < ramp) p.still = Math.max(p.still, d <= 0 ? 1 : 1 - smoothstep(d / ramp))
}

/** Is (x, z) within `margin` metres of a rift's edge (its half-width plus the margin from the centre line)? Routes, props and the saved run use it. */
export function riftNear(seed: number, x: number, z: number, margin = 0): boolean {
  const s = setFor(seed)
  if (!s.list.length) return false
  const extra = Math.ceil(Math.max(0, margin - REACH) / CELL)
  for (let dz = -extra; dz <= extra; dz++)
    for (let dx = -extra; dx <= extra; dx++) {
      const bin = binAt(s, x + dx * CELL, z + dz * CELL, s.bins)
      if (!bin) continue
      for (const g of bin) {
        const u = Math.max(0, Math.min(1, ((x - g.x0) * g.dx + (z - g.z0) * g.dz) / g.len2))
        const hw = g.h0 + (g.h1 - g.h0) * u
        if (hw >= 0.5 && Math.hypot(x - g.x0 - g.dx * u, z - g.z0 - g.dz * u) < hw + margin) return true
      }
    }
  return false
}

/** The solid circles of the seed's rifts: one per centre-line point at least COLLIDE_HW wide (r = the half-width, so the ship stops at the top of the wall), a group per rift (the hit uses the blend of the normals, so it slides smoothly along the lip). Narrower tips are cracks the ship may cross (`crackDepth` keeps them shallow). */
export function riftColliders(seed: number): Collider[] {
  const out: Collider[] = []
  for (const r of getRifts(seed)) {
    const group = hashString(`rift,${seed},${r.index}`)
    for (let i = 0; i < r.x.length; i++) if (r.hw[i]! >= COLLIDE_HW) out.push({ x: r.x[i]!, z: r.z[i]!, r: r.hw[i]!, kind: 'rift', group })
  }
  return out
}

/** Darkens a ground colour toward the floor's near-black red-brown by the carve's share (^1.5, up to 85 %) and lightens the lip a little (up to 8 %). Writes into `c`. */
const FLOOR: readonly [number, number, number] = [0.093, 0.056, 0.049] // hsl(0.03, 0.3, 0.07)
export function riftTint(seed: number, x: number, z: number, c: { r: number; g: number; b: number }): void {
  const k = riftCarve(seed, x, z) // (one scan: no bin means no drop and no share, so nothing is tinted)
  if (k.share > 0) {
    const f = k.share ** 1.5 * 0.85
    c.r += (FLOOR[0] - c.r) * f; c.g += (FLOOR[1] - c.g) * f; c.b += (FLOOR[2] - c.b) * f
  } else if (k.drop < 0) {
    const f = 0.08 * (-k.drop / TUNING.rifts.lipHeight)
    c.r += (1 - c.r) * f; c.g += (1 - c.g) * f; c.b += (1 - c.b) * f
  }
}
