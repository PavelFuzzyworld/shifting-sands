import { describe, expect, it } from 'vitest'
import { BIOMES, biomeWeightsAt } from '../src/sim/biomes.ts'
import { getIslands, islandKeepOut, islandReach } from '../src/sim/islands.ts'
import { layoutTile } from '../src/sim/props.ts'
import { berthStarts, outcropDoors, directionAt, floodReach, FILL_CELL, outcropsReached, isOpen, getRoutes, inLane, rerollSeed, routeLinks, worldFits, worldSeedFor, laneSegments, largestTwo, legDashes, linerPairs, MAX_ROUTES, planLinerRoute, planRoutes, pointAt, resetRouteCache, sharpestTurn, villageSizes, type Route } from '../src/sim/routes.ts'
import { hullColliders } from '../src/sim/traffic.ts'
import { TUNING } from '../src/sim/tuning.ts'
import { anchorOf, berthOf, DOCK_SLOTS, layoutSeed, layoutVillage } from '../src/sim/village.ts'
import { placeVillages } from '../src/sim/villagePlacement.ts'
import { inCutOff } from '../src/sim/pirateLine.ts'
import { getOutcrops } from '../src/sim/outcrops.ts'
import { getWorld, resetWorldCache } from '../src/sim/world.ts'
import { SOAK, tier, ciTime, CI_PERF } from './soak.ts'

const T = TUNING.traffic, W = TUNING.world, V = TUNING.village
const BAD = BIOMES.indexOf('badlands')
const ALL = Array.from({ length: 60 }, (_, i) => i + 1)
/** Seed 29 has no route: the home berth's lead-in is boxed in between the rock island's keep-out and the green island, so no clear lane exists (the world just has no traffic). Every other seed of 1-60 has one. */
const NO_ROUTE = [27] // (seed 27 joined 29 in Q300: the bigger villages' wider own areas box its home in. Q821: the home village is a medium now, its berth and pad moved, and seeds 29 and 43 are no longer boxed in)
const SEEDS = ALL.filter((s) => !NO_ROUTE.includes(s))
/** The quick tier's seeds for the loops over seeds 1-60: the first eight plus the seeds (27, 29, 43) where the planner's corner cases were found (27 is still boxed in; Q821 freed 29 and 43). SOAK: all of 1-60. */
const QUICK = [1, 2, 3, 4, 5, 6, 7, 8, 27, 29, 43] // (the same corner-case seeds as before: only 27 is still boxed in (NO_ROUTE), but 29 and 43 stay in the quick tier)
const SOME = tier(QUICK, ALL)
/** planRoutes is pure but dear (a world's worth of lane planning): the tests of the QUICK tier share one plan per seed (SOAK plans fresh each time; the determinism and timing tests call planRoutes themselves). */
const planCache = new Map<number, Route[]>()
const cachedPlan = (seed: number): Route[] => { let r = planCache.get(seed); if (!r) planCache.set(seed, r = planRoutes(seed)); return r }
const plan = (seed: number): Route[] => (SOAK ? planRoutes(seed) : cachedPlan(seed)) // (SOAK plans afresh in every test, as it always did, also after resetWorldCache)

/** The route's own two villages and the points of a leg within this many metres of one are the berth stretch (checked against the village colliders instead). */
const NEAR_OWN = 74 // (the planner's own-area radius: OWN_RADIUS 44 + 30, plus the village's `front - 14` and padExtra: Q300)

