// Pavel 2026-11-15 (second report): "I was following a train and just as it was about to run into the IMPASSABLE FOREST, it STOPPED and DROPPED THROUGH THE GROUND."
// A train in view must see forests early (arcs clear for the whole look-ahead beat arcs that point at the whim but run out sooner), never stop, never sink.
import { describe, expect, it } from 'vitest'
import { getWorld } from '../src/sim/world.ts'
import { getForests, edgeRadius, forestDistance } from '../src/sim/forests.ts'
import { blockedAt, checkRadius, makeTrainCtx } from '../src/sim/trainWorld.ts'
import { lastResorts, newTrains, placeTrain, resetTrainCounters, sinks, squeezes, stepTrains, tailClear } from '../src/sim/trains.ts'
import { TUNING } from '../src/sim/tuning.ts'
import { SOAK, tier, ciTime } from './soak.ts'

describe('trains: forests (Pavel 2026-11-15, second report)', () => {
  it('a head aimed at a forest edge from 150 / 90 / 50 m (SOAK; else 50 m only, the closest, and 10 s a scene instead of 20) (outline distance) at several angles, the player beside it: it never stops (every step >= 0.99 x cruise x dt), never sinks, never enters the forest', () => {
    const K = TUNING.trains
    let scenes = 0, worst = Infinity, closest = Infinity
    resetTrainCounters()
    for (const seed of tier([1, 3, 4, 7], [1, 2, 3, 4, 6, 7, 8])) { // (SOAK: seven seeds; else the three where the forests bit, and seed 4: Q239's race courses stand on some of the starts, so the three alone ran only 3 scenes)
      const ctx = makeTrainCtx(getWorld(seed))
      for (const f of getForests(seed)) for (const D of tier([50], [150, 90, 50])) for (const k of [0, 3, 6]) {
        const a = k * Math.PI / 4 + D * 0.01, r = edgeRadius(f, a) + D
        const sx = f.x + Math.cos(a) * r, sz = f.z + Math.sin(a) * r, h = Math.atan2(Math.cos(a), Math.sin(a)) + (k % 3 - 1) * 0.5
        if (blockedAt(ctx, sx, sz, checkRadius()) || !tailClear(ctx, sx, sz, h)) continue
        const st = newTrains(ctx), t = st.trains[0]!
        placeTrain(ctx, t, sx, sz, h, 400)
        t.wx = f.x; t.wz = f.z // the whim is the forest's centre: the head is lured straight at it
        st.trains[1]!.x = 1e5; st.trains[1]!.z = 1e5
        ctx.viewer = { x: sx + 20, z: sz }
        scenes++
        for (let i = 0; i < 60 * tier(10, 20); i++) {
          const px = t.x, pz = t.z
          stepTrains(st, ctx, 1 / 60)
          expect(t.sink, `seed ${seed} forest ${f.index} D ${D} k ${k}`).toBe(0)
          worst = Math.min(worst, Math.hypot(t.x - px, t.z - pz))
          closest = Math.min(closest, forestDistance(f, t.x, t.z))
        }
      }
    }
    expect(scenes).toBeGreaterThan(tier(3, 30))
    expect(worst, 'it never stops: every step is cruise x dt').toBeGreaterThan(K.cruise / 60 * 0.99)
    expect(closest, 'it stays out of the forest').toBeGreaterThan(0)
    expect(sinks, 'the sink is never needed').toBe(0)
    expect(lastResorts, 'the thin-margin last resort is never needed').toBe(0)
  }, ciTime(600000))

  it('seeds 1-10 and 300 s each (SOAK; else seeds 1, 3, 4: 12 s each, and seed 1 watching train 0 for 215 s, a run that squeezes (first at 207 s; Q239 gates redesign, 2026-11-26: the race gate and buoy solid circles are gone, which moved the old squeeze of seed 3 at 84 s (a train squeezing between a course posts); Q443: the village whim change had moved the squeeze of seed 7 away)) with the player watching each train in turn: no train in view ever stops or sinks (counts printed: squeezes / last resorts / sinks)', () => {
    const K = TUNING.trains, dt = 1 / 30
    let squeezeTotal = 0, resortTotal = 0, sinkTotal = 0, worst = Infinity
    for (const seed of tier([1, 3, 4], [1, 2, 3, 4, 5, 6, 7, 8, 9, 10])) for (const watch of [0, 1]) {
      const secs = tier(seed === 1 && watch === 0 ? 215 : 12, 300) // (quick: seed 1 watching train 0 squeezes at 207 s (was seed 3 at 84 s before the race gates stopped being solid); the other runs are short)
      const ctx = makeTrainCtx(getWorld(seed)), st = newTrains(ctx), t = st.trains[watch]!
      resetTrainCounters()
      for (let i = 0; i < secs / dt; i++) {
        ctx.viewer = { x: t.x + 20, z: t.z }
        const px = t.x, pz = t.z, wasSinking = t.sinkDir !== 0
        stepTrains(st, ctx, dt)
        if (!wasSinking && t.sinkDir === 0) worst = Math.min(worst, Math.hypot(t.x - px, t.z - pz))
      }
      squeezeTotal += squeezes; resortTotal += lastResorts; sinkTotal += sinks
      console.log(`forest-run seed ${seed} watching ${watch}: squeezes ${squeezes}, last resorts ${lastResorts}, sinks ${sinks}`)
    }
    console.log(`forest-run TOTAL squeezes ${squeezeTotal}, last resorts ${resortTotal}, sinks ${sinkTotal}`)
    expect(worst, 'it never stops: every step is cruise x dt').toBeGreaterThan(K.cruise * dt * 0.99)
    expect(sinkTotal).toBe(0)
    if (!SOAK) expect(squeezeTotal, 'the quick run must reach the squeezes of seed 1, or it asserts nothing about them').toBeGreaterThan(0)
    expect(resortTotal, 'last resorts (decisions, 1 per 0.33 s here) are rare: 77 over 20 x 300 s was measured').toBeLessThanOrEqual(tier(75, 150))
  }, ciTime(600000))
})
