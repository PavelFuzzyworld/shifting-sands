// Q772 S5 (the ending after the pirate base falls; Pavel 2026-11-30): the phases of the ending and its camera. Pure: no engine, no DOM; src/main.ts runs it (the camera, the falling pieces, the storm, the bars, the music) and src/ui/credits.ts draws the credits.
//   fall  the base COLLAPSES: every piece still standing falls, staggered, with explosions (~7 s); the camera circles it
//   calm  the south-west storm dies away (a caption); the camera goes on circling
//   tour  the camera flies round the REAL world as the player left it (high, past every village and both lighthouses, back to the ruins) and the WHITE CREDITS roll at the same time: one phase; the music keeps playing, on the piano
//   home  the camera flies back to the player's ship at the ruins, with a short end card
//   free  play again (the run is over: HUD back, no toast)
// Skip goes to the next phase. The story flag `ending` (src/sim/story.ts) is saved when the credits are over (entering `home`, by time or by Skip): a reload before that restarts the WHOLE cinematic from the base collapsing, a finished ending never replays.
import { blendShowPose, flight, type ShowPose } from './arrivalTour.ts'
import { pathAt } from './courseTour.ts'
import { TUNING } from './tuning.ts'

export type EndingPhase = 'fall' | 'calm' | 'tour' | 'home' | 'free'
export const ENDING_PHASES: readonly EndingPhase[] = ['fall', 'calm', 'tour', 'home', 'free']
export interface BaseEnding { phase: EndingPhase; /** Seconds in the phase so far. */ t: number; /** Seconds since the ending began (all phases). */ total: number }

export const newEnding = (phase: EndingPhase = 'fall'): BaseEnding => ({ phase, t: 0, total: ENDING_PHASES.slice(0, ENDING_PHASES.indexOf(phase)).reduce((s, p) => s + phaseLength(p), 0) })
/** How long a phase lasts (s); free play never ends. */
export const phaseLength = (p: EndingPhase): number => (p === 'free' ? Infinity : TUNING.ending[p])
/** The ending's whole length (s), up to free play. */
export const endingLength = (): number => ENDING_PHASES.reduce((s, p) => s + (p === 'free' ? 0 : phaseLength(p)), 0)
export const nextPhase = (p: EndingPhase): EndingPhase => ENDING_PHASES[Math.min(ENDING_PHASES.length - 1, ENDING_PHASES.indexOf(p) + 1)]!
/** 0..1 through the phase. */
export const phaseU = (e: BaseEnding): number => (e.phase === 'free' ? 1 : Math.max(0, Math.min(1, e.t / phaseLength(e.phase))))

/**
 * Advances the ending by `dt` s; with `skip` it goes to the next phase at once (not in the first `TUNING.ending.skipGuard` s of the whole ending: a press left over from the fight must not skip the collapse).
 * Returns the phase just ENTERED (at most one a step), or undefined.
 */
export function stepEnding(e: BaseEnding, dt: number, skip: boolean): EndingPhase | undefined {
  if (e.phase === 'free') return undefined
  e.t += dt; e.total += dt
  if ((skip && e.total >= TUNING.ending.skipGuard) || e.t >= phaseLength(e.phase)) {
    e.phase = nextPhase(e.phase); e.t = 0
    return e.phase
  }
  return undefined
}

/** Is the ending running (anything but free play)? Then it is a cinematic: the bars are in, the time frozen except in the tour (`endingWorldRuns`). */
export const endingOn = (e: BaseEnding | undefined): boolean => !!e && e.phase !== 'free'
/** World time RUNS in the flight round the world (traffic, trains, skiffs, villagers, animals, the dunes, the clouds, the day clock); it is frozen in the collapse, the calm and the flight home. The player's ship never moves in the ending (src/main.ts does not step it), no fight can start (`anyCine()`), and toasts are dropped. */
export const endingWorldRuns = (e: BaseEnding | undefined): boolean => !!e && e.phase === 'tour'
/** The music plays on the piano while the credits roll. */
export const endingPiano = (e: BaseEnding | undefined): boolean => !!e && e.phase === 'tour'
/** The phase saves the story flag `ending` on entering: the credits are over (by time or by Skip), so a reload never replays it. */
export const savesEnding = (entered: EndingPhase): boolean => entered === 'home' || entered === 'free'
/** The reload rule: a world whose base is destroyed but whose ending never finished (`ending` unset) shows the base STANDING again and plays the whole ending from the collapse. */
export const endingPending = (f: { baseDestroyed?: boolean; ending?: boolean }): boolean => f.baseDestroyed === true && f.ending !== true

