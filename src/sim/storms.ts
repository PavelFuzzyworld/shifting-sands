// Moving dust storms (Q439): simulated agents, not a function of the clock (decisions.md Q293). Pure: no engine, no DOM.
// A storm is a wobbly ellipse (long axis along its heading) with a full-strength core and a soft edge. It is born upwind of the player (aimed so it often reaches a still ship), drifts
// at its own speed with its heading easing toward the wind, grows over the first share of its life, shrinks away over the last, and is removed when it is over or far away. At most one lives at a time.
// Q518 (Pavel, 2026-11-20: "can this zone have a perpetual sand storm here?"): besides these, `Storms.region` is ONE perpetual storm that fills the pirate line's cut-off region (src/sim/pirateLine.ts): it never moves,
// grows, dies or is warned about, is not in `list` (so it never counts against the one-at-a-time birth rule, is never removed by `farKill` and is never saved: it is a fixed fact of the seed), has strength 0 on the line growing to 1
// `STORM_EDGE` m inside it, and is seen from outside as a wall of puffs along the line. Every reader below takes it into account.
// `strength` 0..1 at a point is what the game turns into fog, tint and fast motes. The player is warned TUNING.storms.warnHours game hours (`warnSeconds`) before one reaches them; it shows on the
// maps (an outline) only while its edge is in sight (dust cuts the range), and is gone at once when it is not. The random state is one saved xorshift32 (like src/sim/dust.ts) so a reload continues the same draws.
import { TUNING } from './tuning.ts'
import { hashString } from './rng.ts'
import { compass8 } from './waypoint.ts'
import { projectToShell, wallShade } from './stormLook.ts'
import { TIER_ORDER, furyAllowed, rollTier, tierIndex, tierSpec, type StormTier } from './stormTiers.ts'
import { cutOffRegion, inRegion, lineDistance, linePointInto, nearestOnLine, regionDepth, regionStormStrength, type Region } from './pirateLine.ts'

export interface Storm {
  id: number
  /** The centre (world m). */
  x: number
  z: number
  /** The heading (unit vector). */
  dx: number
  dz: number
  /** m/s. */
  speed: number
  /** The full radius (m) across its heading; along it x TUNING.storms.elong. */
  radius: number
  /** Seconds lived, and the whole life (s). */
  age: number
  life: number
  /** Phases of the two edge waves (rad). */
  p0: number
  p1: number
  /** The player has been warned about this one. */
  warned: boolean
  /** Where it was born (the path it uncovers finds along, Q440). */
  bornX: number
  bornZ: number
  /** Q558 S5: the tier (src/sim/stormTiers.ts); a storm saved before the tiers is a 'dust' storm. */
  tier: StormTier
  /** Q558 S5: a Fury has already carried the player's ship off (once per Fury; saved so a reload cannot lift the ship twice). */
  carried?: boolean
}
export interface Storms {
  v: 1
  list: Storm[]
  /** Seconds until the next birth may happen. */
  next: number
  /** xorshift32 state, never 0. */
  rng: number
  nextId: number
  /** Q518: the perpetual storm over the cut-off region (not saved, not in `list`; set by `withRegion` for a world that has one). */
  region?: Region
  /** Q558 S1: seconds of play time the perpetual storm has been simulated (not saved): its wall rolls with it, never with the clock. */
  regionAge?: number
  /** Q768 / Q772 S0: the perpetual storm's level: 1 = full (absent), eased down over the lighthouse scene to `TUNING.storms.regionLight` (a light storm stays); `liftRegion` removes it for good (the pirate base down, Utopia / the perfect world). Not saved itself: the story flags say which level a world loads at (`regionLevel`). */
  regionFade?: number
  /** Q772 S0: the level `dieRegion` started from (not saved). */
  regionDieFrom?: number
  /** Q558 S5: storms born so far, the play-time clock (s) and its value at the last Fury (-1 = none): the Fury spacing rule (src/sim/stormTiers.ts furyAllowed). Saved (v2); absent = 0 / 0 / -1. */
  born?: number
  clock?: number
  furyAt?: number
}

/** Gives `st` the perpetual storm of `seed`'s cut-off region (none for a seed without a line). Returns `st`. */
export function withRegion(st: Storms, seed: number): Storms { st.region = cutOffRegion(seed); return st }
/** Q768: how strong the perpetual storm is now, 0..1 (its lift fades it). */
export const regionK = (st: Pick<Storms, 'regionFade'>): number => Math.max(0, Math.min(1, st.regionFade ?? 1))
/** Q768: the perpetual storm is gone for good (the lift scene ended or was skipped). */
export function liftRegion(st: Storms): void { st.region = undefined; st.regionFade = undefined; st.regionAge = undefined; st.regionDieFrom = undefined }

/**
 * Q772 S0 (Pavel 2026-11-30: "let's keep just a light storm in place, even after the lighthouses are up"): how strong the perpetual storm is for a world's story flags, 0..1. 0 = gone: the pirate base is down (`baseDestroyed`), or both lights are lit in Utopia / the perfect world (which have no storm).
 * `TUNING.storms.regionLight` = the lighthouse scene has played (`stormLifted`): a light storm, passable, a thin wall, hiding nothing and with no map outline (it stays at or under 0.5, which `prepareStormHide` / `stormMarks` use as their limit). Otherwise 1 (full).
 */
export function regionLevel(f: { stormLifted?: boolean; baseDestroyed?: boolean }, allLit: boolean, perfect: boolean): number {
  if (f.baseDestroyed === true || (allLit && perfect)) return 0
  return f.stormLifted === true ? TUNING.storms.regionLight : 1
}
/** Q772 S0: the perpetual storm dying with the pirate base: `regionFade` eases down to 0 over `secs` (`t` = seconds so far), then the region is removed for good (`liftRegion`). Returns true once it is gone. */
export function dieRegion(st: Storms, t: number, secs: number): boolean {
  if (!st.region) return true
  const from = Math.min(1, st.regionFade ?? 1)
  if (st.regionDieFrom === undefined) st.regionDieFrom = from
  const k = secs > 0 ? Math.max(0, Math.min(1, t / secs)) : 1
  if (k >= 1) { liftRegion(st); return true }
  st.regionFade = st.regionDieFrom * (1 - k)
  return false
}

