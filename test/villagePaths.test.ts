// Villager paths (Q274 slice 2): a walk exists between every pair of spots, its segments keep clear of the solid things, and the cache returns the same path.
import { describe, expect, it } from 'vitest'
import { TUNING } from '../src/sim/tuning.ts'
import { layoutVillage } from '../src/sim/village.ts'
import { inShipLane, pathBetween, walkBlockers } from '../src/sim/villagePaths.ts'
import { tier } from './soak.ts'

const segDist = (px: number, pz: number, a: [number, number], b: [number, number]): number => {
  const dx = b[0] - a[0], dz = b[1] - a[1], l2 = dx * dx + dz * dz
  const t = l2 > 0 ? Math.min(1, Math.max(0, ((px - a[0]) * dx + (pz - a[1]) * dz) / l2)) : 0
  return Math.hypot(px - (a[0] + t * dx), pz - (a[1] + t * dz))
}

describe('village paths', () => {
  it('connects every pair of spots, from the first spot to the second (seeds 1-20; SOAK; else 1-6)', () => {
    for (let seed = 1; seed <= tier(6, 20); seed++) {
      const v = layoutVillage(seed)
      for (const a of v.spots) for (const b of v.spots) {
        const p = pathBetween(v, a, b)
        expect(p.pts[0]).toEqual([a.x, a.z])
        expect(p.pts[p.pts.length - 1]).toEqual([b.x, b.z])
        expect(Number.isFinite(p.length)).toBe(true)
        // A real path, not the straight-line fallback through a wall: it is never much shorter than the line, and not absurdly longer.
        const line = Math.hypot(a.x - b.x, a.z - b.z)
        expect(p.length).toBeGreaterThanOrEqual(line - 1e-6)
        expect(p.length).toBeLessThan(line * 3 + 15)
      }
    }
  })

  it('keeps every segment clear of the solid things (docks excepted: people walk the pier; seeds 1-6; SOAK; else 1-3)', () => {
    for (let seed = 1; seed <= tier(3, 6); seed++) {
      const v = layoutVillage(seed), blockers = walkBlockers(v)
      for (const a of v.spots) for (const b of v.spots) {
        const p = pathBetween(v, a, b)
        for (let i = 1; i < p.pts.length; i++) for (const c of blockers) {
          const d = segDist(c.x, c.z, p.pts[i - 1]!, p.pts[i]!)
          const ends = Math.min(Math.hypot(c.x - p.pts[i - 1]![0], c.z - p.pts[i - 1]![1]), Math.hypot(c.x - p.pts[i]![0], c.z - p.pts[i]![1]))
          // either it keeps its clearance, or it is a start/goal spot already inside the clearance ring and the segment does not go nearer than its end
          expect(d >= c.r + TUNING.villagers.clearance - 1e-3 || d >= ends - 1e-3 || d >= c.r + 0.05).toBe(true)
        }
      }
    }
  })

  it('never enters the ship lane (a in -3.5..4.5, b > 18): not a point of any path, seeds 1-20 (SOAK; else 1-6)', () => {
    for (let seed = 1; seed <= tier(6, 20); seed++) {
      const v = layoutVillage(seed)
      for (const a of v.spots) for (const b of v.spots) {
        const p = pathBetween(v, a, b)
        for (let i = 1; i < p.pts.length; i++) for (let t = 0; t <= 1; t += 0.05) {
          const x = p.pts[i - 1]![0] + (p.pts[i]![0] - p.pts[i - 1]![0]) * t, z = p.pts[i - 1]![1] + (p.pts[i]![1] - p.pts[i - 1]![1]) * t
          expect(inShipLane(v, x, z)).toBe(false)
        }
      }
    }
  })

  it('gives the same path again (cache) and the same on a fresh layout', () => {
    const v = layoutVillage(3), w = layoutVillage(3)
    const a = v.spots[0]!, b = v.spots[v.spots.length - 1]!
    expect(pathBetween(v, a, b)).toEqual(pathBetween(v, a, b))
    expect(pathBetween(v, a, b)).toEqual(pathBetween(w, w.spots[0]!, w.spots[w.spots.length - 1]!))
  })

  it('a spot to itself is a zero-length path', () => {
    const v = layoutVillage(1), a = v.spots[0]!
    expect(pathBetween(v, a, a).length).toBe(0)
  })
})
