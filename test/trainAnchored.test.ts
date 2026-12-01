// Q316 #1 (Pavel 2026-11-30: "please fix #1"): a train steers round a liner lying at anchor (TrainCtx.anchored, filled by anchoredLiners from the traffic) like round a rock. The survey had trains pass
// through anchored liners for 24-57 s (up to 6 m deep) at Dry Gullet, Cascadia Landing and Ted's Folly.
import { describe, expect, it } from 'vitest'
import { getWorld } from '../src/sim/world.ts'
import { blockedAt, makeTrainCtx } from '../src/sim/trainWorld.ts'
import { carPoses, newTrains, placeTrain, stepTrains } from '../src/sim/trains.ts'
import { anchoredLiners, spawnTraffic } from '../src/sim/traffic.ts'
import { ciTime } from './soak.ts'

describe('trains steer round anchored liners (Q316 #1)', () => {
  it('a head aimed straight at the big liner lying at anchor passes it with every car clear of its hull; the same run without the liner in the ctx goes through it (so the test bites)', () => {
    const w = getWorld(1), tr = spawnTraffic(1, w.routes)
    const liners = anchoredLiners(tr, w.routes)
    expect(liners.length, 'the world has liners at anchor').toBeGreaterThan(0)
    const L = liners[0]!
    // a straight clear run toward the liner: from 120 m away, any of 16 bearings, with open water to either side (a plain blockedAt scan without the liner)
    const plain = makeTrainCtx(w)
    let spot: { x: number; z: number; h: number } | undefined
    for (let k = 0; k < 16 && !spot; k++) {
      const a = k * Math.PI / 8, sx = L.x + Math.cos(a) * 130, sz = L.z + Math.sin(a) * 130
      const hh = Math.atan2(-(L.x - sx), -(L.z - sz)) // heading toward the liner (forward = (-sin h, -cos h))
      let ok = true
      for (let d = -60; d <= 100 && ok; d += 8) if (blockedAt(plain, sx - Math.sin(hh) * d, sz - Math.cos(hh) * d, 14) && Math.hypot(sx - Math.sin(hh) * d - L.x, sz - Math.cos(hh) * d - L.z) > 40) ok = false
      if (ok) spot = { x: sx, z: sz, h: hh }
    }
    expect(spot, 'a clear approach to the liner exists').toBeDefined()
    const closest = (withLiner: boolean): number => {
      const ctx = makeTrainCtx(w); if (withLiner) ctx.anchored = liners
      const st = newTrains(ctx), t = st.trains[0]!
      placeTrain(ctx, t, spot!.x, spot!.z, spot!.h, 400)
      st.trains[1]!.x = 1e5; st.trains[1]!.z = 1e5
      ctx.viewer = { x: spot!.x, z: spot!.z }
      let worst = Infinity
      for (let i = 0; i < 60 * 20; i++) {
        stepTrains(st, ctx, 1 / 60)
        for (const c of carPoses(st, 1)) if (c.train === 0) for (const l of liners) worst = Math.min(worst, Math.hypot(c.x - l.x, c.z - l.z) - l.r)
      }
      return worst
    }
    const without = closest(false), withIt = closest(true)
    expect(without, 'without the liner in its world the train heads through it').toBeLessThan(0)
    expect(withIt, 'with it the train keeps its distance').toBeGreaterThan(2.4)
  }, ciTime(120000))
})
