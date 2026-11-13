// The trade ships (Q259, after Q213 stage 1): each one STEERS ITSELF along its route instead of following the clock. A route is only a suggestion:
// the ship keeps a guide point ahead on the route (pure pursuit), turns toward it at a capped rate, and every few ticks looks 4 s ahead on nine headings
// (the guide direction +- 64 degrees) and takes the one that keeps clear of rocks and props (the collision hash), the open-water grid (routes.ts `isOpen`),
// the player and the other ships. A round trip is: wait at a berth, sail the leg, hold 80 m out while another ship is in the berth, ease in, wait, sail back.
// Pure and deterministic: the state is a plain `Traffic`, `stepTraffic` advances it by a fixed dt from the world, the player's position and the tick count
// (no clock, no random numbers after the spawn, which comes from stream(seed, 'ship:i')). Ships far from the player step coarsely (route only).
// The height, pitch and roll of a drawn ship follow the ground under the hull (`placementAt`); the renderer and the collision hash only read poses.
import { forward, right } from './axes.ts'
import { nearby, type Collider, type ColliderHash } from './collision.ts'
import { MODEL_FOOTPRINTS } from './modelFootprints.ts'
import { stream } from './rng.ts'
import { directionAt, isOpen, pointAt, type Leg, type Route } from './routes.ts'
import { heightAt } from './terrain.ts'
import { TUNING } from './tuning.ts'

export type Behaviour = 'berthed' | 'departing' | 'cruising' | 'arriving' | 'holding' | 'recovering'
const BEHAVIOURS: readonly Behaviour[] = ['berthed', 'departing', 'cruising', 'arriving', 'holding', 'recovering']

/** What the renderer, the collision hash and the minimap need of a ship. */
export interface ShipPose {
  x: number
  z: number
  /** Sim heading (the ship faces (-sin, -cos)). */
  heading: number
  vx: number
  vz: number
}

export interface Trader extends ShipPose {
  id: number
  /** Index into the world's routes, and the leg it is on ('out' goes from -> to); while berthed, the leg it will leave on. */
  route: number
  leg: 'out' | 'back'
  /** Metres along the leg (the point of the route nearest the ship). */
  along: number
  /** Signed speed along the heading (m/s; negative while backing out of a jam). */
  speed: number
  yawRate: number
  behaviour: Behaviour
  /** Seconds left of the wait at a berth, or of a recovery. */
  timer: number
  /** Stuck detection: seconds without progress, and the along it is measured from; failed recoveries in a row. */
  stuckT: number
  stuckAlong: number
  recoverTries: number
  /** For the debug overlay and the tests: the guide point on the route, the heading the avoidance chose, and the seconds until it predicts a hit on that heading (Infinity: none). */
  guideX: number
  guideZ: number
  chosen: number
  hitT: number
  /** Hysteresis: the heading step (-4..4) chosen last time. */
  turnK: number
  /** The static colliders round the ship at the last decision (the push-out reads them every tick). Not saved. */
  near: Collider[]
}

export interface Traffic {
  ships: Trader[]
  tick: number
}

export interface TrafficCtx {
  seed: number
  routes: readonly Route[]
  /** The player, if there is one: a ship to give way to, and the distance for coarse stepping. */
  player?: { x: number; z: number; vx: number; vz: number }
  /** Everything solid (villages and streamed props), WITHOUT the ships' own hull circles. */
  hash?: ColliderHash
}

/** The ground-following part: y is the ship's own height (keel sunk like the player's), pitch (nose up positive) and roll (right side down positive) in radians. */
export interface ShipPlacement extends ShipPose {
  y: number
  pitch: number
  roll: number
}