/** The collapse's explosions: `n` blasts on the keep and the gun towers, spread over the fall (the first early, the last big one at the keep near the end). `y` = the height of the blast over each place's ground (the caller adds the ground). */
export interface Blast { at: number; x: number; z: number; up: number; size: number }
export function blastPlan(keep: { x: number; z: number }, towers: readonly { x: number; z: number }[], n = TUNING.ending.explosions, span = TUNING.ending.fall - 1.6): Blast[] {
  const out: Blast[] = []
  for (let i = 0; i < n; i++) {
    const last = i === n - 1, first = i === 0, t = towers[(i - 1 + towers.length * 4) % Math.max(1, towers.length)]
    const where = last || first || !t ? keep : t
    out.push({ at: n > 1 ? (span * i) / (n - 1) : 0, x: where.x, z: where.z, up: where === keep ? (last ? 14 : 8) : 5, size: last ? 2.6 : where === keep ? 1.8 : 1.2 })
  }
  return out
}
/** How long after the fall starts piece number `k` of `n` (in the order given) begins to fall: spread evenly over `TUNING.ending.fallSpread` s. */
export const fallStagger = (k: number, n: number): number => (n > 1 ? (TUNING.ending.fallSpread * k) / (n - 1) : 0)

// ---- the camera ----

export interface EndingCtx {
  /** The middle of the base (x, z) and the ground's height there. */
  base: { x: number; y: number; z: number }
  /** The player's view when the ending began: where the camera flies back to. */
  from: ShowPose
  /** The orbit's start direction (rad): from the base toward where the player's camera was. */
  yaw0: number
  /** The tour's path: a smooth curve (a centripetal Catmull-Rom spline through the base, every village and lighthouse, and back to the base) as a dense polyline, and `cum` = metres along it to each point (`tourPath`). */
  path: [number, number][]
  cum: number[]
  /** The camera's height (m, of the point it looks at) every `ysStep` m of the path: the ground under it, a margin and a smooth low-pass that never dips under them (`tourHeights`). Empty without a ground function: the glide then follows the ground point by point. */
  ys: number[]
  ysStep: number
}
const smooth = (u: number): number => { const k = Math.max(0, Math.min(1, u)); return k * k * (3 - 2 * k) }
const TAU = Math.PI * 2

type Pt = readonly [number, number]
/** One Catmull-Rom segment between p1 and p2 (p0, p3 its neighbours), centripetal (alpha 0.5: no cusps or loops, no overshoot), `n` points from p1 up to (not including) p2. Barry-Goldman. */
function crSegment(p0: Pt, p1: Pt, p2: Pt, p3: Pt, n: number): [number, number][] {
  const dt = (a: Pt, b: Pt): number => Math.max(1e-3, Math.sqrt(Math.hypot(b[0] - a[0], b[1] - a[1])))
  const t0 = 0, t1 = t0 + dt(p0, p1), t2 = t1 + dt(p1, p2), t3 = t2 + dt(p2, p3)
  const mix = (a: Pt, b: Pt, ta: number, tb: number, t: number): [number, number] => { const k = (t - ta) / (tb - ta); return [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k] }
  const out: [number, number][] = []
  for (let i = 0; i < n; i++) {
    const t = t1 + ((t2 - t1) * i) / n
    const a1 = mix(p0, p1, t0, t1, t), a2 = mix(p1, p2, t1, t2, t), a3 = mix(p2, p3, t2, t3, t)
    const b1 = mix(a1, a2, t0, t2, t), b2 = mix(a2, a3, t1, t3, t)
    out.push(mix(b1, b2, t1, t2, t))
  }
  return out
}