const TAU = Math.PI * 2
const smooth = (t: number): number => { const c = t <= 0 ? 0 : t >= 1 ? 1 : t; return c * c * (3 - 2 * c) }

/** The next float 0..1 of the storms' own random state. */
function draw(st: Storms): number {
  let x = st.rng >>> 0
  x ^= x << 13; x >>>= 0
  x ^= x >>> 17
  x ^= x << 5; x >>>= 0
  st.rng = x || 1
  return st.rng / 4294967296
}
const range = (st: Storms, lo: number, hi: number): number => lo + (hi - lo) * draw(st)

/** Seconds of play time between a storm's birth and the next one: one every day.length / perDay s, +- gapSpread. */
function gap(st: Storms): number {
  const K = TUNING.storms
  return (TUNING.day.length / K.perDay) * (1 + K.gapSpread * (2 * draw(st) - 1))
}

/** A new world's storms: none yet, the first may be born after TUNING.storms.firstDelay s; its own random state from the seed. */
export function newStorms(seed: number): Storms {
  return { v: 1, list: [], next: TUNING.storms.firstDelay, rng: (hashString(`${seed}:storms`) | 1) >>> 0, nextId: 1, born: 0, clock: 0, furyAt: -1 }
}

/** The warning's lead time in seconds: warnHours game hours of the day clock. */
export const warnSeconds = (): number => (TUNING.storms.warnHours * TUNING.day.length) / 24

/** How grown a storm is, 0..1, at an age: smooth up over the first `grow` share of its life, 1, smooth down over the last `die` share. */
function growthAt(s: Storm, age: number): number {
  const K = TUNING.storms, t = age / s.life
  const up = K.grow > 0 ? smooth(t / K.grow) : 1, down = K.die > 0 ? smooth((1 - t) / K.die) : 1
  return Math.min(up, down)
}
export const stormGrowth = (s: Storm): number => growthAt(s, s.age)
/** The radius now (m): half the full size when born, the full size grown. */
export const stormRadius = (s: Storm): number => s.radius * (0.5 + 0.5 * stormGrowth(s))

/** The edge's wobble factor at angle `th` (local frame). */
const edge = (s: Storm, th: number): number => 1 + TUNING.storms.edgeNoise * (0.6 * Math.sin(3 * th + s.p0) + 0.4 * Math.sin(5 * th + s.p1))

/** Strength 0..1 of storm `s` (grown to `k`, centred at cx, cz) at x, z. */
function strengthOf(s: Storm, k: number, cx: number, cz: number, x: number, z: number): number {
  const K = TUNING.storms, R = s.radius * (0.5 + 0.5 * k), T = tierSpec(s.tier), P = k * T.peak // (Q558 S5: the tier's peak strength and core)
  const ax = x - cx, az = z - cz
  const u = (ax * s.dx + az * s.dz) / (R * K.elong), v = (-ax * s.dz + az * s.dx) / R
  const h = Math.hypot(u, v)
  if (h === 0) return P
  const rho = h / edge(s, Math.atan2(v, u)), rc = Math.min(0.95, (K.core * T.core) / R)
  if (rho >= 1) return 0
  if (rho <= rc) return P
  return P * (1 - smooth((rho - rc) / (1 - rc)))
}

/** The strongest storm's strength 0..1 at x, z (0 with no storms). */
export function stormStrengthAt(st: Storms, x: number, z: number): number {
  let m = st.region ? regionStormStrength(st.region, x, z) * regionK(st) : 0
  for (let i = 0; i < st.list.length; i++) {
    const s = st.list[i]!
    const v = strengthOf(s, growthAt(s, s.age), s.x, s.z, x, z)
    if (v > m) m = v
  }
  return m
}

/** Q558 S4: the stormwind at a point, for the ship's physics: `s` the strongest strength 0..1 of the MOVING storms there, (dx, dz) the unit direction they travel, weighted by their strengths (0, 0 where none blows). The perpetual region storm (Q518) is NOT part of it (Pavel's decision via review: it does not touch the ship at all: no drift, speed cut, turn cut or wobble; its fog, light, sound and lit lanterns stay), EXCEPT for the sailboat alone (Q750, `zoneGale`). */
export interface Gale { s: number; dx: number; dz: number }
export function stormGale(st: Storms, x: number, z: number, out: Gale = { s: 0, dx: 0, dz: 0 }): Gale {
  let m = 0, wx = 0, wz = 0
  for (let i = 0; i < st.list.length; i++) {
    const q = st.list[i]!, v = strengthOf(q, growthAt(q, q.age), q.x, q.z, x, z)
    if (v > m) m = v
    wx += q.dx * v; wz += q.dz * v
  }
  const n = Math.hypot(wx, wz)
  out.s = m
  out.dx = n > 1e-9 ? wx / n : 0
  out.dz = n > 1e-9 ? wz / n : 0
  return out
}

/** Q750 (Pavel 2026-11-28: "Zone storm slows small boats"): inside the cut-off zone the perpetual region storm's wind acts on the SAILBOAT only (T1; the T2-T4 ships and the dinghy are untouched, as before), like a moving storm's core: top speed -35 % (15 -> 9.75 m/s, under the slowest line ship's 11) and the turn cut and wobble, with no drift (the region has no travel direction). It keeps the line unpassable for the one vessel that cannot fight it. `moving` = the moving storms' gale there (or none: the caller's exclusions); the result is the stronger of the two (its drift scaled to the moving storm's own share), or `moving` itself for any other vessel and outside the zone. Writes into `out`. */
export function zoneGale(st: Storms, x: number, z: number, vessel: string, moving: Gale | undefined, out: Gale): Gale | undefined {
  if (vessel !== 'sailboat' || !st.region) return moving
  const z0 = regionStormStrength(st.region, x, z) * regionK(st)
  if (z0 <= 0) return moving
  const m = moving ? moving.s : 0, dx = moving ? moving.dx : 0, dz = moving ? moving.dz : 0
  const k = m >= z0 ? 1 : m / z0
  out.s = Math.max(m, z0); out.dx = dx * k; out.dz = dz * k
  return out
}

