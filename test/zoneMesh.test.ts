// Q497: the cannons' zone as one mesh's numbers (src/sim/zoneMesh.ts), from the review of 94d8699 (the zones drew ~2,150 quads a frame).
import { describe, expect, it } from 'vitest'
import { cannonZone } from '../src/sim/fightGeometry.ts'
import { EDGE, LIFT, OUT_ALPHA, OUT_LIFT, buildZone, zoneStale } from '../src/sim/zoneMesh.ts'

const flat = (): number => 2
const pose = { x: 100, z: -40, heading: 0.7 }
const Z = cannonZone()

describe('the zone mesh', () => {
  const d = buildZone(pose, 0.4, flat), n = d.alpha.length
  it('is one mesh with a point, an alpha and whole triangles over valid points', () => {
    expect(d.points).toHaveLength(3 * n); expect(d.indices.length % 3).toBe(0)
    expect(Math.max(...d.indices)).toBeLessThan(n); expect(Math.min(...d.indices)).toBeGreaterThanOrEqual(0)
    expect(d.indices.length / 3).toBeLessThan(5000) // (one draw: a few thousand triangles, not thousands of quads)
  })
  it('winds every triangle counter clockwise seen from above (the engine lights that side: the other way round the zone is dark)', () => {
    for (let t = 0; t < d.indices.length; t += 3) {
      const [a, b, c] = [d.indices[t]!, d.indices[t + 1]!, d.indices[t + 2]!], P = d.points
      const up = (P[3 * b + 2]! - P[3 * a + 2]!) * (P[3 * c]! - P[3 * a]!) - (P[3 * b]! - P[3 * a]!) * (P[3 * c + 2]! - P[3 * a + 2]!)
      expect(up).toBeGreaterThanOrEqual(0)
    }
  })
  it('lies within the range and never in the empty wedges ahead and astern (the points are in the ship\'s frame, bow at -z)', () => {
    for (let i = 0; i < n; i++) {
      const x = d.points[3 * i]!, z = d.points[3 * i + 2]!, r = Math.hypot(x, z), off = Math.abs(Math.atan2(x, -z)) // (the bearing off the bow)
      expect(r).toBeLessThanOrEqual(Z.range + 0.01) // (the outline's corner spills a hair, EDGE / 2 sideways)
      expect(off).toBeGreaterThanOrEqual(Z.minOffBow - EDGE / 3 - 1e-6) // (the outline's half width spills a hair over the limit, as it did)
      expect(off).toBeLessThanOrEqual(Math.PI - Z.minOffStern + EDGE / 3 + 1e-6)
    }
  })
  it('has both sides (port and starboard) and floats above the ground: the fill at LIFT, the outline at OUT_LIFT', () => {
    const xs = Array.from({ length: n }, (_, i) => d.points[3 * i]!)
    expect(Math.min(...xs)).toBeLessThan(-10); expect(Math.max(...xs)).toBeGreaterThan(10)
    const ys = new Set(Array.from({ length: n }, (_, i) => d.points[3 * i + 1]!.toFixed(3)))
    expect([...ys].sort()).toEqual([(2 + LIFT).toFixed(3), (2 + OUT_LIFT).toFixed(3)].sort())
  })
  it('fades: the fill is brightest broadside near the ship, weaker toward the limits; the outline is crisp (0.95)', () => {
    const fill = d.alpha.filter((a) => a !== OUT_ALPHA)
    expect(Math.max(...fill)).toBeLessThanOrEqual(0.4); expect(Math.min(...fill)).toBeGreaterThan(0)
    expect(d.alpha.filter((a) => a === OUT_ALPHA).length).toBeGreaterThan(100)
    expect(Math.max(...buildZone(pose, 0.3, flat).alpha.filter((a) => a !== OUT_ALPHA))).toBeCloseTo(Math.max(...fill) * 0.75, 5) // (a pirate's is dimmer)
  })
  it('follows the ground height it is given, at the world points (a slope puts the far points higher)', () => {
    const slope = buildZone({ x: 0, z: 0, heading: 0 }, 0.4, (x) => x * 0.1), at = (i: number): number => slope.points[3 * i + 1]!
    for (let i = 0; i < slope.alpha.length; i++) if (slope.alpha[i] !== OUT_ALPHA) expect(at(i)).toBeCloseTo(slope.points[3 * i]! * 0.1 + LIFT, 5) // (heading 0: local x = world x)
  })
})

describe('when a zone is rebuilt', () => {
  it('only after a short way or turn, not every frame', () => {
    expect(zoneStale(pose, pose)).toBe(false)
    expect(zoneStale(pose, { ...pose, x: pose.x + 0.5, z: pose.z + 0.5 })).toBe(false)
    expect(zoneStale(pose, { ...pose, heading: pose.heading + 0.02 })).toBe(false)
    expect(zoneStale(pose, { ...pose, x: pose.x + 2 })).toBe(true)
    expect(zoneStale(pose, { ...pose, heading: pose.heading - 0.05 })).toBe(true)
    expect(zoneStale({ ...pose, heading: 3.13 }, { ...pose, heading: -3.13 })).toBe(false) // (across the wrap the turn is 0.023 rad, not 6.26)
  })
})
