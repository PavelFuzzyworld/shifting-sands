// The pirates (Q376 slice 2): a few bands, one pirate ship each (pirateSmall / pirateMedium), SIMULATED AGENTS that patrol the middle of a trade-route leg to and fro, notice the player's ship by SIGHT (never by radar: Pavel 2026-11-17),
// stalk it and close in to start a Standoff (src/sim/battle.ts). They are not clock-driven: the state is a plain `Pirates`, saved with the world (`encodePirates`), stepped by a fixed dt from the world pieces in `PirateCtx`.
// Steering is the NPC steering of the traders and the runners (src/sim/vesselSteer.ts: the arc chooser, the push-out): a pirate gives way to the player, the traders, the skiffs, the runners, the other pirates and the train cars, and keeps
// to open water (routes.ts `isOpen`). It is slower than the sand ship (hulls.ts: 5 / 5.5 m/s against 8.5 at the lowest throttle step), so a fight can always be avoided. Pirates never shoot outside a Standoff.
// The sight rule (`canSee`, `updateSight`): a pirate is in sight when it is within `TUNING.pirates.sight` m (dust cuts the range) and the ground does not hide it (a line from the eye over the ground to the mast top). Only a pirate in sight is
// on the minimap and the world map, and it fades out `seenFade` s after it is lost; the first sight of a band is reported (the News tab), and a route where one was seen is remembered (`warned`, saved).
// Seeds: the spawn comes from stream(seed, 'pirate:...'); the only other inputs are the world pieces, the player and the tick count. States: patrol, stalk, engage (a Standoff is on: frozen), fled (keeps away for a while), beaten (a wreck).
import { forward } from './axes.ts'
import { buried, nearby, type Collider, type ColliderHash } from './collision.ts'
import { HULLS, type Hull } from './hulls.ts'
import { stream, hashString } from './rng.ts'
import { directionAt, isOpen, pointAt, type Leg, type Route } from './routes.ts'
import { heightAt } from './terrain.ts'
import { hullColliders, nearestAlong, type ShipPose } from './traffic.ts'
import { TUNING } from './tuning.ts'
import { noteRelocation } from './relocations.ts'
import { chooseArc, headingToward, pushOut, turnTo, type Solid } from './vesselSteer.ts'

export type PirateHull = 'pirateSmall' | 'pirateMedium' | 'pirateLarge'
export type PirateState = 'patrol' | 'stalk' | 'engage' | 'fled' | 'beaten'
export const PIRATE_STATES: readonly PirateState[] = ['patrol', 'stalk', 'engage', 'fled', 'beaten']
/** The pirate hulls in SAVE order (the saved number is an index: append only). Worlds spawn only the first two (spawn below picks index 0 / 1): pirateLarge (Q497) waits for a player who owns a T4 and appears in the test scenes only. */
const PIRATE_HULLS: readonly PirateHull[] = ['pirateMedium', 'pirateSmall', 'pirateLarge']

export interface Pirate extends ShipPose {
  /** The band: the index it was spawned with (never reused; the key of its dice). */
  id: number
  hull: PirateHull
  /** The route (index into the world's routes) whose middle it patrols, and which way along its `out` leg it sails now. */
  route: number
  dir: 1 | -1
  /** Metres along the leg (the point of the leg nearest the ship). */
  along: number
  speed: number
  yawRate: number
  state: PirateState
  /** Seconds left of a stalk (it gives up) or of a flight (it keeps away). */
  timer: number
  /** Seconds before it may stalk or start a Standoff again (after one, or after giving up). */
  hold: number
  /** Standoffs fought so far (with the band's id: the key of the next fight's dice). */
  fights: number
  /** It still has cargo to give up (a robbed band has none left). */
  cargo: boolean
  /** The band has been seen (its News entry is made) and the seconds since it was last in sight (Infinity: never / not since the world loaded), with where it was then. Not saved. */
  sighted: boolean
  seenT: number
  lastX: number
  lastZ: number
  lastHeading: number
  /** A wreck (state 'beaten'): its timber has been salvaged. */
  salvaged: boolean
  /** Stuck detection (seconds without moving on, failed tries). Not saved. */
  stuckT: number
  tries: number
  /** The heading step chosen last time is not kept: the arc chooser is memoryless. The solids round it at the last tick (the push-out reads them). Not saved. */
  near: Collider[]
}

