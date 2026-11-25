// Q715 Edith (Harold's statue, slice 1: the ground and the place). A 5 m statue stands in the open drifting dunes a fair sail from Harold's
// village, her head 0.5 m under the lowest the normal dunes ever leave there, so the normal drift alone never shows her. A second, much slower
// SWELL of sand (a local dip, 0 at rest) breathes over her: its low point comes every `every` dune passes and always lands on a normal trough,
// and only then does she stand out of the sand (up to 80 %, half or more for about 4 minutes); at the two troughs between, her head peeks out for 2-3 minutes.
// Deterministic from the seed and the sand time (never the clock), so a player can learn WHEN by watching her head come and go.
//   swell(x, z, t) = depth * w(r) * ramp(t) * dip(t); w = 1 inside `inner`, smoothstep down to 0 at `reach`; ramp = smoothstep(t / Tc) (0 at
//   rest: the world as it was made, golden / layouts / world pins, is untouched); dip = (1 + cos(2 pi (t - tPeak) / P)) / 2, P = every * Tc,
//   Tc = the time one dune wavelength takes to pass; tPeak = Tc (phi + 1 + j0): phi = the dunes' phase at her place (so every peak is a trough), j0 from the seed.
// terrain.ts heightAtTime subtracts the swell while the sand has moved (t > 0); src/sim/sandMesh.ts does the same for the drawn chunks.
// The place is found once per seed (cached), at rest, with a guard against re-entry (placing her reads the ground; a read past rest during that sees no swell).
// props.ts lays out no prop in her bowl (`inEdithBowl`); this module must never import props.ts (terrain.ts imports it: props.ts would load before lighthouses.ts).
// Pure: no engine, no DOM. Nothing here may be called at import time (terrain.ts imports this module, and this imports the world).
import { haroldVillageIndex } from './cast.ts'
import { getRoutes, inLane, isOpenBoat, laneSegments } from './routes.ts'
import { stream } from './rng.ts'
import { scatterFinds } from './finds.ts'
import { strandedSites } from './stranded.ts'
import { groundFloorAt, heightParts, sandPhaseAt, withSandTime } from './terrain.ts'
import { TUNING } from './tuning.ts'
import { getWorld } from './world.ts'

export interface EdithSite {
  x: number
  z: number
  /** The way she faces (yaw, rad). */
  face: number
  /** The world height of her head's top and of her plinth's bottom (m): top = the ground's floor at her centre - `under`, base = top - `height`. */
  top: number
  base: number
  /** frac(the dunes' phase at rest at her centre): a normal trough passes her at sand times Tc (phi + k). */
  phi: number
  /** Which of the `every` troughs in a swell period is its low point (0..every-1, from the seed). */
  j0: number
}

const smoothstep = (t: number): number => t * t * (3 - 2 * t)
const clamp01 = (v: number): number => Math.max(0, Math.min(1, v))

/** The swell's weight at `r` m from her centre: 1 inside `inner`, easing to 0 at `reach`. */
export function edithWeight(r: number): number {
  const E = TUNING.edith
  return r <= E.inner ? 1 : r >= E.reach ? 0 : 1 - smoothstep((r - E.inner) / (E.reach - E.inner))
}

/** Seconds for one dune wavelength to pass (960 s at 28 m a day). */
export const dunePeriod = (): number => 1 / sandPhaseAt(1)
/** Seconds from one swell low point to the next. */
export const swellPeriod = (): number => TUNING.edith.every * dunePeriod()
/** The sand time of her first swell low point (always after the ramp is done). */
export const firstPeak = (s: Pick<EdithSite, 'phi' | 'j0'>): number => dunePeriod() * (s.phi + 1 + s.j0)

/** The swell's strength at sand time `t` (0..1: ramp x dip); 0 at rest. */
export function edithDip(s: Pick<EdithSite, 'phi' | 'j0'>, t: number): number {
  if (!(t > 0)) return 0
  const tc = dunePeriod(), ramp = smoothstep(clamp01(t / tc))
  return ramp * 0.5 * (1 + Math.cos(2 * Math.PI * (t - firstPeak(s)) / swellPeriod()))
}