/** The tour's path: the base, then every stop (villages, lighthouses) in the order of their angle round their middle starting at the base's own angle, back to the base; joined by a centripetal Catmull-Rom spline (C1: position and direction are continuous, no cusps), as a dense polyline whose `cum` is the arc length, so sampling it by distance gives a constant speed. */
export function tourPath(base: { x: number; z: number }, stops: readonly { x: number; z: number }[]): { path: [number, number][]; cum: number[] } {
  const way: Pt[] = [[base.x, base.z]]
  if (stops.length) {
    const cx = stops.reduce((s, p) => s + p.x, 0) / stops.length, cz = stops.reduce((s, p) => s + p.z, 0) / stops.length
    const ang = (p: { x: number; z: number }): number => Math.atan2(p.z - cz, p.x - cx), a0 = ang(base)
    const ahead = (p: { x: number; z: number }): number => (((ang(p) - a0) % TAU) + TAU) % TAU // (0..TAU: how far round from the base's angle)
    for (const p of [...stops].sort((a, b) => ahead(a) - ahead(b))) way.push([p.x, p.z])
  }
  way.push([base.x, base.z])
  const path: [number, number][] = []
  const at = (i: number): Pt => (i < 0 ? [2 * way[0]![0] - way[1]![0], 2 * way[0]![1] - way[1]![1]] : i >= way.length ? [2 * way.at(-1)![0] - way.at(-2)![0], 2 * way.at(-1)![1] - way.at(-2)![1]] : way[i]!)
  for (let i = 0; i + 1 < way.length; i++) path.push(...crSegment(at(i - 1), at(i), at(i + 1), at(i + 2), 48))
  path.push([base.x, base.z])
  const cum = [0]
  for (let i = 1; i < path.length; i++) cum.push(cum[i - 1]! + Math.hypot(path[i]![0] - path[i - 1]![0], path[i]![1] - path[i - 1]![1]))
  return { path, cum }
}

/** The metres-along value `vals[k]` (one every `step` m) interpolated at distance `s` (clamped to the ends). */
export function gridAt(vals: readonly number[], step: number, s: number): number {
  const f = Math.max(0, Math.min(vals.length - 1, s / step)), i = Math.min(vals.length - 2, Math.floor(f))
  return vals.length < 2 ? vals[0]! : vals[i]! + (vals[i + 1]! - vals[i]!) * (f - i)
}

/** The camera's height along the path: every `step` m the highest ground within `reach` m either way (+ `up`), then two box blurs whose radii add up to at most `reach`, so the result is smooth (no climbs a second long) and still at least `up` m over the ground at every point of the path. */
export function tourHeights(path: readonly Pt[], cum: readonly number[], groundAt: (x: number, z: number) => number, up: number, step = 20, reach = 160): number[] {
  const L = cum.at(-1)!, n = Math.max(2, Math.ceil(L / step) + 1), raw: number[] = []
  for (let k = 0; k < n; k++) { const [x, z] = pathAt(path, cum, k * step); raw.push(groundAt(x, z) + up) }
  const r = Math.floor(reach / step), hi = raw.map((_, k) => { let m = -Infinity; for (let j = Math.max(0, k - r); j <= Math.min(n - 1, k + r); j++) m = Math.max(m, raw[j]!); return m })
  const blur = (a: number[], rad: number): number[] => a.map((_, k) => { let s = 0, c = 0; for (let j = Math.max(0, k - rad); j <= Math.min(n - 1, k + rad); j++) { s += a[j]!; c++ } return s / c })
  return blur(blur(hi, Math.floor(r / 2)), Math.floor(r / 2))
}

/** A solid that stands on the ground and has a top (a giant rock, a mesa's face circle): the part of a prop collider the flight must clear. */
export interface Tall { x: number; z: number; r: number; top?: number }
/**
 * Q820 (review of the ending, 2026-11-30: "the flight is not checked against mesas / giant rocks"): `ground` raised to the top of every tall solid whose circle (grown by `margin`: more than half the 20 m grid `tourHeights` samples on, so no rock between two samples is missed) covers the point. `tallOf(tx, tz)` = the colliders of prop tile (tx, tz) (`tile` m square); a tile's neighbour is read only when the
 * point lies within `reach` m of the shared edge (a collider belongs to the tile it was placed in, and its circle can cross into the next). Used for the heights the flight keeps (`tourHeights`: the highest within 160 m, then smoothed), so the path never passes inside a rock or a mesa.
 */
export function groundWithTall(ground: (x: number, z: number) => number, tallOf: (tx: number, tz: number) => readonly Tall[], tile: number, margin = 12, reach = 60): (x: number, z: number) => number {
  return (x, z) => {
    let h = ground(x, z)
    const tx = Math.floor(x / tile), tz = Math.floor(z / tile), fx = x - tx * tile, fz = z - tz * tile
    const dx0 = fx < reach ? -1 : 0, dx1 = tile - fx < reach ? 1 : 0, dz0 = fz < reach ? -1 : 0, dz1 = tile - fz < reach ? 1 : 0
    for (let i = tx + dx0; i <= tx + dx1; i++) for (let j = tz + dz0; j <= tz + dz1; j++) for (const c of tallOf(i, j)) if (c.top !== undefined && c.top > h && Math.hypot(c.x - x, c.z - z) < c.r + margin) h = c.top
    return h
  }
}

