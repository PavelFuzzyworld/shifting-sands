// The runners' way HOME (Q316 review H1): measured before the fix, 15 home-timeout relocations in ~140 trips (seeds 1-5 x 900 s, no viewer; the home leg hit the 90 s cap on 13 of 27 runners),
// two wedges: a boat that overshot the lane entry and circled it for good (the lane was a strict 3 m strip and the entry a point it never "reached"), and a boat that finished a transfer
// inside a rock cluster where every arc said blocked. Now: a funnel-shaped lane, no flying past an aim on too wide a turning circle, a route that is not re-planned every tick, and an escape from
// a wedge. These tests run the whole thing: relocations stay at ~0, no home leg is long (also with the player parked at the home village, where relocation is impossible: it must still get home),
// and every village gets a trip.
import { afterEach, describe, expect, it } from 'vitest'
import { getWorld } from '../src/sim/world.ts'
import { makeTrainCtx } from '../src/sim/trainWorld.ts'
import { setPads } from '../src/sim/terrain.ts'
import { newTrains, runnerDock, stepTrains } from '../src/sim/trains.ts'
import { consumeRelocation } from '../src/sim/relocations.ts'
import { SOAK, tier, ciTime } from './soak.ts'

const FRAME = 1 / 60
interface Result { relocations: number; longest: number; trips: number[]; firstTrip: number[]; villages: number }
function run(seed: number, seconds: number, viewerAt?: number): Result {
  const w = getWorld(seed); setPads(w.pads)
  const ctx = makeTrainCtx(w), st = newTrains(ctx), n = st.runners.length
  if (viewerAt !== undefined) { const v = w.villages[viewerAt]!.village; ctx.viewer = { x: v.cx, z: v.cz } }
  const res: Result = { relocations: 0, longest: 0, trips: new Array(n).fill(0), firstTrip: new Array(n).fill(Infinity), villages: n }
  const home = new Array(n).fill(0), prev = st.runners.map((r) => r.ph)
  for (let i = 0; i < seconds / FRAME; i++) {
    stepTrains(st, ctx, FRAME)
    st.runners.forEach((r, k) => {
      if (consumeRelocation(r)) res.relocations++
      if (prev[k] !== 3 && r.ph === 3) { res.trips[k] = (res.trips[k] ?? 0) + 1; res.firstTrip[k] = Math.min(res.firstTrip[k] ?? Infinity, st.clock) }
      if (r.ph === 4) { home[k] += FRAME; res.longest = Math.max(res.longest, home[k]) } else home[k] = 0
      prev[k] = r.ph
    })
  }
  return res
}

describe('runners going home', () => {
  afterEach(() => setPads([]))
  // Quick tier: seed 1 for 135 s (a runner's first home leg starts at about 43 s and the home timeout is 90 s, so a relocation or a home leg over 70 s can first show at about 113-133 s: shorter runs could not fail; a village's first trip can take 550 s, so "every village gets a trip" is SOAK-only, quick asserts that some runner made one).
  it('no player, seeds 1-3 x 600 s (SOAK; else seed 1 x 135 s): at most one relocation per seed, no home leg over 70 s, every village gets a trip (quick: some runner made a trip)', () => {
    for (const seed of tier([1], [1, 2, 3])) {
      const r = run(seed, tier(135, 600))
      expect(r.relocations, `seed ${seed} relocations`).toBeLessThanOrEqual(1)
      expect(r.longest, `seed ${seed} longest home leg`).toBeLessThan(70)
      if (SOAK) r.firstTrip.forEach((t, vi) => expect(t, `seed ${seed} village ${vi} first trip`).toBeLessThan(600))
      else expect(Math.min(...r.firstTrip), `seed ${seed} first trip`).toBeLessThan(135)
    }
  }, ciTime(300000))
  it('player parked at the home village (it can never relocate), 600 s (SOAK; else 150 s): no runner stays heading home over 70 s', () => {
    const r = run(1, tier(150, 600), 4) // seed 1 village 4 was the one that circled its lane entry
    expect(r.relocations).toBe(0)
    expect(r.longest).toBeLessThan(70)
  }, ciTime(300000))
  it('the home-timeout relocation never happens while the runner OR its pier is in view', () => {
    const w = getWorld(1); setPads(w.pads)
    const mk = (viewer: { x: number; z: number }): { ph: number; moved: number } => {
      const ctx = makeTrainCtx(w), st = newTrains(ctx), r = st.runners[0]!, d = runnerDock(1, 0)
      r.ph = 4; r.t = 95; r.btr = -1; r.x = d.x + 900; r.z = d.z; r.v = 0; ctx.viewer = viewer
      stepTrains(st, ctx, FRAME)
      return { ph: r.ph, moved: consumeRelocation(r) ? 1 : 0 }
    }
    const d = runnerDock(1, 0)
    expect(mk({ x: d.x + 100, z: d.z })).toEqual({ ph: 4, moved: 0 }) // the player is at the pier (the runner is far away): no pop onto the pier
    expect(mk({ x: d.x + 900, z: d.z })).toEqual({ ph: 4, moved: 0 }) // the player watches the runner
    expect(mk({ x: d.x - 2000, z: d.z - 2000 })).toEqual({ ph: 5, moved: 1 }) // nobody sees either: a declared relocation
  })
})