describe('routes (Q213 stage 1)', () => {
  it('every seed 1-60 (SOAK; else 1-8 and 27, 29, 43) has routes: route 0 starts at the home village (except the boxed-in seed 27, whose home has none), at most MAX_ROUTES, no pair twice', () => {
    for (const seed of SOME) {
      const all = plan(seed), r = all.filter((x) => x.kind === 'trade')
      expect(r.length, `seed ${seed}`).toBeGreaterThanOrEqual(1)
      expect(r.length, `seed ${seed}`).toBeLessThanOrEqual(MAX_ROUTES) // (the cap is for trade routes: the liner is extra)
      all.forEach((x, i) => { expect(x.index).toBe(i); expect(x.from).toBeLessThan(x.to) })
      expect(all.filter((x) => x.kind === 'liner').length, `seed ${seed}`).toBeLessThanOrEqual(1)
      expect(all.slice(r.length).every((x) => x.kind === 'liner'), `seed ${seed}: liners come last`).toBe(true)
      expect(new Set(r.map((x) => `${x.from}-${x.to}`)).size, `seed ${seed}`).toBe(r.length)
      if (NO_ROUTE.includes(seed)) expect(r.some((x) => x.kind === 'trade' && x.from === 0), `seed ${seed}`).toBe(false)
      else expect(r[0]!.from, `seed ${seed}`).toBe(0)
    }
  })
  // (a statistic over the whole range: the 10% bound needs all 60 seeds, so it is SOAK-only; the per-seed invariants of the same planner are in the tests above and below)
  it.runIf(SOAK)('almost every village has a route: a village without one (its lead-in boxed in) is uncommon (about 7% of villages over seeds 1-60; SOAK only)', () => {
    let total = 0, without = 0
    for (const seed of ALL) {
      const linked = new Set(plan(seed).filter((x) => x.kind === 'trade').flatMap((x) => [x.from, x.to])), n = placeVillages(seed).length
      total += n; without += n - linked.size
    }
    expect(without / total).toBeLessThan(0.1)
  })
  it('is deterministic, also after the caches are reset (seeds 1-60; SOAK; else seeds 1, 2, 29)', () => {
    for (const seed of tier([1, 2, 29], ALL)) {
      const a = planRoutes(seed)
      resetWorldCache()
      const b = [...getRoutes(seed)]
      expect(b, `seed ${seed}`).toEqual(a)
    }
  }, ciTime(90000)) // (18 s alone; 31 s under the full suite's load, past the 30 s default: 2026-11-15)
  it('the legs run berth to berth: out ends at the far berth, back returns to the home berth, and the ship lies along the berth line at each end', () => {
    for (const seed of SEEDS.slice(0, 20)) {
      const r = plan(seed)[0]!
      const places = placeVillages(seed)
      const bf = berthOf(places[r.from]!.cx, places[r.from]!.cz, places[r.from]!.harbor, places[r.from]!.spec.front), bt = berthOf(places[r.to]!.cx, places[r.to]!.cz, places[r.to]!.harbor, places[r.to]!.spec.front)
      expect([r.out.x[0], r.out.z[0]]).toEqual([bf.x, bf.z])
      expect([r.back.x.at(-1), r.back.z.at(-1)]).toEqual([bf.x, bf.z])
      expect([r.out.x.at(-1), r.out.z.at(-1)]).toEqual([bt.x, bt.z])
      expect([r.back.x[0], r.back.z[0]]).toEqual([bt.x, bt.z])
      // it comes into a berth along the berth line: 20 m before it, the point is on the line through the berth (within a metre), on the entry side
      for (const [leg, b] of [[r.out, bt], [r.back, bf]] as const) {
        const [px, pz] = pointAt(leg, leg.length - 20), ax = b.exit.x - b.entry.x, az = b.exit.z - b.entry.z, l = Math.hypot(ax, az)
        expect(Math.abs((px - b.x) * az / l - (pz - b.z) * ax / l)).toBeLessThan(1)
        expect((px - b.x) * ax + (pz - b.z) * az).toBeLessThan(0)
      }
    }
  })
  it('Q714: no trade leg takes a long way round when a short, clear one bends at most 0.3 rad/m (world 1, route 3 back was 1,686 m for berths 434 m apart); every trade leg bends at most 0.3 rad/m and lies on the berth line for the last 31 m (the dock slots), quick seeds', () => {
    const r3 = plan(1).find((r) => r.kind === 'trade' && r.from === 0 && r.to === 3)!
    expect(r3.back.length).toBeLessThan(800) // (Q821: the home village is a medium and its berth moved: this leg is 748 m for berths 436 m apart now. Checked: the straight line between the two berths is blocked at 41 of its 93 samples (islands and rocks), so the detour is real, not the Q714 'long way round when a short clear one exists'; the bound stays well under the 1,686 m bug)
    expect(worldSeedFor(7)).toBe(4000019) // (the sharp leg never stands in for a missing one: an earlier version let more seeds fit and ?seed=7 rerolled to another world)
    for (const seed of QUICK.filter((q) => !NO_ROUTE.includes(q))) for (const r of plan(seed)) if (r.kind === 'trade') for (const [leg, b] of [[r.out, r.berthTo], [r.back, r.berthFrom]] as const) {
      expect(sharpestTurn(leg), `seed ${seed} route ${r.index}`).toBeLessThanOrEqual(0.3)
      const ux = b.x - b.entry.x, uz = b.z - b.entry.z, ul = Math.hypot(ux, uz)
      for (const d of [5, 15.5, 25, 31]) { const [x, z] = pointAt(leg, leg.length - d); expect(Math.abs(((x - b.x) * uz - (z - b.z) * ux) / ul), `seed ${seed} route ${r.index} ${d} m out`).toBeLessThan(0.5) }
    }
  })
  it('the route stays clear: sampled every 4 m, no point is within margin of an island, past the rim limit, in another village\'s flat pad and blend (plus margin), or in the badlands (seeds 1-60; SOAK; else the quick seeds)', () => {
    for (const seed of SOME) for (const r of plan(seed)) {
      const places = placeVillages(seed), islands = getIslands(seed), w = [0, 0, 0, 0]
      const own = [places[r.from]!, places[r.to]!]
      for (const leg of [r.out, r.back])
        for (let s = 0; s <= leg.length; s += 4) {
          const [x, z] = pointAt(leg, s)
          const tag = `seed ${seed} route ${r.index} s ${s.toFixed(0)}`
          expect(Math.max(Math.abs(x), Math.abs(z)), tag).toBeLessThanOrEqual(W.size / 2 - W.rimWidth - 2 * T.islandMargin + 1e-6)
          if (own.some((p) => Math.hypot(p.cx - x, p.cz - z) < NEAR_OWN + p.spec.padExtra + p.spec.front - 14)) { // the berth stretch: the planner relaxes the margin there (an island may lie near a village), but never lets the lane touch the island
            for (const i of islands) expect(Math.hypot(i.x - x, i.z - z), `${tag} island ${i.index}`).toBeGreaterThanOrEqual(Math.max(islandReach(i), islandKeepOut(i)) + 4)
            continue
          }
          for (const i of islands) expect(Math.hypot(i.x - x, i.z - z), `${tag} island ${i.index}`).toBeGreaterThanOrEqual(Math.max(islandReach(i), islandKeepOut(i)) + T.islandMargin - 1e-6)
          for (const p of places) if (!own.includes(p)) expect(Math.hypot(p.cx - x, p.cz - z), `${tag} village`).toBeGreaterThanOrEqual(V.padRadius + p.spec.padExtra + V.padBlend + T.islandMargin - 1e-6)
          expect(biomeWeightsAt(seed, x, z, w)[BAD]!, `${tag} badlands`).toBeLessThanOrEqual(0.5)
        }
    }
  })
  it('a ship on the route keeps its hull circles 0.5 m or more off every village collider, at the berths and along the way (seeds 1-60; SOAK; else the quick seeds)', () => {
    for (const seed of SOME) for (const r of getWorld(seed).routes) {
      const world = getWorld(seed)
      const colliders = world.villages.flatMap((v) => v.village.colliders)
      let gap = Infinity
      for (const leg of [r.out, r.back])
        for (let s = 0; s <= leg.length; s += 2) {
          const [x, z] = pointAt(leg, s), [x2, z2] = pointAt(leg, Math.min(leg.length, s + 1))
          const heading = Math.atan2(-(x2 - x), -(z2 - z)) // (the end of a leg is a straight run along the berth line)
          const pose = { x, z, heading: s >= leg.length - 1e-9 ? Math.atan2(-(x - pointAt(leg, s - 1)[0]), -(z - pointAt(leg, s - 1)[1])) : heading, vx: 0, vz: 0 }
          for (const c of hullColliders(pose, 'cargoA')) for (const o of colliders) gap = Math.min(gap, Math.hypot(c.x - o.x, c.z - o.z) - c.r - o.r)
        }
      expect(gap, `seed ${seed} route ${r.index}`).toBeGreaterThanOrEqual(0.5)
    }
  }, ciTime(180_000)) // brute force over every seed's routes: ~30 s alone, over the default 30 s timeout when the machine is busy
  // CI runs on slow boxes (TrueNAS's 2011 i7-2700K; since 2026-11-29 also pavel-lubuntu), several times slower per core than the Mac this bound was set on (Q336): there it only catches gross regressions; the local run is the real guard.
  const ROUTE_MS = 600 * CI_PERF // (CI: 8x, only gross regressions; see soak.ts CI_PERF)
  it('builds routes (with the liner) in under 600 ms per seed (8x that in CI; a cold world, after one warm-up; 350 before Q300: the bigger own areas make seed 2 take about 460 ms)', () => {
    planRoutes(1)
    for (const seed of [1, 2, 3, 4, 5]) {
      resetWorldCache()
      const t0 = performance.now()
      getRoutes(seed)
      expect(performance.now() - t0, `seed ${seed}`).toBeLessThan(ROUTE_MS)
    }
  })
  it('the world exposes its routes and the cache clears', () => {
    expect(getWorld(1).routes.length).toBeGreaterThan(1)
    resetRouteCache()
    expect(getWorld(1).routes[0]).toEqual(planRoutes(1)[0])
  })
})