export interface Pirates {
  ships: Pirate[]
  /** The routes (indices) where a pirate has been seen: the world map shades them. Saved. */
  warned: number[]
  tick: number
}

export interface PirateCtx {
  seed: number
  routes: readonly Route[]
  /** The player's ship (always avoided); `hunt` = pirates may notice it (false in the dinghy, docked, in a scene or a menu). */
  player?: { x: number; z: number; vx: number; vz: number }
  hunt: boolean
  /** The static colliders (villages and the streamed props near the player). */
  hash?: ColliderHash
  /** The other vessels near: traders, skiffs, runners (given way to). */
  ships?: readonly (ShipPose & { hull: keyof typeof HULLS })[]
  /** The train cars as moving discs (given way to; they never yield). */
  trains?: readonly { x: number; z: number; vx: number; vz: number; r: number }[]
}

const wrap = (a: number): number => Math.atan2(Math.sin(a), Math.cos(a))
const clamp = (v: number, lo: number, hi: number): number => Math.max(lo, Math.min(hi, v))
const headingOf = (dx: number, dz: number): number => Math.atan2(-dx, -dz)
const T = (): typeof TUNING.pirates => TUNING.pirates
export const pirateHull = (p: { hull: PirateHull }): Hull => HULLS[p.hull]
const legOf = (routes: readonly Route[], p: Pirate): Leg => routes[p.route]!.out

/** The dice seed of band `p`'s next Standoff (fixed by the world seed, the band and how many it has fought: a reload cannot re-roll it). */
export const battleSeedOf = (seed: number, p: Pick<Pirate, 'id' | 'fights'>): number => hashString(`${seed}:pirate${p.id}:${p.fights}`)

const blank = (id: number, hull: PirateHull, route: number, dir: 1 | -1, along: number, leg: Leg): Pirate => {
  const [x, z] = pointAt(leg, along), [dx, dz] = directionAt(leg, along), h = headingOf(dx * dir, dz * dir)
  return { id, hull, route, dir, along, x, z, heading: h, vx: 0, vz: 0, speed: 0, yawRate: 0, state: 'patrol', timer: 0, hold: 0, fights: 0, cargo: true, sighted: false, seenT: Infinity, lastX: x, lastZ: z, lastHeading: h, salvaged: false, stuckT: 0, tries: 0, near: [] }
}

/** The pirates of a world: up to `TUNING.pirates.bands`, each on a different trade route (when there are enough) long enough to hold a patrol, placed by the seed. A world with no usable route has none. */
export function spawnPirates(seed: number, routes: readonly Route[]): Pirates {
  const K = T(), rng = stream(seed, 'pirate:spawn'), usable = routes.filter((r) => r.kind === 'trade' && r.out.length > 2 * K.endMargin + 80).map((r) => r.index)
  for (let i = usable.length - 1; i > 0; i--) { const j = Math.floor(rng() * (i + 1)); [usable[i], usable[j]] = [usable[j]!, usable[i]!] }
  const ships: Pirate[] = []
  for (let i = 0; i < Math.min(K.bands, usable.length); i++) {
    const r = routes[usable[i]!]!, leg = r.out, u = rng(), along = K.endMargin + (leg.length - 2 * K.endMargin) * (0.2 + 0.6 * rng()), dir: 1 | -1 = rng() < 0.5 ? 1 : -1
    ships.push(blank(i, PIRATE_HULLS[u < 0.5 ? 0 : 1]!, r.index, dir, along, leg))
  }
  return { ships, warned: [], tick: 0 }
}

/** Q505: the id of the large band (pirateLarge). Above any spawned band's index (bands are 0 .. TUNING.pirates.bands - 1), so its dice never collide with theirs. */
export const LARGE_BAND_ID = 1000
/**
 * Q505 (Pavel, 2026-11-20): a large pirate band is out only while the player sails a T4 (`want`). Called every pirate step. With `want` and no large band: one is placed on a usable trade route's
 * patrol, at a point beyond `clear` m from the player (it never appears in sight; when no route has such a point it waits for the next call). Without `want`: a large band leaves, but only while
 * nobody has seen it for `seenFade` s (its minimap mark is gone too; Infinity = never seen since the load) and it is not in a Standoff; until then it gives up the hunt and keeps away (state 'fled'). A wreck of it goes the same way. Returns what changed.
 */
