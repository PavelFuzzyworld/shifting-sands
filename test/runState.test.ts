import { describe, expect, it } from 'vitest'
import { decodeRun, encodeRun, shipFromRun } from '../src/sim/runState.ts'
import { newShip } from '../src/sim/shipPhysics.ts'

describe('the saved run (position and day clock across a reload)', () => {
  it('round-trips the ship and the clock', () => {
    const s = newShip(123.4567, -250.1, 1.25)
    s.vx = 3.2; s.vz = -4.1; s.gear = 3
    const r = decodeRun(encodeRun(s, 40000.5), 768)!
    const t = shipFromRun(r)
    expect(t.x).toBeCloseTo(123.457, 3); expect(t.z).toBeCloseTo(-250.1, 3); expect(t.heading).toBeCloseTo(1.25, 3)
    expect(t.vx).toBeCloseTo(3.2, 3); expect(t.vz).toBeCloseTo(-4.1, 3); expect(t.gear).toBe(3); expect(t.fromGear).toBe(3)
    expect(r.dayTime).toBeCloseTo(40000.5, 3)
  })
  it('rejects nothing, garbage, another version, non-finite numbers and a position outside the world', () => {
    const good = JSON.parse(encodeRun(newShip(0, 0, 0), 100)) as Record<string, unknown>
    expect(decodeRun(null, 768)).toBeUndefined()
    expect(decodeRun('not json', 768)).toBeUndefined()
    expect(decodeRun(JSON.stringify({ ...good, v: 2 }), 768)).toBeUndefined()
    expect(decodeRun(JSON.stringify({ ...good, x: 'a' }), 768)).toBeUndefined()
    expect(decodeRun(JSON.stringify({ ...good, x: 5000 }), 768)).toBeUndefined()
    expect(decodeRun(JSON.stringify({ ...good, dayTime: -1 }), 768)).toBeUndefined()
    expect(decodeRun(JSON.stringify({ ...good, gear: 9 }), 768)).toBeUndefined()
    expect(decodeRun(JSON.stringify(good), 768)).toBeDefined()
  })
})