describe('lanes', () => {
  /** Tiles a route crosses (and their neighbours), by sampling every 20 m. */
  const tilesOf = (r: Route): Set<string> => {
    const t = TUNING.props.tile, out = new Set<string>()
    for (const leg of [r.out, r.back])
      for (let s = 0; s <= leg.length; s += 20) {
        const [x, z] = pointAt(leg, s)
        for (let dx = -1; dx <= 1; dx++) for (let dz = -1; dz <= 1; dz++) out.add(`${Math.floor(x / t) + dx},${Math.floor(z / t) + dz}`)
      }
    return out
  }
  const distToRoute = (r: Route, x: number, z: number): number => {
    let best = Infinity
    for (const leg of [r.out, r.back])
      for (let i = 0; i + 1 < leg.x.length; i++) {
        const ax = leg.x[i]!, az = leg.z[i]!, dx = leg.x[i + 1]! - ax, dz = leg.z[i + 1]! - az, l2 = dx * dx + dz * dz
        const t = l2 > 1e-9 ? Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / l2)) : 0
        best = Math.min(best, Math.hypot(ax + dx * t - x, az + dz * t - z))
      }
    return best
  }
  it('no solid prop (rock circle, palm trunk) stands in a lane on the tiles a route crosses (seeds 1-12; SOAK; else 1-5)', () => {
    for (const seed of SEEDS.slice(0, tier(5, 12))) for (const r of getWorld(seed).routes) {
      const world = getWorld(seed), centres = world.villages.map((v) => v.village)
      for (const key of tilesOf(r)) {
        const [tx, tz] = key.split(',').map(Number) as [number, number]
        for (const c of layoutTile(seed, tx, tz, centres).colliders)
          expect(distToRoute(r, c.x, c.z) - c.r, `seed ${seed} tile ${key} ${c.kind} at ${c.x.toFixed(0)},${c.z.toFixed(0)}`).toBeGreaterThanOrEqual(T.laneHalf - 1e-6)
      }
    }
  })
  it('laneSegments finds the segments of a tile and inLane measures the distance (laneHalf + the prop radius)', () => {
    const r = getRoutes(1)[0]!, [x, z] = pointAt(r.out, r.out.length / 2)
    const segs = laneSegments([r], x - 10, z - 10, x + 10, z + 10, 0)
    expect(segs.length).toBeGreaterThan(0)
    expect(inLane(segs, x, z, 0)).toBe(true)
    expect(inLane(segs, x + 1000, z, 5)).toBe(false)
    expect(laneSegments([r], 5000, 5000, 5010, 5010, 100)).toHaveLength(0)
  })
  it('dashes (for the map) alternate along the leg, 12 m on and 12 m off', () => {
    const r = getRoutes(1)[0]!, d = legDashes(r.out)
    expect(d.length).toBe(Math.ceil(r.out.length / 24))
    for (const [ax, az, bx, bz] of d.slice(0, -1)) { expect(Math.hypot(bx - ax, bz - az)).toBeGreaterThan(6); expect(Math.hypot(bx - ax, bz - az)).toBeLessThanOrEqual(12 + 1e-9) } // a chord of 12 m of path: shorter round a bend
  })
})