export function syncLargeBand(st: Pirates, seed: number, routes: readonly Route[], want: boolean, player: { x: number; z: number }, clear = T().sight * 1.5): 'added' | 'removed' | undefined {
  const i = st.ships.findIndex((p) => p.hull === 'pirateLarge')
  if (want) {
    if (i >= 0) return undefined
    const K = T(), rng = stream(seed, 'pirate:large'), usable = routes.filter((r) => r.kind === 'trade' && r.out.length > 2 * K.endMargin + 80)
    for (let k = usable.length - 1; k > 0; k--) { const j = Math.floor(rng() * (k + 1)); [usable[k], usable[j]] = [usable[j]!, usable[k]!] }
    const taken = new Set(st.ships.map((q) => q.route)) // (a route another band patrols comes last: two hulls must not start on top of each other)
    for (const r of [...usable.filter((u) => !taken.has(u.index)), ...usable.filter((u) => taken.has(u.index))]) {
      const leg = r.out, along = K.endMargin + (leg.length - 2 * K.endMargin) * 0.5, [x, z] = pointAt(leg, along)
      if (Math.hypot(x - player.x, z - player.z) <= clear) continue
      st.ships.push(blank(LARGE_BAND_ID, 'pirateLarge', r.index, rng() < 0.5 ? 1 : -1, along, leg))
      return 'added'
    }
    return undefined
  }
  if (i < 0) return undefined
  const p = st.ships[i]!
  if (p.state === 'engage') return undefined
  if (p.seenT >= T().seenFade && st.tick > T().sightEvery) { st.ships.splice(i, 1); return 'removed' } // (after a load every seenT is Infinity until the first sight checks have run: wait for them, like the vanish rule) // (sight is checked every few ticks: a small seenT may still be a ship in view)
  if (p.state === 'patrol' || p.state === 'stalk') { p.state = 'fled'; p.timer = T().fled; p.hold = T().holdOff }
  return undefined
}

/** A pirate of a test scene: on route `route` at `along` m, going `dir`, in `state`, with the hull `hull`. */
export function pirateAt(id: number, routes: readonly Route[], route: number, along: number, hull: PirateHull, state: PirateState = 'patrol', dir: 1 | -1 = 1): Pirate {
  const p = blank(id, hull, route, dir, along, routes[route]!.out)
  p.state = state
  if (state === 'stalk') p.timer = T().stalkMax
  return p
}

// ---------- sight ----------

/** The range (m) a pirate can be seen at (and sees at) in dust `dust` (0..1). */
export const sightRange = (dust: number): number => T().sight * (1 - T().sightDust * clamp(dust, 0, 1))

/** Does the ground leave a clear line from the eye at (ax, az) (height `ay` above the sea level of the world, i.e. absolute y) to the point (bx, bz) at `by`? Sampled every `step` m; the ground may touch the line by `slack` m. */
export function lineOfSight(groundAt: (x: number, z: number) => number, ax: number, az: number, ay: number, bx: number, bz: number, by: number, step = 8, slack = 0.3): boolean {
  const d = Math.hypot(bx - ax, bz - az), n = Math.max(1, Math.ceil(d / step))
  for (let i = 1; i < n; i++) {
    const u = i / n
    if (groundAt(ax + (bx - ax) * u, az + (bz - az) * u) > ay + (by - ay) * u + slack) return false
  }
  return true
}

/** Can the player at `from` see a pirate at `to` (and it the player)? Within the range of the dust and with a clear line over the ground between the eye (above the player's ship) and the mast top. */
export function canSee(groundAt: (x: number, z: number) => number, from: { x: number; z: number }, to: { x: number; z: number }, dust = 0): boolean {
  const K = T(), d = Math.hypot(to.x - from.x, to.z - from.z)
  if (d > sightRange(dust)) return false
  return lineOfSight(groundAt, from.x, from.z, groundAt(from.x, from.z) + K.eye, to.x, to.z, groundAt(to.x, to.z) + K.mast)
}

/** Whether a pirate is in sight right now (a check within the last half second). */
export const inSight = (p: Pirate): boolean => p.seenT < 0.5

