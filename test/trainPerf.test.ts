// A perf guard for the train steering (reviewer, 2026-11-15): stepping both trains with a viewer beside one must stay cheap, because plans are built in slices on the render thread
// (about 3-5 x slower on a phone). The bounds are GENEROUS (about 4 x what a quiet Mac measures: mean 0.5 ms, p99 7 ms) so a loaded CI machine does not flake; the tight numbers are in decisions.md.
import { describe, expect, it } from 'vitest'
import { getWorld } from '../src/sim/world.ts'
import { makeTrainCtx } from '../src/sim/trainWorld.ts'
import { newTrains, stepTrains } from '../src/sim/trains.ts'
import { CI_SLOW, SOAK, ciTime } from './soak.ts'

describe('trains: steering cost', () => {
  it('stepTrains averages well under 3 ms a tick over a 40 s run (SOAK: 120 s, 3 seeds) with the player watching', () => {
    const seeds = SOAK ? [1, 2, 3] : [1], secs = SOAK ? 120 : 40
    for (const seed of seeds) {
      const ctx = makeTrainCtx(getWorld(seed)), st = newTrains(ctx)
      for (let i = 0; i < 120; i++) stepTrains(st, ctx, 1 / 60) // warm-up: the tiles and JIT
      const times: number[] = []
      for (let i = 0; i < secs * 60; i++) {
        const t = st.trains[0]!; ctx.viewer = { x: t.x + 30, z: t.z }
        const a = performance.now(); stepTrains(st, ctx, 1 / 60); times.push(performance.now() - a)
      }
      const mean = times.reduce((a, b) => a + b, 0) / times.length
      expect(mean, `seed ${seed} mean ms per tick`).toBeLessThan(3 * Math.min(CI_SLOW, 2)) // (CI 2026-11-27: the 2011 TrueNAS box under the suite's own load measured 3.76 ms, the Mac 0.5: twice the bound there)
    }
  }, ciTime(120000))
})