export interface StormCtx { wind: { dx: number; dz: number }; player: { x: number; z: number }; spawn: boolean }
export interface StormEvents { born: Storm | undefined; died: Storm | undefined }
const events: StormEvents = { born: undefined, died: undefined }

function unit(w: { dx: number; dz: number }): void {
  const n = Math.hypot(w.dx, w.dz)
  if (n > 0) { ux = w.dx / n; uz = w.dz / n } else { ux = 1; uz = 0 }
}
let ux = 1, uz = 0 // scratch: the last unit vector from `unit` (no allocation)

/** Births one storm upwind of the player: lead seconds beyond the warning, aimed within +-aim x radius sideways, its edge at least spawnClear away. */
function birth(st: Storms, ctx: StormCtx): Storm {
  const K = TUNING.storms
  let speed = range(st, K.speedMin, K.speedMax), radius = range(st, K.radiusMin, K.radiusMax), life = range(st, K.lifeMin, K.lifeMax)
  const lead = range(st, K.leadMin, K.leadMax)
  const offset0 = 2 * draw(st) - 1, p0 = draw(st) * TAU, p1 = draw(st) * TAU
  // Q558 S5: the tier is drawn LAST, so the draws above are the old ones; it scales the size, speed and life (the Dust storm's multipliers are all 1)
  const hist = { born: st.born ?? 0, clock: st.clock ?? 0, furyAt: st.furyAt ?? -1 }
  const tier = rollTier(draw(st), furyAllowed(hist)), T = tierSpec(tier)
  speed *= T.speed; radius *= T.radius; life *= T.life
  const offset = offset0 * K.aim * radius
  unit(ctx.wind)
  const D = Math.max(K.spawnClear, speed * (warnSeconds() + lead)) + radius * K.elong
  const x = ctx.player.x - ux * D - uz * offset, z = ctx.player.z - uz * D + ux * offset
  const s: Storm = { id: st.nextId++, x, z, dx: ux, dz: uz, speed, radius, age: 0, life, p0, p1, warned: false, bornX: x, bornZ: z, tier }
  st.list.push(s)
  st.born = hist.born + 1
  if (tier === 'fury') st.furyAt = hist.clock
  st.next = gap(st)
  return s
}

/** Advances the storms by `dt` s of play time. The returned object is reused: read `born` / `died` at once. */
export function stepStorms(st: Storms, ctx: StormCtx, dt: number): StormEvents {
  events.born = undefined; events.died = undefined
  if (!(dt > 0)) return events
  const K = TUNING.storms
  if (st.region) st.regionAge = (st.regionAge ?? 0) + dt
  st.clock = (st.clock ?? 0) + dt
  unit(ctx.wind)
  const wx = ux, wz = uz
  for (let i = st.list.length - 1; i >= 0; i--) {
    const s = st.list[i]!
    // the heading eases toward the wind, never faster than `turn` rad/s
    const cross = s.dx * wz - s.dz * wx, dot = s.dx * wx + s.dz * wz
    const a = Math.atan2(cross, dot), t = Math.max(-K.turn * dt, Math.min(K.turn * dt, a))
    const c = Math.cos(t), sn = Math.sin(t)
    const nx = s.dx * c - s.dz * sn, nz = s.dx * sn + s.dz * c, n = Math.hypot(nx, nz) || 1
    s.dx = nx / n; s.dz = nz / n
    s.x += s.dx * s.speed * dt; s.z += s.dz * s.speed * dt
    s.age += dt
    if (s.age >= s.life || Math.hypot(s.x - ctx.player.x, s.z - ctx.player.z) > K.farKill) {
      events.died = s
      st.list[i] = st.list[st.list.length - 1]!
      st.list.pop()
    }
  }
  st.next -= dt
  if (K.enabled && ctx.spawn && st.next <= 0 && st.list.length === 0) events.born = birth(st, ctx)
  return events
}

/** Seconds until strength at x, z passes 0.05 along the storms' straight paths (0 = already; Infinity = not within `horizon` s). Walks 1 s steps: call it about once a second. */
export function stormArrival(st: Storms, x: number, z: number, horizon: number): number {
  let best = Infinity
  for (let i = 0; i < st.list.length; i++) best = Math.min(best, arrivalOf(st.list[i]!, x, z, horizon))
  return best
}
function arrivalOf(s: Storm, x: number, z: number, horizon: number): number {
  for (let t = 0; t <= horizon; t++) {
    const age = s.age + t
    if (age >= s.life) break
    if (strengthOf(s, growthAt(s, age), s.x + s.dx * s.speed * t, s.z + s.dz * s.speed * t, x, z) > 0.05) return t
  }
  return Infinity
}

const warnOut: { storm: Storm; dir: string; here: boolean; tier: StormTier } = { storm: undefined as unknown as Storm, dir: 'N', here: false, tier: 'dust' }
/** The storm to warn about now: not yet warned and reaching (x, z) within warnSeconds(). Marks it warned, so it is returned once. The returned object is reused. */
export function stormToWarn(st: Storms, x: number, z: number): { storm: Storm; dir: string; here: boolean; tier: StormTier } | undefined {
  const w = warnSeconds()
  for (let i = 0; i < st.list.length; i++) {
    const s = st.list[i]!
    if (s.warned) continue
    const t = arrivalOf(s, x, z, w)
    if (t > w) continue
    s.warned = true
    warnOut.storm = s; warnOut.dir = compass8(s.x - x, s.z - z); warnOut.here = t === 0; warnOut.tier = s.tier
    return warnOut
  }
  return undefined
}

/** Q558 S5: the middle speed, radius and life of a storm of `tier` (the debug and scene spawns). */
function meanShape(tier: StormTier): { speed: number; radius: number; life: number } {
  const K = TUNING.storms, T = tierSpec(tier)
  return { speed: ((K.speedMin + K.speedMax) / 2) * T.speed, radius: ((K.radiusMin + K.radiusMax) / 2) * T.radius, life: ((K.lifeMin + K.lifeMax) / 2) * T.life }
}

