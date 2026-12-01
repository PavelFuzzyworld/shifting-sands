// Procedural height. The world is four biomes blended by weight (biomes.ts): dunes (wind-aligned, the original function,
// unchanged), flats (low and gentle), badlands (terraced mesas) and green (soft rolling hills), plus a rim that rises at the
// edge of the bounded world (rim.ts) and flat village pads. A scene can force plain dunes with `biome: 'dunes'` in its override.
import { fbm } from './noise.ts'
import { TUNING } from './tuning.ts'
import { BIOME_COUNT, biomeWeightsAt } from './biomes.ts'
import { rimRise } from './rim.ts'
import { islandsInto } from './islands.ts'
import { riftsInto } from './rifts.ts'
import { outcropsInto } from './outcrops.ts'
import { strandedSites } from './stranded.ts'
import { edithDipMax, edithSwell, edithWeight, edithSite } from './edith.ts'

/** The highest the ground gets (m): badlands terraces and the rim. Chunk height maps are normalised by it. */
export const MAX_HEIGHT = 26

export type TerrainTuning = typeof TUNING.terrain
/** A scene's terrain: TUNING.terrain values laid over the real ones, and `biome: 'dunes'` to use the plain dunes everywhere (no biomes, no rim terrain and no rim push: `plainDunes()`). */
export type TerrainOverride = Partial<TerrainTuning> & { biome?: 'dunes' }
let override: TerrainOverride | undefined

/** A test scene's terrain shape (e.g. flat ground) laid over TUNING.terrain without touching it, so the tuning panel's
 *  values and saves stay as they are. Pass undefined to clear it. */
/** Counts every `setTerrainOverride` (a cache of heights asks whether the ground's shape changed). */
let overrideGen = 0
export const terrainGeneration = (): number => overrideGen
export function setTerrainOverride(o: TerrainOverride | undefined): void {
  overrideGen++
  override = o && Object.keys(o).length ? o : undefined
}

/** Is a scene's `biome: 'dunes'` override on? Then there are no biomes and no rim (so no rim push either). */
export const plainDunes = (): boolean => override?.biome === 'dunes'

/** A village's flat pad: the ground is TUNING.village.baseHeight within padRadius (+ `extra`, Q300: the big villages' wider pad) of (x, z), blending into the dunes over padBlend. */
export interface Pad { x: number; z: number; extra?: number }
let pads: readonly Pad[] = []

/** The pads in force (the game sets the home village's; test scenes near the origin have none, so their ground is unchanged). */
export function setPads(p: readonly Pad[]): void {
  pads = p
}

const smoothstep = (t: number): number => t * t * (3 - 2 * t)

const clamp01 = (v: number): number => Math.max(0, Math.min(1, v))
const W4: number[] = [0, 0, 0, 0]

/** The terrain tuning in force (a scene's override over TUNING.terrain). */
const tt = <K extends keyof TerrainTuning>(k: K): number => (override?.[k] ?? TUNING.terrain[k]) as number

/** The dunes' sawtooth at a phase (troughs at whole numbers; the crest at windwardShare, or a little upwind of it with `duneRound`): 0..duneHeight. Q681: the part of the
 *  ground that drifts. Gentle windward side, steeper lee (which faces +v, downwind). */
export function duneProfile(phase: number): number {
  const ws = tt('windwardShare'), k = tt('duneRound')
  if (!(k > 0)) { const f = phase - Math.floor(phase); return Math.pow(f < ws ? f / ws : (1 - f) / (1 - ws), tt('duneSharpness')) * tt('duneHeight') }
  // (Pavel 2026-11-25: jagged lines along the seams once the dunes moved: the crest and the trough are sharp corners, which the 2 m terrain grid draws as a crawling staircase.) Both corners are
  // rounded by a quadratic fillet `duneRound` wide (in the sawtooth's own units), then shifted so the trough is still exactly 0 at whole phases (the burial's
  // profileMin relies on that): with a = up slope 1/ws, b = down slope 1/(1-ws), p = (a - b) / 2, q = a + b, the trough fillet's lowest point sits -2pk/q^2 off its corner (the phase is shifted by that, so it lands on whole phases) and the crest fillet's highest +2pk/q^2 off its corner (about 1.3 m upwind of windwardShare); both lie `lo` inside the sharp corners, and the faces drop by off x slope -/+ lo (windward about 0.3 m, lee about 0.7 m at 0.25) and k/4 - kp^2/q^2 inside them.
  const a = 1 / ws, b = 1 / (1 - ws), p = (a - b) / 2, q = a + b, off = -2 * p * k / (q * q), lo = k / 4 - k * p * p / (q * q)
  const g = phase + off, f = g - Math.floor(g)
  const smin = (u: number, v: number): number => { const h = Math.max(k - Math.abs(u - v), 0) / k; return Math.min(u, v) - h * h * k / 4 }
  const smax = (u: number, v: number): number => { const h = Math.max(k - Math.abs(u - v), 0) / k; return Math.max(u, v) + h * h * k / 4 }
  const raw = smax(smax(smin(f * a, (1 - f) * b), -f * b), (f - 1) * a)
  return Math.pow(Math.min(1, Math.max(0, raw - lo)), tt('duneSharpness')) * tt('duneHeight') // (shifted, never stretched: no face gets steeper than the sharp profile's; the crest comes out 2 lo lower)
}

