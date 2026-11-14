import { describe, expect, it } from 'vitest'
import { atGear, effectiveGear, newShip, sailPolar, shiftProgress, speedOf, stepShip, groundAt, gradientAt, forward } from '../src/sim/shipPhysics.ts'
import { windAt } from '../src/sim/wind.ts'
import { heightAt } from '../src/sim/terrain.ts'
import { setTerrainOverride } from '../src/sim/terrain.ts'
import { TUNING } from '../src/sim/tuning.ts'

// These tests cover the wind-driven model; the game itself runs powered for now (TUNING.ship.windEnabled false), see the powered tests in ship.test.ts.
TUNING.ship.windEnabled = true

const flatWind = (dx: number, dz: number, speed = 10) => ({ dx, dz, speed })
const run = (gear: number, ticks: number, wind = windAt(1, 0, 0, 0), steer = 0) => {
  const s = newShip(0, 0, 0)
  s.gear = s.fromGear = gear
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
  it('a higher gear reaches a higher speed on a reach', () => {
    // On flat ground, so dunes do not decide the result.
    const T = TUNING.terrain, saved = { ...T }
    T.duneHeight = 0
    T.undulationHeight = 0
    try {
      const peak = (g: number) => {
        const s = newShip(0, 0, 0); s.gear = s.fromGear = g
        let m = 0
        for (let i = 0; i < 3600; i++) { stepShip(s, { steer: 0, gearDelta: 0, brake: 0 }, flatWind(1, 0), 1, 1 / 60); m = Math.max(m, speedOf(s)) }
        return m
      }
      expect(peak(4)).toBeGreaterThan(peak(1))
    } finally {
      Object.assign(T, saved)
    }
  })
  it('gear changes are one at a time, clamp to 0..4, and take shiftTime', () => {
    const s = newShip()
    const tick = (gearDelta: number) => stepShip(s, { steer: 0, gearDelta, brake: 0 }, flatWind(1, 0), 1, 1 / 60)
    const settle = () => { for (let i = 0; i < TUNING.ship.shiftTime * 60 + 5; i++) tick(0) }
    tick(1)
    expect(s.gear).toBe(2)
    expect(s.shiftT).toBeGreaterThan(0)
    tick(1) // ignored: still shifting
    expect(s.gear).toBe(2)
    settle()
    expect(s.shiftT).toBe(0)
    for (let i = 0; i < 6; i++) { tick(1); settle() }
    expect(s.gear).toBe(4)
    for (let i = 0; i < 6; i++) { tick(-1); settle() }
    expect(s.gear).toBe(0)
  })
  it('a request beyond the end gears does not start a shift', () => {
    const s = newShip(); s.gear = s.fromGear = 4
    stepShip(s, { steer: 0, gearDelta: 1, brake: 0 }, flatWind(1, 0), 1, 1 / 60)
    expect(s.shiftT).toBe(0)
  })
  it('drive dips during a shift and the effective gear glides between the two', () => {
    const s = newShip(); s.gear = s.fromGear = 1
    stepShip(s, { steer: 0, gearDelta: 1, brake: 0 }, flatWind(1, 0), 1, 1 / 60)
    expect(effectiveGear(s)).toBeCloseTo(1, 1)
    for (let i = 0; i < TUNING.ship.shiftTime * 30; i++) stepShip(s, { steer: 0, gearDelta: 0, brake: 0 }, flatWind(1, 0), 1, 1 / 60)
    expect(effectiveGear(s)).toBeGreaterThan(1.3)
    expect(effectiveGear(s)).toBeLessThan(1.7)
    expect(shiftProgress(s)).toBeGreaterThan(0.4)
    expect(shiftProgress(s)).toBeLessThan(0.6)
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
  it('pitch and roll on a slope scale with TUNING.ship.tiltScale (Q278)', () => {
    const { x, z, up: h } = findSlope()
    const run = (scale: number) => {
      const old = TUNING.ship.tiltScale
      TUNING.ship.tiltScale = scale
      try {
        const s = newShip(x, z, h + 0.7) // turned across the slope, so the roll is not zero too
        for (let i = 0; i < 600; i++) { s.x = x; s.z = z; s.heading = h + 0.7; stepShip(s, { steer: 0, gearDelta: 0, brake: 0 }, flatWind(0, 0, 0), 1, 1 / 60) } // held on the spot until the tilt settles
        return { pitch: s.pitch, roll: s.roll }
      } finally { TUNING.ship.tiltScale = old }
    }
    const full = run(1), half = run(0.5), flat = run(0)
    expect(Math.abs(full.pitch)).toBeGreaterThan(0.02)
    expect(Math.abs(full.roll)).toBeGreaterThan(0.02)
    expect(half.pitch).toBeCloseTo(full.pitch * 0.5, 3)
    expect(half.roll).toBeCloseTo(full.roll * 0.5, 3)
    expect(flat.pitch).toBeCloseTo(0, 6)
    expect(flat.roll).toBeCloseTo(0, 6)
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

describe('shift details', () => {
  it('the drive dips in the middle of a shift (vs no dip)', () => {
    const run = (dip: number) => {
      const saved = TUNING.ship.shiftDip
      TUNING.ship.shiftDip = dip
      try {
        const s = newShip(); s.gear = s.fromGear = 2
        stepShip(s, { steer: 0, gearDelta: 1, brake: 0 }, flatWind(1, 0), 1, 1 / 60)
        const v0 = speedOf(s)
        for (let i = 0; i < TUNING.ship.shiftTime * 30; i++) stepShip(s, { steer: 0, gearDelta: 0, brake: 0 }, flatWind(1, 0), 1, 1 / 60)
        return speedOf(s) - v0
      } finally {
        TUNING.ship.shiftDip = saved
      }
    }
    expect(run(0.9)).toBeLessThan(run(0))
  })
  it('a downshift glides the effective gear downward', () => {
    const s = newShip(); s.gear = s.fromGear = 3
    stepShip(s, { steer: 0, gearDelta: -1, brake: 0 }, flatWind(1, 0), 1, 1 / 60)
    expect(s.gear).toBe(2)
    expect(s.fromGear).toBe(3)
    for (let i = 0; i < TUNING.ship.shiftTime * 30; i++) stepShip(s, { steer: 0, gearDelta: 0, brake: 0 }, flatWind(1, 0), 1, 1 / 60)
    expect(effectiveGear(s)).toBeLessThan(3)
    expect(effectiveGear(s)).toBeGreaterThan(2)
  })
  it('atGear reads a table at fractional gears and clamps at the ends', () => {
    const t = [10, 20, 40]
    expect(atGear(t, 0)).toBe(10)
    expect(atGear(t, 0.5)).toBe(15)
    expect(atGear(t, 1.5)).toBe(30)
    expect(atGear(t, 2)).toBe(40)
    expect(atGear(t, 9)).toBe(40)
    expect(atGear(t, -1)).toBe(10)
  })
})


describe('powered mode (wind off)', () => {
  const powered = (gear: number, wind: { dx: number; dz: number; speed: number }) => {
    TUNING.ship.windEnabled = false
    setTerrainOverride({ biome: 'dunes', duneHeight: 0, undulationHeight: 0 }) // flat ground so only the engine matters
    try {
      const s = newShip(0, 0, 0)
      s.gear = gear; s.fromGear = gear
      for (let i = 0; i < 3600; i++) stepShip(s, { steer: 0, gearDelta: 0, brake: 0 }, wind, 1, 1 / 60)
      return speedOf(s)
    } finally { TUNING.ship.windEnabled = true; setTerrainOverride(undefined) }
  }
  it('each gear is faster than the one below, and gear 0 is idle', () => {
    const v = [0, 1, 2, 3, 4].map((g) => powered(g, flatWind(1, 0)))
    expect(v[0]).toBeLessThan(0.5)
    for (let g = 1; g < 5; g++) expect(v[g]!).toBeGreaterThan(v[g - 1]!)
  })
  it('the wind does not matter: head-on, calm and astern give the same speed', () => {
    const a = powered(3, flatWind(0, 1)), b = powered(3, flatWind(0, 0, 0)), c = powered(3, flatWind(0, -1))
    expect(Math.abs(a - b)).toBeLessThan(0.5)
    expect(Math.abs(c - b)).toBeLessThan(0.5)
  })
  it('the brake stops the ship in any gear (it cuts the engine as well as adding drag)', () => {
    TUNING.ship.windEnabled = false
    setTerrainOverride({ biome: 'dunes', duneHeight: 0, undulationHeight: 0 })
    try {
      for (const g of [1, 4]) {
        const s = newShip(0, 0, 0)
        s.gear = g; s.fromGear = g
        for (let i = 0; i < 1800; i++) stepShip(s, { steer: 0, gearDelta: 0, brake: 0 }, flatWind(1, 0), 1, 1 / 60)
        for (let i = 0; i < 1800; i++) stepShip(s, { steer: 0, gearDelta: 0, brake: 1 }, flatWind(1, 0), 1, 1 / 60)
        expect(speedOf(s)).toBeLessThan(0.2)
      }
    } finally { TUNING.ship.windEnabled = true; setTerrainOverride(undefined) }
  })
  it('gear 0 coming down from speed slows the ship to a stop', () => {
    TUNING.ship.windEnabled = false
    setTerrainOverride({ biome: 'dunes', duneHeight: 0, undulationHeight: 0 })
    try {
      const s = newShip(0, 0, 0)
      s.gear = 0; s.fromGear = 0
      s.vz = -10
      for (let i = 0; i < 1800; i++) stepShip(s, { steer: 0, gearDelta: 0, brake: 0 }, flatWind(1, 0), 1, 1 / 60)
      expect(speedOf(s)).toBeLessThan(0.2)
    } finally { TUNING.ship.windEnabled = true; setTerrainOverride(undefined) }
  })
  it('an upshift does not make the ship slower (Pavel, 2026-11-10: shifting increases the speed)', () => {
    TUNING.ship.windEnabled = false
    setTerrainOverride({ biome: 'dunes', duneHeight: 0, undulationHeight: 0 })
    try {
      for (const g of [1, 2, 3]) {
        const s = newShip(0, 0, 0)
        s.gear = g; s.fromGear = g
        for (let i = 0; i < 3600; i++) stepShip(s, { steer: 0, gearDelta: 0, brake: 0 }, flatWind(1, 0), 1, 1 / 60)
        const start = speedOf(s)
        let low = start
        stepShip(s, { steer: 0, gearDelta: 1, brake: 0 }, flatWind(1, 0), 1, 1 / 60)
        for (let i = 0; i < 600; i++) { stepShip(s, { steer: 0, gearDelta: 0, brake: 0 }, flatWind(1, 0), 1, 1 / 60); low = Math.min(low, speedOf(s)) }
        expect(low).toBeGreaterThan(start - 0.7)
        expect(speedOf(s)).toBeGreaterThan(start + 1)
      }
    } finally { TUNING.ship.windEnabled = true; setTerrainOverride(undefined) }
  })
})

describe('afterburner and ludicrous speed (held boost, powered mode)', () => {
  const flat = () => setTerrainOverride({ biome: 'dunes', duneHeight: 0, undulationHeight: 0 })
  const drive = (gear: number, boostFor: number, boost: number, after = 0) => {
    const s = newShip(0, 0, 0)
    s.gear = s.fromGear = gear
    for (let i = 0; i < boostFor; i++) stepShip(s, { steer: 0, gearDelta: 0, brake: 0, boost }, flatWind(1, 0), 1, 1 / 60)
    const atRelease = speedOf(s)
    for (let i = 0; i < after; i++) stepShip(s, { steer: 0, gearDelta: 0, brake: 0 }, flatWind(1, 0), 1, 1 / 60)
    return { s, atRelease }
  }
  it('afterburner passes gear 4 top speed and ludicrous passes the afterburner', () => {
    TUNING.ship.windEnabled = false
    flat()
    try {
      const normal = drive(4, 1200, 0).atRelease, ab = drive(4, 1200, 1).atRelease, lu = drive(4, 1200, 2).atRelease
      expect(normal).toBeLessThan(TUNING.ship.motorSpeed[4]! + 0.5)
      expect(ab).toBeGreaterThan(TUNING.ship.motorSpeed[4]! + 5)
      expect(ab).toBeLessThanOrEqual(TUNING.ship.afterburner.speed + 0.1)
      expect(lu).toBeGreaterThan(ab + 20)
      expect(lu).toBeLessThanOrEqual(TUNING.ship.ludicrous.speed + 0.1)
    } finally { TUNING.ship.windEnabled = true; setTerrainOverride(undefined) }
  })
  it('works from any gear, and the brake still cuts it', () => {
    TUNING.ship.windEnabled = false
    flat()
    try {
      expect(drive(1, 1200, 2).atRelease).toBeGreaterThan(60)
      const s = newShip(0, 0, 0)
      for (let i = 0; i < 600; i++) stepShip(s, { steer: 0, gearDelta: 0, brake: 1, boost: 2 }, flatWind(1, 0), 1, 1 / 60)
      expect(speedOf(s)).toBeLessThan(1)
    } finally { TUNING.ship.windEnabled = true; setTerrainOverride(undefined) }
  })
  it('after letting go the ship falls back to its gear speed within a few seconds', () => {
    TUNING.ship.windEnabled = false
    flat()
    try {
      const { s } = drive(3, 1200, 2, 600)
      expect(speedOf(s)).toBeLessThan(TUNING.ship.motorSpeed[3]! + 1)
    } finally { TUNING.ship.windEnabled = true; setTerrainOverride(undefined) }
  })
  it('overspeed without a boost (gear 4 on a downhill) is not shed fast, and the boost is ignored with wind on', () => {
    TUNING.ship.windEnabled = false
    flat()
    try {
      const over = (boosted: boolean) => {
        const s = newShip(0, 0, 0)
        s.gear = s.fromGear = 4
        s.boosted = boosted
        const [fx, fz] = forward(0)
        s.vx = fx * 40; s.vz = fz * 40
        for (let i = 0; i < 30; i++) stepShip(s, { steer: 0, gearDelta: 0, brake: 0 }, flatWind(1, 0), 1, 1 / 60)
        return speedOf(s)
      }
      expect(over(false)).toBeGreaterThan(over(true) + 3) // the fast shedding is only for a ship that was boosted
      TUNING.ship.windEnabled = true
      const w = newShip(0, 0, 0)
      w.gear = w.fromGear = 3
      for (let i = 0; i < 600; i++) stepShip(w, { steer: 0, gearDelta: 0, brake: 0, boost: 2 }, flatWind(0, 1), 1, 1 / 60)
      expect(speedOf(w)).toBeLessThan(TUNING.ship.vMax[3]! + 0.1)
    } finally { TUNING.ship.windEnabled = true; setTerrainOverride(undefined) }
  })
})
