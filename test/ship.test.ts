import { describe, expect, it } from 'vitest'
import { newShip, sailPolar, speedOf, stepShip, groundAt, gradientAt, forward } from '../src/sim/shipPhysics.ts'
import { windAt } from '../src/sim/wind.ts'
import { heightAt } from '../src/sim/terrain.ts'
import { TUNING } from '../src/sim/tuning.ts'

const flatWind = (dx: number, dz: number, speed = 10) => ({ dx, dz, speed })
const run = (gear: number, ticks: number, wind = windAt(1, 0, 0, 0), steer = 0) => {
  const s = newShip(0, 0, 0)
  s.gear = gear
  for (let i = 0; i < ticks; i++) stepShip(s, { steer, gearDelta: 0, brake: 0 }, wind, 1, 1 / 60)
  return s
}

describe('sail polar', () => {
  it('is 0 in irons, peaks on a reach, and runs at the running efficiency', () => {
    expect(sailPolar(0)).toBe(0)
    expect(sailPolar(TUNING.ship.irons)).toBe(0)
    expect(sailPolar(TUNING.ship.peak)).toBeCloseTo(1)
    expect(sailPolar(Math.PI)).toBeCloseTo(TUNING.ship.runningEfficiency)
  })
})

describe('ship physics', () => {
  it('is deterministic', () => {
    const a = run(3, 600), b = run(3, 600)
    expect(a).toEqual(b)
  })
  it('stays under the top speed of its gear', () => {
    for (let g = 0; g <= 4; g++) {
      const s = run(g, 3000, flatWind(0.5, -0.8))
      expect(speedOf(s)).toBeLessThanOrEqual(TUNING.ship.vMax[g]! + 1e-6)
    }
  })
  it('stalls head to wind and gets going with the wind on the beam', () => {
    // Heading 0 faces -Z, so wind blowing toward +Z comes from dead ahead.
    expect(speedOf(run(3, 1200, flatWind(0, 1)))).toBeLessThan(1)
    expect(speedOf(run(3, 1200, flatWind(1, 0)))).toBeGreaterThan(5)
  })
  it('higher gear is faster on a reach', () => {
    const w = flatWind(1, 0)
    expect(speedOf(run(4, 1800, w))).toBeGreaterThan(speedOf(run(1, 1800, w)))
  })
  it('gear changes clamp to 0..4', () => {
    const s = newShip()
    for (let i = 0; i < 10; i++) stepShip(s, { steer: 0, gearDelta: 1, brake: 0 }, flatWind(1, 0), 1, 1 / 60)
    expect(s.gear).toBe(4)
    for (let i = 0; i < 10; i++) stepShip(s, { steer: 0, gearDelta: -1, brake: 0 }, flatWind(1, 0), 1, 1 / 60)
    expect(s.gear).toBe(0)
  })
  it('turns slowly at rest, faster when moving', () => {
    const rest = run(0, 60, flatWind(1, 0), 1)
    expect(Math.abs(rest.heading)).toBeGreaterThan(0.1)
    expect(Math.abs(rest.heading)).toBeLessThan(0.6)
    const moving = run(2, 600, flatWind(1, 0), 1)
    expect(Math.abs(moving.heading)).toBeGreaterThan(Math.abs(rest.heading) * 3)
  })
  it('stays finite over a long run and ground lookup works', () => {
    const s = run(4, 10000, windAt(3, 0, 0, 50), 0.3)
    expect(Number.isFinite(s.x) && Number.isFinite(s.z)).toBe(true)
    expect(groundAt(1, s)).toBe(heightAt(1, s.x, s.z))
  })
})

describe('wind', () => {
  it('is deterministic and within bounds', () => {
    for (let t = 0; t < 2000; t += 13) {
      const w = windAt(2, 0, 0, t)
      expect(w).toEqual(windAt(2, 0, 0, t))
      expect(w.speed).toBeGreaterThanOrEqual(6)
      expect(w.speed).toBeLessThanOrEqual(14)
      expect(Math.hypot(w.dx, w.dz)).toBeCloseTo(1)
    }
  })
})