describe('village size and liners (Q240)', () => {
  it('Village.houses is its spec\'s count (Q300: 4-6 at home, 4-12 by class), the home village\'s replayed by houseCount without building it; the layout seed matches the world\'s', () => {
    for (let seed = 1; seed <= 60; seed++) {
      const w = getWorld(seed), places = placeVillages(seed)
      w.villages.forEach((v, i) => {
        expect(v.village.houses, `seed ${seed} village ${i}`).toBe(places[i]!.spec.houses)
        if (i === 0) { expect(places[0]!.spec.size).toBe('M'); expect(v.village.houses).toBeLessThanOrEqual(8) } // (Q821: the home village is a medium: its count comes from its spec like the others')
        expect(v.village.houses).toBeGreaterThanOrEqual(i === 0 ? 4 : 2) // (Q303: an XS outpost has 2-3)
        expect(v.village.houses).toBeLessThanOrEqual(12)
        expect(v.village.houses).toBe(layoutVillage(layoutSeed(seed, i), v.village.cx, v.village.cz, v.village.harbor, DOCK_SLOTS, places[i]!.spec).placements.filter((p) => p.model === 'structure').length)
      })
    }
  })
  it('villageSize = houses + trade routes touching the village (liners do not count); largestTwo breaks ties toward the lower index', () => {
    for (const seed of [1, 2, 3, 7, 12]) {
      const routes = plan(seed), n = placeVillages(seed).length, sizes = villageSizes(seed, routes, n)
      sizes.forEach((sz, i) => expect(sz, `seed ${seed} village ${i}`).toBe(placeVillages(seed)[i]!.spec.houses + routes.filter((r) => r.kind === 'trade' && (r.from === i || r.to === i)).length))
    }
    expect(largestTwo([5, 7, 7, 6])).toEqual([1, 2])
    expect(largestTwo([6, 6, 6])).toEqual([0, 1])
    expect(largestTwo([9, 4, 9, 9])).toEqual([0, 2])
    expect(largestTwo([5])).toEqual([0]) // (fewer than two: the one there is)
  })
  it('linerPairs starts with the two largest villages, then the next pairs by combined size, each pair once', () => {
    expect(linerPairs([5, 7, 7, 6])[0]).toEqual([1, 2])
    expect(linerPairs([5, 7, 7, 6]).slice(0, 3)).toEqual([[1, 2], [1, 3], [2, 3]])
    expect(new Set(linerPairs([5, 5, 5, 5, 5]).map((p) => p.join())).size).toBe(linerPairs([5, 5, 5, 5, 5]).length)
    expect(linerPairs([5])).toEqual([])
  })
  it('anchorOf is the berth pushed anchorOut metres out along the harbor direction, same heading and lead', () => {
    for (const p of placeVillages(3)) {
      const b = berthOf(p.cx, p.cz, p.harbor, p.spec.front), a = anchorOf(p.cx, p.cz, p.harbor, undefined, p.spec.front)
      expect((a.x - b.x) * p.harbor[0] + (a.z - b.z) * p.harbor[1]).toBeCloseTo(TUNING.liners.anchorOut, 6)
      expect(Math.hypot(a.x - b.x, a.z - b.z)).toBeCloseTo(TUNING.liners.anchorOut, 6)
      expect(a.heading).toBe(b.heading)
      expect(Math.hypot(a.entry.x - a.x, a.entry.z - a.z)).toBeCloseTo(Math.hypot(b.entry.x - b.x, b.entry.z - b.z), 6)
      expect(a.exit.x - a.x).toBeCloseTo(b.exit.x - b.x, 6)
    }
  })
  const linerOf = (seed: number): Route | undefined => plan(seed).find((r) => r.kind === 'liner')
  const SEEDS100 = Array.from({ length: 100 }, (_, i) => i + 1)
  it('a liner route plans for at least 85% of seeds 1-100 (the share is SOAK-only; else seeds 1-12 each check the invariants of the routes that plan), between the two largest villages, anchorage to anchorage', () => {
    let planned = 0
    for (const seed of tier(SEEDS100.slice(0, 12), SEEDS100)) {
      const r = linerOf(seed)
      if (!r) continue
      planned++
      const all = plan(seed), trade = all.filter((x) => x.kind === 'trade')
      expect(r.index, `seed ${seed}`).toBe(trade.length)
      expect(linerPairs(villageSizes(seed, trade)).some(([a, b]) => a === r.from && b === r.to), `seed ${seed}`).toBe(true) // (the two largest if their anchorages and path are clear, else the next pair)
      const places = placeVillages(seed), a = r.berthFrom, b = r.berthTo
      // each anchorage is the berth pushed out along the harbor direction by anchorOut, or by a shorter distance where an island blocks it
      for (const [p, k] of [[a, r.from], [b, r.to]] as const) {
        const pl = places[k]!, bt = berthOf(pl.cx, pl.cz, pl.harbor, pl.spec.front), out = (p.x - bt.x) * pl.harbor[0] + (p.z - bt.z) * pl.harbor[1]
        expect([TUNING.liners.anchorOut, TUNING.liners.anchorOut * 0.7, TUNING.liners.anchorOut * 0.4].some((d) => Math.abs(out - d) < 1e-6), `seed ${seed} out ${out}`).toBe(true)
        const want = anchorOf(pl.cx, pl.cz, pl.harbor, Math.round(out), pl.spec.front) // (out is recovered from the position: equal to a few ulps)
        expect(Math.hypot(p.x - want.x, p.z - want.z)).toBeLessThan(0.51) // (the shorter distances 49 and 28 are whole metres)
        expect(p.heading).toBe(want.heading)
      }
      expect([r.out.x[0], r.out.z[0]]).toEqual([a.x, a.z])
      expect([r.out.x.at(-1), r.out.z.at(-1)]).toEqual([b.x, b.z])
      expect([r.back.x[0], r.back.z[0]]).toEqual([b.x, b.z])
      expect(r.wait[0]).toBeGreaterThanOrEqual(0); expect(r.wait[1]).toBeLessThan(1)
      expect(planLinerRoute(seed, r.from, r.to, r.index), `seed ${seed}`).toEqual(r)
    }
    expect(planned, 'some of the checked seeds plan a liner, or the loop asserts nothing').toBeGreaterThan(0)
    if (SOAK) expect(planned / SEEDS100.length).toBeGreaterThanOrEqual(0.85) // (Q303: 0.9 before; with the classes shuffled the two largest are no longer the two farthest out, and 89 of 100 plan)
  }, ciTime(180_000)) // (100 seeds of route planning: village sizes made each plan dearer; it timed out at 30 s under load)
  it('every leg of every route incl. liners keeps clear of islands (with margin) and other villages\' pads, and anchorages are clear of both (seeds 1-60; SOAK; else the quick seeds)', () => {
    for (const seed of SOME) {
      const places = placeVillages(seed), islands = getIslands(seed)
      for (const r of plan(seed).filter((x) => x.kind === 'liner')) {
        for (const p of [r.berthFrom, r.berthTo]) {
          for (const i of islands) expect(Math.hypot(i.x - p.x, i.z - p.z), `seed ${seed} anchorage vs island ${i.index}`).toBeGreaterThanOrEqual(Math.max(islandReach(i), islandKeepOut(i)) + T.islandMargin + 2 - 1e-6)
          places.forEach((pl, k) => { if (k !== r.from && k !== r.to) expect(Math.hypot(pl.cx - p.x, pl.cz - p.z)).toBeGreaterThanOrEqual(V.padRadius + pl.spec.padExtra + V.padBlend + T.islandMargin) })
        }
        for (const leg of [r.out, r.back]) {
          expect(sharpestTurn(leg), `seed ${seed} liner turn`).toBeLessThanOrEqual(0.15)
          for (let s = 0; s <= leg.length; s += 4) {
            const [x, z] = pointAt(leg, s)
            for (const i of islands) expect(Math.hypot(i.x - x, i.z - z), `seed ${seed} liner s ${s} island ${i.index}`).toBeGreaterThanOrEqual(Math.max(islandReach(i), islandKeepOut(i)) + T.islandMargin + 2 - 1e-6)
            places.forEach((pl, k) => { if (k !== r.from && k !== r.to) expect(Math.hypot(pl.cx - x, pl.cz - z), `seed ${seed} liner village`).toBeGreaterThanOrEqual(V.padRadius + pl.spec.padExtra + V.padBlend + T.islandMargin - 1e-6) })
          }
        }
      }
    }
  })
  it('laneSegments includes the liner legs, and the liner (hull about 3.8 m half width) fits the lane (laneHalf 12)', () => {
    let checked = 0
    for (const seed of [1, 2, 3, 4, 5, 6]) {
      const r = linerOf(seed)
      if (!r) continue
      const [x, z] = pointAt(r.out, r.out.length / 2)
      expect(laneSegments(getRoutes(seed), x - 10, z - 10, x + 10, z + 10, 0).length, `seed ${seed}`).toBeGreaterThan(0)
      checked++
    }
    expect(checked).toBeGreaterThan(0)
    expect(T.laneHalf).toBeGreaterThanOrEqual(2.4 * 1.6 * 2)
  })
  it('liner planning is deterministic after cache resets', () => {
    for (const seed of [1, 2, 3, 4, 5]) {
      const a = linerOf(seed)
      resetWorldCache()
      expect(getRoutes(seed).find((r) => r.kind === 'liner')).toEqual(a)
    }
  })
  it('no liner when the world has fewer than two villages (the home-only world has no routes)', () => {
    expect(planLinerRoute(1, 0, 0)).toBeUndefined()
    expect(planLinerRoute(1, 0, 999)).toBeUndefined()
  })
})