const STEP = 16 * Math.PI / 180
const SAMPLES = [0.8, 1.6, 2.4, 3.2, 4]
const wrapAngle = (a: number): number => Math.atan2(Math.sin(a), Math.cos(a))
const headingOf = (dx: number, dz: number): number => Math.atan2(-dx, -dz)
const clamp = (v: number, lo: number, hi: number): number => Math.max(lo, Math.min(hi, v))
const legOf = (r: Route, leg: 'out' | 'back'): Leg => (leg === 'out' ? r.out : r.back)
/** The village a ship on `leg` leaves from / sails to. */
const originOf = (r: Route, leg: 'out' | 'back'): number => (leg === 'out' ? r.from : r.to)
const destOf = (r: Route, leg: 'out' | 'back'): number => (leg === 'out' ? r.to : r.from)
/** The seconds a ship waits at village `v` of route `r` (the route's fixed share of waitMin..waitMax). */
const waitAt = (r: Route, v: number): number => TUNING.traffic.waitMin + r.wait[v === r.from ? 0 : 1] * (TUNING.traffic.waitMax - TUNING.traffic.waitMin)
/** Constant braking over the last `ease` metres of a leg, from cruise speed: the stage-1 ease. */
const easeAccel = (): number => TUNING.traffic.speed ** 2 / (2 * TUNING.traffic.ease)

function make(id: number, route: number, leg: 'out' | 'back', along: number, r: Route): Trader {
  const l = legOf(r, leg), [x, z] = pointAt(l, along), [dx, dz] = directionAt(l, along), h = headingOf(dx, dz)
  return { id, route, leg, along, x, z, heading: h, vx: 0, vz: 0, speed: 0, yawRate: 0, behaviour: 'cruising', timer: 0, stuckT: 0, stuckAlong: along, recoverTries: 0, guideX: x, guideZ: z, chosen: h, hitT: Infinity, turnK: 0, near: [] }
}

/** Puts a ship on the leg `along` metres from its start, moving at the speed the ease allows there. */
function setSailing(t: Trader, r: Route): void {
  const l = legOf(r, t.leg), a = easeAccel()
  const v = Math.min(TUNING.traffic.speed, Math.sqrt(2 * a * t.along), Math.sqrt(2 * a * (l.length - t.along)))
  const [fx, fz] = forward(t.heading)
  t.speed = v; t.vx = fx * v; t.vz = fz * v
}

/** Berths the ship: at the start of the leg it leaves on, with `wait` seconds left. */
function setBerthed(t: Trader, r: Route, wait: number): void {
  const l = legOf(r, t.leg), [x, z] = pointAt(l, 0), [dx, dz] = directionAt(l, 0)
  t.x = x; t.z = z; t.along = 0; t.stuckAlong = 0; t.heading = t.chosen = headingOf(dx, dz); t.speed = 0; t.vx = t.vz = 0; t.yawRate = 0
  t.behaviour = 'berthed'; t.timer = wait
}

/** Ships per route at different points of its round trip (a share of waiting at each berth, the rest on the legs), a fixed function of the seed: ship i comes from stream(seed, 'ship:i'). */
export function spawnTraffic(seed: number, routes: readonly Route[]): Traffic {
  const n = Math.max(1, Math.round(TUNING.traffic.shipsPerRoute)), ships: Trader[] = []
  let id = 0
  const taken = new Set<number>() // villages whose berth already holds a waiting ship at the start: a second one there goes on its leg instead (a berth holds one)
  for (const r of routes)
    for (let j = 0; j < n; j++, id++) {
      const rng = stream(seed, `ship:${id}`)
      const u = (j + 0.2 + 0.6 * rng()) / n // where in the round trip: 0.08 waiting at from, 0.42 out, 0.08 waiting at to, 0.42 back
      let t: Trader
      if (u < 0.08) { t = make(id, r.index, 'out', 0, r); setBerthed(t, r, waitAt(r, r.from) * (1 - u / 0.08)) }
      else if (u < 0.5) { t = make(id, r.index, 'out', (u - 0.08) / 0.42 * r.out.length, r); setSailing(t, r) }
      else if (u < 0.58) { t = make(id, r.index, 'back', 0, r); setBerthed(t, r, waitAt(r, r.to) * (1 - (u - 0.5) / 0.08)) }
      else { t = make(id, r.index, 'back', (u - 0.58) / 0.42 * r.back.length, r); setSailing(t, r) }
      if (t.behaviour === 'berthed') {
        const v = originOf(r, t.leg)
        if (taken.has(v)) { t = make(id, r.index, t.leg, 0.35 * legOf(r, t.leg).length, r); setSailing(t, r) } else taken.add(v)
      }
      // No two ships start within 25 m of each other (routes share lead-ins near a village), and a sailing ship starts at least 60 m from either end of its leg (not on a berth): slide it along its leg until clear.
      if (t.behaviour !== 'berthed') {
        const l = legOf(r, t.leg), lo = Math.min(60, l.length / 3), hi = Math.max(lo, l.length - 60)
        for (let k = 0; k < 40; k++) {
          const a = lo + ((t.along - lo + 30 * k) % Math.max(1, hi - lo))
          const c = make(id, r.index, t.leg, Math.min(hi, Math.max(lo, k === 0 ? t.along : a)), r)
          setSailing(c, r)
          t = c
          if (!ships.some((o) => Math.hypot(o.x - t.x, o.z - t.z) < 25)) break
        }
      } else if (ships.some((o) => Math.hypot(o.x - t.x, o.z - t.z) < 25)) {
        const l = legOf(r, t.leg); t = make(id, r.index, t.leg, 0.35 * l.length, r); setSailing(t, r)
      }
      ships.push(t)
    }
  return { ships, tick: 0 }
}