/** The prop tiles ("tx,tz", in the order the path first needs them) that `groundWithTall` reads along the tour's path when sampled every `step` m (as `tourHeights` does): what the ending's flight needs laid out before it starts. */
export function tourTileKeys(path: readonly Pt[], cum: readonly number[], tile: number, step = 20, margin = 12, reach = 60): string[] {
  const seen = new Set<string>(), g = groundWithTall(() => 0, (tx, tz) => { seen.add(`${tx},${tz}`); return [] }, tile, margin, reach)
  const L = cum.at(-1) ?? 0, n = Math.max(2, Math.ceil(L / step) + 1)
  for (let k = 0; k < n; k++) { const [x, z] = pathAt(path, cum, k * step); g(x, z) }
  return [...seen]
}
/** Q820: the tall solids of those tiles laid out a few at a time (a frame's budget each), not all in the frame the ending begins. The result is the same whatever the order or the pace: each tile's colliders come from one pure function. */
export interface TallWarm { keys: string[]; next: number; cache: Map<string, readonly Tall[]> }
export const newTallWarm = (keys: string[]): TallWarm => ({ keys, next: 0, cache: new Map() })
export const tallWarmDone = (w: TallWarm): boolean => w.next >= w.keys.length
/** Lays out tiles until the next tile would pass `budgetMs` of `now()` (at least one tile per call unless done); `layout(tx, tz)` = the tile's colliders. True when all are done. */
export function stepTallWarm(w: TallWarm, layout: (tx: number, tz: number) => readonly Tall[], budgetMs: number, now: () => number = () => performance.now()): boolean {
  const t0 = now()
  while (!tallWarmDone(w)) {
    const k = w.keys[w.next++]!, [tx, tz] = k.split(',').map(Number) as [number, number], t1 = now()
    if (!w.cache.has(k)) w.cache.set(k, layout(tx, tz))
    const t2 = now()
    if (t2 - t0 + (t2 - t1) > budgetMs) break // (the next tile would cost about as much as this one: it would pass the budget)
  }
  return tallWarmDone(w)
}
/** The tall solids of tile (tx, tz): from the warm cache, else (anything the warm-up did not reach, or did not finish) laid out now and kept. */
export const warmTallOf = (w: TallWarm, layout: (tx: number, tz: number) => readonly Tall[]) => (tx: number, tz: number): readonly Tall[] => {
  const k = `${tx},${tz}`
  let c = w.cache.get(k)
  if (!c) { c = layout(tx, tz); w.cache.set(k, c) }
  return c
}

/** A new camera context for an ending that begins from the player's view `from` over the base at `base`; `stops` = the tour's places; `groundAt` = the height of the ground and what stands on it (for the smooth height of the flight). */
export function newEndingCtx(base: { x: number; y: number; z: number }, from: ShowPose, stops: readonly { x: number; z: number }[], groundAt?: (x: number, z: number) => number): EndingCtx {
  const camX = from.x + Math.sin(from.yaw) * Math.cos(from.pitch) * from.distance, camZ = from.z + Math.cos(from.yaw) * Math.cos(from.pitch) * from.distance
  const dx = camX - base.x, dz = camZ - base.z, tp = tourPath(base, stops), ysStep = 20
  return { base, from: { ...from }, yaw0: Math.hypot(dx, dz) > 1e-6 ? Math.atan2(dx, dz) : from.yaw, ...tp, ys: groundAt ? tourHeights(tp.path, tp.cum, groundAt, TUNING.ending.tourUp, ysStep) : [], ysStep }
}

/** The camera circling the base `t` s after the ending began (through fall and calm), flying in from the player's view over the first `flyIn` s. */
export function orbitPose(c: EndingCtx, t: number): ShowPose {
  const K = TUNING.ending, o = K.orbit, span = K.fall + K.calm, e = smooth(t / span), f = TUNING.base.footprint
  const p: ShowPose = { x: c.base.x, y: c.base.y + o.up, z: c.base.z, yaw: c.yaw0 + o.turn * TAU * e, pitch: o.pitch, distance: f * (o.dist0 + (o.dist1 - o.dist0) * e) }
  return t >= K.flyIn ? p : flight(c.from, p, t / K.flyIn)
}