export interface SightResult { /** Bands seen for the first time now (their News entry). */ fresh: Pirate[] }
/** One tick of the sight: every `sightEvery` ticks each pirate (not a wreck) is checked against the player; the seconds since it was seen run on. A band seen for the first time is reported and its route is marked as dangerous. */
export function updateSight(st: Pirates, player: { x: number; z: number } | undefined, groundAt: (x: number, z: number) => number, dust: number, dt: number): SightResult {
  const out: Pirate[] = []
  for (const p of st.ships) {
    if (p.seenT !== Infinity) p.seenT += dt
    if (p.state === 'beaten' || !player || (st.tick + p.id) % T().sightEvery !== 0) continue
    if (canSee(groundAt, player, p, dust)) {
      p.seenT = 0; p.lastX = p.x; p.lastZ = p.z; p.lastHeading = p.heading
      if (!p.sighted) { p.sighted = true; out.push(p) }
      if (!st.warned.includes(p.route)) st.warned.push(p.route)
    }
  }
  return { fresh: out }
}

/** The marks for the minimap and the world map: each pirate in sight or lost from sight less than `seenFade` s ago, at the place it was last seen, with a strength 1 -> 0 over those seconds. */
export function pirateMarks(st: Pirates): { x: number; z: number; heading: number; alpha: number }[] {
  const fade = T().seenFade, out: { x: number; z: number; heading: number; alpha: number }[] = []
  for (const p of st.ships) {
    if (p.state === 'beaten' || p.seenT === Infinity || p.seenT >= fade) continue
    const live = p.seenT < 0.5
    out.push({ x: live ? p.x : p.lastX, z: live ? p.z : p.lastZ, heading: live ? p.heading : p.lastHeading, alpha: live ? 1 : clamp(1 - (p.seenT - 0.5) / (fade - 0.5), 0, 1) })
  }
  return out
}

// ---------- triggers ----------

/** The pirate that starts a Standoff now: a stalker in sight within `trigger` m that is not on hold (the nearest). */
export function standoffTrigger(st: Pirates, player: { x: number; z: number }): Pirate | undefined {
  let best: Pirate | undefined, bd = Infinity
  for (const p of st.ships) {
    if (p.state !== 'stalk' || p.hold > 0 || !inSight(p)) continue
    const d = Math.hypot(p.x - player.x, p.z - player.z)
    if (d <= T().trigger && d < bd) { best = p; bd = d }
  }
  return best
}
/** The pirate the player may engage (Hold Interact): the nearest in sight within `offer` m that is patrolling or stalking (Q398: never one fleeing after a fight it lost or broke off). */
export function engageOffer(st: Pirates, player: { x: number; z: number }): { pirate: Pirate; dist: number } | undefined {
  let best: { pirate: Pirate; dist: number } | undefined
  for (const p of st.ships) {
    if (p.state !== 'patrol' && p.state !== 'stalk') continue
    if (!inSight(p)) continue
    const d = Math.hypot(p.x - player.x, p.z - player.z)
    if (d <= T().offer && (!best || d < best.dist)) best = { pirate: p, dist: d }
  }
  return best
}

// ---------- the Standoff's ends, for the agents ----------

/** A Standoff starts with `p`: it is frozen (state 'engage') and the next fight is counted. */
export function beginEngage(p: Pirate): void { p.state = 'engage'; p.speed = 0; p.yawRate = 0; p.vx = p.vz = 0; p.fights++; p.stuckT = 0 }
/** The Standoff is over. `how`: 'sunk' (a wreck stays), 'robbed' (cargo taken: the band flees, now with nothing), 'spared' / 'drawn' (it flees), 'won' (the player lost: it goes on patrolling). */
export function endEngage(p: Pirate, how: 'sunk' | 'robbed' | 'spared' | 'drawn' | 'won'): void {
  const K = T()
  p.speed = 0; p.vx = p.vz = 0; p.yawRate = 0; p.stuckT = 0
  if (how === 'sunk') { p.state = 'beaten'; p.salvaged = false; return }
  if (how === 'robbed') p.cargo = false
  if (how === 'won') { p.state = 'patrol'; p.hold = K.holdOff; return }
  p.state = 'fled'; p.timer = K.fled; p.hold = K.holdOff
}
/** The stage of a Standoff was not clear: no fight; the pirate gives up the stalk and patrols again with a real hold-off (it must not close in and brake the ship again every few seconds). */
/** The wreck's timber is taken (once): true when there was some. */
export function salvageWreck(p: Pirate): boolean { if (p.state !== 'beaten' || p.salvaged) return false; p.salvaged = true; return true }
/** The wreck the player can salvage: the nearest unsalvaged one within `range` m. */
export function wreckNear(st: Pirates, x: number, z: number, range: number): Pirate | undefined {
  let best: Pirate | undefined, bd = range
  for (const p of st.ships) if (p.state === 'beaten' && !p.salvaged) { const d = Math.hypot(p.x - x, p.z - z); if (d <= bd) { best = p; bd = d } }
  return best
}

