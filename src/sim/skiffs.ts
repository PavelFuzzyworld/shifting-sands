// Skiffs (Q214): small boats (rowing, speed, fishing, sail boats and paddled canoes) that live only in a bubble round the player and are not saved. They moor at village piers,
// visit the big ships that lie at a berth or an anchorage (stopping alongside on the starboard side), and nose up to island shores. Each one is a plain
// `Skiff` (a ShipPose plus a hull, a behaviour and a target); `stepSkiffs` advances them by a fixed dt and is pure and deterministic: every random number comes from
// stream(seed, 'skiff:<serial>') (the spawn) or stream(seed, 'skiff:<id>:<n>') (the n-th decision of a skiff), and the only inputs are the world pieces in `SkiffCtx`,
// the player and the tick count.
// A trip is free pursuit (no route search) with the same nine-heading, four-second look-ahead avoidance the trade ships use; it is only accepted if the open-water grid
// (`isOpen`, routes.ts) holds every 8 m along the straight line from where the skiff is to where it is going. Count: up to TUNING.skiffs.count within `bubble` metres of
// the player; one that gets beyond `despawn` metres is removed; new ones appear only 200-500 m from the player.
import { forward, right } from './axes.ts'
import { buried, nearby, type Collider, type ColliderHash } from './collision.ts'
import { HULLS, type HullKind } from './hulls.ts'
import { islandKeepOut, islandReach, type Island } from './islands.ts'
import { MODEL_FOOTPRINTS } from './modelFootprints.ts'
import { heightAt } from './terrain.ts'
import { stream } from './rng.ts'
import { isOpenBoat as isOpen } from './routes.ts' // (Q518: NPC boats also keep out of the pirate line's cut-off region)
import { hullColliders, placementAt, type ShipPlacement, type ShipPose } from './traffic.ts'
import { TUNING } from './tuning.ts'
import type { Village } from './village.ts'

export type SkiffHull = 'row' | 'speed' | 'fishing' | 'sail' | 'canoe'
export type SkiffBehaviour = 'moored' | 'travelling' | 'alongside' | 'recovering'
/** Where a skiff is moored / going: a spot on a village pier, the side of a big ship, a point off an island shore, or just where it floats ('sea', after a failed trip). */
export type SkiffTarget =
  | { kind: 'pier'; village: number; spot: number; x: number; z: number; heading: number }
  | { kind: 'ship'; ship: number; x: number; z: number }
  | { kind: 'shore'; x: number; z: number; heading: number }
  | { kind: 'sea'; x: number; z: number }

export interface Skiff extends ShipPose {
  /** The serial it was spawned with (unique for the life of the `Skiffs` state; the key of its random stream). */
  id: number
  hull: SkiffHull
  behaviour: SkiffBehaviour
  target: SkiffTarget
  /** Signed speed along the heading (m/s) and the yaw rate (rad/s). */
  speed: number
  yawRate: number
  /** Seconds left of the stay (moored, alongside) or of backing out (recovering). */
  timer: number
  /** Stuck detection: seconds without getting nearer, the best distance to the target so far; failed recoveries in a row. */
  stuckT: number
  stuckD: number
  recoverTries: number
  /** The villages next to where it started / is going (indices; -1 none): open water for `isOpen` includes their own pier area. */
  va: number
  vb: number
  /** Decisions taken so far (the key of the next decision's random stream). */
  trips: number
  /** Avoidance state: the heading step chosen last time, the heading it chose, the static colliders round it at the last decision. Not saved. */
  turnK: number
  chosen: number
  hitT: number
  near: Collider[]
}

export interface Skiffs {
  skiffs: Skiff[]
  /** The serial the next spawn attempt uses (a failed attempt uses one up too). */
  serial: number
}

/** A big ship a skiff may visit: a liner or trader lying at an anchorage or berth (the caller lists the ones that are; moving ones are ignored, `speed` < 1 m/s only). */
export interface BigShip { id: number; hull: HullKind; x: number; z: number; heading: number; vx: number; vz: number; /** Q368: a trader under way (the skiffs steer round it and are pushed out of it, but never pick it as a place to tie up). Omitted: it lies still. */ moving?: boolean }

export interface SkiffCtx {
  seed: number
  /** The villages by index (the world's `villages[i].village`): where the piers are. */
  villages: readonly Pick<Village, 'cx' | 'cz' | 'harbor'>[]
  /** The islands (shore targets). */
  islands: readonly Island[]
  bigShips: readonly BigShip[]
  player: { x: number; z: number; vx: number; vz: number }
  /** Everything static and solid (village, props), WITHOUT ships. */
  hash?: ColliderHash
  tick: number
  /** The train cars near the player as moving discs (Q332, trains.ts `trainDiscs`): steered round, and pushed out of (the trains never yield). Omitted: no trains. */
  trains?: readonly { x: number; z: number; vx: number; vz: number; r: number }[]
  /** Q368: the Ridge Line's runners near the player (trains.ts `runnerPoses`): vessels the skiffs steer round and are pushed out of, like the big ships. Omitted: none. */
  runners?: readonly (ShipPose & { hull: HullKind })[]
}

