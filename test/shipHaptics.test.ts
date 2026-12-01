import { describe, expect, it } from 'vitest'
import { hitPulse, shipFeel } from '../src/input/shipHaptics.ts'
import { forward, newShip, right } from '../src/sim/shipPhysics.ts'
import { TUNING } from '../src/sim/tuning.ts'

const ship = (speed: number, slip = 0) => {
  const s = newShip(0, 0, 0)
  const [fx, fz] = forward(s.heading), [rx, rz] = right(s.heading)
  s.vx = fx * speed + rx * slip
  s.vz = fz * speed + rz * slip
  return s
}

describe('boost rumble', () => {
  it('is silent without a boost, a roar when held, and the brake cuts it', () => {
    expect(shipFeel(ship(30), 0, 1, 0).boost).toEqual({ strong: 0, weak: 0 })
    const lu = shipFeel(ship(30), 0, 1, 2).boost
    expect(lu.strong).toBeGreaterThan(0.2)
    expect(lu.weak).toBeGreaterThan(0.2)
    expect(shipFeel(ship(30), 1, 1, 2).boost.strong).toBe(0)
    expect(shipFeel(ship(60), 0, 1, 2).boost.strong).toBeGreaterThanOrEqual(shipFeel(ship(5), 0, 1, 2).boost.strong)
  })
})

describe('ship feel', () => {
  it('is silent at rest', () => {
    const f = shipFeel(ship(0), 0, 1)
    for (const l of Object.values(f)) { expect(l.strong).toBe(0); expect(l.weak).toBe(0) }
  })
  it('sand hiss grows with speed, on the high-frequency motor only', () => {
    const slow = shipFeel(ship(4), 0, 1).sand, fast = shipFeel(ship(14), 0, 1).sand
    expect(fast.weak).toBeGreaterThan(slow.weak)
    expect(fast.strong).toBe(0)
    expect(fast.weak).toBeLessThanOrEqual(1)
  })
  it('sand hiss depends on speed only, not on the slope under the hull (Q188)', () => {
    const flat = shipFeel(ship(16), 0, 1).sand.weak
    const sloped = shipFeel(Object.assign(ship(16), { x: 137, z: -412 }), 0, 1).sand.weak
    expect(sloped).toBe(flat)
    expect(flat).toBeCloseTo(TUNING.haptics.sand, 6)
  })
  it('a slide rumbles the low-frequency motor, a straight run does not', () => {
    expect(shipFeel(ship(10, 0), 0, 1).slide.strong).toBe(0)
    expect(shipFeel(ship(10, 4), 0, 1).slide.strong).toBeGreaterThan(0.2)
    expect(shipFeel(ship(10, 8), 0, 1).slide.strong).toBeGreaterThan(shipFeel(ship(10, 4), 0, 1).slide.strong)
  })
  it('braking scrapes in proportion to the brake and the speed, and not at all without speed', () => {
    expect(shipFeel(ship(10), 0, 1).brake.weak).toBe(0)
    expect(shipFeel(ship(10), 1, 1).brake.weak).toBeGreaterThan(shipFeel(ship(10), 0.4, 1).brake.weak)
    expect(shipFeel(ship(0), 1, 1).brake.weak).toBe(0)
  })
  it('every level stays within 0..1', () => {
    for (const sp of [0, 5, 20, 60]) for (const sl of [0, 3, 30]) for (const b of [0, 1])
      for (const l of Object.values(shipFeel(ship(sp, sl), b, 1))) {
        expect(l.strong).toBeGreaterThanOrEqual(0); expect(l.strong).toBeLessThanOrEqual(1)
        expect(l.weak).toBeGreaterThanOrEqual(0); expect(l.weak).toBeLessThanOrEqual(1)
      }
  })
})

describe('hit rumble', () => {
  it('is proportional to the impact, ignores scrapes, is rate limited, and is silent while rumble is off', () => {
    const st = { lastT: -1 }
    expect(hitPulse(0.3, 1, st, false)).toBeNull() // a scrape
    const soft = hitPulse(3, 1, st, false)!
    expect(soft).not.toBeNull()
    expect(hitPulse(12, 1.1, st, false)).toBeNull() // within 0.25 s of the last pulse
    const hard = hitPulse(12, 1.5, st, false)!
    expect(hard.strong).toBeGreaterThan(soft.strong)
    expect(hard.ms).toBeGreaterThan(soft.ms)
    expect(hitPulse(12, 3, { lastT: -1 }, true)).toBeNull() // muted
  })
})
