// The spyglass's camera flight (Pavel 2026-11-25): up to the masthead when the glass opens, back down when it closes.
import { describe, expect, it } from 'vitest'
import { blendPose, boatHidden, flyDone, flyDuration, flyK, flyLength, flyProgress, startFly, type CamPose, type GlassFly } from '../src/sim/glassFly.ts'
import { TUNING } from '../src/sim/tuning.ts'

const orbit: CamPose = { x: 0, y: 12, z: -26, ax: 0, ay: 2, az: 0, fov: 70 } // behind and above the boat, looking at it
const mast: CamPose = { x: 0, y: 9.3, z: 0.95, ax: 0, ay: 9.3, az: 200, fov: 20 } // the masthead, looking ahead through the glass
const fly = (dir: GlassFly['dir'], t: number): GlassFly => ({ dir, t, from: dir === 'in' ? orbit : mast, k0: 0 })
const dirOf = (p: CamPose): number[] => { const d = [p.ax - p.x, p.ay - p.y, p.az - p.z], l = Math.hypot(d[0]!, d[1]!, d[2]!); return d.map((v) => v / l) }

describe('the spyglass flight', () => {
  it('lasts flyIn up and flyOut down, eased (slow at both ends)', () => {
    expect(flyLength('in')).toBe(TUNING.spyglass.flyIn)
    expect(flyLength('out')).toBe(TUNING.spyglass.flyOut)
    expect(flyK(fly('in', 0))).toBe(0)
    expect(flyK(fly('in', TUNING.spyglass.flyIn / 2))).toBeCloseTo(0.5, 9)
    expect(flyK(fly('in', TUNING.spyglass.flyIn * 0.1))).toBeLessThan(0.1)
    expect(flyK(fly('in', TUNING.spyglass.flyIn * 5))).toBe(1)
    expect(flyDone(fly('out', TUNING.spyglass.flyOut - 0.01))).toBe(false)
    expect(flyDone(fly('out', TUNING.spyglass.flyOut))).toBe(true)
  })

  it('blends from one pose to the other: the ends are exact, the middle is between', () => {
    const a = blendPose(orbit, mast, 0), b = blendPose(orbit, mast, 1), m = blendPose(orbit, mast, 0.5)
    for (const [p, q] of [[a, orbit], [b, mast]] as const) {
      expect(p.x).toBeCloseTo(q.x, 9); expect(p.y).toBeCloseTo(q.y, 9); expect(p.z).toBeCloseTo(q.z, 9); expect(p.fov).toBeCloseTo(q.fov, 9)
      const dp = dirOf(p), dq = dirOf(q)
      for (let i = 0; i < 3; i++) expect(dp[i]!).toBeCloseTo(dq[i]!, 9)
    }
    expect(m.y).toBeCloseTo((orbit.y + mast.y) / 2, 9)
    expect(m.fov).toBeCloseTo(45, 9)
    // the view turns smoothly from looking down at the boat to looking ahead: the direction at the middle is a unit blend of the two
    const d0 = dirOf(orbit), d1 = dirOf(mast), dm = dirOf(m)
    const want = d0.map((v, i) => v + d1[i]!), l = Math.hypot(...want)
    for (let i = 0; i < 3; i++) expect(dm[i]!).toBeCloseTo(want[i]! / l, 9)
  })

  it('opposite directions do not collapse: it takes the target\'s', () => {
    const back: CamPose = { ...mast, az: -200 }
    const p = blendPose(mast, back, 0.5), d = dirOf(p)
    expect(Number.isFinite(d[2]!)).toBe(true)
  })

  it('the boat hides over the part of the flight nearest the masthead, both ways', () => {
    const H = TUNING.spyglass.flyHide
    expect(boatHidden(fly('in', 0))).toBe(false)
    expect(boatHidden(fly('in', TUNING.spyglass.flyIn))).toBe(true)
    expect(boatHidden(fly('out', 0))).toBe(true) // (at the masthead the camera is inside the mast and sail)
    expect(boatHidden(fly('out', TUNING.spyglass.flyOut))).toBe(false)
    expect(H).toBeGreaterThan(0.5)
    expect(H).toBeLessThan(1)
  })

  it('turning back mid-flight counts the way already flown: the hiding follows the camera, the time is the rest of the way', () => {
    // closed just after opening: the camera is near the orbit camera, the boat must stay shown
    const up = fly('in', TUNING.spyglass.flyIn * 0.15), back = startFly('out', orbit, up)
    expect(back.k0).toBeCloseTo(1 - flyProgress(up), 12)
    expect(boatHidden(back)).toBe(false)
    expect(flyDuration(back)).toBeCloseTo(TUNING.spyglass.flyOut * (1 - back.k0), 12)
    expect(flyDuration(back)).toBeLessThan(TUNING.spyglass.flyOut * 0.2) // (it had barely left)
    // reopened just after closing: the camera is near the masthead, the boat must stay hidden
    const down = fly('out', TUNING.spyglass.flyOut * 0.1), again = startFly('in', mast, down)
    expect(boatHidden(again)).toBe(true)
    expect(flyProgress(again)).toBeGreaterThan(0.9)
    // a fresh flight starts at the start
    expect(startFly('in', orbit).k0).toBe(0)
    expect(startFly('in', orbit, fly('in', 0.3)).k0).toBe(0) // (the same way: no turning back)
  })
})