/** The original wind-aligned dunes, split (Q681): the sawtooth's phase at rest goes to `out.phase0`, the static undulation is returned. */
function dunesSplit(seed: number, x: number, z: number, windAngle: number, out: HeightParts): number {
  const c = Math.cos(windAngle), s = Math.sin(windAngle)
  const u = x * c + z * s
  const v = -x * s + z * c
  const warp = fbm(seed, u / 220, v / 220, 2)
  out.phase0 = v / tt('duneWavelength') + 0.35 * warp
  return fbm(seed + 7, x / tt('undulationScale'), z / tt('undulationScale'), 3) * tt('undulationHeight')
}

const flatsAt = (seed: number, x: number, z: number): number =>
  Math.max(0, TUNING.biome.flatsBase + (fbm(seed + 21, x / 110, z / 110, 3) - 0.5) * TUNING.biome.flatsRelief)

/** Terraces: a slow noise is cut into mesaCount flat steps joined by smooth risers. */
function badlandsAt(seed: number, x: number, z: number): number {
  const B = TUNING.biome
  const tt = clamp01((fbm(seed + 31, x / 240, z / 240, 3) - 0.3) / 0.4) * B.mesaCount
  const ft = Math.floor(tt)
  const stepped = ft + smoothstep(clamp01((tt - ft - (1 - B.riserShare)) / B.riserShare))
  return Math.max(0, 0.4 + stepped * B.mesaStep + (fbm(seed + 37, x / 25, z / 25, 2) - 0.5) * 0.6)
}

const greenAt = (seed: number, x: number, z: number): number =>
  Math.max(0, 0.5 + fbm(seed + 41, x / 130, z / 130, 3) * TUNING.biome.hillHeight)

// ---- Q681: the shifting dunes ----
// After the biome blend every step of the height is affine in h at a fixed (x, z) (islands h*(1-a)+b, rifts h-drop, outcrops and
// village pads h+(base-h)w, the rim +rise), so the ground is base + gain * duneProfile(phase) under MAX_HEIGHT. The sawtooth
// drifts downwind (+v) with the sand time: phase = phase0 - drift / wavelength. Near villages, islands, outcrops, rifts and
// stranded camps the drift is blended OUT (`still`, 0..1): there the dunes keep their rest shape, so nothing built drowns.

/** The ground at (x, z) split into its parts (Q681): height = min(MAX_HEIGHT, base + gainStill * D(phase0) + gainMove * D(phase0 - drift / wavelength)), D = `duneProfile`. */
export interface HeightParts { base: number; gainStill: number; gainMove: number; phase0: number }
interface Work extends HeightParts { gain: number; still: number }

let sandT = 0
/** The sand time (s of world time since the world began) that `heightAt` reads. From Q681 slice 4 the game sets it once per world tick; until then only `?sand=` and the `setSand` hook move it. */
export function setSandTime(t: number): void { sandT = t }
export const sandTime = (): number => sandT
/** Runs `fn` with the sand time at `t` (tests, and layout code that must see the ground at rest). */
export function withSandTime<T>(t: number, fn: () => T): T {
  const was = sandT
  sandT = t
  try { return fn() } finally { sandT = was }
}
/** How far (m, downwind) the dunes have moved at sand time `t`. */
export const sandDriftAt = (t: number): number => t * TUNING.sand.driftPerDay / TUNING.day.length
/** The phase shift of the sawtooth at sand time `t` (the drift in wavelengths). */
export const sandPhaseAt = (t: number): number => sandDriftAt(t) / tt('duneWavelength')