// ---------- stepping ----------

const SLACK = -6

/** The solids a pirate steers round: the player, the other vessels, the other pirates, the train cars and the static colliders near. */
function solidsFor(p: Pirate, st: Pirates, ctx: PirateCtx, reach: number): Solid[] {
  const out: Solid[] = []
  const near = (o: { x: number; z: number }, extra: number): boolean => Math.hypot(o.x - p.x, o.z - p.z) < reach + extra
  const pl = ctx.player
  if (pl && near(pl, 6)) out.push({ x: pl.x, z: pl.z, r: 5, vx: pl.vx, vz: pl.vz })
  for (const o of st.ships) if (o !== p && o.state !== 'engage' && near(o, 8)) for (const c of hullColliders(o, o.hull)) out.push({ x: c.x, z: c.z, r: c.r, vx: o.vx, vz: o.vz })
  for (const o of ctx.ships ?? []) if (near(o, 12)) for (const c of hullColliders(o, o.hull)) out.push({ x: c.x, z: c.z, r: c.r, vx: o.vx, vz: o.vz })
  for (const d of ctx.trains ?? []) if (Math.hypot(d.x - p.x, d.z - p.z) < reach + d.r + Math.hypot(d.vx, d.vz) * 4.5) out.push({ ...d, r: d.r + TUNING.traffic.trainClearance })
  for (const w of st.ships) if (w.state === 'beaten' && near(w, 8)) out.push({ x: w.x, z: w.z, r: WRECK_R })
  return out
}
/** The wreck's solid circle (m). */
export const WRECK_R = 3.6

function staticsNear(p: Pirate, ctx: PirateCtx, reach: number): Collider[] {
  return ctx.hash ? nearby(ctx.hash, p.x, p.z, reach).filter((c) => c.kind !== 'ship' && !buried(c, (x, z) => heightAt(ctx.seed, x, z), c.x, c.z)) : []
}

