// Arcade sand-ship physics (PLAN 5.4). Pure and deterministic; the feel lives in TUNING.ship.
// Axes: Y up, forward for heading psi is (-sin psi, -cos psi), right is (cos psi, -sin psi).
import { TUNING } from './tuning.ts'
import { forward, right } from './axes.ts'
import { heightAt, plainDunes } from './terrain.ts'
import { resolveShip, type Collider, type ColliderHash } from './collision.ts'
import { applyRim } from './rim.ts'
import type { Wind } from './wind.ts'
import type { Gale } from './storms.ts'

export interface ShipState {
  /** Q681 slice 4 (src/sim/collision.ts ignoreBuried): the colliders the hull overlapped while the sand buried them, ignored until it is clear of them. Not saved. */
  overBuried?: Map<string, Collider>
  x: number
  z: number
  /** Heading (rad). */
  heading: number
  /** Horizontal velocity in the world frame (m/s). */
  vx: number
  vz: number
  /** Gear 0..4 the ship is shifting to (or in). The HUD shows this one. */
  gear: number
  /** The gear it was in before the current shift. */
  fromGear: number
  /** Seconds left in the current gear shift (0 = not shifting). Shifting is slow: see TUNING.ship.shiftTime. */
  shiftT: number
  /** Smoothed pitch (nose up positive) and roll (right side down positive), radians, for the view. */
  pitch: number
  roll: number
  /** How hard the hull hit something this tick (m/s into the obstacle; 0 = no hit). For rumble and sound. */
  impact: number
  /** Speed (m/s) along the obstacle while the hull touches a static solid this tick (sliding along a rock or wall; 0 = no contact). For the scrape sound. */
  scrape?: number
  /** True from the first tick of a boost until the speed is back down to gear 4's top speed: only then the excess is shed fast (boostDecel). */
  boosted?: boolean
  /** Palms torn down by the hull this tick (collision.ts resolveShip resets it every tick); the caller fells them. */
  broken?: Collider[]
  /** Speed (m/s) still to be shed after felling palms: stepShip takes it off with a decay of TUNING.trees.slowdownTime, so the speed never drops in one tick. */
  shed?: number
  /** Seconds before another hit by a trade ship counts (collision.ts): one report per contact, not one per tick while pinned. */
  shipCool?: number
  /** Q374: the vessel is the dinghy (TUNING.dinghy: slower, quicker to turn, one small collision circle) instead of the sand ship. Absent = the ship. */
  dinghy?: boolean
  /** Q403: the vessel is the sailboat (TUNING.sailboat). Absent = the ship (or the dinghy, when `dinghy` is set). */
  sailboat?: boolean
  /** Q497: the vessel is the small or the large sand ship (TUNING.tiers: its own top speed, and its hull circles are stretched to its length). Absent = the medium ship (T3), or the dinghy / sailboat when their flag is set. */
  tier?: 'shipSmall' | 'shipLarge'
  /** Q403 / Q657 S2: the crew's Pilot skill (src/main.ts, TUNING.battle.skill.pilot): multiplies the top speed and the acceleration (1 = none). */
  speedMul?: number
  /** Q657 S2: the crew's Pilot skill: multiplies the turn rate (1 = none). */
  turnMul?: number
  /** Q758: set by resolveShip (reset every call) when the hull touched a rift's lip this tick at TUNING.rifts.swallowSpeed or more, moving into it faster than swallowMin: where (the hull's edge), the outward unit normal and the speed into it. The caller (src/main.ts) swallows the ship. */
  rift?: { x: number; z: number; nx: number; nz: number; vn: number }
  /** Q558 S4: seconds spent in a storm (the wobble's phase; not saved). */
  galeT?: number
}

/** The small vessel's tuning block (speed, accel, turn), or undefined for the sand ship. */
const smallOf = (s: Pick<ShipState, 'dinghy' | 'sailboat'>): { speed: number; accel: number; turn: number } | undefined => (s.dinghy ? TUNING.dinghy : s.sailboat ? TUNING.sailboat : undefined)