/** What the renderer takes (structurally the same as render/traffic.ts FleetItem). */
export interface SkiffItem { id: number; hull: SkiffHull; loaded: false; p: ShipPlacement }

export const newSkiffs = (): Skiffs => ({ skiffs: [], serial: 0 })

const SKIFF_HULLS: readonly (readonly [SkiffHull, number])[] = [['row', 3], ['fishing', 3], ['sail', 2], ['speed', 2], ['canoe', 2]]
/** Mooring spots by a village's gate dock, in the village's local frame (a across, b toward the harbor; legacy front 14): off the +a end of the quay, on the sand short of it (Q338: the quay runs a -6.25..6.25 at b = front + 15.75..18.25; the runner lies further out, beside the quay's end), a hull circle (1.7 m) clear of every dock tile, 3.5 m apart. (Moving them to the -a end made skiffs graze the quay: the traders come in from -a.) */
export const PIER_SPOTS: readonly (readonly [number, number])[] = [[10, 24.3], [10, 27.8]]
/** Trip legs: nearer than MIN_TRIP is not worth sailing, farther than MAX_TRIP (pier to pier: MAX_PIER_TRIP) is not tried. */
const MIN_TRIP = 40, MAX_TRIP = 500, MAX_PIER_TRIP = 450
/** Every trip line is checked every LINE_STEP m with this slack on the open-water grid (the shore points lie 5 m outside the island's blocked circle: 12 m margin - 8). */
const LINE_STEP = 8, SLACK = -8, SHORE_OFFSET = 5
/** The hard limit of the steering: never into the island's own slope (the limit minus 12 m margin), whatever the soft limit says. */
const HARD_SLACK = -12
const STEP = 16 * Math.PI / 180
const SAMPLES = [0.8, 1.6, 2.4, 3.2, 4]
/** Q534: a skiff takes its straight heading when clear only this far (m) from its target, and only with no pier within about `PIER_NEAR` m (the collision hash's cells: a little farther along the diagonals, the safe direction). Second try 2026-11-21: 40 m and 'a pier among the look-ahead colliders' still left one extra pier graze on seed 4 in the CI soak (2 against a cap of 1), so both were widened. */
const PIER_CLEAR = 60
const PIER_NEAR = 50
/** Q534: out in the open: far from its target and with no pier near: the only place a skiff takes its clear straight heading (near piers the starboard preference keeps it off the pier ends). */
export function skiffInOpen(s: { x: number; z: number }, ctx: Pick<SkiffCtx, 'hash'>, toTarget: number): boolean {
  return toTarget > PIER_CLEAR && !(ctx.hash && nearby(ctx.hash, s.x, s.z, PIER_NEAR).some((c) => c.kind === 'dock'))
}
const ACCEL = 2.5, BRAKE = 4
const wrapAngle = (a: number): number => Math.atan2(Math.sin(a), Math.cos(a))
const headingOf = (dx: number, dz: number): number => Math.atan2(-dx, -dz)
const clamp = (v: number, lo: number, hi: number): number => Math.max(lo, Math.min(hi, v))
const reachOf = (h: SkiffHull): number => HULLS[h].circles.reduce((m, c) => Math.max(m, Math.abs(c.off) + c.r), 0)
const cruiseOf = (h: SkiffHull): number => Math.min(HULLS[h].speed, TUNING.skiffs.speed)
const dist = (a: { x: number; z: number }, b: { x: number; z: number }): number => Math.hypot(a.x - b.x, a.z - b.z)

/** The world position and mooring heading (nose toward the village, the way a boat arriving from the sea lies) of pier spot `spot` of village `v` (measured from its gate wall: `front`, Q300). */
export function pierSpot(v: Pick<Village, 'cx' | 'cz' | 'harbor'> & { front?: number }, spot: number): { x: number; z: number; heading: number } {
  const [hx, hz] = v.harbor, [a, b0] = PIER_SPOTS[spot]!, b = b0 + ((v.front ?? 14) - 14)
  return { x: v.cx + a * -hz + b * hx, z: v.cz + a * hx + b * hz, heading: Math.atan2(hx, hz) }
}

