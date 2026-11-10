// Arcade sand-ship physics (PLAN 5.4). Pure and deterministic; the feel lives in TUNING.ship.
// Axes: Y up, forward for heading psi is (-sin psi, -cos psi), right is (cos psi, -sin psi).
import { TUNING } from './tuning.ts'
import { heightAt } from './terrain.ts'
import type { Wind } from './wind.ts'

export interface ShipState {
  x: number
  z: number
  /** Heading (rad). */
  heading: number
  /** Horizontal velocity in the world frame (m/s). */
  vx: number
  vz: number
  /** Gear 0..4. */
  gear: number
  /** Smoothed pitch (nose up positive) and roll (right side down positive), radians, for the view. */
  pitch: number
  roll: number
}

export interface ShipInput {
  /** -1 (left) .. 1 (right). */
  steer: number
  /** +1 / -1 on the frame a gear change was requested, else 0. */
  gearDelta: number
  /** 0..1 brake amount. */
  brake: number
}

export function newShip(x = 0, z = 0, heading = 0): ShipState {
  return { x, z, heading, vx: 0, vz: 0, gear: 1, pitch: 0, roll: 0 }
}

export const forward = (h: number): [number, number] => [-Math.sin(h), -Math.cos(h)]
export const right = (h: number): [number, number] => [Math.cos(h), -Math.sin(h)]

/** Sail efficiency 0..1. `off` = angle (rad, 0..PI) between the bow and the direction the wind comes FROM. */
export function sailPolar(off: number): number {
  const { irons, peak } = TUNING.ship
  if (off <= irons) return 0
  const smooth = (t: number) => t * t * (3 - 2 * t)
  if (off <= peak) return smooth((off - irons) / (peak - irons))
  return 1 - (1 - TUNING.ship.runningEfficiency) * smooth((off - peak) / (Math.PI - peak))
}

/** Ground slope gradient (dh/dx, dh/dz) by central differences. */
export function gradientAt(seed: number, x: number, z: number): [number, number] {
  const e = 1
  return [
    (heightAt(seed, x + e, z) - heightAt(seed, x - e, z)) / (2 * e),
    (heightAt(seed, x, z + e) - heightAt(seed, x, z - e)) / (2 * e),
  ]
}

export function speedOf(s: ShipState): number {
  return Math.hypot(s.vx, s.vz)
}

/** Advance one fixed tick of `dt` seconds. Mutates and returns `s`. */
export function stepShip(s: ShipState, input: ShipInput, wind: Wind, seed: number, dt: number): ShipState {
  const T = TUNING.ship
  s.gear = Math.max(0, Math.min(T.gearPower.length - 1, s.gear + input.gearDelta))
  const [fx, fz] = forward(s.heading)
  const [rx, rz] = right(s.heading)

  // Sail: target speed along the heading from the wind angle and the gear.
  const off = Math.acos(Math.max(-1, Math.min(1, -(wind.dx * fx + wind.dz * fz)))) // 0 = wind from dead ahead
  const target = sailPolar(off) * wind.speed * T.gearPower[s.gear]!
  let vf = s.vx * fx + s.vz * fz
  let vl = s.vx * rx + s.vz * rz
  const accel = T.accel[s.gear]!
  vf += Math.max(-T.maxDecel * dt, Math.min(accel * dt, target - vf))

  // Slope: uphill drains, downhill adds.
  const [gx, gz] = gradientAt(seed, s.x, s.z)
  vf -= T.slopeK * 9.81 * (gx * fx + gz * fz) * dt
  vl -= T.slopeK * 9.81 * (gx * rx + gz * rz) * dt

  // Sideways grip: high gears slide more (sand-yacht drift).
  const grip = T.latGrip[s.gear]!
  vl *= Math.exp(-grip * dt)

  // Brake and rolling drag.
  const drag = T.drag + T.brakeDrag * Math.max(0, Math.min(1, input.brake))
  vf *= Math.exp(-drag * dt)
  vl *= Math.exp(-drag * dt)
  vf = Math.max(-2, vf)
  // Over the gear's top speed (after a downshift, or sliding): shed the excess at maxDecel instead of snapping to it.
  const top = T.vMax[s.gear]!
  const total = Math.hypot(vf, vl)
  if (total > top) {
    const k = Math.max(top / total, 1 - (T.maxDecel * dt) / total)
    vf *= k
    vl *= k
  }

  s.vx = fx * vf + rx * vl
  s.vz = fz * vf + rz * vl

  // Steering is weak at rest (so a ship in irons can still be pointed away) and loses authority in high gears.
  const speed = Math.hypot(vf, vl)
  const turn = T.turnRate * (1 / (1 + T.turnGearPenalty * s.gear)) * Math.max(T.turnAtRest, Math.min(1, speed / T.turnFullSpeed))
  s.heading -= input.steer * turn * dt

  s.x += s.vx * dt
  s.z += s.vz * dt

  // Pitch and roll follow the terrain normal, smoothed.
  const [nx, nz] = gradientAt(seed, s.x, s.z)
  const [fx2, fz2] = forward(s.heading)
  const [rx2, rz2] = right(s.heading)
  const k = 1 - Math.exp(-T.tiltSmoothing * dt)
  s.pitch += (Math.atan(nx * fx2 + nz * fz2) - s.pitch) * k
  s.roll += (Math.atan(-(nx * rx2 + nz * rz2)) - s.roll) * k
  return s
}

/** Ground height under the ship. */
export const groundAt = (seed: number, s: ShipState): number => heightAt(seed, s.x, s.z)
