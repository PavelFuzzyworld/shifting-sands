import { describe, expect, it } from 'vitest'
import { findClearView, sightFree, type ClearViewOpts } from '../src/sim/clearView.ts'
import { buildHash } from '../src/sim/collision.ts'

// A flat floor at 0 with a 20 m terrace (a cliff) for x < -10: the target stands 30 m back on the terrace at (-40, 23, 0).
const terrace = (x: number) => (x < -10 ? 20 : 0)
const ctx = { groundAt: (x: number) => terrace(x), canStand: (x: number) => x > -5 }
const opts: ClearViewOpts = { target: { x: -40, y: 23, z: 0 }, ranges: [34, 45, 60], pitches: [0.1, 0.3, 0.5, 0.8], distance: 34, pivotUp: 1, fovHalf: 30 * Math.PI / 180, stopShort: 4 }

describe('clear views past the ground and the rocks (Pavel 2026-11-30)', () => {
  it('a ray over flat ground is free; one that dips under a ridge stops at the ridge', () => {
    const flat = { groundAt: () => 0 }
    expect(sightFree(flat, { x: 0, y: 5, z: 0 }, { x: 100, y: 5, z: 0 })).toBe(1)
    const ridge = { groundAt: (x: number) => (x > 48 && x < 52 ? 10 : 0) }
    const f = sightFree(ridge, { x: 0, y: 5, z: 0 }, { x: 100, y: 5, z: 0 })
    expect(f).toBeGreaterThan(0.4)
    expect(f).toBeLessThan(0.5)
    expect(sightFree(ridge, { x: 0, y: 5, z: 0 }, { x: 100, y: 5, z: 0 }, { stopShort: 55 })).toBe(1) // the ridge lies in the untested last stretch
  })
  it('a big rock blocks a ray; one passed over does not', () => {
    const rock = buildHash([{ x: 50, z: 0, r: 8, kind: 'rock', top: 12 }])
    const c = { groundAt: () => 0, occluders: rock }
    expect(sightFree(c, { x: 0, y: 5, z: 0 }, { x: 100, y: 5, z: 0 })).toBeLessThan(0.5)
    expect(sightFree(c, { x: 0, y: 30, z: 0 }, { x: 100, y: 30, z: 0 })).toBe(1)
  })
  it("the target's own solids (no top: they block at any height) do not count", () => {
    const own = buildHash([{ x: 6, z: 0, r: 6, kind: 'tower', occludes: true }])
    const c = { groundAt: () => 0, occluders: own, canStand: () => true }
    const o = { ...opts, target: { x: 0, y: 8, z: 0 }, prefer: 0, ranges: [60], pitches: [0.2], stopShort: 4 }
    expect(findClearView(c, { ...o, ignoreNear: 0 })!.angle).not.toBe(0) // straight through the tower: refused
    expect(findClearView(c, { ...o, ignoreNear: 10 })!.angle).toBe(0)
  })
  it('below a cliff, the low camera is refused and a higher one is chosen; the ship stands where it can', () => {
    const v = findClearView(ctx, opts)!
    expect(v.clear).toBe(1)
    expect(v.seesShip).toBe(true)
    expect(v.x).toBeGreaterThan(-5)
    expect(v.pitch).toBeGreaterThan(0.1)
    expect(sightFree(ctx, v.eye, opts.target, { stopShort: 4 })).toBe(1)
    // the camera looks at the ship, or at the aim between: the ship and the target both lie within the frame (0.8 of 30 deg) of where it looks
    const look = v.aim ?? { x: v.x, y: 1, z: v.z }, off = (p: { x: number; y: number; z: number }) => {
      const a: [number, number, number] = [look.x - v.eye.x, look.y - v.eye.y, look.z - v.eye.z], b: [number, number, number] = [p.x - v.eye.x, p.y - v.eye.y, p.z - v.eye.z]
      return Math.acos((a[0] * b[0] + a[1] * b[1] + a[2] * b[2]) / (Math.hypot(...a) * Math.hypot(...b)))
    }
    expect(off(opts.target)).toBeLessThanOrEqual(0.8 * opts.fovHalf + 1e-9)
    expect(off({ x: v.x, y: 1, z: v.z })).toBeLessThanOrEqual(0.8 * opts.fovHalf + 1e-9)
  })
  it('the preferred side wins among clear views', () => {
    const open = { groundAt: () => 0, canStand: () => true }
    const o = { ...opts, target: { x: 0, y: 5, z: 0 } }
    for (const prefer of [0, Math.PI / 2, Math.PI]) {
      const v = findClearView(open, { ...o, prefer })!
      expect(Math.abs(Math.atan2(Math.sin(v.angle - prefer), Math.cos(v.angle - prefer)))).toBeLessThan(0.2)
      expect(v.pitch).toBe(0.1)
    }
  })
  it('a preferred pitch and a side turn shape the view', () => {
    const open = { groundAt: () => 0, canStand: () => true }
    const o = { ...opts, target: { x: 0, y: 5, z: 0 }, prefer: 0 }
    expect(findClearView(open, { ...o, pitchPrefer: 0.5 })!.pitch).toBe(0.5)
    const v = findClearView(open, { ...o, side: 0.3 })!
    expect(v.yaw).toBeCloseTo(Math.atan2(Math.cos(v.angle), Math.sin(v.angle)) + 0.3)
  })
  it('the camera stands beyond the ship, away from the target (the engine pole: pivot + d (sin yaw cos p, sin p, cos yaw cos p))', () => {
    const open = { groundAt: () => 0, canStand: () => true }
    for (const prefer of [0, 1, 2.5, 4]) {
      const v = findClearView(open, { ...opts, target: { x: 0, y: 5, z: 0 }, prefer })!
      expect(Math.hypot(v.eye.x, v.eye.z)).toBeCloseTo(Math.hypot(v.x, v.z) + 34 * Math.cos(v.pitch), 5)
      expect((v.eye.x - v.x) * v.x + (v.eye.z - v.z) * v.z).toBeGreaterThan(0)
    }
  })
  it('a high target over a low ship gets an aim between the two', () => {
    const open = { groundAt: () => 0, canStand: () => true }
    const v = findClearView(open, { ...opts, target: { x: 0, y: 40, z: 0 }, ranges: [34], pitches: [0.1], prefer: 0 })!
    expect(v.aim).toBeDefined()
    expect(v.clear).toBe(1)
  })
  it('a target that never fits the frame gives a last-resort view (clear 0), not nothing', () => {
    const open = { groundAt: () => 0, canStand: () => true }
    const v = findClearView(open, { ...opts, target: { x: 0, y: 400, z: 0 }, ranges: [34], pitches: [0.1] })!
    expect(v).toBeDefined()
    expect(v.clear).toBe(0)
  })
  it('with nothing clear it returns the best partial view; with nowhere to stand, nothing', () => {
    const walled = { groundAt: (x: number, z: number) => (Math.hypot(x + 20, z) > 15 && Math.hypot(x + 20, z) < 20 ? 500 : 0), canStand: () => true }
    const v = findClearView(walled, { ...opts, ranges: [34, 45], target: { x: -20, y: 5, z: 0 } })!
    expect(v.clear).toBeLessThan(1)
    expect(findClearView({ ...ctx, canStand: () => false }, opts)).toBeUndefined()
  })
})