/** Metres from a big ship's middle to the point a skiff lies at beside it: the model's half width + 3, but always clear of the hull circles and the skiff's own. */
export function alongsideOffset(ship: { hull: HullKind }): number {
  const h = HULLS[ship.hull], halfW = MODEL_FOOTPRINTS[h.model]!.size[0] * h.scale / 2, circle = h.circles.reduce((m, c) => Math.max(m, c.r), 0)
  return Math.max(halfW + 3, circle + 1.7 + 0.5)
}
/** The point beside the big ship's starboard side where a skiff lies alongside. */
export function alongsidePoint(ship: BigShip): [number, number] {
  const [rx, rz] = right(ship.heading), k = alongsideOffset(ship)
  return [ship.x + rx * k, ship.z + rz * k]
}
/** Where a skiff moored to an island shore lies: SHORE_OFFSET m outside the island's blocked circle, on the side toward (x, z). */
export function shorePoint(isl: Island, x: number, z: number): { x: number; z: number; heading: number } {
  const r = Math.max(islandReach(isl), islandKeepOut(isl)) + SHORE_OFFSET, dx = x - isl.x, dz = z - isl.z, d = Math.hypot(dx, dz) || 1
  const nx = dx / d, nz = dz / d
  return { x: isl.x + nx * r, z: isl.z + nz * r, heading: headingOf(-nz, nx) } // (along the shore)
}

/** The index of the village within 160 m of the point (its pier area is open water for the trip), or -1. */
function villageNear(ctx: SkiffCtx, x: number, z: number): number {
  let best = -1, bd = 160
  ctx.villages.forEach((v, i) => { const d = Math.hypot(v.cx - x, v.cz - z); if (d < bd) { bd = d; best = i } })
  return best
}

/** Is the straight line from (x0, z0) to (x1, z1) open water at every 8 m (villages `a` and `b` own their areas)? */
export function lineOpen(seed: number, x0: number, z0: number, x1: number, z1: number, a: number, b: number): boolean {
  const n = Math.max(1, Math.ceil(Math.hypot(x1 - x0, z1 - z0) / LINE_STEP))
  for (let i = 1; i <= n; i++) {
    const t = i / n
    if (!isOpen(seed, x0 + (x1 - x0) * t, z0 + (z1 - z0) * t, a, b, SLACK)) return false
  }
  return true
}

type Kind = 'pier' | 'ship' | 'shore'
interface Candidate { kind: Kind; target: SkiffTarget }

/** Every place a skiff could go (or spawn) at the moment, within [lo, hi] metres of (ox, oz): free pier spots, big ships nobody is at, island shores (the point nearest (sx, sz)). */
function candidates(st: Skiffs, ctx: SkiffCtx, self: Skiff | undefined, ox: number, oz: number, sx: number, sz: number, lo: number, hi: number, kinds: ReadonlySet<Kind>): Candidate[] {
  const out: Candidate[] = []
  const inRange = (x: number, z: number): boolean => { const d = Math.hypot(x - ox, z - oz); return d >= lo && d <= hi }
  const others = st.skiffs.filter((s) => s !== self)
  if (kinds.has('pier'))
    ctx.villages.forEach((v, i) => {
      for (let j = 0; j < PIER_SPOTS.length; j++) {
        if (others.some((s) => s.target.kind === 'pier' && s.target.village === i && s.target.spot === j)) continue
        const p = pierSpot(v, j)
        if (inRange(p.x, p.z)) out.push({ kind: 'pier', target: { kind: 'pier', village: i, spot: j, ...p } })
      }
    })
  if (kinds.has('ship'))
    for (const b of ctx.bigShips) {
      if (b.moving || Math.hypot(b.vx, b.vz) >= 1 || others.some((s) => s.target.kind === 'ship' && s.target.ship === b.id)) continue
      const [x, z] = alongsidePoint(b)
      if (inRange(x, z)) out.push({ kind: 'ship', target: { kind: 'ship', ship: b.id, x, z } })
    }
  if (kinds.has('shore'))
    for (const isl of ctx.islands) {
      if (others.some((s) => s.target.kind === 'shore' && dist(s.target, shorePoint(isl, ox, oz)) < 6)) continue
      const p = shorePoint(isl, sx, sz)
      if (inRange(p.x, p.z)) out.push({ kind: 'shore', target: { kind: 'shore', ...p } })
    }
  return out
}

/** The weights of the next trip by what the skiff is at now (plan: pier -> big ship 35, big ship -> pier 25, pier -> pier 15, pier or ship -> shore 25). */
const TRIP_WEIGHTS: Record<SkiffTarget['kind'], Partial<Record<Kind, number>>> = {
  pier: { ship: 35, pier: 15, shore: 25 },
  ship: { pier: 25, shore: 25 },
  shore: { ship: 35, pier: 25, shore: 10 },
  sea: { ship: 35, pier: 25, shore: 10 },
}