/** Debug press: replaces any storm with one grown and aimed at the player, reaching them debugLead s after the warning. */
export function spawnStormComing(st: Storms, player: { x: number; z: number }, wind: { dx: number; dz: number }, tier: StormTier = 'dust'): Storm {
  const K = TUNING.storms
  unit(wind)
  const { speed, radius, life } = meanShape(tier)
  const D = speed * (warnSeconds() + K.debugLead) + radius * K.elong
  const x = player.x - ux * D, z = player.z - uz * D
  const s: Storm = { id: st.nextId++, x, z, dx: ux, dz: uz, speed, radius, age: K.grow * life, life, p0: draw(st) * TAU, p1: draw(st) * TAU, warned: false, bornX: x, bornZ: z, tier }
  st.list.length = 0
  st.list.push(s)
  return s
}

/** Q558 S1 / Q580 (the wall scene and the Almanac picture): replaces any storm with a grown one upwind of `player` whose near edge is `ahead` m (200; Q733) away; it is coming at them. */
export function spawnStormWall(st: Storms, player: { x: number; z: number }, wind: { dx: number; dz: number }, ahead = 200, tier: StormTier = 'dust'): Storm {
  const K = TUNING.storms
  unit(wind)
  const { speed, radius, life } = meanShape(tier)
  const D = ahead + radius * K.elong
  const x = player.x - ux * D, z = player.z - uz * D
  const s: Storm = { id: st.nextId++, x, z, dx: ux, dz: uz, speed, radius, age: K.grow * life, life, p0: draw(st) * TAU, p1: draw(st) * TAU, warned: true, bornX: x, bornZ: z, tier }
  const off = ahead - edgeDistance(s, player.x, player.z) // the wobbling edge is not exactly radius x elong out: slide the storm along its heading until the near edge is `ahead` m away
  s.x -= ux * off; s.z -= uz * off; s.bornX = s.x; s.bornZ = s.z
  st.list.length = 0
  st.list.push(s)
  return s
}

/** Debug hold: replaces any storm with a grown one centred on (x, z); no warning. */
export function spawnStormOnTop(st: Storms, x: number, z: number, wind: { dx: number; dz: number }, tier: StormTier = 'dust'): Storm {
  const K = TUNING.storms
  unit(wind)
  const { speed, radius, life } = meanShape(tier)
  const s: Storm = { id: st.nextId++, x, z, dx: ux, dz: uz, speed, radius, age: K.grow * life, life, p0: draw(st) * TAU, p1: draw(st) * TAU, warned: true, bornX: x, bornZ: z, tier }
  st.list.length = 0
  st.list.push(s)
  return s
}

/** Distance (m) from (px, pz) to the storm's edge along the line to its centre; 0 or less = inside. */
function edgeDistance(s: Storm, px: number, pz: number): number {
  const K = TUNING.storms, R = stormRadius(s)
  const ax = px - s.x, az = pz - s.z
  const u = (ax * s.dx + az * s.dz) / (R * K.elong), v = (-ax * s.dz + az * s.dx) / R
  const h = Math.hypot(u, v)
  if (h === 0) return -R
  return Math.hypot(ax, az) * (1 - edge(s, Math.atan2(v, u)) / h)
}

// ---------- Q760: what lies inside a storm is not drawn ----------
/** What is hidden by the storms now (Q760, Pavel 2026-11-28: "some details like trees are showing up through the storm. can we just not render those objects that are inside the storm?"): the wall is soft, so anything standing inside it
 *  (trees, villages, ships...) showed through. `prepareStormHide` fills it once a frame (nothing allocated) from the storms and the two eyes (the camera and the ship), `hiddenByStorm` answers for a point. A MOVING storm hides only while it is
 *  seen from outside (neither the camera nor the ship inside it: from inside the fog does the work and everything is drawn), once its wall is there (growth x tier peak at `hideAt`), at ANY distance (Pavel's answer), what lies `hideMargin` m or more
 *  inside its edge (so nothing pops at the rim). The perpetual region storm (Q518) hides what lies deeper in than its wall (`wallSize` / 3 + `hideMargin` m past the line) while camera and ship are both outside the region. */
export interface StormHide {
  /** The moving storms hiding now (the first `n` entries; the array is reused). */
  storms: Storm[]
  n: number
  /** Each one's bounding radius (m): nothing farther from its centre is inside it. */
  bound: number[]
  /** The region storm, when it hides. */
  region: Region | undefined
  /** A number that changes when the set of hiding storms does (ids; the region); the masks are refreshed at once when it does. */
  sig: number
}
export const newStormHide = (): StormHide => ({ storms: [], n: 0, bound: [], region: undefined, sig: 0 })

/** Fills `h` for this frame and returns its `sig`. `cam` and `ship` are the two eyes (world x, z). */
export function prepareStormHide(h: StormHide, st: Storms, camX: number, camZ: number, shipX: number, shipZ: number): number {
  const K = TUNING.storms
  let n = 0, sig = 0
  for (let i = 0; i < st.list.length; i++) {
    const s = st.list[i]!
    if (stormGrowth(s) * tierSpec(s.tier).peak < K.hideAt) continue
    if (edgeDistance(s, camX, camZ) <= 0 || edgeDistance(s, shipX, shipZ) <= 0) continue
    h.storms[n] = s
    h.bound[n] = stormRadius(s) * K.elong * (1 + K.edgeNoise) + 20
    n++
    sig = (Math.imul(sig, 31) + s.id + 1) | 0
  }
  h.n = n
  const r = st.region
  h.region = r && regionK(st) > 0.5 && !inRegion(r, camX, camZ) && !inRegion(r, shipX, shipZ) ? r : undefined
  if (h.region) sig = (Math.imul(sig, 31) + 7919) | 0
  h.sig = sig
  return sig
}