function stepOne(p: Pirate, st: Pirates, ctx: PirateCtx, dt: number): void {
  const K = T(), h = pirateHull(p), routes = ctx.routes, r = routes[p.route]!, leg = legOf(routes, p), pl = ctx.player
  const dPl = pl ? Math.hypot(pl.x - p.x, pl.z - p.z) : Infinity
  const full = dPl <= K.full
  p.hold = Math.max(0, p.hold - dt)
  // state changes
  if (p.state === 'patrol' && ctx.hunt && pl && p.hold <= 0 && inSight(p) && dPl < K.detect) { p.state = 'stalk'; p.timer = K.stalkMax }
  else if (p.state === 'stalk') {
    p.timer -= dt
    if (!ctx.hunt || !pl || dPl > K.lose || p.timer <= 0) { p.state = 'patrol'; p.hold = Math.max(p.hold, 12) }
  } else if (p.state === 'fled') { // Q398 (Pavel, 2026-11-17: "if a pirate ship was just beaten and their cargo taken, it should not be possible to engage the same ship in battle again. maybe teleport them away"): it runs until nobody sees it, then it is gone: moved to the far end of its leg, where it lies low for `regroup` s
    p.timer -= dt
    if (p.seenT >= K.vanish && st.tick > K.sightEvery && dPl > K.vanishDist) { vanish(p, leg, pl); return } // (review: seenT is not saved, so right after a load (tick 0) it says nothing until the sight check has looked once)
  }
  // where it is heading
  let ax: number, az: number, cap = K.patrolSpeed
  if (p.state === 'stalk' && pl) { ax = pl.x + pl.vx * 1.2; az = pl.z + pl.vz * 1.2; cap = h.speed }
  else if (p.state === 'fled' && pl) { const dx = p.x - pl.x, dz = p.z - pl.z, l = Math.hypot(dx, dz) || 1; ax = p.x + dx / l * 150; az = p.z + dz / l * 150; cap = h.speed }
  else {
    p.along = nearestAlong(leg, p.x, p.z, p.along)
    if (p.dir > 0 && p.along >= leg.length - K.endMargin) p.dir = -1
    else if (p.dir < 0 && p.along <= K.endMargin) p.dir = 1
    ;[ax, az] = pointAt(leg, clamp(p.along + p.dir * K.look, K.endMargin * 0.5, leg.length - K.endMargin * 0.5))
  }
  const want = turnTo(p.heading, headingToward(ax - p.x, az - p.z))
  let omega = clamp(want / Math.max(dt, 1e-3), -h.maxYawRate, h.maxYawRate), speed = cap
  if (full) {
    const sweep = Math.max(3, Math.min(cap, p.speed + K.accel * 0.5)), reach = sweep * K.looks[K.looks.length - 1]! + 10
    p.near = staticsNear(p, ctx, reach + 8)
    const solids = [...p.near, ...solidsFor(p, st, ctx, reach)]
    const open = isOpen(ctx.seed, p.x, p.z, r.from, r.to, SLACK)
    const arc = chooseArc({ x: p.x, z: p.z, heading: p.heading, speed: sweep, maxYaw: h.maxYawRate, aimX: ax, aimZ: az, circles: h.circles, solids, margin: K.margin, looks: K.looks, prefer: clamp(want * 2.5, -h.maxYawRate, h.maxYawRate), blocked: (x, z) => open && !isOpen(ctx.seed, x, z, r.from, r.to, SLACK) })
    omega = arc.omega
    if (arc.hitT !== Infinity) speed = cap * clamp((arc.hitT - 0.4) / 2, 0.1, 1)
  }
  speed *= clamp(1.6 - Math.abs(want), 0.25, 1) // a ship that has to turn round first crawls
  p.yawRate += clamp(omega - p.yawRate, -2 * dt, 2 * dt)
  p.heading = wrap(p.heading + p.yawRate * dt)
  p.speed = speed > p.speed ? Math.min(speed, p.speed + K.accel * dt) : Math.max(speed, p.speed - K.brake * dt)
  const [fx, fz] = forward(p.heading)
  p.vx = fx * p.speed; p.vz = fz * p.speed
  p.x += p.vx * dt; p.z += p.vz * dt
  if (full && p.near.length) {
    const q = { x: p.x, z: p.z, heading: p.heading, v: p.speed }
    pushOut(q, h.circles, p.near)
    p.x = q.x; p.z = q.z; p.speed = q.v; p.vx = fx * q.v; p.vz = fz * q.v
  }
  // stuck: no progress for a while -> a stalker gives up, a patroller turns round; jammed for good out of sight it skips the jam
  if (p.speed > 0.8) p.stuckT = Math.max(0, p.stuckT - dt * 0.5)
  else p.stuckT += dt
  if (p.stuckT > 8) {
    p.stuckT = 0; p.tries++
    if (p.state === 'stalk') { p.state = 'patrol'; p.hold = Math.max(p.hold, 15) } else p.dir = p.dir > 0 ? -1 : 1
    if (p.tries >= 4 && dPl > 350) { // jammed for good where nobody sees it: back to the middle of its leg
      const s = leg.length / 2, [px, pz] = pointAt(leg, s), [dx, dz] = directionAt(leg, s)
      p.x = px; p.z = pz; p.along = s; p.heading = headingOf(dx * p.dir, dz * p.dir); p.speed = 0; p.yawRate = 0; p.tries = 0; p.state = 'patrol'
      noteRelocation(p)
    }
  }
}

/** Q398: a band that fled a Standoff and is out of sight is moved to the end of its leg farthest from the player (a declared relocation: nobody sees it), patrolling again but not hunting for `regroup` s. */
function vanish(p: Pirate, leg: Leg, pl: { x: number; z: number } | undefined): void {
  const K = T(), a = Math.min(K.endMargin, leg.length / 2), b = Math.max(leg.length - K.endMargin, leg.length / 2)
  const [ax, az] = pointAt(leg, a), [bx, bz] = pointAt(leg, b)
  const far = !pl || Math.hypot(ax - pl.x, az - pl.z) > Math.hypot(bx - pl.x, bz - pl.z) ? a : b
  p.dir = far === a ? 1 : -1
  const [x, z] = pointAt(leg, far), [dx, dz] = directionAt(leg, far)
  p.x = x; p.z = z; p.along = far; p.heading = headingOf(dx * p.dir, dz * p.dir); p.speed = 0; p.vx = p.vz = 0; p.yawRate = 0; p.stuckT = 0; p.tries = 0
  p.state = 'patrol'; p.timer = 0; p.hold = Math.max(p.hold, K.regroup)
  noteRelocation(p)
}