/** Picks the next target for a skiff at (x, z) that is at `origin`: a weighted kind, a candidate, and the straight line must be open; up to 8 tries. */
function pickTrip(st: Skiffs, ctx: SkiffCtx, self: Skiff, origin: SkiffTarget['kind'], rng: () => number): { target: SkiffTarget; va: number; vb: number } | undefined {
  const W = TRIP_WEIGHTS[origin]
  const kinds = new Set<Kind>(Object.keys(W) as Kind[])
  const all = candidates(st, ctx, self, self.x, self.z, self.x, self.z, MIN_TRIP, MAX_TRIP, kinds)
  const pool = all.filter((c) => c.kind !== 'pier' || origin !== 'pier' || Math.hypot(c.target.x - self.x, c.target.z - self.z) <= MAX_PIER_TRIP)
  const va = villageNear(ctx, self.x, self.z)
  for (let tries = 0; tries < 8 && pool.length; tries++) {
    const present = (['pier', 'ship', 'shore'] as Kind[]).filter((k) => pool.some((c) => c.kind === k) && (W[k] ?? 0) > 0)
    if (!present.length) return undefined
    let u = rng() * present.reduce((n, k) => n + W[k]!, 0), kind = present[0]!
    for (const k of present) { if (u < W[k]!) { kind = k; break } u -= W[k]! }
    const of = pool.filter((c) => c.kind === kind), c = of[Math.floor(rng() * of.length)]!
    const vb = villageNear(ctx, c.target.x, c.target.z)
    if (lineOpen(ctx.seed, self.x, self.z, c.target.x, c.target.z, va, vb)) return { target: c.target, va, vb }
  }
  return undefined
}

function pickHull(u: number): SkiffHull {
  const total = SKIFF_HULLS.reduce((a, [, w]) => a + w, 0)
  let x = u * total
  for (const [k, w] of SKIFF_HULLS) { if (x < w) return k; x -= w }
  return SKIFF_HULLS[0]![0]
}

const between = (rng: () => number, [lo, hi]: readonly [number, number]): number => lo + rng() * (hi - lo)

function blank(id: number, hull: SkiffHull, target: SkiffTarget, x: number, z: number, heading: number): Skiff {
  return { id, hull, x, z, heading, vx: 0, vz: 0, behaviour: 'moored', target, speed: 0, yawRate: 0, timer: 0, stuckT: 0, stuckD: Infinity, recoverTries: 0, va: -1, vb: -1, trips: 0, turnK: 0, chosen: heading, hitT: Infinity, near: [] }
}

interface SpawnRange { lo: number; hi: number; midTrip: boolean }