/** Is (x, z) inside a hiding MOVING storm by `hideMargin` m or more? */
export function hiddenByMoving(h: StormHide, x: number, z: number): boolean {
  const m = TUNING.storms.hideMargin
  for (let i = 0; i < h.n; i++) {
    const s = h.storms[i]!, dx = x - s.x, dz = z - s.z, b = h.bound[i]!
    if (dx * dx + dz * dz > b * b) continue
    if (edgeDistance(s, x, z) <= -m) return true
  }
  return false
}
/** Is (x, z) deeper in the region than its wall (the region never moves: a place's answer never changes, so a caller may keep it)? Ignores whether the region hides now. */
export const deepInRegion = (r: Region, x: number, z: number): boolean => inRegion(r, x, z) && lineDistance(r, x, z) > TUNING.storms.wallSize / 3 + TUNING.storms.hideMargin
/** Is (x, z) hidden by a storm now? */
export const hiddenByStorm = (h: StormHide, x: number, z: number): boolean => hiddenByMoving(h, x, z) || (!!h.region && deepInRegion(h.region, x, z))

/** Is any storm hiding anything now (the cheap early-out before a per-object check)? */
export const stormHideActive = (h: StormHide): boolean => h.n > 0 || !!h.region
/** Q760 slice 2: drops, IN PLACE (nothing allocated), the entries of `list` standing where a storm hides, but keeps those `protect` names (the player's own); returns `list`. */
export function dropStormHidden<T extends { x: number; z: number }>(h: StormHide, list: T[], protect?: (t: T) => boolean): T[] {
  if (!stormHideActive(h)) return list
  let k = 0
  for (let i = 0; i < list.length; i++) { const t = list[i]!; if ((protect && protect(t)) || !hiddenByStorm(h, t.x, t.z)) list[k++] = t }
  list.length = k
  return list
}

/** Could anything in the box be hidden by a MOVING storm now? */
export function stormHideTouchesMoving(h: StormHide, x0: number, z0: number, x1: number, z1: number): boolean {
  for (let i = 0; i < h.n; i++) {
    const s = h.storms[i]!, b = h.bound[i]!
    const dx = Math.max(x0 - s.x, 0, s.x - x1), dz = Math.max(z0 - s.z, 0, s.z - z1)
    if (dx * dx + dz * dz <= b * b) return true
  }
  return false
}
/** Could anything in the box be hidden by the region storm now (it hides, and the box meets the region's box)? */
export const stormHideTouchesRegion = (h: StormHide, x0: number, z0: number, x1: number, z1: number): boolean => { const r = h.region; return !!r && x1 >= r.box.x0 && x0 <= r.box.x1 && z1 >= r.box.z0 && z0 <= r.box.z1 }
/** Could anything in the box (x0, z0)-(x1, z1) be hidden by a storm now? (A quick no for a whole set of instances.) */
export const stormHideTouchesBox = (h: StormHide, x0: number, z0: number, x1: number, z1: number): boolean => stormHideTouchesMoving(h, x0, z0, x1, z1) || stormHideTouchesRegion(h, x0, z0, x1, z1)

/** Whether a refresh of the masks is due (Q760): `active` = some storm hides now, `any` = something is masked now. Pure state: call `stormHideDue` once a frame with this frame's signature, `stormHideDone` after refreshing, `stormHideReset` when the world is rebuilt (the next call refreshes). */
export interface StormHideClock { sig: number; t: number; any: boolean; force: boolean }
export const newStormHideClock = (): StormHideClock => ({ sig: 0, t: 0, any: false, force: true })
export function stormHideDue(c: StormHideClock, sig: number, active: boolean, every: number): boolean {
  if (c.force) return true
  if (!active && !c.any) { c.t = 0; return false } // (nothing hides and nothing is masked: nothing to do)
  if (sig !== c.sig) return true
  return ++c.t >= every
}
export function stormHideDone(c: StormHideClock, sig: number, anyMasked: boolean): void { c.sig = sig; c.t = 0; c.any = anyMasked; c.force = false }
export const stormHideReset = (c: StormHideClock): void => { c.force = true }

/** Whether the player can see the storm: its edge within `sight` m, which dust (0..1) shortens by sightDust (inside counts). */
export const stormInSight = (s: Storm, px: number, pz: number, dust: number): boolean => edgeDistance(s, px, pz) <= TUNING.storms.sight * (1 - TUNING.storms.sightDust * dust)

/** Q518: whether the player can see the perpetual storm: the line (its edge) within `sight` m, which dust shortens by sightDust (inside counts). */
export const regionInSight = (r: Region, px: number, pz: number, dust: number): boolean => -regionDepth(r, px, pz) <= TUNING.storms.sight * (1 - TUNING.storms.sightDust * dust)
/** The storms IN SIGHT only, as a `Storms` (the map cursor reads the ground's strength from it: a storm out of sight is not named). */
export const stormsInSight = (st: Storms, px: number, pz: number, dust: number): Storms => ({ ...st, list: st.list.filter((s) => stormInSight(s, px, pz, dust)), region: st.region && regionInSight(st.region, px, pz, dust) ? st.region : undefined })

export interface StormMark { x: number; z: number; dx: number; dz: number; pts: number[]; /** Q741: how severe, 0 (Squall) .. 3 (Fury; the Q518 perpetual storm is 2): the maps draw a stronger storm darker and less see-through (src/sim/mapLegend.ts stormMarkStyle). */ sev: number }
const markPool: StormMark[] = []
const markOut: StormMark[] = []
/** The storms in sight, with their outline (`pts` = world x, z of `TUNING.storms.outline` points on the edge). The arrays are reused: do not keep them. A storm out of sight is gone at once. */
export function stormMarks(st: Storms, px: number, pz: number, dust: number): readonly StormMark[] {
  const K = TUNING.storms, n = Math.max(3, Math.round(K.outline))
  let used = 0
  for (let i = 0; i < st.list.length; i++) {
    const s = st.list[i]!
    if (!stormInSight(s, px, pz, dust)) continue
    let m = markPool[used]
    if (!m) { m = { x: 0, z: 0, dx: 0, dz: 0, pts: [], sev: 0 }; markPool[used] = m }
    m.x = s.x; m.z = s.z; m.dx = s.dx; m.dz = s.dz; m.sev = tierIndex(s.tier)
    if (m.pts.length !== 2 * n) m.pts.length = 2 * n
    const R = stormRadius(s)
    for (let j = 0; j < n; j++) {
      const th = (TAU * j) / n, e = edge(s, th)
      const u = Math.cos(th) * e * R * K.elong, v = Math.sin(th) * e * R
      m.pts[2 * j] = s.x + s.dx * u - s.dz * v
      m.pts[2 * j + 1] = s.z + s.dz * u + s.dx * v
    }
    markOut[used++] = m
  }
  if (st.region && regionK(st) > 0.5 && regionInSight(st.region, px, pz, dust)) { // Q518: the perpetual storm's outline is the region's: the line and the world's corner
    const poly = st.region.polygon
    let m = markPool[used]
    if (!m) { m = { x: 0, z: 0, dx: 0, dz: 0, pts: [], sev: 0 }; markPool[used] = m }
    m.sev = 2 // Q741: full strength inside, but it never moves and covers a corner of the world for good: a Haboob's brown, so the map under it still shows through
    m.x = (st.region.box.x0 + st.region.box.x1) / 2; m.z = (st.region.box.z0 + st.region.box.z1) / 2; m.dx = 1; m.dz = 0
    if (m.pts.length !== 2 * poly.length) m.pts.length = 2 * poly.length
    for (let j = 0; j < poly.length; j++) { m.pts[2 * j] = poly[j]![0]; m.pts[2 * j + 1] = poly[j]![1] }
    markOut[used++] = m
  }
  markOut.length = used
  return markOut
}

