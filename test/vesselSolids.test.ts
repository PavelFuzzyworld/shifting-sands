// The invariant of Q316: no NPC vessel's hull ever lies inside a solid thing (walls, towers, houses, piers and docks, rifts, rocks, palms, forests, a lighthouse's tower...). Counted per vessel class over a long
// run on several seeds as violating TICKS and EPISODES (a vessel that goes from clear to overlapping by more than 0.3 m), by kind. The runners must have none (phase 1 of Q316: src/sim/vesselSteer.ts);
// the traders, liners and skiffs must never touch a wall, tower, house or rift, and their remaining pier-end and rock grazes are capped at the baseline (they only go down; the traders' reached 0 with Q533).
// The ghost is exempt (supernatural). Fast tier always; the soak tier (SOAK=1: seeds 1-10 x 600 s) per docs/develop.md.
import { describe, expect, it } from 'vitest'
import { getWorld } from '../src/sim/world.ts'
import { makeTrainCtx, solidsNear } from '../src/sim/trainWorld.ts'
import { buried, chained } from '../src/sim/collision.ts'
import { heightAt, setPads } from '../src/sim/terrain.ts'
import { HULLS } from '../src/sim/hulls.ts'
import { newTrains, stepTrains } from '../src/sim/trains.ts'
import { hullColliders, spawnTraffic, stepTraffic } from '../src/sim/traffic.ts'
import { fillSkiffs, stepSkiffs, type BigShip } from '../src/sim/skiffs.ts'
import { tier, ciTime } from './soak.ts'

const TOL = 0.3
const FRAME = 1 / 60
interface Stats { ticks: number; episodes: number; kinds: Record<string, number> }
const blank = (): Stats => ({ ticks: 0, episodes: 0, kinds: {} })

/** Counts violations of circles (the hull's) against the solids near them. */
function makeChecker(seed: number, ctx: ReturnType<typeof makeTrainCtx>) {
  const g = (x: number, z: number): number => heightAt(seed, x, z)
  const inside = new Map<string, boolean>()
  return (stats: Stats, id: string, circles: readonly { x: number; z: number; r: number }[]): void => {
    let hit: string | undefined
    for (const h of circles) {
      for (const c of solidsNear(ctx, h.x, h.z, h.r + 1)) if (!buried(c as never, g, h.x, h.z) && Math.hypot(c.x - h.x, c.z - h.z) < c.r + h.r - TOL) { hit = (c as { kind?: string }).kind ?? 'solid'; break }
      if (hit) break
    }
    if (hit) { stats.ticks++; stats.kinds[hit] = (stats.kinds[hit] ?? 0) + 1; if (!inside.get(id)) stats.episodes++; inside.set(id, true) } else inside.set(id, false)
  }
}

const row = (name: string, seed: number, secs: number, s: Stats): string => `${name.padEnd(8)} seed ${String(seed).padStart(2)} ${String(secs).padStart(4)} s  violating ticks ${String(s.ticks).padStart(5)}  episodes ${String(s.episodes).padStart(3)}  ${JSON.stringify(s.kinds)}`