describe('dock berths on the route legs (Q338: one lane per dock; the routes end at the gate dock)', () => {
  it('every trade leg ends within 5 cm of the village\'s slot-0 berth (the gate dock\'s lane, front + 22 m out: exactly the old trade berth), heading along that lane (seeds 1-60; SOAK; else the quick seeds without the boxed-in ones)', () => {
    for (const seed of tier(QUICK.filter((q) => !NO_ROUTE.includes(q)), SEEDS)) {
      const places = placeVillages(seed)
      for (const r of getRoutes(seed).filter((x) => x.kind === 'trade'))
        for (const [leg, v] of [[r.out, r.to], [r.back, r.from]] as const) {
          const b = berthOf(places[v]!.cx, places[v]!.cz, places[v]!.harbor, places[v]!.spec.front), [x, z] = pointAt(leg, leg.length)
          expect(Math.hypot(x - b.x, z - b.z), `seed ${seed} route ${r.index} to village ${v}`).toBeLessThan(0.05)
          const [dx, dz] = directionAt(leg, leg.length), [fx, fz] = [-Math.sin(b.heading), -Math.cos(b.heading)]
          expect(dx * fx + dz * fz, `seed ${seed} route ${r.index} to village ${v}: the last metres run along the lane`).toBeGreaterThan(0.99)
        }
    }
  })
})