/** Advances every pirate by `dt` (1/60 s). A pirate in a Standoff (`engage`) or a wreck (`beaten`) stands still. */
export function stepPirates(st: Pirates, ctx: PirateCtx, dt: number): void {
  for (const p of st.ships) {
    if (p.state === 'engage' || p.state === 'beaten') { p.vx = p.vz = 0; p.speed = 0; continue }
    stepOne(p, st, ctx, dt)
  }
  st.tick++
}

/** The pirates' hull circles as colliders for the collision hash (kind 'ship', with their velocity unless `moving` is false: frozen time), and a wreck as one still circle; only those within `range` of (px, pz). A pirate in the Standoff's own scene is left out (the Standoff draws and holds it). */
export function pirateColliders(st: Pirates, px: number, pz: number, moving = true, range = TUNING.traffic.collideRange): Collider[] {
  const out: Collider[] = []
  for (const p of st.ships) {
    if (Math.hypot(p.x - px, p.z - pz) >= range || p.state === 'engage') continue
    if (p.state === 'beaten') out.push({ x: p.x, z: p.z, r: WRECK_R, kind: 'rock' })
    else out.push(...hullColliders(p, p.hull, moving))
  }
  return out
}

// ---------- saving ----------

export const piratesKey = (seed: number): string => `shifting-sands:pirates:v1:seed${seed}`
const r2 = (v: number): number => Math.round(v * 100) / 100

/** The save: [1, warned routes, [id, hull (0 medium, 1 small), route, dir (0 back, 1 out), along, x, z, heading, state index, timer, hold, fights, cargo (0/1), sighted (0/1), salvaged (0/1)] ...]. A Standoff in progress saves as a patrol: the fight's own save (battle:v1) says the rest. */
export function encodePirates(st: Pirates): string {
  return JSON.stringify([1, st.warned, ...st.ships.map((p) => [p.id, PIRATE_HULLS.indexOf(p.hull), p.route, p.dir > 0 ? 1 : 0, r2(p.along), r2(p.x), r2(p.z), r2(p.heading), PIRATE_STATES.indexOf(p.state), r2(p.timer), r2(p.hold), p.fights, p.cargo ? 1 : 0, p.sighted ? 1 : 0, p.salvaged ? 1 : 0])])
}

/** A saved world's pirates for `routes`; undefined for anything missing, malformed or of another layout (a route that is not there, a position outside the world: the caller spawns fresh ones). `limit` = the world's half size. */
export function decodePirates(text: string | null | undefined, routes: readonly Route[], limit: number): Pirates | undefined {
  if (!text) return undefined
  try {
    const a: unknown = JSON.parse(text)
    if (!Array.isArray(a) || a[0] !== 1 || !Array.isArray(a[1])) return undefined
    const warned = (a[1] as unknown[]).filter((n): n is number => typeof n === 'number' && Number.isInteger(n) && n >= 0 && n < routes.length)
    const ships: Pirate[] = []
    for (const row of a.slice(2)) {
      if (!Array.isArray(row) || row.length !== 15 || !row.every((n) => typeof n === 'number' && Number.isFinite(n))) return undefined
      const [id, hi, route, dir, along, x, z, heading, si, timer, hold, fights, cargo, sighted, salvaged] = row as number[]
      const hull = PIRATE_HULLS[hi!], state = PIRATE_STATES[si!], rt = routes[route!]
      if (!hull || !state || !rt || !Number.isInteger(id) || id! < 0 || !Number.isInteger(fights) || fights! < 0 || Math.abs(x!) > limit || Math.abs(z!) > limit || along! < 0 || along! > rt.out.length + 1 || timer! < 0 || hold! < 0) return undefined
      const p = blank(id!, hull, route!, dir! > 0 ? 1 : -1, along!, rt.out)
      p.x = x!; p.z = z!; p.heading = heading!; p.state = state === 'engage' ? 'patrol' : state; p.timer = timer!; p.hold = hold!; p.fights = fights!; p.cargo = cargo === 1; p.sighted = sighted === 1; p.salvaged = salvaged === 1
      p.lastX = x!; p.lastZ = z!; p.lastHeading = heading!
      ships.push(p)
    }
    if (new Set(ships.map((s) => s.id)).size !== ships.length) return undefined
    return { ships, warned, tick: 0 }
  } catch { return undefined }
}
