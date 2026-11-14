import { describe, expect, it } from 'vitest'
import { decodeRun, encodeRun, freeSailingStart, shipFromRun, usableRun, type RunState } from '../src/sim/runState.ts'
import { getRifts, riftNear } from '../src/sim/rifts.ts'
import { getOutcrops } from '../src/sim/outcrops.ts'
import { getForests } from '../src/sim/forests.ts'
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
  it('free sailing resumes the saved run (back from a test scene), else starts at the dock at the start time', () => {
    const dock = { x: 10, z: 20, heading: 0.5 }
    const s = newShip(300, -120, 2); s.vx = 1; s.gear = 2
    const back = freeSailingStart(decodeRun(encodeRun(s, 5000), 768), dock, 100)
    expect(back.ship.x).toBeCloseTo(300, 3); expect(back.ship.z).toBeCloseTo(-120, 3); expect(back.ship.gear).toBe(2); expect(back.dayTime).toBeCloseTo(5000, 3)
    const fresh = freeSailingStart(undefined, dock, 100)
    expect(fresh.ship.x).toBe(10); expect(fresh.ship.z).toBe(20); expect(fresh.ship.heading).toBeCloseTo(0.5, 6); expect(fresh.dayTime).toBe(100)
  })
})

describe('a saved run inside a rift is not resumed (reviewer 2026-11-13)', () => {
  const at = (x: number, z: number): RunState => ({ x, z, heading: 0, vx: 0, vz: 0, gear: 0, dayTime: 100 })
  it('a run in the rift\'s half-width is dropped; a run outside it is kept (the lip is fine)', () => {
    const seed = 1, r = getRifts(seed)[0]!, i = r.hw.indexOf(Math.max(...r.hw))
    const inside = at(r.x[i]!, r.z[i]!)
    expect(usableRun(seed, inside)).toBeUndefined()
    expect(usableRun(seed, undefined)).toBeUndefined()
    // a point just outside the half-width but within the old 6 m margin (the saved run used to be dropped there)
    let lip: RunState | undefined
    for (let d = r.hw[i]! + 0.5; d < r.hw[i]! + 6 && !lip; d += 0.5)
      for (let a = 0; a < 16 && !lip; a++) {
        const x = r.x[i]! + Math.cos(a * Math.PI / 8) * d, z = r.z[i]! + Math.sin(a * Math.PI / 8) * d
        if (!riftNear(seed, x, z, 0) && riftNear(seed, x, z, 6)) lip = at(x, z)
      }
    expect(lip, 'a point just outside the rift').toBeDefined()
    expect(usableRun(seed, lip)).toBe(lip)
  })
  it('a run inside a rock village or a forest is dropped; one in open water is kept', () => {
    let tested = 0
    for (let seed = 1; seed <= 8; seed++) {
      const o = getOutcrops(seed)[0], f = getForests(seed)[0]
      if (o) { expect(usableRun(seed, at(o.x, o.z))).toBeUndefined(); tested++ }
      if (f) { expect(usableRun(seed, at(f.x, f.z))).toBeUndefined(); tested++ }
    }
    expect(tested).toBeGreaterThan(0)
    const home = at(0, 300) // the home village's dock: open
    expect(usableRun(1, home)).toBe(home)
  })
  it('the same rule on the scene-to-free-sailing path: freeSailingStart gets no run inside a rift and starts at the dock', () => {
    const seed = 1, r = getRifts(seed)[0]!, i = r.hw.indexOf(Math.max(...r.hw))
    const dock = { x: 10, z: 20, heading: 0.5 }
    const back = freeSailingStart(usableRun(seed, at(r.x[i]!, r.z[i]!)), dock, 100)
    expect(back.ship.x).toBe(10); expect(back.dayTime).toBe(100)
  })
})