describe('worlds that fail the checks are rerolled (Q623)', () => {
  it('routeLinks counts villages without a trade route and the groups the routes make; liners do not count', () => {
    const r = (from: number, to: number, kind: Route['kind'] = 'trade'): Route => ({ index: 0, kind, from, to } as Route)
    expect(routeLinks(4, [r(0, 1), r(1, 2), r(2, 3)])).toEqual({ unrouted: 0, groups: 1 })
    expect(routeLinks(4, [r(0, 1), r(2, 3)])).toEqual({ unrouted: 0, groups: 2 })
    expect(routeLinks(4, [r(0, 1), r(1, 2), r(2, 3, 'liner')])).toEqual({ unrouted: 1, groups: 2 })
  })
  it('a fitting world is kept (seed 1, the default world, is unchanged); a failing one becomes a fitting reroll; the mapping is stable and a reroll maps to itself', () => {
    expect(worldSeedFor(1)).toBe(1)
    expect(worldFits(2)).toBe(false) // (seed 2: one village boxed in)
    const s = worldSeedFor(2)
    expect(s).toBe(rerollSeed(2, 1))
    expect(worldFits(s)).toBe(true)
    expect(worldSeedFor(s)).toBe(s)
  }, ciTime(30000))
  it(`every world played fits: each village has a trade route and all are joined (seeds ${SOAK ? '1-100' : '1-8 and 27, 29, 43'})`, () => {
    for (const b of SOAK ? Array.from({ length: 100 }, (_, i) => i + 1) : [1, 2, 3, 4, 5, 6, 7, 8, 27, 29, 43]) {
      const s = worldSeedFor(b)
      expect(routeLinks(placeVillages(s).length, getRoutes(s)), `world ${b} (built from seed ${s})`).toEqual({ unrouted: 0, groups: 1 })
    }
  }, ciTime(SOAK ? 600000 : 60000))
})