/** The next swell low point at or after sand time `t`. */
export function nextPeak(s: Pick<EdithSite, 'phi' | 'j0'>, t: number): number {
  const p = swellPeriod(), t0 = firstPeak(s)
  return t <= t0 ? t0 : t0 + Math.ceil((t - t0) / p) * p
}

/** Is (x, z) within `extra` m of her swell's reach? (Storm finds keep out: nothing new is dropped in the bowl.) */
export function nearEdith(seed: number, x: number, z: number, extra = 0): boolean {
  const s = edithSite(seed)
  return !!s && Math.hypot(s.x - x, s.z - z) < TUNING.edith.reach + extra
}

// ---- the place ----
const cache = new Map<number, { key: string; world: object; site: EdithSite | undefined }>()
let finding = false, reentries = 0, finds = 0, checks = 0
/** How many swell reads came while her place was being found (they then see no swell): must stay 0 (a test checks it). */
export const edithReentryCount = (): number => reentries
/** How many times her place was looked for (tests: proves the cache holds). */
export const edithFindCount = (): number => finds

const keyOf = (): string => JSON.stringify([TUNING.edith, TUNING.world.size, TUNING.terrain.duneWavelength])

/** The seed's Edith, or undefined (a world with one village, or no open drifting dunes that pass every rule). Cached per seed, tuning and world: the tuning / world check runs once in 1024 calls
 *  (a JSON.stringify), or always with `fresh` (main.ts after a world rebuild, so she is found there and not inside a later height read). */
export function edithSite(seed: number, fresh = false): EdithSite | undefined {
  const hit = cache.get(seed)
  if (hit && !fresh && (++checks & 1023) !== 0) return hit.site
  const world = getWorld(seed), key = keyOf()
  if (hit && hit.key === key && hit.world === world) return hit.site
  if (finding) { reentries++; return undefined }
  finding = true
  try { finds++; const site = withSandTime(0, () => placeEdith(seed)); cache.set(seed, { key, world, site }); return site } finally { finding = false }
}

/** The most the swell has taken at her (0..1, the dip's highest) over sand times t0..t: a heavy item settles that deep, never deeper than the sand has been. */
export function edithDipMax(s: Pick<EdithSite, 'phi' | 'j0'>, t0: number, t: number): number {
  const a = Math.max(0, t0), b = Math.max(a, t), pk = nextPeak(s, a)
  let m = Math.max(edithDip(s, a), edithDip(s, b))
  if (pk <= b) m = Math.max(m, edithDip(s, pk))
  if (a < dunePeriod()) for (let k = 1; k < 16; k++) m = Math.max(m, edithDip(s, a + (Math.min(b, dunePeriod()) - a) * k / 16)) // (during the ramp the product can peak inside the interval: sampled)
  return m
}

/** The swell (m, >= 0) to take off the ground at (x, z) at sand time `t`; 0 at rest, outside her reach and while her place is being found. terrain.ts calls it on every height read past rest: keep it cheap. */
export function edithSwell(seed: number, x: number, z: number, t: number): number {
  if (!(t > 0)) return 0
  if (finding) { reentries++; return 0 }
  const s = edithSite(seed)
  if (!s) return 0
  const R = TUNING.edith.reach, dx = x - s.x, dz = z - s.z
  if (dx > R || dx < -R || dz > R || dz < -R) return 0
  const w = edithWeight(Math.sqrt(dx * dx + dz * dz))
  return w > 0 ? TUNING.edith.depth * w * edithDip(s, t) : 0
}

/** Does every point of the swell's disc drift fully (no still zone anywhere, gainMove >= `fullDrift`)? Centre and rings of 8 at `inner` and `reach`. */
function fullyDrifting(seed: number, x: number, z: number): boolean {
  const E = TUNING.edith
  const ok = (px: number, pz: number): boolean => { const p = heightParts(seed, px, pz); return p.gainStill < 1e-6 && p.gainMove >= E.fullDrift }
  if (!ok(x, z)) return false
  for (const r of [E.inner, E.reach]) for (let i = 0; i < 8; i++) if (!ok(x + Math.cos(i * Math.PI / 4) * r, z + Math.sin(i * Math.PI / 4) * r)) return false
  return true
}