/** One spawn attempt (always uses up a serial): a hull, then an endpoint (pier spot 3, big ship 2, island shore 2 by weight) between lo and hi metres from the player; with `midTrip` half of them start on a trip instead. Returns the skiff or undefined. */
function spawnOne(st: Skiffs, ctx: SkiffCtx, range: SpawnRange): Skiff | undefined {
  const id = st.serial++
  const rng = stream(ctx.seed, `skiff:${id}`)
  const hull = pickHull(rng())
  const p = ctx.player
  const all = candidates(st, ctx, undefined, p.x, p.z, p.x, p.z, range.lo, range.hi, new Set<Kind>(['pier', 'ship', 'shore']))
  const W: Record<Kind, number> = { pier: 3, ship: 2, shore: 2 }
  const present = (['pier', 'ship', 'shore'] as Kind[]).filter((k) => all.some((c) => c.kind === k))
  if (!present.length) return undefined
  let u = rng() * present.reduce((n, k) => n + W[k], 0), kind = present[0]!
  for (const k of present) { if (u < W[k]) { kind = k; break } u -= W[k] }
  const of = all.filter((c) => c.kind === kind), c = of[Math.floor(rng() * of.length)]!
  const t = c.target
  const heading = t.kind === 'ship' ? (ctx.bigShips.find((b) => b.id === t.ship)?.heading ?? 0) : t.kind === 'sea' ? 0 : t.heading
  const s = blank(id, hull, t, t.x, t.z, heading)
  s.va = s.vb = villageNear(ctx, t.x, t.z)
  const b = t.kind === 'ship' ? ctx.bigShips.find((q) => q.id === t.ship) : undefined
  if (b) { s.vx = b.vx; s.vz = b.vz }
  s.behaviour = t.kind === 'ship' ? 'alongside' : 'moored'
  s.timer = between(rng, t.kind === 'ship' ? TUNING.skiffs.alongside : TUNING.skiffs.pierWait)
  if (t.kind === 'ship') { /* alongside keeps its full stay */ } else if (!range.midTrip) s.timer = Math.min(s.timer, 1 + 3 * rng()) // a skiff that appears (200+ m away) soon sets off: nothing sits still for half a minute the moment it is seen
  else if (rng() < 0.7) s.timer = 0.5 + 2 * rng() // so do most of the first fill
  // Not on top of anything: the hull circles clear the other skiffs and the big ships.
  const mine = hullColliders(s, hull)
  const clash = (cols: Collider[]): boolean => cols.some((a) => mine.some((m) => Math.hypot(a.x - m.x, a.z - m.z) < a.r + m.r))
  if (st.skiffs.some((o) => clash(hullColliders(o, o.hull))) || ctx.bigShips.some((o) => clash(hullColliders(o, o.hull)))) return undefined
  if (range.midTrip && rng() < 0.75) {
    const trip = pickTrip(st, ctx, s, t.kind, rng)
    if (trip) {
      const f = 0.15 + 0.7 * rng(), x = s.x + (trip.target.x - s.x) * f, z = s.z + (trip.target.z - s.z) * f, d = Math.hypot(x - p.x, z - p.z)
      const ground = (gx: number, gz: number): number => heightAt(ctx.seed, gx, gz)
      const onSolid = ctx.hash !== undefined && nearby(ctx.hash, x, z, reachOf(hull)).some((o) => o.kind !== 'ship' && !buried(o, ground, o.x, o.z) && Math.hypot(o.x - x, o.z - z) < o.r + reachOf(hull)) // (a point part-way along the line may lie inside a house or rock: then it stays at its start)
      if (d >= range.lo && d <= range.hi && !onSolid) {
        s.x = x; s.z = z; s.target = trip.target; s.va = trip.va; s.vb = trip.vb; s.behaviour = 'travelling'
        s.heading = s.chosen = headingOf(trip.target.x - x, trip.target.z - z)
        s.speed = cruiseOf(hull)
        const [fx, fz] = forward(s.heading)
        s.vx = fx * s.speed; s.vz = fz * s.speed
        s.stuckD = Math.hypot(trip.target.x - x, trip.target.z - z)
        s.trips = 1
      }
    }
  }
  st.skiffs.push(s)
  return s
}

/** The first fill at world / scene start: up to TUNING.skiffs.count skiffs 60 m to `bubble` m from the player, some of them mid-trip (deterministic from the seed). */
export function fillSkiffs(seed: number, ctx: SkiffCtx): Skiffs {
  const st = newSkiffs()
  const c = { ...ctx, seed }
  for (let k = 0; k < TUNING.skiffs.count * 4 && st.skiffs.length < TUNING.skiffs.count; k++) spawnOne(st, c, { lo: 60, hi: TUNING.skiffs.bubble, midTrip: true })
  return st
}

