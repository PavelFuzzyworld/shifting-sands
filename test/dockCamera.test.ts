import { describe, expect, it } from 'vitest'
import { dockFrame, flipFrame, lanePoint, newRun, planDocking, stepRun, type DockPlan } from '../src/sim/autodock.ts'
import { blendCam, dockCamTarget, planProgress, trainCamTarget } from '../src/sim/dockCamera.ts'
import { getWorld } from '../src/sim/world.ts'

const v = getWorld(1).villages[0]!.village, own = { yaw: 0, pitch: 0.4, distance: 14 }
const wrap = (a: number): number => Math.atan2(Math.sin(a), Math.cos(a))

describe('dock camera', () => {
  it('docking looks from the open side of the dock (away from the quay and the wall), three-quarter toward the stern of the moored ship, whichever way it lies and whichever dock; it dollies in (Q338)', () => {
    const v3 = getWorld(1).villages[1]!.village
    for (const [vil, vi, slot] of [[v, 0, 0], [v3, 1, 0], [v3, 1, 1], [v3, 1, 2]] as const) for (const flip of [false, true]) {
      const f0 = dockFrame(vil, vi, slot)!, f = flip ? flipFrame(f0) : f0, tag = `village ${vi} slot ${slot}${flip ? ' flipped' : ''}`
      const a = dockCamTarget('docking', f, 0, 0, own, 0), b = dockCamTarget('docking', f, 1, 0, own, 0)
      const off = [Math.sin(a.yaw), Math.cos(a.yaw)] // the camera's offset from the ship (yaw = heading puts it behind the ship)
      expect(off[0]! * f.across[0] + off[1]! * f.across[1], tag).toBeCloseTo(Math.cos(0.75), 9) // 0.75 rad off the open side...
      expect(off[0]! * f.out[0] + off[1]! * f.out[1], `${tag}: ...toward the stern (behind the ship's forward direction)`).toBeLessThan(0)
      expect(b.distance, tag).toBeLessThan(a.distance); expect(b.pitch, tag).toBeLessThan(a.pitch)
      const d = dockCamTarget('docked', f, 0, 0, own, 0), od = [Math.sin(d.yaw), Math.cos(d.yaw)]
      expect(od[0]! * f.across[0] + od[1]! * f.across[1], `${tag} docked`).toBeCloseTo(Math.cos(0.6), 9)
      expect(od[0]! * f.out[0] + od[1]! * f.out[1], `${tag} docked: toward the stern`).toBeLessThan(0)
    }
  })
  it('undocking ends at the player\'s own camera (yaw behind the ship, its pitch and distance): a seamless hand-over', () => {
    const f = dockFrame(v, 0, 0)!
    const e = dockCamTarget('undocking', f, 1, 3, own, f.moor.heading)
    expect(wrap(e.yaw - f.moor.heading)).toBeCloseTo(0, 9); expect(e.pitch).toBeCloseTo(own.pitch, 9); expect(e.distance).toBeCloseTo(own.distance, 9)
    expect(dockCamTarget('docked', f, 0, 0, own, 0).distance).toBe(22)
  })
  it('blending moves towards the target by the shortest angle and settles', () => {
    let c = { yaw: 3, pitch: 0.2, distance: 40 }
    const t = { yaw: -3, pitch: 0.4, distance: 20 }
    c = blendCam(c, t, 1 / 60); expect(c.yaw).toBeGreaterThan(3) // wraps through pi: 3 -> -3 is a 0.28 rad hop upward
    for (let i = 0; i < 600; i++) c = blendCam(c, t, 1 / 60)
    expect(Math.abs(wrap(c.yaw - t.yaw))).toBeLessThan(1e-3); expect(c.distance).toBeCloseTo(20, 2)
  })
  it('planProgress runs 0 -> 1 over a plan', () => {
    const f = dockFrame(v, 0, 0)!, p0 = lanePoint(f, -45), plan = planDocking({ x: p0.x, z: p0.z, heading: f.moor.heading, speed: 0 }, f, undefined, 1) as DockPlan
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