/** Scratch records, one per nesting depth: placing an outcrop or a stranded camp reads the ground from inside a `heightAt` call. */
const STACK: Work[] = []
let depth = 0
/** Lazily found stranded camps per seed (a still zone each), read at rest so finding them never recurses into the drift. */
let camps: { seed: number; key: string; at: readonly { x: number; z: number }[] } | undefined
let campChecks = 0
let findingCamps = false
let campReentries = 0, campFinds = 0
/** How many still-zone reads came while the stranded camps were being found (they then skip the camps): must stay 0 (a test checks it). */
export const campReentryCount = (): number => campReentries
/** How many times the stranded camps were looked up (tests: proves the lookup ran). */
export const campFindCount = (): number => campFinds

/** Still weight from a distance past a feature's edge: 1 up to the edge, easing to 0 over TUNING.sand.stillRamp. */
const stillPast = (d: number): number => (d <= 0 ? 1 : d >= TUNING.sand.stillRamp ? 0 : 1 - smoothstep(d / TUNING.sand.stillRamp))

/** Fills W for (x, z). `wantStill` computes the still weight (only needed while the sand has drifted). */
function partsInto(seed: number, x: number, z: number, windAngle: number, wantStill: boolean): Work {
  const W = (STACK[depth] ??= { base: 0, gain: 0, still: 0, gainStill: 0, gainMove: 0, phase0: 0 })
  depth++
  try { return fill(W, seed, x, z, windAngle, wantStill) } finally { depth-- }
}

function fill(W: Work, seed: number, x: number, z: number, windAngle: number, wantStill: boolean): Work {
  W.still = 0
  if (plainDunes()) { W.base = dunesSplit(seed, x, z, windAngle, W); W.gain = 1 }
  else {
    const w = biomeWeightsAt(seed, x, z, W4)
    let base = 0
    W.gain = 0; W.phase0 = 0
    for (let k = 0; k < BIOME_COUNT; k++) {
      const wk = w[k]!
      if (wk < 0.001) continue
      if (k === 0) { base += wk * dunesSplit(seed, x, z, windAngle, W); W.gain = wk }
      else base += wk * (k === 1 ? flatsAt(seed, x, z) : k === 2 ? badlandsAt(seed, x, z) : greenAt(seed, x, z))
    }
    W.base = base + rimRise(x, z)
    const still = wantStill && W.gain > 0
    islandsInto(seed, x, z, W, still) // islands (Q215): relief damped, plateau added, before the village pads
    riftsInto(seed, x, z, W, still) // rifts (Q258): the canyons cut below the surface, also before the pads (which keep them away)
    outcropsInto(seed, x, z, W, still) // rock villages (Q286): the ground flattened to the outcrop's base
    if (still && W.still < 1) {
      if (!camps || camps.seed !== seed || (++campChecks & 1023) === 0) { // (the key is a JSON.stringify: checked once in a while, as the islands do)
        const key = JSON.stringify([TUNING.stranded, TUNING.world.size])
        if ((!camps || camps.seed !== seed || camps.key !== key) && findingCamps) campReentries++
        else if (!camps || camps.seed !== seed || camps.key !== key) {
          findingCamps = true // (placing the camps builds the world: any still-zone read from inside it would come back here. Layout code reads heightAtRest, which needs no still zones, so nothing should; this guard only stops a loop)
          try { campFinds++; camps = { seed, key, at: withSandTime(0, () => strandedSites(seed)) } } finally { findingCamps = false }
        }
      }
      const R = TUNING.sand.campStill + TUNING.sand.stillRamp
      if (camps?.seed === seed) for (const c of camps.at) { const dx = x - c.x, dz = z - c.z, d2 = dx * dx + dz * dz; if (d2 < R * R) W.still = Math.max(W.still, stillPast(Math.sqrt(d2) - TUNING.sand.campStill)) }
    }
  }
  const V = TUNING.village, still = wantStill && W.gain > 0, reach = still ? TUNING.sand.stillRamp : 0
  for (const p of pads) {
    const d = Math.hypot(x - p.x, z - p.z), pr = V.padRadius + (p.extra ?? 0)
    if (d >= pr + V.padBlend + reach) continue
    if (still) W.still = Math.max(W.still, stillPast(d - pr - V.padBlend))
    if (d >= pr + V.padBlend) continue
    const w = d <= pr ? 1 : 1 - smoothstep((d - pr) / V.padBlend)
    W.base += (V.baseHeight - W.base) * w
    W.gain *= 1 - w
  }
  W.gainStill = W.gain * W.still
  W.gainMove = W.gain - W.gainStill
  return W
}

