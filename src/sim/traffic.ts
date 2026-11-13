// Where a trade ship is (Q213 stage 1): a PURE function of the route and the clock, no state. A round trip is
//   wait at `from`  ->  leg out  ->  wait at `to`  ->  leg back
// and the clock repeats it for ever (period P). A leg eases out of rest over TUNING.traffic.ease metres, cruises at TUNING.traffic.speed, and eases
// into rest at the other end (constant acceleration, closed form). The heading follows the path (a 12 m chord), the height, pitch and roll
// follow the ground under the hull. Nothing here moves a ship on its own: whoever draws or collides it asks for the pose at the clock.
import { forward, right } from './axes.ts'
import type { Collider } from './collision.ts'
import { MODEL_FOOTPRINTS } from './modelFootprints.ts'
import { directionAt, pointAt, type Leg, type Route } from './routes.ts'
import { heightAt } from './terrain.ts'
import { TUNING } from './tuning.ts'

export interface ShipPose {
  x: number
  z: number
  /** Sim heading (the ship faces (-sin, -cos)). */
  heading: number
  vx: number
  vz: number
  state: 'waiting' | 'sailing'
  /** Which end it waits at (`waiting`), or which leg it is on (`sailing`: 'out' goes from -> to). */
  where: 'from' | 'to' | 'out' | 'back'
  /** Metres along the current leg (0 while waiting at the start of a leg, the length at the end). */
  along: number
}

/** The ground-following part: y is the ship's own height (keel sunk like the player's), pitch (nose up positive) and roll (right side down positive) in radians. */
export interface ShipPlacement extends ShipPose {
  y: number
  pitch: number
  roll: number
}

/** The leg's motion: ease in over `e` m at constant acceleration, cruise, ease out. */
function legMotion(length: number): { e: number; a: number; te: number; total: number } {
  const T = TUNING.traffic, v = T.speed
  const e = Math.max(1e-6, Math.min(T.ease, length / 2)), a = v * v / (2 * e), te = v / a
  return { e, a, te, total: 2 * te + Math.max(0, length - 2 * e) / v }
}

/** Seconds a leg takes. */
export const legTime = (leg: Leg): number => legMotion(leg.length).total

/** Distance along the leg and speed at `t` seconds after it starts. */
function legAt(length: number, t: number): { s: number; v: number } {
  const T = TUNING.traffic, m = legMotion(length)
  if (t <= 0) return { s: 0, v: 0 }
  if (t >= m.total) return { s: length, v: 0 }
  if (t < m.te) return { s: 0.5 * m.a * t * t, v: m.a * t }
  const tail = m.total - t
  if (tail < m.te) return { s: length - 0.5 * m.a * tail * tail, v: m.a * tail }
  return { s: m.e + T.speed * (t - m.te), v: T.speed }
}

export interface Cycle {
  waitFrom: number
  waitTo: number
  tOut: number
  tBack: number
  /** The period of one round trip. */
  period: number
}
export function cycleOf(route: Route): Cycle {
  const T = TUNING.traffic
  const waitFrom = T.waitMin + route.wait[0] * (T.waitMax - T.waitMin), waitTo = T.waitMin + route.wait[1] * (T.waitMax - T.waitMin)
  const tOut = legTime(route.out), tBack = legTime(route.back)
  return { waitFrom, waitTo, tOut, tBack, period: waitFrom + tOut + waitTo + tBack }
}

const wrap = (t: number, p: number): number => ((t % p) + p) % p

const headingOf = (dx: number, dz: number): number => Math.atan2(-dx, -dz)

/** The ship of `route` at `clock` seconds. */
export function shipAt(route: Route, clock: number): ShipPose {
  const c = cycleOf(route)
  const t = wrap(clock, c.period)
  const waiting = (leg: Leg, atEnd: boolean, where: 'from' | 'to'): ShipPose => {
    const s = atEnd ? leg.length : 0, [x, z] = pointAt(leg, s), [dx, dz] = directionAt(leg, s)
    return { x, z, heading: headingOf(dx, dz), vx: 0, vz: 0, state: 'waiting', where, along: s }
  }
  const sailing = (leg: Leg, tl: number, where: 'out' | 'back'): ShipPose => {
    const { s, v } = legAt(leg.length, tl), [x, z] = pointAt(leg, s), [dx, dz] = directionAt(leg, s)
    return { x, z, heading: headingOf(dx, dz), vx: dx * v, vz: dz * v, state: v > 0 ? 'sailing' : 'waiting', where, along: s }
  }
  if (t < c.waitFrom) return waiting(route.back, true, 'from')
  if (t < c.waitFrom + c.tOut) return sailing(route.out, t - c.waitFrom, 'out')
  if (t < c.waitFrom + c.tOut + c.waitTo) return waiting(route.out, true, 'to')
  return sailing(route.back, t - c.waitFrom - c.tOut - c.waitTo, 'back')
}

/** The clock (the end of a period) at which the ship reaches its `from` berth: the end of its leg back, where the wait there begins. */
export const arrivalAtFrom = (route: Route): number => cycleOf(route).period

/** Length of the model as drawn (m). */
export const shipLength = (): number => MODEL_FOOTPRINTS[TUNING.traffic.model]!.size[2] * TUNING.traffic.scale

/** The pose with height, pitch and roll from the ground under the hull (`seed` for `heightAt`). */
export function placementAt(seed: number, route: Route, clock: number): ShipPlacement {
  const p = shipAt(route, clock)
  const [fx, fz] = forward(p.heading), [rx, rz] = right(p.heading)
  const half = shipLength() * 0.4, side = MODEL_FOOTPRINTS[TUNING.traffic.model]!.size[0] * TUNING.traffic.scale * 0.45
  const hb = heightAt(seed, p.x + fx * half, p.z + fz * half), hs = heightAt(seed, p.x - fx * half, p.z - fz * half)
  const hr = heightAt(seed, p.x + rx * side, p.z + rz * side), hl = heightAt(seed, p.x - rx * side, p.z - rz * side)
  const clamp = (v: number): number => Math.max(-0.35, Math.min(0.35, v))
  return { ...p, y: (hb + hs + hr + hl) / 4 - TUNING.ship.sink, pitch: clamp(Math.atan2(hb - hs, 2 * half)), roll: clamp(Math.atan2(hl - hr, 2 * side)) }
}

/** The ship's three hull circles (kind 'ship', carrying its velocity), for the collision hash while it is near the player. */
export function hullColliders(p: ShipPose): Collider[] {
  const T = TUNING.traffic, [fx, fz] = forward(p.heading)
  return [T.hullOffset, 0, -T.hullOffset].map((o): Collider => ({ x: p.x + fx * o, z: p.z + fz * o, r: T.hullRadius, kind: 'ship', vx: p.vx, vz: p.vz }))
}