/** One ship for a test scene: on `leg` of route `route`, `fromEnd` metres before its end, sailing at the speed the ease allows there. */
export function spawnAt(routes: readonly Route[], spec: { route: number; leg: 'out' | 'back'; fromEnd: number }): Traffic {
  const r = routes[spec.route]
  if (!r) return { ships: [], tick: 0 }
  const t = make(0, spec.route, spec.leg, Math.max(0, legOf(r, spec.leg).length - spec.fromEnd), r)
  setSailing(t, r)
  return { ships: [t], tick: 0 }
}

/** The point of the leg nearest the ship, searched from a window round its last `along` (the whole leg if it has been pushed far from the lane): every 3 m, then refined to 0.5 m. */
function nearestAlong(leg: Leg, x: number, z: number, along: number): number {
  const search = (from: number, to: number, step: number): { s: number; d: number } => {
    let best = from, bd = Infinity
    for (let k = 0, n = Math.max(1, Math.ceil((to - from) / step)); k <= n; k++) { // (the last sample is `to` itself)
      const s = Math.min(to, from + k * step), [px, pz] = pointAt(leg, s), d = (px - x) ** 2 + (pz - z) ** 2
      if (d < bd) { bd = d; best = s }
    }
    return { s: best, d: Math.sqrt(bd) }
  }
  let r = search(Math.max(0, along - 10), Math.min(leg.length, along + 40), 3)
  if (r.d > 40) { const w = search(0, leg.length, 8); if (w.d < r.d) r = w }
  return search(Math.max(0, r.s - 3), Math.min(leg.length, r.s + 3), 0.5).s
}

/** Is another ship in the berth `t` is sailing to, or on its way in ahead of it? */
function berthTaken(t: Trader, ships: readonly Trader[], routes: readonly Route[]): boolean {
  const r = routes[t.route]!, dest = destOf(r, t.leg), mine = legOf(r, t.leg).length - t.along
  for (const o of ships) {
    if (o === t) continue
    const ro = routes[o.route]!
    if (o.behaviour === 'berthed') { if (originOf(ro, o.leg) === dest) return true; continue }
    if (destOf(ro, o.leg) === dest && legOf(ro, o.leg).length - o.along < mine) return true
  }
  return false
}

interface Threat { x: number; z: number; vx: number; vz: number; r: number }