export interface Puff { x: number; y: number; z: number; size: number; alpha: number; /** Q736: the wall's horizontal direction at this puff (unit x, z): the puff is a FIXED upright quad along the wall, not a camera-facing billboard. */ tx: number; tz: number; /** Q736: +1 or -1: the storm's inside is on the side inward x (-tz, tx) (the renderer's across-the-edge quad reaches only inward). */ inward: number; /** 0..1: dark (the foot of the wall) to light (its top), boiling with the storm's age (src/sim/stormLook.ts wallRgb). */ shade: number }
/** Where the camera is, for the wall: `camY` and `shell` (m): a puff farther than `shell` from the camera is put on the sphere of that radius in the same direction, with the same angular size (src/sim/stormLook.ts projectToShell; Q580: the fog hid a wall 600 m away, as it hides nothing nearer than its end). */
/** A fixed height, or the ground's height at (x, z). */
export type GroundY = number | ((x: number, z: number) => number)
/** Q831 (Pavel, 2026-11-30: "as the storm moves in, as it goes over different heights, the various components of the storm move up as if on schedule"): the wall's height must not follow the ground under each puff. This is the ground at (x, z) smoothed to `WALL_GRID` m (a bilinear blend of four corner samples of `groundY`, so it is continuous and its slope is bounded by the ground's range over one cell: a few cm/s at storm speed); a storm takes ONE of these at its centre for all its puffs, so the whole wall rises and falls together. The rows are 130 m tall quads, so the ground's detail (about -12..26 m) is hidden inside the bottom row. */
export const WALL_GRID = 600
export function smoothGround(groundY: GroundY, x: number, z: number): number {
  if (typeof groundY === 'number') return groundY
  const gx = x / WALL_GRID, gz = z / WALL_GRID, ix = Math.floor(gx), iz = Math.floor(gz), fx = gx - ix, fz = gz - iz
  const a = groundY(ix * WALL_GRID, iz * WALL_GRID), b = groundY((ix + 1) * WALL_GRID, iz * WALL_GRID), c = groundY(ix * WALL_GRID, (iz + 1) * WALL_GRID), d = groundY((ix + 1) * WALL_GRID, (iz + 1) * WALL_GRID)
  const sx = fx * fx * (3 - 2 * fx), sz = fz * fz * (3 - 2 * fz)
  return (a + (b - a) * sx) * (1 - sz) + (c + (d - c) * sx) * sz
}
export interface WallView { camY: number; shell: number }
const lp0: [number, number] = [0, 0], lp1: [number, number] = [0, 0], lp2: [number, number] = [0, 0] // (scratch for regionPuffs)
const hash01 = (j: number): number => ((j * 2654435761) >>> 0) / 4294967296
/** One wall puff of rows x columns at the edge angle `th`: its size, height (rows of `wallRows`, taller than a ship by far), rolling shade and rolling offset with the storm's `age` (s; simulated, never the clock). Returns the edge angle used. */
function wallPuff(p: Puff, j: number, rows: number, th: number, age: number): number {
  const K = TUNING.storms, L = TUNING.stormLook, row = j % rows, ph = hash01(j) * TAU
  const roll = L.roll * Math.sin(age * L.rollRate + ph + row * 0.9)
  p.size = K.wallSize * (0.8 + 0.4 * hash01(j + 17)) * (1 + 0.12 * Math.sin(age * L.rollRate * 1.7 + ph))
  p.shade = wallShade(row, rows, age * L.rollRate * 1.3 + ph)
  return th + roll
}

/** Q736 (Pavel, 2026-11-27: the "brown planes change orientation when the camera moves"): the wall's puffs are upright quads at FIXED places on the edge of every storm the camera is outside of and within wallRange of, each lying
 *  along the edge (tx, tz), so moving or turning the camera never turns or slides them. The edge is cut into fixed slots (columns of `wallRows` rows, a column from the ground up, taller than the dunes); the columns drawn are the
 *  ones on the arc facing the camera (0.9 pi wide, at most count / rows of them), fading in and out at the arc's ends so none pops. They roll slowly with the storm's SIMULATED age (Q558 S1), each with its own shade.
 *  `groundY` is a height or the ground's height at a point: the whole storm stands on ONE smoothed base height (Q831; before it each column followed the ground at its own slot, Q736, and the columns rose and fell one after another as the storm crossed the dunes).
 *  With a `view` those farther than `view.shell` m are put on that sphere (Q580). Fills `out` in place (objects reused), returns it trimmed to the used length. */
