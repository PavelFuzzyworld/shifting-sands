import { describe, expect, it } from 'vitest'
import { dockFrame, newRun, planDocking, stepRun, type DockPlan } from '../src/sim/autodock.ts'
import { blendCam, dockCamTarget, planProgress, trainCamTarget } from '../src/sim/dockCamera.ts'
import { getWorld } from '../src/sim/world.ts'

const v = getWorld(1).villages[0]!.village, own = { yaw: 0, pitch: 0.4, distance: 14 }
const wrap = (a: number): number => Math.atan2(Math.sin(a), Math.cos(a))

describe('dock camera', () => {
  it('docking looks from the sea side (behind the moored ship, which faces in: Q302 bow first), three-quarter; slot 2 from the other side; it dollies in', () => {
    const f0 = dockFrame(v, 0, 0)!, f2 = dockFrame(v, 0, 2)!
    const a = dockCamTarget('docking', f0, 0, 0, own, 0), b = dockCamTarget('docking', f0, 1, 0, own, 0), c = dockCamTarget('docking', f2, 0, 0, own, 0)
    expect(Math.abs(wrap(a.yaw - f0.moor.heading))).toBeCloseTo(0.75, 9)
    expect(Math.abs(wrap(c.yaw - f2.moor.heading))).toBeCloseTo(0.75, 9)
    expect(wrap(a.yaw - f0.moor.heading)).toBeGreaterThan(0); expect(wrap(c.yaw - f2.moor.heading)).toBeLessThan(0)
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
    const f = dockFrame(v, 0, 0)!, plan = planDocking({ x: f.moor.x + f.out[0] * 45, z: f.moor.z + f.out[1] * 45, heading: f.moor.heading, speed: 0 }, f, undefined, 1) as DockPlan
    const run = newRun(plan, 0)
    expect(planProgress(plan, run)).toBe(0)
    let prev = 0
    for (let i = 0; i < 30000; i++) { const r = stepRun(plan, run, 1 / 60, false); const p = planProgress(plan, run); expect(p).toBeGreaterThanOrEqual(prev - 1e-9); prev = p; if (r.done) break }
    expect(prev).toBeCloseTo(1, 6)
  })
})

describe('train camera (Q312)', () => {
  it('sits on the OUTER side of the ship (away from the train, whichever side the ship is on, whichever way the car heads), a little behind it, and dollies in', () => {
    for (const psi of [0, 1, -2.2, 3.1]) for (const side of [1, -1] as const) for (const phase of ['approach', 'locked'] as const) {
      const t = trainCamTarget(phase, psi, side, 0.5, 1, own, psi)
      const off = [Math.sin(t.yaw), Math.cos(t.yaw)] // the camera's offset from the ship (yaw = heading puts it behind the ship)
      const n = [Math.cos(psi), -Math.sin(psi)] // the car's outward normal (-dz, dx) with forward (-sin, -cos)
      expect(off[0]! * n[0]! * side + off[1]! * n[1]! * side, `psi ${psi} side ${side}`).toBeGreaterThan(0.9)
      const behind = [Math.sin(psi), Math.cos(psi)] // behind the car
      expect(off[0]! * behind[0]! + off[1]! * behind[1]!).toBeGreaterThan(0.2)
    }
    expect(trainCamTarget('approach', 0, 1, 1, 0, own, 0).distance).toBeLessThan(trainCamTarget('approach', 0, 1, 0, 0, own, 0).distance)
  })
  it('undocking ends at the player\'s own camera: yaw behind the ship, its pitch and distance', () => {
    const e = trainCamTarget('undocking', 0.7, -1, 1, 3, own, 1.3)
    expect(wrap(e.yaw - 1.3)).toBeCloseTo(0, 9); expect(e.pitch).toBeCloseTo(own.pitch, 9); expect(e.distance).toBeCloseTo(own.distance, 9)
  })
})