/** Looks 4 s ahead on nine headings round the guide direction and keeps the best: the one nearest the guide that predicts no overlap (the hull's three circles against rocks and props, the ship's centre against the player and the other ships, the centre against the open-water grid). Sets `chosen` and `hitT`. */
function decide(t: Trader, ctx: TrafficCtx, ships: readonly Trader[], desired: number, full: boolean, r: Route): void {
  const T = TUNING.traffic
  const v = Math.max(Math.abs(t.speed), 3), R = 30 + v * 4.5
  t.near = full && ctx.hash ? nearby(ctx.hash, t.x, t.z, R).filter((c) => c.kind !== 'ship') : []
  const threats: Threat[] = []
  const add = (o: { x: number; z: number; vx: number; vz: number }, rad: number): void => { if (Math.hypot(o.x - t.x, o.z - t.z) < R + rad) threats.push({ x: o.x, z: o.z, vx: o.vx, vz: o.vz, r: rad }) }
  if (ctx.player && full) add(ctx.player, 5) // (the player's hull is 8.4 m long: a circle of 5 m from its middle covers it)
  for (const o of ships) {
    if (o === t) continue
    // far from the player only the ship ahead on the same leg counts (head-on ships there pass through each other: nobody sees it)
    if (!full && !(o.route === t.route && o.leg === t.leg && o.along > t.along)) continue
    add(o, 5.5)
  }
  const l = legOf(r, t.leg), nearEnd = t.along < 70 || l.length - t.along < 70, margin = nearEnd ? 0 : T.clearance
  const a = originOf(r, t.leg), b = destOf(r, t.leg)
  const openHere = full ? isOpen(ctx.seed, t.x, t.z, a, b, -6) : false
  const offs = [T.hullOffset, 0, -T.hullOffset]
  let best = -Infinity, bestK = 0, bestHit = Infinity
  for (let k = -4; k <= 4; k++) {
    const h = desired + k * STEP, [fx, fz] = forward(h)
    let pen = 0, hit = Infinity
    for (let i = 0; i < SAMPLES.length; i++) {
      const ts = SAMPLES[i]!, px = t.x + fx * v * ts, pz = t.z + fz * v * ts
      let blocked = false
      for (const m of threats) { // the whole hull sweeps (the three circles), against the threat's own circle moved on at its velocity
        const mx = m.x + m.vx * ts, mz = m.z + m.vz * ts, rr = T.hullRadius + m.r + 1
        for (const off of offs) if ((px + fx * off - mx) ** 2 + (pz + fz * off - mz) ** 2 < rr * rr) { blocked = true; break }
        if (blocked) break
      }
      if (!blocked && t.near.length)
        for (const off of offs) {
          const cx = px + fx * off, cz = pz + fz * off
          for (const c of t.near) { const rr = T.hullRadius + c.r + margin; if ((cx - c.x) ** 2 + (cz - c.z) ** 2 < rr * rr) { blocked = true; break } }
          if (blocked) break
        }
      if (!blocked && openHere && !isOpen(ctx.seed, px, pz, a, b, -6)) blocked = true
      if (blocked) { pen += 1.2 - 0.2 * i; hit = Math.min(hit, ts) }
    }
    const score = Math.cos(k * STEP) - 2 * pen + (k === t.turnK ? 0.15 : 0) - (k * t.turnK < 0 ? 0.4 : 0) + (k < 0 ? 0.05 : 0) // (k < 0 = to starboard: head-on ships pass port to port; changing sides costs 0.4: no dithering in front of an obstacle)
    if (score > best) { best = score; bestK = k; bestHit = hit }
  }
  t.turnK = bestK; t.chosen = wrapAngle(desired + bestK * STEP); t.hitT = bestHit
}