describe('slope, brake, shifting, tilt', () => {
  // A point with a clear slope, and the heading that faces straight uphill there.
  const findSlope = () => {
    for (let i = 0; i < 2000; i++) {
      const x = i * 13, z = 40 + i * 7
      const [gx, gz] = gradientAt(1, x, z)
      if (Math.hypot(gx, gz) > 0.1) return { x, z, up: Math.atan2(-gx, -gz) }
    }
    throw new Error('no slope found')
  }
  it('uphill drains speed, downhill adds it', () => {
    const { x, z, up: h } = findSlope()
    const calm = flatWind(0, 0, 0)
    const up = newShip(x, z, h), down = newShip(x, z, h + Math.PI)
    const [ux, uz] = forward(h)
    up.vx = 5 * ux; up.vz = 5 * uz; down.vx = -5 * ux; down.vz = -5 * uz
    up.gear = down.gear = 2
    stepShip(up, { steer: 0, gearDelta: 0, brake: 0 }, calm, 1, 1 / 60)
    stepShip(down, { steer: 0, gearDelta: 0, brake: 0 }, calm, 1, 1 / 60)
    expect(speedOf(up)).toBeLessThan(5)
    expect(speedOf(down)).toBeGreaterThan(speedOf(up))
  })
  it('braking slows the ship faster', () => {
    const a = newShip(0, 0, -0.5), b = newShip(0, 0, -0.5)
    a.vx = b.vx = 8
    for (let i = 0; i < 60; i++) {
      stepShip(a, { steer: 0, gearDelta: 0, brake: 0 }, flatWind(0, 0, 0), 1, 1 / 60)
      stepShip(b, { steer: 0, gearDelta: 0, brake: 1 }, flatWind(0, 0, 0), 1, 1 / 60)
    }
    expect(speedOf(b)).toBeLessThan(speedOf(a))
  })
  it('a downshift sheds speed at maxDecel, not instantly', () => {
    const s = newShip(0, 0, -0.5)
    s.gear = 4
    s.vx = 0.48 * 25; s.vz = -0.88 * 25 // 25 m/s along the heading
    const before = speedOf(s)
    stepShip(s, { steer: 0, gearDelta: -1, brake: 0 }, flatWind(0, 0, 0), 1, 1 / 60)
    expect(before - speedOf(s)).toBeLessThan(TUNING.ship.maxDecel / 60 + 0.5)
    expect(speedOf(s)).toBeGreaterThan(TUNING.ship.vMax[3]!)
  })
  it('pitch is positive facing uphill, roll is negative with higher ground to the right', () => {
    const { x, z, up: h } = findSlope()
    const s = newShip(x, z, h)
    for (let i = 0; i < 120; i++) stepShip(s, { steer: 0, gearDelta: 0, brake: 0 }, flatWind(0, 0, 0), 1, 1 / 60)
    // Re-evaluate at the ship's own place: pitch sign follows the gradient along the heading.
    const [gx, gz] = gradientAt(1, s.x, s.z)
    const [fx, fz] = forward(s.heading)
    expect(Math.sign(s.pitch)).toBe(Math.sign(gx * fx + gz * fz))
    const rx = Math.cos(s.heading), rz = -Math.sin(s.heading)
    expect(Math.sign(s.roll)).toBe(-Math.sign(gx * rx + gz * rz))
  })
  it('sailPolar stays within 0..1 and rises from irons to the peak', () => {
    let prev = 0
    for (let a = 0; a <= TUNING.ship.peak; a += 0.05) {
      const p = sailPolar(a)
      expect(p).toBeGreaterThanOrEqual(prev - 1e-9)
      prev = p
    }
    for (let a = 0; a <= Math.PI; a += 0.05) expect(sailPolar(a)).toBeLessThanOrEqual(1)
  })
})