export function stormWallPuffs(st: Storms, camX: number, camZ: number, groundY: GroundY, count: number, out: Puff[], view?: WallView): Puff[] {
  const K = TUNING.storms, rows = Math.max(1, Math.round(K.wallRows)), cols = Math.floor(count / rows)
  if (cols < 1) { out.length = 0; return out } // (fewer puffs than one column: no wall)
  const half = Math.PI * 0.45, ends = Math.PI * 0.1, slots = Math.max(cols, Math.floor(cols * Math.PI / half)), step = TAU / slots // (at most `cols` slots fit in the arc)
  let used = 0
  for (let i = 0; i < st.list.length; i++) {
    const s = st.list[i]!
    const d = edgeDistance(s, camX, camZ)
    if (d <= 0 || d > K.wallRange) continue
    const R = stormRadius(s), k = stormGrowth(s)
    const ax = camX - s.x, az = camZ - s.z
    const thc = Math.atan2((-ax * s.dz + az * s.dx) / R, (ax * s.dx + az * s.dz) / (R * K.elong))
    const fade = 1 - d / K.wallRange
    const k0 = Math.ceil((thc - half) / step)
    const gy = smoothGround(groundY, s.x, s.z) // Q831: one base height for the whole storm
    for (let c = 0; c < cols; c++) {
      const th0 = (k0 + c) * step, off = Math.abs(th0 - thc)
      if (off > half) break
      const slot = (((k0 + c) % slots) + slots) % slots, endFade = Math.min(1, (half - off) / ends)
      for (let row = 0; row < rows; row++) {
        let p = out[used]
        if (!p) { p = { x: 0, y: 0, z: 0, size: 0, alpha: 0, shade: 0, tx: 1, tz: 0, inward: 1 }; out[used] = p }
        const j = slot * rows + row
        const th = wallPuff(p, j, rows, th0, s.age)
        edgePoint(s, th, R, ep0); edgePoint(s, th + 0.01, R, ep1)
        p.x = ep0[0]; p.z = ep0[1]
        const tl = Math.hypot(ep1[0] - ep0[0], ep1[1] - ep0[1]) || 1
        p.tx = (ep1[0] - ep0[0]) / tl; p.tz = (ep1[1] - ep0[1]) / tl
        p.inward = -p.tz * (s.x - p.x) + p.tx * (s.z - p.z) >= 0 ? 1 : -1
        p.y = gy + p.size * (0.05 + 0.34 * row)
        p.alpha = K.wallAlpha * k * tierSpec(s.tier).peak * Math.min(1, fade * 2) * endFade
        if (view) projectToShell(p, camX, view.camY, camZ, view.shell)
        used++
      }
    }
  }
  if (st.region && regionK(st) > 0) used = regionPuffs(st.region, camX, camZ, groundY, count, out, used, st.regionAge ?? 0, view, regionK(st))
  out.length = used
  return out
}
const ep0: [number, number] = [0, 0], ep1: [number, number] = [0, 0]
/** The world point (x, z) of storm `s`'s wobbling edge at the edge angle `th` (R = its radius now). */
function edgePoint(s: Storm, th: number, R: number, out: [number, number]): void {
  const e = edge(s, th), u = Math.cos(th) * e * R * TUNING.storms.elong, v = Math.sin(th) * e * R
  out[0] = s.x + s.dx * u - s.dz * v; out[1] = s.z + s.dz * u + s.dx * v
}

/** Q518: the perpetual storm's wall seen from outside: up to `count` puffs (a normal storm's number: the same frame cost) in columns at FIXED places along the line (every 60 m, Q736), the ones on the stretch nearest the camera, fading
 *  in and out at the stretch's ends, each lying along the line, pushed `wallSize` / 3 m into the region, in the same rows and rolling with the region's own age counter (`Storms.regionAge`). */
function regionPuffs(r: Region, camX: number, camZ: number, groundY: GroundY, count: number, out: Puff[], from: number, age: number, view?: WallView, k = 1): number {
  const K = TUNING.storms, near = nearestOnLine(r, camX, camZ), rows = Math.max(1, Math.round(K.wallRows)), cols = Math.max(1, Math.floor(count / rows))
  if (inRegion(r, camX, camZ) || near.d > K.wallRange) return from
  const gap = 60, span = cols * gap, fade = 1 - near.d / K.wallRange, ends = gap * 1.5
  const c0 = Math.ceil((near.s - span / 2) / gap)
  let used = from
  for (let c = 0; c < cols; c++) {
    const s0 = (c0 + c) * gap, off = Math.abs(s0 - near.s)
    if (off > span / 2) break
    if (s0 < 0 || s0 > r.length) continue
    const endFade = Math.min(1, (span / 2 - off) / ends)
    linePointInto(r, s0, lp0)
    const gy = smoothGround(groundY, lp0[0], lp0[1]) // Q831: smoothed, never the ground under the puff
    for (let row = 0; row < rows; row++) {
      let p = out[used]
      if (!p) { p = { x: 0, y: 0, z: 0, size: 0, alpha: 0, shade: 0, tx: 1, tz: 0, inward: 1 }; out[used] = p }
      const j = (c0 + c) * rows + row
      const roll = wallPuff(p, j, rows, 0, age) * K.wallSize * 3 // (the edge angle of a storm becomes a slide along the line here: metres)
      const s = Math.max(0, Math.min(r.length, s0 + roll))
      linePointInto(r, s, lp0); linePointInto(r, Math.max(0, s - 6), lp1); linePointInto(r, Math.min(r.length, s + 6), lp2)
      const lx = lp0[0], lz = lp0[1], ax = lp1[0], az = lp1[1], bx = lp2[0], bz = lp2[1]
      const tl = Math.hypot(bx - ax, bz - az) || 1, tx = (bx - ax) / tl, tz = (bz - az) / tl, nx = -tz, nz = tx, inward = inRegion(r, lx + nx * 8, lz + nz * 8) ? 1 : -1
      p.x = lx + nx * inward * K.wallSize / 3; p.z = lz + nz * inward * K.wallSize / 3
      p.tx = tx; p.tz = tz; p.inward = inward
      p.y = gy + p.size * (0.05 + 0.34 * row)
      p.alpha = K.wallAlpha * Math.min(1, fade * 2) * endFade * k
      if (view) projectToShell(p, camX, view.camY, camZ, view.shell)
      used++
    }
  }
  return used
}

/** The storms' save key (named v1 when it was made; the text inside carries its own version since Q558 S5). */
export const stormsKey = (seed: number): string => `shifting-sands:storms:v1:seed${seed}`