/** Looks 4 s ahead on nine headings round `desired` and keeps the best one: nearest the desired heading that predicts no overlap (the hull's circles against rocks, props, the player, the other skiffs and the big ships, the middle against the open-water grid). Samples beyond the target are ignored (a skiff nosing into a mooring). */
function decide(s: Skiff, st: Skiffs, ctx: SkiffCtx, desired: number, toTarget: number, ignoreShip: number): void {
  const own = HULLS[s.hull].circles, v = Math.max(Math.abs(s.speed), 3), R = 20 + v * 4, reach = reachOf(s.hull)
  s.near = ctx.hash ? nearby(ctx.hash, s.x, s.z, R).filter((c) => c.kind !== 'ship' && !buried(c, (x, z) => heightAt(ctx.seed, x, z), c.x, c.z)) : []
  const threats: { x: number; z: number; vx: number; vz: number; r: number }[] = []
  const pl = ctx.player
  if (Math.hypot(pl.x - s.x, pl.z - s.z) < R + 5 + reach) threats.push({ x: pl.x, z: pl.z, vx: pl.vx, vz: pl.vz, r: 5 })
  for (const o of st.skiffs) {
    if (o === s || Math.hypot(o.x - s.x, o.z - s.z) >= R + reach + 3) continue
    for (const c of hullColliders(o, o.hull)) threats.push({ x: c.x, z: c.z, vx: o.vx, vz: o.vz, r: c.r })
  }
  for (const o of ctx.bigShips) {
    if (o.id === ignoreShip || Math.hypot(o.x - s.x, o.z - s.z) >= R + reach + 25) continue
    for (const c of hullColliders(o, o.hull)) threats.push({ x: c.x, z: c.z, vx: o.vx, vz: o.vz, r: c.r })
  }
  for (const o of ctx.runners ?? []) { // (Q368: a runner is a vessel like a big ship)
    if (Math.hypot(o.x - s.x, o.z - s.z) >= R + reach + 10) continue
    for (const c of hullColliders(o, o.hull)) threats.push({ x: c.x, z: c.z, vx: o.vx, vz: o.vz, r: c.r })
  }
  for (const d of ctx.trains ?? []) if (Math.hypot(d.x - s.x, d.z - s.z) < R + reach + d.r + Math.hypot(d.vx, d.vz) * SAMPLES[SAMPLES.length - 1]!) threats.push({ ...d, r: d.r + TUNING.traffic.trainClearance }) // (Q332: fast, so looked for as far as it goes in the look-ahead, and given room)
  const openHere = isOpen(ctx.seed, s.x, s.z, s.va, s.vb, SLACK)
  const clearOfPiers = skiffInOpen(s, ctx, toTarget) // (Q534: out in the open, away from any pier and not yet coming in to moor)
  let best = -Infinity, bestK = 0, bestHit = Infinity
  for (let k = -4; k <= 4; k++) {
    const h = desired + k * STEP, [fx, fz] = forward(h)
    let pen = 0, hit = Infinity
    for (let i = 0; i < SAMPLES.length; i++) {
      const ts = SAMPLES[i]!
      if (v * ts > toTarget + 0.5) break
      const px = s.x + fx * v * ts, pz = s.z + fz * v * ts
      let blocked = false
      for (const m of threats) {
        const mx = m.x + m.vx * ts, mz = m.z + m.vz * ts
        for (const c of own) { const rr = c.r + m.r + 0.5; if ((px + fx * c.off - mx) ** 2 + (pz + fz * c.off - mz) ** 2 < rr * rr) { blocked = true; break } }
        if (blocked) break
      }
      if (!blocked)
        for (const oc of own) {
          const cx = px + fx * oc.off, cz = pz + fz * oc.off
          for (const c of s.near) { const rr = oc.r + c.r; if ((cx - c.x) ** 2 + (cz - c.z) ** 2 < rr * rr) { blocked = true; break } }
          if (blocked) break
        }
      if (!blocked && ((openHere && !isOpen(ctx.seed, px, pz, s.va, s.vb, SLACK)) || !isOpen(ctx.seed, px, pz, s.va, s.vb, HARD_SLACK))) blocked = true
      if (blocked) { pen += 1.2 - 0.2 * i; hit = Math.min(hit, ts) }
    }
    if (k === 0 && pen === 0 && clearOfPiers) { bestK = 0; bestHit = Infinity; break } // (Q534, as Q533 for traders: the way to the guide point is clear: take it. Otherwise, once anything deflected a skiff one STEP to starboard, the starboard bias (0.05) plus the keep-your-side bonus (0.15) held it there (1.16 against 1.0 for straight): about 7 % of skiffs under way sailed one STEP off their line. Only away from piers: near them the starboard bias keeps skiffs off the pier ends, and without it they grazed them in the CI soak, 488e234)
    const score = Math.cos(k * STEP) - 2 * pen + (k === s.turnK ? 0.15 : 0) - (k * s.turnK < 0 ? 0.4 : 0) + (k < 0 ? 0.05 : 0)
    if (score > best) { best = score; bestK = k; bestHit = hit }
  }
  s.turnK = bestK; s.chosen = wrapAngle(desired + bestK * STEP); s.hitT = bestHit
}

/** The safety net: the hull's circles are pushed out of the static colliders near the skiff and of the big ships' circles close by (a few passes), and the speed into them is lost. */
function pushOut(s: Skiff, ctx: SkiffCtx): void {
  const cols: Collider[] = [...s.near]
  for (const b of ctx.bigShips) if (Math.hypot(b.x - s.x, b.z - s.z) < 30) cols.push(...hullColliders(b, b.hull))
  for (const o of ctx.runners ?? []) if (Math.hypot(o.x - s.x, o.z - s.z) < 30) cols.push(...hullColliders(o, o.hull))
  for (const d of ctx.trains ?? []) if (Math.hypot(d.x - s.x, d.z - s.z) < 15 + d.r) cols.push({ x: d.x, z: d.z, r: d.r, kind: 'ship', vx: d.vx, vz: d.vz }) // (Q332: a train car shoves a skiff aside)
  if (!cols.length) return
  const circles = HULLS[s.hull].circles
  for (let pass = 0; pass < 3; pass++) {
    let moved = false
    const [fx, fz] = forward(s.heading)
    for (const oc of circles) {
      const cx = s.x + fx * oc.off, cz = s.z + fz * oc.off
      for (const c of cols) {
        const dx = cx - c.x, dz = cz - c.z, d = Math.hypot(dx, dz), need = oc.r + c.r
        if (d >= need) continue
        const nx = d > 1e-6 ? dx / d : -fx, nz = d > 1e-6 ? dz / d : -fz
        s.x += nx * (need - d); s.z += nz * (need - d)
        if (s.vx * nx + s.vz * nz < 0) { s.speed *= 0.5; s.vx *= 0.5; s.vz *= 0.5 }
        moved = true
        break
      }
    }
    if (!moved) break
  }
}

