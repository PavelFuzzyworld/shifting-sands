// Q497 / Q828: the cannons' zone as lines (src/sim/zoneMesh.ts): the contour lines sit where the hit chance steps, the lines float above the ground, no fill.
import { describe, expect, it } from 'vitest'
import { cannonZone, endOnFactor, rangeFactor } from '../src/sim/fightGeometry.ts'
import { TUNING } from '../src/sim/tuning.ts'
import { END_ON_LEVELS, HEAVY, LIFT, RANGE_LEVELS, bearingBands, buildZone, rangeBands, zoneStale } from '../src/sim/zoneMesh.ts'

const flat = (): number => 2
const pose = { x: 100, z: -40, heading: 0.7 }
const Z = cannonZone()

describe('the contour bands match the odds', () => {
  it('the arcs: the start of the fall-off, each range factor level, the range', () => {
    const r = rangeBands(), W = TUNING.battle.cannon
    expect(r).toHaveLength(RANGE_LEVELS.length + 2)
    expect(r[0]).toBe(W.near); expect(r[r.length - 1]).toBe(W.max)
    RANGE_LEVELS.forEach((f, i) => expect(rangeFactor(r[i + 1]!, W)).toBeCloseTo(f, 9))
    expect([...r].sort((a, b) => a - b)).toEqual(r)
  })
  it('the spokes: the limits first and last, the end-on levels between, mirrored astern', () => {
    const b = bearingBands()
    expect(b[0]).toBeCloseTo(Z.minOffBow, 9); expect(b[b.length - 1]).toBeCloseTo(Math.PI - Z.minOffStern, 9)
    expect(b).toHaveLength(2 + 2 * END_ON_LEVELS.length)
    for (const f of END_ON_LEVELS) expect(b.some((t) => Math.abs(endOnFactor(t) - f) < 1e-9)).toBe(true)
    expect([...b].sort((a, c) => a - c)).toEqual(b)
    b.forEach((t, i) => expect(b[b.length - 1 - i]).toBeCloseTo(Math.PI - t, 9)) // (symmetric about the beam)
  })
  it('the pirate base (all round) has no spokes', () => { expect(bearingBands(true)).toEqual([]) })
})

describe('the zone lines', () => {
  const d = buildZone(pose, 0.4, flat), n = d.alpha.length
  it('is one mesh with a point, an alpha and whole triangles over valid points', () => {
    expect(d.points).toHaveLength(3 * n); expect(d.indices.length % 3).toBe(0)
    expect(Math.max(...d.indices)).toBeLessThan(n); expect(Math.min(...d.indices)).toBeGreaterThanOrEqual(0)
    expect(d.indices.length / 3).toBeLessThan(6000)
  })
  it('winds every triangle counter clockwise seen from above', () => {
    for (let t = 0; t < d.indices.length; t += 3) {
      const [a, b, c] = [d.indices[t]!, d.indices[t + 1]!, d.indices[t + 2]!], P = d.points
      expect((P[3 * b + 2]! - P[3 * a + 2]!) * (P[3 * c]! - P[3 * a]!) - (P[3 * b]! - P[3 * a]!) * (P[3 * c + 2]! - P[3 * a + 2]!)).toBeGreaterThanOrEqual(0)
    }
  })
  it('lies within the range and never in the empty wedges ahead and astern (ship frame, bow at -z)', () => {
    for (let i = 0; i < n; i++) {
      const x = d.points[3 * i]!, z = d.points[3 * i + 2]!, r = Math.hypot(x, z), off = Math.abs(Math.atan2(x, -z))
      expect(r).toBeLessThanOrEqual(Z.range + HEAVY + 1e-6)
      expect(off).toBeGreaterThanOrEqual(Z.minOffBow - HEAVY / 4 - 1e-6)
      expect(off).toBeLessThanOrEqual(Math.PI - Z.minOffStern + HEAVY / 4 + 1e-6)
    }
  })
  it('has both sides and floats exactly LIFT above the ground, nothing at ground level (no fill)', () => {
    const xs = Array.from({ length: n }, (_, i) => d.points[3 * i]!)
    expect(Math.min(...xs)).toBeLessThan(-10); expect(Math.max(...xs)).toBeGreaterThan(10)
    for (let i = 0; i < n; i++) expect(d.points[3 * i + 1]).toBeCloseTo(2 + LIFT, 9)
    expect(d.alpha.every((a) => a >= 0.5)).toBe(true) // (every vertex is a line's: no faint fill)
  })
  it('puts a line at each band radius', () => {
    const radii = new Set<number>()
    for (let i = 0; i < n; i++) radii.add(Math.round(Math.hypot(d.points[3 * i]!, d.points[3 * i + 2]!)))
    for (const r of rangeBands()) expect([...radii].some((x) => Math.abs(x - r) <= 1)).toBe(true)
  })
  it('a pirate\'s is a little dimmer than the player\'s', () => {
    expect(Math.max(...buildZone(pose, 0.3, flat).alpha)).toBeLessThan(Math.max(...d.alpha))
  })
  it('follows the ground height it is given, at the line\'s centre (a slope puts the far points higher)', () => {
    const slope = buildZone({ x: 0, z: 0, heading: 0 }, 0.4, (x) => x * 0.1)
    for (let i = 0; i < slope.alpha.length; i += 2) { // (the two edges of a ribbon share the centre's height; heading 0: local x = world x)
      const cx = (slope.points[3 * i]! + slope.points[3 * i + 3]!) / 2
      expect(slope.points[3 * i + 1]).toBeCloseTo(cx * 0.1 + LIFT, 5)
    }
  })
  it('the pirate base\'s zone is the whole disc: rings only, points in front too', () => {
    const base = buildZone({ ...pose, allRound: true }, 0.3, flat)
    const ahead = Array.from({ length: base.alpha.length }, (_, i) => base.points[3 * i + 2]!).some((z) => z < -20)
    expect(ahead).toBe(true)
  })
})

describe('when a zone is rebuilt', () => {
  it('after a short way or turn, not every frame', () => {
    expect(zoneStale(pose, pose)).toBe(false)
    expect(zoneStale(pose, { ...pose, x: pose.x + 0.3, z: pose.z + 0.3 })).toBe(false)
    expect(zoneStale(pose, { ...pose, heading: pose.heading + 0.02 })).toBe(false)
    expect(zoneStale(pose, { ...pose, x: pose.x + 1 })).toBe(true)
    expect(zoneStale(pose, { ...pose, heading: pose.heading - 0.04 })).toBe(true)
    expect(zoneStale({ ...pose, heading: 3.14 }, { ...pose, heading: -3.14 })).toBe(false) // (across the wrap the turn is 0.0032 rad, not 6.28)
  })
})
