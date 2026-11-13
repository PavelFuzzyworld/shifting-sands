import { describe, expect, it } from 'vitest'
import { BIOMES, biomeWeightsAt } from '../src/sim/biomes.ts'
import { getIslands, islandKeepOut, islandReach } from '../src/sim/islands.ts'
import { layoutTile } from '../src/sim/props.ts'
import { getRoutes, inLane, laneSegments, legDashes, MAX_ROUTES, planRoutes, pointAt, resetRouteCache, type Route } from '../src/sim/routes.ts'
import { hullColliders } from '../src/sim/traffic.ts'
import { TUNING } from '../src/sim/tuning.ts'
import { berthOf } from '../src/sim/village.ts'
import { placeVillages } from '../src/sim/villagePlacement.ts'
import { getWorld, resetWorldCache } from '../src/sim/world.ts'

const T = TUNING.traffic, W = TUNING.world, V = TUNING.village
const BAD = BIOMES.indexOf('badlands')
const ALL = Array.from({ length: 60 }, (_, i) => i + 1)
/** Seed 29 has no route: the home berth's lead-in is boxed in between the rock island's keep-out and the green island, so no clear lane exists (the world just has no traffic). Every other seed of 1-60 has one. */
const NO_ROUTE = [29]
const SEEDS = ALL.filter((s) => !NO_ROUTE.includes(s))

/** The route's own two villages and the points of a leg within this many metres of one are the berth stretch (checked against the village colliders instead). */
const NEAR_OWN = 74 // (the planner's own-area radius: OWN_RADIUS 44 + 30)

describe('routes (Q213 stage 1)', () => {
  it('every seed 1-60 has routes: route 0 starts at the home village (except the boxed-in seeds, whose home has none), at most MAX_ROUTES, no pair twice', () => {
    for (const seed of ALL) {
      const r = planRoutes(seed)
      expect(r.length, `seed ${seed}`).toBeGreaterThanOrEqual(1)
      expect(r.length, `seed ${seed}`).toBeLessThanOrEqual(MAX_ROUTES)
      r.forEach((x, i) => { expect(x.index).toBe(i); expect(x.from).toBeLessThan(x.to) })
      expect(new Set(r.map((x) => `${x.from}-${x.to}`)).size, `seed ${seed}`).toBe(r.length)
      if (NO_ROUTE.includes(seed)) expect(r.some((x) => x.from === 0), `seed ${seed}`).toBe(false)
      else expect(r[0]!.from, `seed ${seed}`).toBe(0)
    }
  })
  it('almost every village has a route: a village without one (its lead-in boxed in) is uncommon (about 7% of villages over seeds 1-60)', () => {
    let total = 0, without = 0
    for (const seed of ALL) {
      const linked = new Set(planRoutes(seed).flatMap((x) => [x.from, x.to])), n = placeVillages(seed).length
      total += n; without += n - linked.size
    }
    expect(without / total).toBeLessThan(0.1)
  })
  it('is deterministic, also after the caches are reset (seeds 1-60)', () => {
    for (const seed of ALL) {
      const a = planRoutes(seed)
      resetWorldCache()
      const b = [...getRoutes(seed)]
      expect(b, `seed ${seed}`).toEqual(a)
    }
  })
  it('the legs run berth to berth: out ends at the far berth, back returns to the home berth, and the ship lies along the berth line at each end', () => {
    for (const seed of SEEDS.slice(0, 20)) {
      const r = planRoutes(seed)[0]!
      const places = placeVillages(seed)
      const bf = berthOf(places[r.from]!.cx, places[r.from]!.cz, places[r.from]!.harbor), bt = berthOf(places[r.to]!.cx, places[r.to]!.cz, places[r.to]!.harbor)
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
  it('the route stays clear: sampled every 4 m, no point is within margin of an island, past the rim limit, in another village\'s flat pad and blend (plus margin), or in the badlands (seeds 1-60)', () => {
    for (const seed of ALL) for (const r of planRoutes(seed)) {
      const places = placeVillages(seed), islands = getIslands(seed), w = [0, 0, 0, 0]
      const own = [places[r.from]!, places[r.to]!]
      for (const leg of [r.out, r.back])
        for (let s = 0; s <= leg.length; s += 4) {
          const [x, z] = pointAt(leg, s)
          const tag = `seed ${seed} route ${r.index} s ${s.toFixed(0)}`
          expect(Math.max(Math.abs(x), Math.abs(z)), tag).toBeLessThanOrEqual(W.size / 2 - W.rimWidth - 2 * T.islandMargin + 1e-6)
          if (own.some((p) => Math.hypot(p.cx - x, p.cz - z) < NEAR_OWN)) { // the berth stretch: the planner relaxes the margin there (an island may lie near a village), but never lets the lane touch the island
            for (const i of islands) expect(Math.hypot(i.x - x, i.z - z), `${tag} island ${i.index}`).toBeGreaterThanOrEqual(Math.max(islandReach(i), islandKeepOut(i)) + 4)
            continue
          }
          for (const i of islands) expect(Math.hypot(i.x - x, i.z - z), `${tag} island ${i.index}`).toBeGreaterThanOrEqual(Math.max(islandReach(i), islandKeepOut(i)) + T.islandMargin - 1e-6)
          for (const p of places) if (!own.includes(p)) expect(Math.hypot(p.cx - x, p.cz - z), `${tag} village`).toBeGreaterThanOrEqual(V.padRadius + V.padBlend + T.islandMargin - 1e-6)
          expect(biomeWeightsAt(seed, x, z, w)[BAD]!, `${tag} badlands`).toBeLessThanOrEqual(0.5)
        }
    }
  })
  it('a ship on the route keeps its hull circles 0.5 m or more off every village collider, at the berths and along the way', () => {
    for (const seed of ALL) for (const r of getWorld(seed).routes) {
      const world = getWorld(seed)
      const colliders = world.villages.flatMap((v) => v.village.colliders)
      let gap = Infinity
      for (const leg of [r.out, r.back])
        for (let s = 0; s <= leg.length; s += 2) {
          const [x, z] = pointAt(leg, s), [x2, z2] = pointAt(leg, Math.min(leg.length, s + 1))
          const heading = Math.atan2(-(x2 - x), -(z2 - z)) // (the end of a leg is a straight run along the berth line)
          const pose = { x, z, heading: s >= leg.length - 1e-9 ? Math.atan2(-(x - pointAt(leg, s - 1)[0]), -(z - pointAt(leg, s - 1)[1])) : heading, vx: 0, vz: 0 }
          for (const c of hullColliders(pose)) for (const o of colliders) gap = Math.min(gap, Math.hypot(c.x - o.x, c.z - o.z) - c.r - o.r)
        }
      expect(gap, `seed ${seed} route ${r.index}`).toBeGreaterThanOrEqual(0.5)
    }
  })
  it('builds a route in under 250 ms per seed (a cold world, after one warm-up)', () => {
    planRoutes(1)
    for (const seed of [1, 2, 3, 4, 5]) {
      resetWorldCache()
      const t0 = performance.now()
      getRoutes(seed)
      expect(performance.now() - t0, `seed ${seed}`).toBeLessThan(250)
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
  it('no solid prop (rock circle, palm trunk) stands in a lane on the tiles a route crosses (seeds 1-12)', () => {
    for (const seed of SEEDS.slice(0, 12)) for (const r of getWorld(seed).routes) {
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