/** The ground at (x, z) at sand time `t` (m). Deterministic. */
export function heightAtTime(seed: number, x: number, z: number, t: number, windAngle = 0.5): number {
  const dp = t === 0 ? 0 : sandPhaseAt(t)
  const sw = dp === 0 || plainDunes() ? 0 : edithSwell(seed, x, z, t) // (Q715: Edith's slow swell, 0 at rest; a scene's plain dunes have none. BEFORE partsInto: finding her place reads the ground and would overwrite its scratch record)
  const p = partsInto(seed, x, z, windAngle, dp !== 0)
  if (p.gain === 0) return Math.min(MAX_HEIGHT, p.base - sw)
  const d0 = duneProfile(p.phase0)
  if (dp === 0) return Math.min(MAX_HEIGHT, p.base + p.gain * d0)
  if (p.gainMove === 0) return Math.min(MAX_HEIGHT, p.base + p.gain * d0 - sw)
  return Math.min(MAX_HEIGHT, p.base + p.gainStill * d0 + p.gainMove * duneProfile(p.phase0 - dp) - sw)
}

/** World height in metres at (x, z) for a seed, at the current sand time (`setSandTime`). Deterministic. */
export function heightAt(seed: number, x: number, z: number, windAngle = 0.5): number {
  return heightAtTime(seed, x, z, sandT, windAngle)
}

/** The ground as the world was made (sand time 0): every layout decision (where things are placed) reads this, so a layout never depends on when its tile was first streamed in. */
export const heightAtRest = (seed: number, x: number, z: number): number => heightAtTime(seed, x, z, 0)

/** The parts of the ground at (x, z), with the still weights in force (Q681: chunk meshes cache them and re-evaluate only the drift). A fresh object. */
export function heightParts(seed: number, x: number, z: number): HeightParts {
  const p = partsInto(seed, x, z, 0.5, true)
  return { base: p.base, gainStill: p.gainStill, gainMove: p.gainMove, phase0: p.phase0 }
}

/** The lowest the ground ever gets at (x, z): the moving sawtooth at a trough (0). Landscape (rocks) stands on this. */
export function groundFloorAt(seed: number, x: number, z: number): number {
  const p = partsInto(seed, x, z, 0.5, true)
  return Math.min(MAX_HEIGHT, p.base + (p.gainStill > 0 ? p.gainStill * duneProfile(p.phase0) : 0))
}

/** The lowest the sawtooth reaches while its phase runs from `a` down to `b` (b <= a): 0 once a trough (a whole number) is passed, else the lower end (the profile is single-peaked within a period). */
export function profileMin(a: number, b: number): number {
  if (a - b >= 1 || Math.floor(a) !== Math.floor(b) || b === Math.floor(b)) return 0
  return Math.min(duneProfile(a), duneProfile(b))
}

/** Where a heavy item dropped at (x, z) at sand time `t0` rests at sand time `t` (>= t0): on the lowest the surface has been there since t0 (it sinks as the sand under it blows away, and stays when sand piles over it). */
export function settledGround(seed: number, x: number, z: number, t0: number, t: number): number {
  const e = t > 0 && !plainDunes() ? edithSite(seed) : undefined, w = e ? edithWeight(Math.hypot(x - e.x, z - e.z)) : 0, sw = e && w > 0 ? TUNING.edith.depth * w * edithDipMax(e, t0, t) : 0 // (Q715: in Edith's bowl an item settles as low as her swell has taken the sand since it was dropped; looked up BEFORE partsInto, whose scratch record a first lookup would overwrite)
  const p = partsInto(seed, x, z, 0.5, true)
  const still = p.gainStill > 0 ? p.gainStill * duneProfile(p.phase0) : 0
  if (p.gainMove === 0) return Math.min(MAX_HEIGHT, p.base + still - sw)
  const lo = profileMin(p.phase0 - sandPhaseAt(t0), p.phase0 - sandPhaseAt(Math.max(t0, t)))
  return Math.min(MAX_HEIGHT, p.base + still + p.gainMove * lo - sw)
}

/** How deep (m, >= 0) sand lies at sand time `t` over a heavy item dropped at (x, z) at `t0`. */
export const coverAt = (seed: number, x: number, z: number, t0: number, t: number): number =>
  Math.max(0, heightAtTime(seed, x, z, t) - settledGround(seed, x, z, t0, t))

/** A height grid of `n`×`n` samples over a square starting at (x0, z0), `step` metres apart. Row 0 is the lowest z. */
export function heightGrid(seed: number, x0: number, z0: number, n: number, step: number): number[][] {
  const rows: number[][] = []
  for (let r = 0; r < n; r++) {
    const row: number[] = []
    for (let c = 0; c < n; c++) row.push(heightAt(seed, x0 + c * step, z0 + r * step))
    rows.push(row)
  }
  return rows
}