describe('vessels never lie in a solid (Q316)', () => {
  it('runners: no violating tick on any seed (seeds 1-10 x 600 s; SOAK; else seeds 1, 2 x 45 s) (the runner leaves its pier backwards, goes round the villages and is pushed out of anything it grazes)', () => {
    const seeds = tier([1, 2], [1, 2, 3, 4, 5, 6, 7, 8, 9, 10]), secs = tier(45, 600), table: string[] = []
    for (const seed of seeds) {
      const w = getWorld(seed)
      setPads(w.pads)
      try {
        const ctx = makeTrainCtx(w), st = newTrains(ctx), check = makeChecker(seed, ctx), stats = blank(), hull = HULLS.speed
        const start = st.runners.map((r) => [r.x, r.z]); let moved = 0 // (the runners wait 12-30 s at the pier first: the run must be long enough for one to leave and sail, or the test would pass vacuously)
        for (let i = 0; i < secs * 60; i++) {
          stepTrains(st, ctx, FRAME)
          st.runners.forEach((r, k) => { moved = Math.max(moved, Math.hypot(r.x - start[k]![0]!, r.z - start[k]![1]!)) })
          for (const r of st.runners) check(stats, `run${r.vi}`, hull.circles.map((c) => ({ x: r.x - Math.sin(r.heading) * c.off, z: r.z - Math.cos(r.heading) * c.off, r: c.r })))
        }
        table.push(row('runners', seed, secs, stats) + `  farthest move ${moved.toFixed(0)} m`)
        expect(moved, `runners seed ${seed}: some runner sailed away from its pier`).toBeGreaterThan(50)
        expect(stats.episodes, `runners seed ${seed}: ${JSON.stringify(stats.kinds)}`).toBe(0)
      } finally { setPads([]) }
    }
    console.log(table.join('\n'))
  }, ciTime(600000))

  // (History.) The baseline before phases 3 and 4 (episodes at slot berths and skiff moorings: all 'dock', the pier ends), measured at seeds 1-10 x 600 s. Re-measured 2026-11-18 (Q443) with the skiffs wired like
  // main.ts (they see the traders under way; the old wiring had walls and towers on seeds 1 and 8 by then): traders seed 2: 5, seed 5: 4, seed 6: 4; skiffs seed 1: 1, seed 2: 2, seed 6: 1. (First baseline, Q316: traders 2: 3, 4: 6; skiffs 1: 1.)
  // Q533 (2026-11-20): the traders' grazes were one bug: every trader sailed 16 degrees to starboard of its guide for good (the starboard bias, then the keep-your-side bonus) and ran 5 m off its line, along the quay. Fixed in
  // traffic.ts decide(): the traders now have NONE on seeds 1-10. The skiffs' single mooring grazes move from seed to seed with any change to the traders (seeds 3, 5, 6, 9 then, one each; a rock at 5): at most one a seed and four in all.
  // Q534 (2026-11-27): measured, every skiff graze was a skiff LYING somewhere bad (alongside a ship on its pier side, at an island shore point inside a rock), never one under way; with the clear-side mooring and the straight steering the skiffs have NONE on seeds 1-10 (macOS and Linux x64): caps 0, like the traders.
  const CAP: Record<string, Record<number, number>> = { traders: {}, skiffs: {} }, TOTAL: Record<string, number> = { traders: 0, skiffs: 0 }
  it('traders, liners and skiffs (seeds 1-10 x 600 s; SOAK; else seed 2 x 100 s): never a wall, tower, house or rift; no pier-end or rock grazes either (caps 0 since Q533 traders / Q534 skiffs)', () => {
    const seeds = tier([2], [1, 2, 3, 4, 5, 6, 7, 8, 9, 10]), secs = tier(100, 600), table: string[] = [], total: Record<string, number> = { traders: 0, skiffs: 0 }
    for (const seed of seeds) {
      const w = getWorld(seed)
      setPads(w.pads)
      try {
        const ctx = makeTrainCtx(w), hash = chained(w.hash, ctx.tileHash), tr = spawnTraffic(seed, w.routes), v0 = w.villages[0]!.village, check = makeChecker(seed, ctx)
        const player = { x: v0.berth.x + v0.harbor[0] * 60, z: v0.berth.z + v0.harbor[1] * 60, vx: 0, vz: 0 } // (parked 60 m off the home berth: the fleet is simulated at full rate around it)
        const bigShips = (): BigShip[] => tr.ships.map((t) => ({ id: t.id, hull: t.hull, x: t.x, z: t.z, heading: t.heading, vx: t.vx, vz: t.vz, moving: t.behaviour !== 'berthed' })) // (as main.ts skiffCtx: the traders under way too, Q368; Q443: without them a skiff mooring at seed 1's village 3 drove into a departing trader and shoved it into the wall)
        const sctx = (): Parameters<typeof stepSkiffs>[1] => ({ seed, villages: w.villages.map((v) => v.village), islands: w.islands, bigShips: bigShips(), player, hash, tick: tr.tick })
        const sk = fillSkiffs(seed, sctx()), traders = blank(), skiffs = blank()
        for (let i = 0; i < secs * 60; i++) {
          stepTraffic(tr, { seed, routes: w.routes, player, hash, skiffs: sk.skiffs }, FRAME)
          stepSkiffs(sk, sctx(), FRAME)
          for (const t of tr.ships) check(traders, `t${t.id}`, hullColliders(t, t.hull))
          for (const s of sk.skiffs) check(skiffs, `s${s.id}`, hullColliders(s, s.hull))
        }
        table.push(row('traders', seed, secs, traders), row('skiffs', seed, secs, skiffs))
        for (const [name, s] of [['traders', traders], ['skiffs', skiffs]] as const) {
          for (const k of ['wall', 'tower', 'house', 'rift']) expect(s.kinds[k] ?? 0, `${name} seed ${seed} ${k}`).toBe(0)
          expect(s.episodes, `${name} seed ${seed}: ${JSON.stringify(s.kinds)}`).toBeLessThanOrEqual(CAP[name]![seed] ?? 0)
          total[name] = (total[name] ?? 0) + s.episodes
        }
      } finally { setPads([]) }
    }
    console.log(table.join('\n'))
    for (const name of ['traders', 'skiffs']) expect(total[name], `${name}: episodes over all seeds`).toBeLessThanOrEqual(TOTAL[name]!)
  }, ciTime(600000))
})
