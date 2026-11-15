import { describe, expect, it } from 'vitest'
import { dubinsAll, dubinsPose, psiOf, thetaOf, type Pose2 } from '../src/sim/dubins.ts'
import { stream } from '../src/sim/rng.ts'

const wrap = (a: number): number => Math.atan2(Math.sin(a), Math.cos(a))

describe('Dubins paths', () => {
  it('every word of 500 random pose pairs ends on the goal (1e-6 m, 1e-9 rad), is continuous, curves at most 1 / r, and the list is sorted', () => {
    const rng = stream(7, 'dubins')
    for (let i = 0; i < 500; i++) {
      const a: Pose2 = { x: (rng() - 0.5) * 100, z: (rng() - 0.5) * 100, theta: (rng() - 0.5) * 7 }
      const b: Pose2 = { x: (rng() - 0.5) * 100, z: (rng() - 0.5) * 100, theta: (rng() - 0.5) * 7 }
      for (const r of [8, 12]) {
        const all = dubinsAll(a, b, r)
        expect(all.length, `pair ${i}`).toBeGreaterThanOrEqual(2) // LSL and RSR always exist
        for (let k = 1; k < all.length; k++) expect(all[k]!.length).toBeGreaterThanOrEqual(all[k - 1]!.length)
        for (const p of all) {
          const e = dubinsPose(p, p.length)
          expect(Math.hypot(e.x - b.x, e.z - b.z), `${p.word} pair ${i} r ${r}`).toBeLessThan(1e-6)
          expect(Math.abs(wrap(e.theta - b.theta)), `${p.word} pair ${i} r ${r}`).toBeLessThan(1e-9)
          expect(p.length).toBeCloseTo(p.seg[0] + p.seg[1] + p.seg[2], 9)
          let prev = dubinsPose(p, 0)
          expect(Math.hypot(prev.x - a.x, prev.z - a.z)).toBeLessThan(1e-9)
          for (let s = 0.1; s < p.length + 0.1; s += 0.1) {
            const q = dubinsPose(p, Math.min(s, p.length))
            if (Math.hypot(q.x - prev.x, q.z - prev.z) >= 0.1 + 1e-9 || Math.abs(wrap(q.theta - prev.theta)) > 0.1 / r + 1e-9) throw new Error(`${p.word} pair ${i} r ${r}: not continuous at ${s}`)
            prev = q
          }
        }
      }
    }
  })
  it('a goal straight ahead is a straight line of the distance; the heading conversion round-trips', () => {
    const a: Pose2 = { x: 1, z: 2, theta: 0.4 }, b: Pose2 = { x: 1 + 30 * Math.cos(0.4), z: 2 + 30 * Math.sin(0.4), theta: 0.4 }
    const best = dubinsAll(a, b, 10)[0]!
    expect(best.length).toBeCloseTo(30, 6)
    for (const psi of [-3, -1, 0, 0.7, 3]) expect(Math.abs(wrap(psiOf(thetaOf(psi)) - psi))).toBeLessThan(1e-12)
  })
})
