import { describe, expect, it } from 'vitest'
import { dockFrame, newRun, planDocking, stepRun, type DockPlan } from '../src/sim/autodock.ts'
import { blendCam, dockCamTarget, planProgress } from '../src/sim/dockCamera.ts'
import { getWorld } from '../src/sim/world.ts'

const v = getWorld(1).villages[0]!.village, own = { yaw: 0, pitch: 0.4, distance: 14 }
const wrap = (a: number): number => Math.atan2(Math.sin(a), Math.cos(a))

describe('dock camera', () => {
  it('docking looks from the sea side (in front of the bow), three-quarter; slot 2 from the other side; it dollies in', () => {
    const f0 = dockFrame(v, 0, 0)!, f2 = dockFrame(v, 0, 2)!
    const a = dockCamTarget('docking', f0, 0, 0, own, 0), b = dockCamTarget('docking', f0, 1, 0, own, 0), c = dockCamTarget('docking', f2, 0, 0, own, 0)
    expect(Math.abs(wrap(a.yaw - (f0.moor.heading + Math.PI)))).toBeCloseTo(0.75, 9)
    expect(Math.abs(wrap(c.yaw - (f2.moor.heading + Math.PI)))).toBeCloseTo(0.75, 9)
    expect(wrap(a.yaw - f0.moor.heading - Math.PI)).toBeGreaterThan(0); expect(wrap(c.yaw - f2.moor.heading - Math.PI)).toBeLessThan(0)
    expect(b.distance).toBeLessThan(a.distance); expect(b.pitch).toBeLessThan(a.pitch)
  })
  it('undocking ends at the player\'s own camera (yaw behind the ship, its pitch and distance): a seamless hand-over', () => {
    const f = dockFrame(v, 0, 0)!
    const e = dockCamTarget('undocking', f, 1, 3, own, f.moor.heading)
    expect(wrap(e.yaw - f.moor.heading)).toBeCloseTo(0, 9); expect(e.pitch).toBeCloseTo(own.pitch, 9); expect(e.distance).toBeCloseTo(own.distance, 9)
    expect(dockCamTarget('docked', f, 0, 0, own, 0).distance).toBe(20)
  })
  it('blending moves towards the target by the shortest angle and settles', () => {
    let c = { yaw: 3, pitch: 0.2, distance: 40 }
    const t = { yaw: -3, pitch: 0.4, distance: 20 }
    c = blendCam(c, t, 1 / 60); expect(c.yaw).toBeGreaterThan(3) // wraps through pi: 3 -> -3 is a 0.28 rad hop upward
    for (let i = 0; i < 600; i++) c = blendCam(c, t, 1 / 60)
    expect(Math.abs(wrap(c.yaw - t.yaw))).toBeLessThan(1e-3); expect(c.distance).toBeCloseTo(20, 2)
  })
  it('planProgress runs 0 -> 1 over a plan', () => {
    const f = dockFrame(v, 0, 0)!, plan = planDocking({ x: f.moor.x + f.out[0] * 45, z: f.moor.z + f.out[1] * 45, heading: f.moor.heading + Math.PI, speed: 0 }, f, undefined, 1) as DockPlan
    const run = newRun(plan, 0)
    expect(planProgress(plan, run)).toBe(0)
    let prev = 0
    for (let i = 0; i < 30000; i++) { const r = stepRun(plan, run, 1 / 60, false); const p = planProgress(plan, run); expect(p).toBeGreaterThanOrEqual(prev - 1e-9); prev = p; if (r.done) break }
    expect(prev).toBeCloseTo(1, 6)
  })
})