/** Two skiffs never overlap: touching hull circles are pushed apart (a moored one stays put). */
function separate(skiffs: readonly Skiff[]): void {
  for (let i = 0; i < skiffs.length; i++)
    for (let j = i + 1; j < skiffs.length; j++) {
      const a = skiffs[i]!, b = skiffs[j]!
      const reach = reachOf(a.hull) + reachOf(b.hull)
      if ((a.x - b.x) ** 2 + (a.z - b.z) ** 2 >= reach * reach) continue
      const wa = a.behaviour === 'moored' ? 0 : b.behaviour === 'moored' ? 1 : 0.5
      for (const ha of hullColliders(a, a.hull))
        for (const hb of hullColliders(b, b.hull)) {
          const dx = ha.x - hb.x, dz = ha.z - hb.z, d = Math.hypot(dx, dz), need = ha.r + hb.r
          if (d >= need) continue
          const nx = d > 1e-6 ? dx / d : 1, nz = d > 1e-6 ? dz / d : 0, pen = need - d
          a.x += nx * pen * wa; a.z += nz * pen * wa
          b.x -= nx * pen * (1 - wa); b.z -= nz * pen * (1 - wa)
        }
    }
}

/** Gives the skiff its next trip (from what it is at now), or leaves it idle where it floats for a few seconds. */
function replan(s: Skiff, st: Skiffs, ctx: SkiffCtx): void {
  const rng = stream(ctx.seed, `skiff:${s.id}:${s.trips++}`)
  const trip = pickTrip(st, ctx, s, s.target.kind, rng)
  if (!trip) { s.target = { kind: 'sea', x: s.x, z: s.z }; s.behaviour = 'moored'; s.timer = 4; s.vx = s.vz = 0; s.speed = 0; return }
  s.target = trip.target; s.va = trip.va; s.vb = trip.vb
  s.behaviour = 'travelling'; s.stuckT = 0; s.stuckD = Math.hypot(trip.target.x - s.x, trip.target.z - s.z)
}

/** Leaves a ship that is gone / a trip that cannot go on: floats for a moment, then plans again. */
const goSea = (s: Skiff): void => { s.target = { kind: 'sea', x: s.x, z: s.z }; s.behaviour = 'moored'; s.timer = 0; s.speed = 0; s.vx = s.vz = 0 }