/** Advances one ship by `dt` (a fixed 1/60 s, or a coarse step for a far ship: `full` false = the route only). */
function stepOne(t: Trader, tr: Traffic, ctx: TrafficCtx, dt: number, full: boolean): void {
  const T = TUNING.traffic, r = ctx.routes[t.route]!
  if (t.behaviour === 'berthed') {
    t.timer -= dt
    if (t.timer > 0) return
    t.behaviour = 'departing'; t.stuckT = 0; t.stuckAlong = 0; t.recoverTries = 0
  }
  const leg = legOf(r, t.leg), len = leg.length
  t.along = nearestAlong(leg, t.x, t.z, t.along)
  const remaining = len - t.along
  const [gx, gz] = pointAt(leg, Math.min(len, t.along + T.lookBase + T.lookSpeed * Math.max(0, t.speed)))
  t.guideX = gx; t.guideZ = gz
  const desired = headingOf(gx - t.x, gz - t.z)
  // Arrived: at the end of the leg, within a metre or two of the berth point. It stops where it is (no snapping: the next leg's pursuit takes it from there), waits, and leaves on the other leg.
  const [ex, ez] = pointAt(leg, len)
  if (remaining < 1 && Math.hypot(ex - t.x, ez - t.z) < 2.5) {
    const here = destOf(r, t.leg)
    t.leg = t.leg === 'out' ? 'back' : 'out'
    t.behaviour = 'berthed'; t.timer = waitAt(r, here); t.along = t.stuckAlong = 0; t.speed = 0; t.vx = t.vz = 0; t.yawRate = 0; t.stuckT = 0
    return
  }
  if (!full || (tr.tick + t.id) % T.decideTicks === 0) decide(t, ctx, tr.ships, desired, full, r) // 10 times a second, not 60 (ships are staggered by id)
  else t.chosen = wrapAngle(desired + t.turnK * STEP) // between decisions the same step round the (moving) guide direction
  // The speed wanted: cruise, eased over the last `ease` metres (from cruise: constant braking), held 80 m out while the berth is taken, slowed for what is ahead.
  const a = easeAccel()
  let v0 = Math.min(T.speed, Math.sqrt(2 * a * Math.max(0, remaining - 0.3)) + 0.3), holding = false
  const hold = len - T.holdRange
  if (t.along < hold + 6 && berthTaken(t, tr.ships, ctx.routes)) {
    v0 = Math.min(v0, Math.sqrt(2 * a * Math.max(0, hold - t.along)))
    holding = t.along > hold - 3 && v0 < 0.3
  }
  { // slow for a tight bend just ahead (the route may turn 90 degrees in a few metres, the hull cannot): the heading change over the next 16 m must fit the yaw rate with some to spare
    const [ax, az] = directionAt(leg, Math.min(len, t.along + 2)), [bx, bz] = directionAt(leg, Math.min(len, t.along + 18))
    const bend = Math.abs(Math.atan2(ax * bz - az * bx, ax * bx + az * bz))
    if (bend > 0.05) v0 = Math.min(v0, Math.max(2.5, 0.7 * T.maxYawRate * 16 / bend))
  }
  const planned = v0 // (what the route alone asks for: a crawl into the berth or a hold is not a jam)
  if (t.hitT < Infinity) v0 *= clamp((t.hitT - SAMPLES[0]!) / 2, 0, 1)
  if (t.behaviour === 'recovering') {
    v0 = -T.reverseSpeed
    t.timer -= dt
    if (t.timer <= 0) { t.behaviour = 'cruising'; t.stuckT = 0; t.stuckAlong = t.along; t.recoverTries++ }
  }
  t.speed = v0 > t.speed ? Math.min(v0, t.speed + a * dt) : Math.max(v0, t.speed - T.brake * dt)
  // Turn toward the chosen heading at a capped, smoothed rate (it can creep round from rest, at a quarter of the rate).
  const cap = T.maxYawRate * clamp(Math.abs(t.speed) / 2, 0.25, 1), want = clamp(wrapAngle(t.chosen - t.heading) * 1.5, -cap, cap)
  t.yawRate += clamp(want - t.yawRate, -T.yawAccel * dt, T.yawAccel * dt)
  t.heading = wrapAngle(t.heading + t.yawRate * dt)
  const [fx, fz] = forward(t.heading)
  t.x += fx * t.speed * dt; t.z += fz * t.speed * dt
  t.vx = fx * t.speed; t.vz = fz * t.speed
  if (full) pushOut(t)
  // Stuck: too little progress along the leg for too long (not while holding or backing out): back out; after several failures far from the player, jump ahead.
  if (holding || (planned < 1 && t.behaviour !== 'recovering')) { t.behaviour = holding ? 'holding' : 'arriving'; t.stuckT = 0; t.stuckAlong = t.along }
  else {
    if (t.behaviour !== 'recovering') t.behaviour = remaining < T.holdRange ? 'arriving' : t.along < 2 * T.ease && t.speed < T.speed - 0.5 ? 'departing' : 'cruising'
    if (t.along - t.stuckAlong >= T.stuckGain) { t.stuckT = 0; t.stuckAlong = t.along; t.recoverTries = 0 }
    else if (t.behaviour !== 'recovering') {
      t.stuckT += dt
      if (t.stuckT >= T.stuckTime) {
        const far = !ctx.player || Math.hypot(t.x - ctx.player.x, t.z - ctx.player.z) > T.viewRange
        if (t.recoverTries >= T.recoverTries && far) { // jammed for good where nobody sees it: skip the jam
          const s = Math.min(len - 1, t.along + T.teleport), [px, pz] = pointAt(leg, s), [dx, dz] = directionAt(leg, s)
          t.x = px; t.z = pz; t.along = s; t.heading = t.chosen = headingOf(dx, dz); t.speed = 0; t.yawRate = 0
          t.stuckT = 0; t.stuckAlong = s; t.recoverTries = 0
        } else { t.behaviour = 'recovering'; t.timer = T.recoverTime }
      }
    }
  }
}