/** Where along the path (fraction 0..1) the camera is at u (0..1 of the tour): constant speed, eased in over the first and out over the last `tourEase` share only (a trapezoid of speed). */
export function tourFraction(u: number): number {
  const a = Math.max(1e-6, Math.min(0.49, TUNING.ending.tourEase)), v = 1 / (1 - a), x = Math.max(0, Math.min(1, u))
  return x < a ? (v * x * x) / (2 * a) : x > 1 - a ? 1 - (v * (1 - x) * (1 - x)) / (2 * a) : v * (a / 2 + (x - a))
}

/** The glide over the world at u (0..1 of the tour): the point `tourFraction` of the way along the smooth path, high over it (the smooth height `ys`), looking ahead along the curve: its direction is the average of the chords over `tourLook` seconds of travel (and half and double that) either side, so the turn rate is continuous and gentle at every stop. `groundAt` = the sand's height (only without `ys`). */
export function glidePose(c: EndingCtx, u: number, groundAt: (x: number, z: number) => number): ShowPose {
  const K = TUNING.ending, L = c.cum[c.cum.length - 1]!, s = tourFraction(u) * L, W = Math.max(30, (K.tourLook * L) / K.tour)
  const [x, z] = pathAt(c.path, c.cum, s)
  let hx = 0, hz = 0
  for (const k of [0.5, 1, 2]) {
    const [x0, z0] = pathAt(c.path, c.cum, s - W * k), [x1, z1] = pathAt(c.path, c.cum, s + W * k), d = Math.hypot(x1 - x0, z1 - z0)
    if (d > 1e-6) { hx += (x1 - x0) / d; hz += (z1 - z0) / d }
  }
  const yaw = Math.hypot(hx, hz) > 1e-6 ? Math.atan2(-hx, -hz) : c.yaw0 // (the camera sits at +(sin yaw, cos yaw) from what it looks at: behind = against the way)
  return { x, y: c.ys.length ? gridAt(c.ys, c.ysStep, s) : groundAt(x, z) + K.tourUp, z, yaw, pitch: K.tourPitch, distance: K.tourDistance }
}

/** The camera now: the orbit through fall and calm, the glide (eased out of the orbit at its start), the flight home. A Skip in the tour leaves the glide where it was (`leftAt`, the pose then); `groundAt` = the sand's height. */
export function endingPose(e: BaseEnding, c: EndingCtx, groundAt: (x: number, z: number) => number, leftAt?: ShowPose): ShowPose {
  const K = TUNING.ending
  if (e.phase === 'fall' || e.phase === 'calm') return orbitPose(c, e.total)
  if (e.phase === 'tour') {
    const u = phaseU(e), g = glidePose(c, u, groundAt)
    return u < K.tourBlend ? blendShowPose(orbitPose(c, K.fall + K.calm), g, smooth(u / K.tourBlend)) : g
  }
  const start = leftAt ?? glidePose(c, 1, groundAt)
  return e.phase === 'home' ? flight(start, c.from, phaseU(e)) : { ...c.from }
}

/** The end card's opacity (0..1) over the flight home: it fades in, holds and fades out; none in the other phases. */
export function endCardAlpha(e: BaseEnding): number {
  if (e.phase !== 'home') return 0
  const t = e.t, L = phaseLength('home')
  return Math.max(0, Math.min(1, (t - 0.2) / 0.5, (L - t) / 0.5))
}

// ---- the tour's captions, then the credits ----

/** Seconds the tour's `n` captions take (each in + hold + out), plus the gap: the credits start then. */
export const captionWindow = (n: number): number => (n > 0 ? n * (TUNING.ending.captionIn + TUNING.ending.captionHold + TUNING.ending.captionOut) + TUNING.ending.captionGap : 0)
/** The caption showing `t` s into the tour and its opacity (0..1: fading in, holding, fading out), or undefined between captions and once the credits roll. */
export function tourCaptionAt(t: number, texts: readonly string[]): { text: string; alpha: number } | undefined {
  const K = TUNING.ending, per = K.captionIn + K.captionHold + K.captionOut
  if (t < 0 || per <= 0) return undefined
  const i = Math.floor(t / per)
  if (i >= texts.length) return undefined
  const x = t - i * per
  return { text: texts[i]!, alpha: Math.max(0, Math.min(1, x / K.captionIn, (per - x) / K.captionOut)) }
}
/** How far the credits have rolled (0..1) `t` s into the tour: 0 until the captions and the gap are over, then evenly over the rest of the tour. */
export const creditsU = (t: number, n: number): number => {
  const w = captionWindow(n), L = TUNING.ending.tour
  return Math.max(0, Math.min(1, (t - w) / Math.max(1e-6, L - w)))
}