/** Would a prop of radius `r` at (x, z) lose more than `propSwell` m of sand from under it to her swell? props.ts `layoutTile` lays out nothing there, so her bowl is empty (a rock
 *  stands on the ground's floor and a light prop on the ground at rest, which both know nothing of the swell). `site` = edithSite(seed), looked up once per tile by the caller. */
export function inEdithBowl(site: Pick<EdithSite, 'x' | 'z'> | undefined, x: number, z: number, r = 0): boolean {
  if (!site) return false
  const E = TUNING.edith, d = Math.hypot(site.x - x, site.z - z) - r
  return d < E.reach && E.depth * edithWeight(Math.max(0, d)) > E.propSwell
}

/** Her place: every point of a `grid` m lattice `minDist`..`maxDist` m from Harold's village that is open to boats, clear of the home dock, the scatter finds and the stranded camps (and their
 *  still zones) and fully drifting over the whole swell; of those, the ones clear of every village by `villageClear[k]` and off the trade lanes by `laneClear[k]` (the first rung k of the ladder
 *  that has any: a world whose open dunes all carry lanes relaxes, never the empty bowl), picked by the 'edith' stream (props.ts lays out no prop in her bowl). Read at rest (inside withSandTime(0)). */
function placeEdith(seed: number): EdithSite | undefined {
  const E = TUNING.edith, world = getWorld(seed), hv = haroldVillageIndex(world.villages)
  if (hv < 0) return undefined
  const rng = stream(seed, 'edith'), j0 = Math.floor(rng() * E.every) % E.every
  const half = TUNING.world.size / 2, h = world.villages[hv]!.village, home = world.villages[0]!.village.dock, lim = half - TUNING.world.rimWidth - E.reach
  const segs = laneSegments(getRoutes(seed), -half, -half, half, half, 0), finds = scatterFinds(seed), camps = strandedSites(seed)
  const campClear = E.reach + TUNING.sand.campStill + TUNING.sand.stillRamp
  const pool: { x: number; z: number; dv: number }[] = []
  for (let x = Math.ceil(-lim / E.grid) * E.grid; x <= lim; x += E.grid) for (let z = Math.ceil(-lim / E.grid) * E.grid; z <= lim; z += E.grid) {
    const d = Math.hypot(x - h.cx, z - h.cz)
    if (d < E.minDist || d > E.maxDist) continue
    if (Math.hypot(home.x - x, home.z - z) < TUNING.finds.homeClear) continue
    if (finds.some((f) => Math.hypot(f.x - x, f.z - z) < E.findClear)) continue
    if (camps.some((c) => Math.hypot(c.x - x, c.z - z) < campClear)) continue
    const dv = Math.min(...world.villages.map((v) => Math.hypot(v.village.cx - x, v.village.cz - z)))
    if (dv < E.villageClear[E.villageClear.length - 1]!) continue
    if (!isOpenBoat(seed, x, z) || !fullyDrifting(seed, x, z)) continue
    pool.push({ x, z, dv })
  }
  for (let k = 0; k < E.villageClear.length; k++) {
    const rung = pool.filter((p) => p.dv >= E.villageClear[k]! && !inLane(segs, p.x, p.z, E.laneClear[k]!))
    if (!rung.length) continue
    const p = rung[Math.floor(rng() * rung.length)]!
    const top = groundFloorAt(seed, p.x, p.z) - E.under, phase0 = heightParts(seed, p.x, p.z).phase0
    return { x: p.x, z: p.z, face: rng() * Math.PI * 2, top, base: top - E.height, phi: phase0 - Math.floor(phase0), j0 }
  }
  return undefined
}

/** How much of her stands out of the sand at ground height `ground` under her (0 = hidden, 1 = all of her). */
export const edithShown = (s: Pick<EdithSite, 'top'>, ground: number): number => clamp01((s.top - ground) / TUNING.edith.height)