/** The safety net: the hull's three circles are pushed out of every static collider round the ship (a few passes), and the speed into it is lost. */
function pushOut(t: Trader): void {
  const T = TUNING.traffic
  if (!t.near.length) return
  for (let pass = 0; pass < 3; pass++) {
    let moved = false
    const [fx, fz] = forward(t.heading)
    for (const off of [T.hullOffset, 0, -T.hullOffset]) {
      const cx = t.x + fx * off, cz = t.z + fz * off
      for (const c of t.near) {
        const dx = cx - c.x, dz = cz - c.z, d = Math.hypot(dx, dz), reach = T.hullRadius + c.r
        if (d >= reach) continue
        const nx = d > 1e-6 ? dx / d : -fx, nz = d > 1e-6 ? dz / d : -fz
        t.x += nx * (reach - d); t.z += nz * (reach - d)
        const vn = t.vx * nx + t.vz * nz
        if (vn < 0) { t.speed *= 0.5; t.vx *= 0.5; t.vz *= 0.5 }
        moved = true
        break
      }
    }
    if (!moved) break
  }
}

/** Two ships never overlap: hull circles that touch are pushed apart, silently (the player is never pushed here; a berthed ship does not move). */
function separate(ships: readonly Trader[]): void {
  const T = TUNING.traffic, reachAll = 2 * (T.hullOffset + T.hullRadius), reach = 2 * T.hullRadius
  for (let i = 0; i < ships.length; i++)
    for (let j = i + 1; j < ships.length; j++) {
      const a = ships[i]!, b = ships[j]!
      if (a.behaviour === 'berthed' && b.behaviour === 'berthed') continue
      if ((a.x - b.x) ** 2 + (a.z - b.z) ** 2 >= reachAll * reachAll) continue
      const wa = a.behaviour === 'berthed' ? 0 : b.behaviour === 'berthed' ? 1 : 0.5
      for (let pass = 0; pass < 2; pass++)
        for (const ha of hullColliders(a))
          for (const hb of hullColliders(b)) {
            const dx = ha.x - hb.x, dz = ha.z - hb.z, d = Math.hypot(dx, dz)
            if (d >= reach) continue
            const nx = d > 1e-6 ? dx / d : 1, nz = d > 1e-6 ? dz / d : 0, pen = reach - d
            a.x += nx * pen * wa; a.z += nz * pen * wa
            b.x -= nx * pen * (1 - wa); b.z -= nz * pen * (1 - wa)
            ha.x += nx * pen * wa; ha.z += nz * pen * wa
            hb.x -= nx * pen * (1 - wa); hb.z -= nz * pen * (1 - wa)
          }
    }
}

/** Advances every ship by `dt` (1/60 s): near the player (TUNING.traffic.fullRange) each tick with avoidance, farther away once every coarseTicks ticks along the route only. */
export function stepTraffic(tr: Traffic, ctx: TrafficCtx, dt: number): void {
  const T = TUNING.traffic
  tr.tick++
  for (const t of tr.ships) {
    const near = !ctx.player || Math.hypot(t.x - ctx.player.x, t.z - ctx.player.z) <= T.fullRange
    if (near) stepOne(t, tr, ctx, dt, true)
    else if ((tr.tick + t.id) % T.coarseTicks === 0) stepOne(t, tr, ctx, dt * T.coarseTicks, false)
  }
  separate(tr.ships)
}

/** Length of the model as drawn (m). */
export const shipLength = (): number => MODEL_FOOTPRINTS[TUNING.traffic.model]!.size[2] * TUNING.traffic.scale