export interface ShipInput {
  /** -1 (left) .. 1 (right). */
  steer: number
  /** +1 / -1 on the frame a gear change was requested, else 0. */
  gearDelta: number
  /** 0..1 brake amount. */
  brake: number
  /** Held boost: 0 none, 2 ludicrous speed (a missing value means 0; 1 was the afterburner, removed 2026-11-13). */
  boost?: number
  /** 0..1 throttle (R2 / Up arrow). When present (powered mode) it replaces the gears: the target speed is throttle x the vessel's tier speed (TUNING.tiers), and handling follows the speed (a "virtual gear", see `gearForSpeed`). Absent = the gears drive, as the scenes' scripts and the older tests do. */
  throttle?: number
}

export function newShip(x = 0, z = 0, heading = 0): ShipState {
  return { x, z, heading, vx: 0, vz: 0, gear: 1, fromGear: 1, shiftT: 0, pitch: 0, roll: 0, impact: 0 }
}

export { forward, right }

/** Sail efficiency 0..1. `off` = angle (rad, 0..PI) between the bow and the direction the wind comes FROM. */
export function sailPolar(off: number): number {
  const { irons, peak } = TUNING.ship
  if (off <= irons) return 0
  const smooth = (t: number) => t * t * (3 - 2 * t)
  if (off <= peak) return smooth((off - irons) / (peak - irons))
  return 1 - (1 - TUNING.ship.runningEfficiency) * smooth((off - peak) / (Math.PI - peak))
}

const smooth = (t: number) => t * t * (3 - 2 * t)

/** How far through the current gear shift the ship is, 0..1 (1 when not shifting). */
export function shiftProgress(s: ShipState): number {
  return s.shiftT <= 0 ? 1 : Math.max(0, Math.min(1, 1 - s.shiftT / TUNING.ship.shiftTime))
}

/** The gear the ship is effectively in, as a fraction: it slides from the old gear to the new one over the shift. */
export function effectiveGear(s: ShipState): number {
  return s.fromGear + (s.gear - s.fromGear) * smooth(shiftProgress(s))
}

/** A per-gear table read at a fractional gear (linear between the two neighbours). */
export function atGear(table: readonly number[], g0: number): number {
  const g = Math.max(0, Math.min(table.length - 1, g0))
  const i = Math.max(0, Math.min(table.length - 1, Math.floor(g))), j = Math.min(table.length - 1, i + 1)
  return table[i]! + (table[j]! - table[i]!) * (g - i)
}

/** Ground slope gradient (dh/dx, dh/dz) by central differences. */
export function gradientAt(seed: number, x: number, z: number): [number, number] {
  const e = 1
  return [
    (heightAt(seed, x + e, z) - heightAt(seed, x - e, z)) / (2 * e),
    (heightAt(seed, x, z + e) - heightAt(seed, x, z - e)) / (2 * e),
  ]
}

/** The gear a speed corresponds to, as a fraction (the inverse of TUNING.ship.motorSpeed): with the gears removed (throttle input), grip, turning and the speed limit follow the speed this way, so the ship feels as it did in the gear that speed belongs to. */
export function gearForSpeed(speed: number): number {
  const m = TUNING.ship.motorSpeed
  for (let g = 0; g < m.length - 1; g++) if (speed <= m[g + 1]!) return g + Math.max(0, (speed - m[g]!) / (m[g + 1]! - m[g]!))
  return m.length - 1
}

export function speedOf(s: ShipState): number {
  return Math.hypot(s.vx, s.vz)
}

/** The throttle's top speed (m/s): the vessel's own (TUNING.tiers, the dinghy's, the sailboat's) times its `speedMul`. Q585 holds a ship's speed through a fight action's show with it (the throttle that keeps the speed). */
export function throttleTop(s: Pick<ShipState, 'dinghy' | 'sailboat' | 'tier' | 'speedMul'>): number {
  const V = smallOf(s)
  return (V ? V.speed : TUNING.tiers[s.tier ?? 'ship'].speed) * (s.speedMul ?? 1)
}