/** v2 (Q558 S5): [2, next, rng, nextId, rows, born, clock, furyAt]; a row = the v1 row's 14 numbers + the tier's index in TIER_ORDER + carried 0 / 1. */
export const encodeStorms = (st: Storms): string => JSON.stringify([2, st.next, st.rng >>> 0, st.nextId, st.list.map((s) => [s.id, s.x, s.z, s.dx, s.dz, s.speed, s.radius, s.age, s.life, s.p0, s.p1, s.warned ? 1 : 0, s.bornX, s.bornZ, TIER_ORDER.indexOf(s.tier), s.carried ? 1 : 0]), st.born ?? 0, st.clock ?? 0, st.furyAt ?? -1])

/** Saved storms, or undefined for anything missing, malformed or of another version (the caller makes a fresh set). A v1 save (before the tiers) decodes with every storm a 'dust' storm and a fresh spacing history (born = the storms alive, so the first-3 rule is not applied again). */
export function decodeStorms(text: string | null | undefined): Storms | undefined {
  if (!text) return undefined
  try {
    const a: unknown = JSON.parse(text)
    if (!Array.isArray(a)) return undefined
    const v = a[0]
    if ((v !== 1 || a.length !== 5) && (v !== 2 || a.length !== 8)) return undefined
    const [, next, rng, nextId, rows, born, clock, furyAt] = a as unknown[]
    if (typeof next !== 'number' || !Number.isFinite(next) || typeof rng !== 'number' || !Number.isInteger(rng) || rng <= 0 || rng > 4294967295 || typeof nextId !== 'number' || !Number.isInteger(nextId) || nextId < 1 || !Array.isArray(rows)) return undefined
    const width = v === 2 ? 16 : 14
    const list: Storm[] = []
    for (const row of rows) {
      if (!Array.isArray(row) || row.length !== width || !row.every((n) => typeof n === 'number' && Number.isFinite(n))) return undefined
      const [id, x, z, dx, dz, speed, radius, age, life, p0, p1, warned, bornX, bornZ, ti, carried] = row as number[]
      const n = Math.hypot(dx!, dz!)
      if (!Number.isInteger(id) || id! < 1 || id! >= nextId || n < 0.5 || n > 1.5 || speed! < 0 || radius! <= 0 || life! <= 0 || age! < 0 || age! > life! || (warned !== 0 && warned !== 1)) return undefined
      if (v === 2 && (!Number.isInteger(ti) || ti! < 0 || ti! >= TIER_ORDER.length || (carried !== 0 && carried !== 1))) return undefined
      list.push({ id: id!, x: x!, z: z!, dx: Math.abs(n - 1) < 1e-9 ? dx! : dx! / n, dz: Math.abs(n - 1) < 1e-9 ? dz! : dz! / n, speed: speed!, radius: radius!, age: age!, life: life!, p0: p0!, p1: p1!, warned: warned === 1, bornX: bornX!, bornZ: bornZ!, tier: v === 2 ? TIER_ORDER[ti!]! : 'dust', ...(v === 2 && carried === 1 ? { carried: true } : {}) })
    }
    if (new Set(list.map((s) => s.id)).size !== list.length) return undefined
    const out: Storms = { v: 1, list, next, rng, nextId }
    if (v === 2) {
      if (typeof born !== 'number' || !Number.isInteger(born) || born < 0 || typeof clock !== 'number' || !Number.isFinite(clock) || clock < 0 || typeof furyAt !== 'number' || !Number.isFinite(furyAt) || furyAt < -1) return undefined
      out.born = born; out.clock = clock; out.furyAt = furyAt
    } else out.born = Math.max(TUNING.storms.furyAfter, nextId - 1) // (a v1 world has lived through its storms: no "first 3" protection again)
    return out
  } catch { return undefined }
}

/** Q558 S5: the strength 0..1 of this one storm at x, z (no allocation). */
export const stormStrengthOf = (s: Storm, x: number, z: number): number => strengthOf(s, growthAt(s, s.age), s.x, s.z, x, z)

/** Q558 S5: the Fury (a storm of tier 'fury') whose core holds (x, z) (strength at or over TUNING.fury.core), if any. */
export function furyCoreAt(st: Storms, x: number, z: number): Storm | undefined {
  for (let i = 0; i < st.list.length; i++) {
    const s = st.list[i]!
    if (s.tier === 'fury' && strengthOf(s, growthAt(s, s.age), s.x, s.z, x, z) >= TUNING.fury.core) return s
  }
  return undefined
}

/** Q558 S5: a random spot in storm `s`'s core (strength at or over TUNING.fury.core), rejection-sampled over the storm's ellipse with `rand` (floats in [0, 1)); the centre when 16 tries find none (a Fury barely grown). */
export function coreSpot(s: Storm, rand: () => number): { x: number; z: number } {
  const R = stormRadius(s), k = growthAt(s, s.age), K = TUNING.storms
  for (let i = 0; i < 16; i++) {
    const u = (2 * rand() - 1) * R * K.elong * 0.8, v = (2 * rand() - 1) * R * 0.8
    const x = s.x + s.dx * u - s.dz * v, z = s.z + s.dz * u + s.dx * v
    if (strengthOf(s, k, s.x, s.z, x, z) >= TUNING.fury.core) return { x, z }
  }
  return { x: s.x, z: s.z }
}

/** A test scene's storms (held in memory): one coming at the player ('coming') or one over them ('inside'). */
export function sceneStorms(seed: number, at: 'coming' | 'inside' | 'region' | 'region-light' | 'wall', player: { x: number; z: number }, wind: { dx: number; dz: number }, tier: StormTier = 'dust'): Storms {
  const st = newStorms(seed)
  if (at === 'wall') spawnStormWall(st, player, wind, 200, tier)
  else if (at === 'region') withRegion(st, seed) // (Q518: only the perpetual storm of the cut-off region)
  else if (at === 'region-light') { withRegion(st, seed); st.regionFade = TUNING.storms.regionLight } // (Q772 S0: the same, eased to the light storm both lighthouses leave)
  else if (at === 'coming') spawnStormComing(st, player, wind, tier)
  else spawnStormOnTop(st, player.x, player.z, wind, tier)
  return st
}