function stepOne(s: Skiff, st: Skiffs, ctx: SkiffCtx, dt: number): void {
  const hull = HULLS[s.hull], cruise = cruiseOf(s.hull), tgt = s.target
  let ship: BigShip | undefined
  if (tgt.kind === 'ship') {
    ship = ctx.bigShips.find((b) => b.id === tgt.ship)
    if (!ship || ship.moving) { goSea(s); return } // (gone, or under way: Q368 lists the moving traders too, for the steering only)
    ;[tgt.x, tgt.z] = alongsidePoint(ship)
  }
  if (s.behaviour === 'moored') {
    s.timer -= dt
    s.speed = 0; s.vx = s.vz = 0
    if (tgt.kind === 'pier' || tgt.kind === 'shore') { // settles onto the exact spot (it arrives within 2.5 m of it)
      const k = Math.min(1, 3 * dt)
      s.x += (tgt.x - s.x) * k; s.z += (tgt.z - s.z) * k
      s.heading = wrapAngle(s.heading + wrapAngle(tgt.heading - s.heading) * k)
    }
    if (s.timer <= 0) replan(s, st, ctx)
    return
  }
  if (s.behaviour === 'alongside' && ship) { // holds the point beside the ship, moving with it
    const k = Math.min(1, 4 * dt), dx = (tgt.x - s.x) * k, dz = (tgt.z - s.z) * k
    s.x += dx; s.z += dz
    s.vx = ship.vx + dx / dt; s.vz = ship.vz + dz / dt
    s.speed = Math.hypot(ship.vx, ship.vz)
    s.heading = wrapAngle(s.heading + wrapAngle(ship.heading - s.heading) * k)
    s.timer -= dt
    if (s.timer <= 0) { s.target = { kind: 'ship', ship: ship.id, x: s.x, z: s.z }; replan(s, st, ctx) }
    return
  }
  if (s.behaviour === 'recovering') {
    s.speed = -1.5
    const [fx, fz] = forward(s.heading)
    s.x += fx * s.speed * dt; s.z += fz * s.speed * dt; s.vx = fx * s.speed; s.vz = fz * s.speed
    pushOut(s, ctx)
    s.timer -= dt
    if (s.timer <= 0) { s.target = { kind: 'sea', x: s.x, z: s.z }; s.stuckT = 0; replan(s, st, ctx) }
    return
  }
  // Travelling: pursuit of the target with avoidance.
  const dx = tgt.x - s.x, dz = tgt.z - s.z, d = Math.hypot(dx, dz)
  if (tgt.kind === 'ship' ? d < 3 : d < 2.5) {
    s.speed = 0; s.vx = s.vz = 0; s.yawRate = 0; s.stuckT = 0; s.recoverTries = 0
    if (tgt.kind === 'ship') { s.behaviour = 'alongside'; s.timer = between(stream(ctx.seed, `skiff:${s.id}:${s.trips++}`), TUNING.skiffs.alongside) }
    else { s.behaviour = 'moored'; s.timer = between(stream(ctx.seed, `skiff:${s.id}:${s.trips++}`), TUNING.skiffs.pierWait) }
    return
  }
  const desired = headingOf(dx, dz)
  if ((ctx.tick + s.id) % TUNING.traffic.decideTicks === 0) decide(s, st, ctx, desired, d, tgt.kind === 'ship' && d < 25 ? tgt.ship : -1)
  else s.chosen = wrapAngle(desired + s.turnK * STEP)
  let v0 = Math.min(cruise, Math.sqrt(2 * ACCEL * Math.max(0, d - 0.5)) + 0.4)
  if (s.hitT < Infinity) v0 *= clamp((s.hitT - SAMPLES[0]!) / 2, 0, 1)
  v0 *= clamp(1.5 - Math.abs(wrapAngle(s.chosen - s.heading)), 0.1, 1) // a boat that has to turn round first crawls (it turns almost on the spot: no swinging wide into a shore)
  s.speed = v0 > s.speed ? Math.min(v0, s.speed + ACCEL * dt) : Math.max(v0, s.speed - BRAKE * dt)
  const cap = hull.maxYawRate * clamp(Math.abs(s.speed) / 1.5, 0.6, 1), want = clamp(wrapAngle(s.chosen - s.heading) * 2, -cap, cap)
  s.yawRate += clamp(want - s.yawRate, -2 * dt, 2 * dt)
  s.heading = wrapAngle(s.heading + s.yawRate * dt)
  const [fx, fz] = forward(s.heading)
  const sx = ship && d < 15 ? ship.vx : 0, sz = ship && d < 15 ? ship.vz : 0 // within 15 m of a ship: moves with it
  s.vx = fx * s.speed + sx; s.vz = fz * s.speed + sz
  s.x += s.vx * dt; s.z += s.vz * dt
  pushOut(s, ctx)
  if (d < s.stuckD - 1.5) { s.stuckD = d; s.stuckT = 0 }
  else {
    s.stuckT += dt
    if (s.stuckT >= 8) { s.behaviour = 'recovering'; s.timer = 3; s.recoverTries++; s.stuckT = 0; s.stuckD = Infinity }
  }
}

/** Advances every skiff by `dt` (1/60 s): moves, removes the ones beyond TUNING.skiffs.despawn from the player (and the hopelessly stuck ones out of sight) and, once a second, adds one (200-500 m from the player) if fewer than `count` are alive in all. */
export function stepSkiffs(st: Skiffs, ctx: SkiffCtx, dt: number): void {
  const T = TUNING.skiffs, p = ctx.player
  st.skiffs = st.skiffs.filter((s) => dist(s, p) <= T.despawn && !(s.recoverTries >= 4 && dist(s, p) > 250))
  for (const s of st.skiffs) stepOne(s, st, ctx, dt)
  separate(st.skiffs)
  if (ctx.tick % 60 === 0 && st.skiffs.length < T.count) spawnOne(st, ctx, { lo: T.spawnMin, hi: T.bubble + 50, midTrip: false })
}

/** The skiffs' hull circles as colliders for the collision hash (kind 'ship', with their velocity unless `moving` is false: frozen time), only those within TUNING.traffic.collideRange of (px, pz). */
export function skiffColliders(st: Skiffs, px: number, pz: number, moving = true): Collider[] {
  const out: Collider[] = []
  for (const s of st.skiffs) if (Math.hypot(s.x - px, s.z - pz) < TUNING.traffic.collideRange) out.push(...hullColliders(s, s.hull, moving))
  return out
}

/** The skiffs ready to draw (pose from the ground under the hull): pass them to the fleet view with the trade ships. */
export function skiffPlacements(st: Skiffs, seed: number): SkiffItem[] {
  return st.skiffs.map((s) => ({ id: s.id, hull: s.hull, loaded: false as const, p: placementAt(seed, s, s.hull) }))
}