/** Advance one fixed tick of `dt` seconds. Mutates and returns `s`. With a collider `hash` the hull is pushed out of whatever it hits. */
export function stepShip(s: ShipState, input: ShipInput, wind: Wind, seed: number, dt: number, hash?: ColliderHash, gale?: Gale): ShipState {
  const T = TUNING.ship
  // Q558 S4: in a storm of strength k the top speed and the turn rate are cut, the stormwind drifts the ship downwind and wobbles its heading (TUNING.storms gale*); absent or k 0 = the old physics exactly.
  const K = TUNING.storms, k = gale ? Math.max(0, Math.min(1, gale.s)) : 0
  const topMul = 1 - K.galeTopLoss * k
  // A gear change is a slow job: one at a time, taking T.shiftTime seconds, and the sails lose drive while it happens.
  if (s.shiftT <= 0 && input.gearDelta !== 0) {
    const next = Math.max(0, Math.min(T.gearPower.length - 1, s.gear + Math.sign(input.gearDelta)))
    if (next !== s.gear) {
      s.fromGear = s.gear
      s.gear = next
      s.shiftT = T.shiftTime
    }
  }
  // Throttle input (powered mode): no gears; the handling gear follows the speed.
  const thr = !T.windEnabled && input.throttle !== undefined ? Math.max(0, Math.min(1, input.throttle)) : undefined
  const V = smallOf(s), mul = s.speedMul ?? 1
  const topThrottle = throttleTop(s) // (Q497: no longer the old gear 4 motor speed, 28 m/s)
  const eg = thr !== undefined ? gearForSpeed(speedOf(s)) : effectiveGear(s)
  const p = shiftProgress(s)
  // Drive: blends between the two gears' power, dipping in the middle of a shift (sails being reset).
  const power = atGear(T.gearPower, eg) * (s.shiftT > 0 ? 1 - T.shiftDip * Math.sin(Math.PI * p) : 1)
  const [fx, fz] = forward(s.heading)
  const [rx, rz] = right(s.heading)

  // Sail: target speed along the heading from the wind angle and the gear.
  const off = Math.acos(Math.max(-1, Math.min(1, -(wind.dx * fx + wind.dz * fz)))) // 0 = wind from dead ahead
  // Powered mode (windEnabled false): the engine pushes toward the gear's motor speed whatever the wind; shifting dips the drive.
  const dip = s.shiftT > 0 ? 1 - T.shiftDip * Math.sin(Math.PI * p) : 1
  const boost = !T.windEnabled && input.boost === 2 ? T.ludicrous : undefined
  const open = 1 - Math.max(0, Math.min(1, input.brake)) // the brake cuts the engine too
  const target = T.windEnabled ? sailPolar(off) * wind.speed * power * topMul
    : thr !== undefined ? Math.max(thr * topThrottle * topMul, boost ? boost.speed : 0) * open
    : Math.max(atGear(T.motorSpeed, eg) * dip * topMul, boost ? boost.speed : 0) * open
  let vf = s.vx * fx + s.vz * fz
  let vl = s.vx * rx + s.vz * rz
  const accel = Math.max(thr !== undefined ? ((V ? V.accel : T.throttleAccel) * mul) : atGear(T.accel, eg), boost ? boost.accel : 0)
  vf += Math.max(-(thr !== undefined ? T.throttleCoastDecel : T.maxDecel) * dt, Math.min(accel * dt, target - vf))

  // Slope: uphill drains, downhill adds.
  const [gx, gz] = gradientAt(seed, s.x, s.z)
  const parked = target <= 0 && Math.hypot(vf, vl) < T.parkHold // (Q681: the parking hold)
  if (!parked) {
    vf -= T.slopeK * 9.81 * (gx * fx + gz * fz) * dt
    vl -= T.slopeK * 9.81 * (gx * rx + gz * rz) * dt
  }

  // Sideways grip: high gears slide more (sand-yacht drift).
  const grip = atGear(T.latGrip, eg)
  vl *= Math.exp(-grip * dt)

  // Brake and rolling drag.
  // Powered: the engine overcomes rolling drag while it is pushing (below its target); drag only acts when coasting.
  const engineOn = !T.windEnabled && target > vf
  const brakeDrag = T.brakeDrag * Math.max(0, Math.min(1, input.brake))
  vf *= Math.exp(-((engineOn ? 0 : T.drag) + brakeDrag) * dt)
  vl *= Math.exp(-(T.drag + brakeDrag) * dt)
  vf = Math.max(-2, vf)
  // Over the gear's top speed (after a downshift, or sliding): shed the excess at maxDecel instead of snapping to it.
  if (boost) s.boosted = true
  const top = Math.max((V ? Math.min(atGear(T.vMax, eg), V.speed * mul * 1.1) : atGear(T.vMax, eg)) * topMul, boost ? boost.speed : 0)
  const total = Math.hypot(vf, vl)
  if (total > top) {
    const decel = s.boosted ? Math.max(T.maxDecel, T.boostDecel) : T.maxDecel // after a boost the excess goes quickly
    const k = Math.max(top / total, 1 - (decel * dt) / total)
    vf *= k
    vl *= k
  }

  if (s.boosted && Math.hypot(vf, vl) <= T.vMax[T.vMax.length - 1]!) s.boosted = false
  s.vx = fx * vf + rx * vl
  s.vz = fz * vf + rz * vl
  if (s.shed) { // palms felled: the speed loss is spread over TUNING.trees.slowdownTime
    const sp = Math.hypot(s.vx, s.vz)
    const d = Math.min(s.shed, sp, s.shed * (1 - Math.exp(-dt / Math.max(0.01, TUNING.trees.slowdownTime))))
    if (sp > 1e-6) { s.vx *= 1 - d / sp; s.vz *= 1 - d / sp }
    s.shed = s.shed - d < 1e-3 ? 0 : s.shed - d
  }

  // Steering is weak at rest (so a ship in irons can still be pointed away) and loses authority in high gears.
  const speed = Math.hypot(vf, vl)
  const turn = (V ? V.turn : T.turnRate) * (s.turnMul ?? 1) * (1 / (1 + T.turnGearPenalty * eg)) * Math.max(T.turnAtRest, Math.min(1, speed / T.turnFullSpeed)) * (1 - K.galeTurnLoss * k)
  s.heading -= input.steer * turn * dt
  let wx = 0, wz = 0 // the stormwind's drift (m/s): not through the engine, caps or grip; the brake digs in against it
  if (k > 0) {
    s.galeT = (s.galeT ?? 0) + dt
    s.heading += k * K.galeWobble * (Math.sin(K.galeWobbleRate * s.galeT) + 0.6 * Math.sin(1.83 * K.galeWobbleRate * s.galeT + 1)) * Math.min(1, speed / T.turnFullSpeed) * dt // (gentle, deterministic, zero mean; none at rest)
    const hold = 1 - K.galeBrake * Math.max(0, Math.min(1, input.brake))
    if (gale) { wx = gale.dx * K.galeDrift * k * hold; wz = gale.dz * K.galeDrift * k * hold }
  }

  s.x += (s.vx + wx) * dt
  s.z += (s.vz + wz) * dt
  s.impact = hash ? resolveShip(hash, s, dt, (x, z) => heightAt(seed, x, z)) : 0
  if (!hash) s.broken = undefined
  if (!plainDunes()) s.impact = Math.max(s.impact, applyRim(s, dt)) // the world's edge: a soft push back, then a hard stop (a plain-dunes scene has no rim terrain, so no push)
  if (s.shiftT > 0) s.shiftT = Math.max(0, s.shiftT - dt)

  settleAttitude(s, seed, dt)
  return s
}

/** Pitch and roll follow the terrain normal, smoothed (also used by the auto-dock autopilot, which moves the ship without `stepShip`). */
export function settleAttitude(s: ShipState, seed: number, dt: number): void {
  const T = TUNING.ship
  const [nx, nz] = gradientAt(seed, s.x, s.z)
  const [fx2, fz2] = forward(s.heading)
  const [rx2, rz2] = right(s.heading)
  const k = 1 - Math.exp(-T.tiltSmoothing * dt)
  s.pitch += (Math.atan(nx * fx2 + nz * fz2) * T.tiltScale - s.pitch) * k // Q278: the player's ship follows only a share of the slope
  s.roll += (Math.atan(-(nx * rx2 + nz * rz2)) * T.tiltScale - s.roll) * k
}

/** Ground height under the ship. */
export const groundAt = (seed: number, s: ShipState): number => heightAt(seed, s.x, s.z)