/** The pose with height, pitch and roll from the ground under the hull (`seed` for `heightAt`). */
export function placementAt(seed: number, p: ShipPose): ShipPlacement {
  const [fx, fz] = forward(p.heading), [rx, rz] = right(p.heading)
  const half = shipLength() * 0.4, side = MODEL_FOOTPRINTS[TUNING.traffic.model]!.size[0] * TUNING.traffic.scale * 0.45
  const hb = heightAt(seed, p.x + fx * half, p.z + fz * half), hs = heightAt(seed, p.x - fx * half, p.z - fz * half)
  const hr = heightAt(seed, p.x + rx * side, p.z + rz * side), hl = heightAt(seed, p.x - rx * side, p.z - rz * side)
  const c = (v: number): number => Math.max(-0.35, Math.min(0.35, v))
  return { x: p.x, z: p.z, heading: p.heading, vx: p.vx, vz: p.vz, y: (hb + hs + hr + hl) / 4 - TUNING.ship.sink, pitch: c(Math.atan2(hb - hs, 2 * half)), roll: c(Math.atan2(hl - hr, 2 * side)) }
}

/** The ship's three hull circles (kind 'ship', carrying its velocity), for the collision hash while it is near the player. */
export function hullColliders(p: ShipPose): Collider[] {
  const T = TUNING.traffic, [fx, fz] = forward(p.heading)
  return [T.hullOffset, 0, -T.hullOffset].map((o): Collider => ({ x: p.x + fx * o, z: p.z + fz * o, r: T.hullRadius, kind: 'ship', vx: p.vx, vz: p.vz }))
}

// --- Saving the ships in free sailing (src/mapStore.ts keeps the string) ---

export const trafficStorageKey = (seed: number): string => `shifting-sands:traffic:v1:seed${seed}`

/** Everything the saved positions depend on: a different seed, route set or ship count means a different world, and the save is dropped. */
export const trafficKey = (seed: number, routes: readonly Route[]): string =>
  `${seed}|${TUNING.traffic.shipsPerRoute}|${routes.map((r) => `${r.from}-${r.to}:${Math.round(r.out.length)}/${Math.round(r.back.length)}`).join(',')}`

const r2 = (v: number): number => Math.round(v * 100) / 100

export function encodeTraffic(tr: Traffic, key: string): string {
  return JSON.stringify({ v: 1, key, ships: tr.ships.map((t) => [t.route, t.leg === 'out' ? 0 : 1, r2(t.along), r2(t.x), r2(t.z), r2(t.heading), r2(t.speed), BEHAVIOURS.indexOf(t.behaviour), r2(t.timer)]) })
}

/** The saved ships, or undefined when the string is missing, unreadable, from another version, for another world or has another number of ships (the caller spawns afresh). */
export function decodeTraffic(text: string | null, key: string, routes: readonly Route[]): Traffic | undefined {
  if (!text) return undefined
  try {
    const d = JSON.parse(text) as { v?: unknown; key?: unknown; ships?: unknown }
    if (d.v !== 1 || d.key !== key || !Array.isArray(d.ships) || d.ships.length !== routes.length * Math.max(1, Math.round(TUNING.traffic.shipsPerRoute))) return undefined
    const ships: Trader[] = []
    for (const [id, e] of (d.ships as unknown[]).entries()) {
      if (!Array.isArray(e) || e.length !== 9 || !e.every((n) => typeof n === 'number' && Number.isFinite(n))) return undefined
      const [route, leg, along, x, z, heading, speed, beh, timer] = e as number[]
      const r = routes[route!]
      if (!r || (leg !== 0 && leg !== 1) || !BEHAVIOURS[beh!]) return undefined
      const t = make(id, route!, leg === 0 ? 'out' : 'back', clamp(along!, 0, legOf(r, leg === 0 ? 'out' : 'back').length), r)
      t.x = x!; t.z = z!; t.heading = t.chosen = heading!; t.speed = speed!; t.timer = timer!
      const [fx, fz] = forward(t.heading)
      t.vx = fx * t.speed; t.vz = fz * t.speed
      t.behaviour = BEHAVIOURS[beh!] === 'recovering' ? 'cruising' : BEHAVIOURS[beh!]!
      ships.push(t)
    }
    return { ships, tick: 0 }
  } catch {
    return undefined
  }
}