describe('rock villages must be reachable by sailing (Q625)', () => {
  // a 20 x 20 grid of 10 m cells, x and z from -100 to 100
  it('floodReach: an open target is reached, one walled off by a ring is not, and a gap in the ring lets it through', () => {
    const wall = (gap: boolean) => (x: number, z: number): boolean => { const d = Math.max(Math.abs(x - 50), Math.abs(z - 50)); return !(d > 15 && d < 35 && !(gap && x < 50 && Math.abs(z - 50) < 6)) }
    const starts = [[-85, -85]] as const, targets = [[50, 50], [-50, 50]] as const
    expect(floodReach(wall(false), 20, 10, starts, targets, 10)).toEqual([false, true])
    expect(floodReach(wall(true), 20, 10, starts, targets, 10)).toEqual([true, true])
  })
  it('the pirate line is no wall: seed 1 reaches its south-west rock village over the line, and with the line as a wall (the NPC boats open water) it cannot', () => {
    const sw = getOutcrops(1).findIndex((o) => o.x < -400 && o.z > 400)
    expect(sw).toBeGreaterThanOrEqual(0)
    expect(outcropsReached(1)).toBe(true)
    const wallOpen = (x: number, z: number): boolean => isOpen(1, x, z, -1, -1, 0, true) && !inCutOff(1, x, z)
    expect(outcropsReached(1, wallOpen)).toBe(false) // (the same open water, with the line's cut-off region as a wall)
    const per = floodReach(wallOpen, Math.ceil(TUNING.world.size / FILL_CELL), FILL_CELL, berthStarts(1), outcropDoors(1), TUNING.traffic.islandMargin + 1.5 * FILL_CELL)
    expect(per[sw], 'the south-west rock village is the one cut off').toBe(false)
  })
  it('worldFits needs the rock villages reached (review: no seed of 1-100 fails it, so the wiring is pinned with a failing check)', () => {
    expect(worldFits(1)).toBe(true)
    expect(worldFits(1, () => false)).toBe(false)
    expect(worldFits(1, (s) => outcropsReached(s, (x, z) => isOpen(s, x, z, -1, -1, 0, true) && !inCutOff(s, x, z)))).toBe(false)
  })
  it(`worldFits adds the rock villages to the checks; every world played reaches its rock villages (seeds ${SOAK ? '1-100' : '1-8'})`, () => {
    for (const b of SOAK ? Array.from({ length: 100 }, (_, i) => i + 1) : [1, 2, 3, 4, 5, 6, 7, 8]) {
      const s = worldSeedFor(b)
      expect(worldFits(s), `world ${b} (built from seed ${s})`).toBe(true)
      expect(outcropsReached(s), `world ${b}`).toBe(true)
    }
  }, ciTime(SOAK ? 600000 : 60000))
  it('the fill is fast: under 100 ms a world (the cell is 12 m)', () => {
    outcropsReached(1)
    const t = performance.now(); outcropsReached(1); expect(performance.now() - t).toBeLessThan(100 * CI_PERF)
  })
})
