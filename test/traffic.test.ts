import { readdirSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { newStorms, stepStorms, stormArrival, stormStrengthAt } from '../src/sim/storms.ts'
import { HULLS, type HullKind } from '../src/sim/hulls.ts'
import { MODEL_FOOTPRINTS } from '../src/sim/modelFootprints.ts'
import { buildHash, chained, freeFraction, layered, nearby, resolveShip, type Collider } from '../src/sim/collision.ts'
import { newPropStream, updatePropStream } from '../src/sim/props.ts'
import { getRoutes, isOpen, planCount, pointAt, type Route } from '../src/sim/routes.ts'
import { stream } from '../src/sim/rng.ts'
import { newShip, stepShip } from '../src/sim/shipPhysics.ts'
import { SCENES, sceneByName, sceneStart, sceneWind } from '../src/sim/testScenes.ts'
import { HULL_KINDS, berthClaims, berthedAt, deckLoaded, decodeTraffic, dormantRoute, encodeTraffic, hullColliders, hullOf, shipCount, placementAt, shipLength, spawnAt, spawnTraffic, stepTraffic, trafficKey, type Trader, type Traffic, type TrafficCtx } from '../src/sim/traffic.ts'
import { heightAt, setPads } from '../src/sim/terrain.ts'
import { TUNING } from '../src/sim/tuning.ts'
import { getWorld, resetWorldCache } from '../src/sim/world.ts'
import { SOAK, tier, ciTime } from './soak.ts'

const T = TUNING.traffic
const CA = HULLS.cargoA, HR = CA.circles[0]!.r, HO = CA.circles[1]!.off // (the cargo-a hull the older tests use: three circles of 2.8 m at 0 and +- 5.2 m)
const MIN_R = Math.min(...(['cargoA', 'cargoB', 'tow', 'tug', 'liner', 'linerSmall'] as HullKind[]).map((k) => HULLS[k].circles[0]!.r))
const SEEDS = [1, 2, 3, 5, 7, 12]
const legOf = (r: Route, leg: 'out' | 'back') => (leg === 'out' ? r.out : r.back)
const route = (seed: number): Route => getRoutes(seed)[0]!
const FRAME = 1 / 60
const pose = (x: number, z: number, heading: number, vx = 0, vz = 0) => ({ x, z, heading, vx, vz })
/** The ship state as plain numbers (for comparing two runs). */
const snap = (tr: Traffic): number[][] => tr.ships.map((t) => [t.x, t.z, t.heading, t.speed, t.along, t.timer, t.stuckT])
/** Steps `tr` for `seconds`; `each` is called every tick after the step. */
function run(tr: Traffic, ctx: TrafficCtx, seconds: number, each?: (t: number) => void): void {
  for (let i = 0; i < Math.round(seconds / FRAME); i++) { stepTraffic(tr, ctx, FRAME); each?.(i * FRAME) }
}
const arrivals = (tr: Traffic): (() => void) => { // counts the ticks at which each ship goes from sailing to berthed
  const was = tr.ships.map((t) => t.behaviour === 'berthed'), n = tr.ships.map(() => 0)
  ;(arrivals as unknown as { counts: number[] }).counts = n
  return () => tr.ships.forEach((t, i) => { const b = t.behaviour === 'berthed'; if (b && !was[i]) n[i]!++; was[i] = b })
}
const arrivalCounts = (): number[] => (arrivals as unknown as { counts: number[] }).counts

describe('a trade ship steers itself along its route', () => {
  it('spawns two ships per route at different points of it, from stream(seed, "ship:i"): the same every time, different for another seed', () => {
    const a = spawnTraffic(1, getRoutes(1)), b = spawnTraffic(1, getRoutes(1)), c = spawnTraffic(2, getRoutes(2))
    expect(a.ships).toHaveLength(shipCount(getRoutes(1)))
    expect(snap(a)).toEqual(snap(b))
    expect(snap(c)).not.toEqual(snap(a))
    const [p, q] = a.ships
    expect(Math.hypot(p!.x - q!.x, p!.z - q!.z)).toBeGreaterThan(50) // not on top of each other (Q300 re-baseline: 100 m before the villages' routes moved)
    for (const t of a.ships) expect(t.speed).toBeLessThanOrEqual(hullOf(t).speed + 1e-9)
  })
  it('is deterministic: two runs of the same world and player give the same ships tick for tick (1000 ticks, a player parked near the lane)', () => {
    const w = getWorld(1), r = route(1), [px, pz] = pointAt(r.back, r.back.length - 150)
    const go = (): number[][] => {
      const tr = spawnTraffic(1, w.routes)
      run(tr, { seed: 1, routes: w.routes, player: { x: px, z: pz, vx: 0, vz: 0 }, hash: w.hash }, 40)
      return snap(tr)
    }
    expect(go()).toEqual(go())
  })
  it('sails for 15 minutes on seeds 1, 2, 3, 5, 7, 12 (SOAK; else seed 1 and each ship until it has made two arrivals, at most 15 minutes): no step above the cruise speed, hull within 0.3 m of every rock, palm, wall and tower, progress along the route, round trips complete, no recovery needed', () => {
    for (const seed of tier([1], SEEDS)) {
      const w = getWorld(seed), routes = w.routes
      setPads(w.pads)
      try {
        for (const [idx, ship] of spawnTraffic(seed, routes).ships.entries()) {
          const tr: Traffic = { ships: [ship], tick: 0 }, props = newPropStream(seed, w.villages.map((v) => v.village)), hash = layered(w.hash, props.hash)
          const count = arrivals(tr), ctx: TrafficCtx = { seed, routes, hash }
          let prev = [ship.x, ship.z], worstStep = 0, overlap = 0, back = 0, lastAlong = ship.along, lastLeg = ship.leg, recovering = 0
          for (let i = 0; i < 15 * 60 * 60; i++) {
            if (i % 120 === 0) updatePropStream(props, ship.x, ship.z, Infinity)
            stepTraffic(tr, ctx, FRAME)
            count()
            if (ship.behaviour !== 'berthed') worstStep = Math.max(worstStep, Math.hypot(ship.x - prev[0]!, ship.z - prev[1]!)); prev = [ship.x, ship.z] // (the berthing frame itself snaps the last metre)
            if (ship.behaviour === 'recovering') recovering++
            if (i % 20 === 0 && ship.behaviour !== 'berthed')
              for (const h of hullColliders(ship, ship.hull)) for (const o of nearby(hash, h.x, h.z, h.r)) overlap = Math.max(overlap, h.r + o.r - Math.hypot(h.x - o.x, h.z - o.z))
            if (ship.leg === lastLeg && ship.behaviour !== 'berthed') back = Math.max(back, lastAlong - ship.along)
            lastAlong = ship.along; lastLeg = ship.leg
            if (!SOAK && arrivalCounts()[0]! >= 2) break // (quick tier: stop once the round trips have completed)
          }
          const tag = `seed ${seed} ship ${idx}`
          expect(worstStep, tag).toBeLessThanOrEqual(hullOf(ship).speed / 60 + 0.06)
          expect(overlap, tag).toBeLessThanOrEqual(0.3)
          expect(back, tag).toBeLessThan(8)
          expect(recovering, tag).toBe(0)
          expect(arrivalCounts()[0], tag).toBeGreaterThanOrEqual(2)
        }
      } finally { setPads([]) }
    }
  }, ciTime(120_000))
  it('waits at each berth for waitMin..waitMax seconds standing still within 2.5 m of the berth point, facing along the berth line, then leaves the other way (it never reverses)', () => {
    for (const seed of SEEDS) {
      const r = route(seed), w = getWorld(seed)
      const tr = spawnAt(w.routes, { route: 0, leg: 'back', fromEnd: 40 }), t = tr.ships[0]!
      let berthedAt = -1, left = -1
      const ctx: TrafficCtx = { seed, routes: w.routes }
      for (let i = 0; i < 200 * 60 && left < 0; i++) {
        stepTraffic(tr, ctx, FRAME)
        if (berthedAt < 0 && t.behaviour === 'berthed') { berthedAt = i * FRAME; expect(Math.hypot(t.x - r.berthFrom.x, t.z - r.berthFrom.z)).toBeLessThan(2.5); expect(Math.abs(Math.atan2(Math.sin(t.heading - r.berthFrom.heading), Math.cos(t.heading - r.berthFrom.heading)))).toBeLessThan(0.35) }
        if (berthedAt >= 0 && t.behaviour !== 'berthed') left = i * FRAME
        if (berthedAt >= 0 && t.behaviour === 'berthed') expect(t.speed).toBe(0)
      }
      expect(left - berthedAt, `seed ${seed}`).toBeGreaterThanOrEqual(T.waitMin - 0.1)
      expect(left - berthedAt, `seed ${seed}`).toBeLessThanOrEqual(T.waitMax + 0.1)
      expect(t.leg).toBe('out')
      const [fx, fz] = [-Math.sin(r.berthFrom.heading), -Math.cos(r.berthFrom.heading)], x0 = t.x, z0 = t.z
      run(tr, ctx, 6)
      expect((t.x - x0) * fx + (t.z - z0) * fz, `seed ${seed} leaves the way it faces`).toBeGreaterThan(2)
    }
  })
  it('eases into the berth: speed falls smoothly to zero over the last ~40 m (never faster than the cruise speed, never braking harder than the brake limit)', () => {
    const w = getWorld(1), tr = spawnAt(w.routes, { route: 0, leg: 'back', fromEnd: 120 }), t = tr.ships[0]!
    let prev = t.speed, worst = 0
    for (let i = 0; i < 40 * 60 && t.behaviour !== 'berthed'; i++) {
      stepTraffic(tr, { seed: 1, routes: w.routes }, FRAME)
      expect(t.speed).toBeLessThanOrEqual(CA.speed + 1e-9)
      if ((t.behaviour as string) !== 'berthed') worst = Math.max(worst, (prev - t.speed) / FRAME); prev = t.speed
    }
    expect(t.behaviour).toBe('berthed')
    expect(worst).toBeLessThanOrEqual(T.brake + 0.01)
  })
  it('turns gently: the heading never changes by more than maxYawRate (seeds 1-12, one full leg out and back)', () => {
    for (let seed = 1; seed <= 12; seed++) {
      const w = getWorld(seed)
      if (!w.routes.length) continue
      const tr = spawnAt(w.routes, { route: 0, leg: 'out', fromEnd: w.routes[0]!.out.length }), t = tr.ships[0]!
      let prev = t.heading, worst = 0
      run(tr, { seed, routes: w.routes }, 300, () => { if ((t.behaviour as string) !== 'berthed') worst = Math.max(worst, Math.abs(Math.atan2(Math.sin(t.heading - prev), Math.cos(t.heading - prev))) / FRAME); prev = t.heading })
      expect(worst, `seed ${seed}`).toBeLessThanOrEqual(CA.maxYawRate + 1e-6)
    }
  })
  it('placement follows the ground: height is the mean under the hull minus the sink, pitch and roll are finite and at most 0.35', () => {
    for (const seed of SEEDS) {
      const r = route(seed)
      for (let s = 0; s < r.out.length; s += 37) {
        const [x, z] = pointAt(r.out, s), p = placementAt(seed, pose(x, z, 0.3 * s), 'cargoA')
        expect(Math.abs(p.y + TUNING.ship.sink - heightAt(seed, p.x, p.z))).toBeLessThan(8)
        expect(Number.isFinite(p.pitch) && Number.isFinite(p.roll)).toBe(true)
        expect(Math.abs(p.pitch)).toBeLessThanOrEqual(0.35 + 1e-9); expect(Math.abs(p.roll)).toBeLessThanOrEqual(0.35 + 1e-9)
      }
    }
  })
  it('Q278: a big hull tilts less than a small one on the same ground (its tilt share), never more than 0.35 rad', () => {
    const r = route(SEEDS[0]!)
    for (let s = 0; s < r.out.length; s += 11) {
      const [x, z] = pointAt(r.out, s), a = placementAt(SEEDS[0]!, pose(x, z, 0.3 * s), 'liner')
      expect(Math.abs(a.pitch)).toBeLessThanOrEqual(0.35 * HULLS.liner.tilt! + 1e-9)
      expect(Math.abs(a.roll)).toBeLessThanOrEqual(0.35 * HULLS.liner.tilt! + 1e-9)
    }
    expect(HULLS.liner.tilt!).toBeLessThan(HULLS.row.tilt ?? 1)
  })
  it('isOpen is the planner\'s grid: every point of a planned lane is open (with a little slack), a point inside an island is not', () => {
    for (const seed of SEEDS) {
      const r = route(seed)
      for (let s = 60; s < r.out.length - 60; s += 30) { const [x, z] = pointAt(r.out, s); expect(isOpen(seed, x, z, r.from, r.to, -6), `seed ${seed} s ${s}`).toBe(true) }
    }
    expect(isOpen(1, 1e6, 0)).toBe(false) // beyond the rim
  })
})

describe('giving way and berths', () => {
  const home = (seed = 1): { w: ReturnType<typeof getWorld>; r: Route } => ({ w: getWorld(seed), r: route(seed) })
  it('two ships head-on in the lane (out and back legs) pass each other without their hulls ever touching', () => {
    for (const seed of [1, 2, 3]) {
      const { w, r } = home(seed)
      const tr = spawnTraffic(seed, w.routes), [a, b] = tr.ships as [Trader, Trader]
      tr.ships.length = 2 // just these two
      Object.assign(a, spawnAt(w.routes, { route: 0, leg: 'out', fromEnd: r.out.length - 300 }).ships[0]!, { id: 0 })
      Object.assign(b, spawnAt(w.routes, { route: 0, leg: 'back', fromEnd: r.back.length - 300 }).ships[0]!, { id: 1 })
      let closest = Infinity
      run(tr, { seed, routes: w.routes, hash: w.hash }, 120, () => { for (const ha of hullColliders(a, a.hull)) for (const hb of hullColliders(b, b.hull)) closest = Math.min(closest, Math.hypot(ha.x - hb.x, ha.z - hb.z)) })
      expect(closest, `seed ${seed}`).toBeGreaterThan(2 * HR)
      expect(a.recoverTries + b.recoverTries).toBe(0)
    }
  })
  it('a ship arriving at a taken berth (one dock built) holds ~80 m out until the berth is free, then goes in: two ships are never in one berth', () => {
    const { w, r } = home()
    const tr = spawnTraffic(1, w.routes), [a, b] = tr.ships as [Trader, Trader]
    tr.ships.length = 2 // just these two: the world's other ships (other routes) would also want the home berth
    Object.assign(a, spawnAt(w.routes, { route: 0, leg: 'back', fromEnd: 0 }).ships[0]!, { id: 0 }) // A sits in the home berth...
    a.behaviour = 'berthed'; a.leg = 'out'; a.along = a.stuckAlong = 0; a.timer = 60; a.speed = 0; a.vx = a.vz = 0
    Object.assign(b, spawnAt(w.routes, { route: 0, leg: 'back', fromEnd: 300 }).ships[0]!, { id: 1 }) // ...B comes in from 300 m
    let holdMax = 0, minGap = Infinity, heldTicks = 0, berthed = false
    run(tr, { seed: 1, routes: w.routes, dockLevel: () => 1 }, 120, () => { // (one dock built: the home berth is the only place)
      if (b.behaviour === 'holding') { heldTicks++; holdMax = Math.max(holdMax, r.back.length - b.along) }
      minGap = Math.min(minGap, Math.hypot(a.x - b.x, a.z - b.z))
      if (b.behaviour === 'berthed') berthed = true
      if (a.behaviour === 'berthed' && b.behaviour === 'berthed') expect([a.x, a.z]).not.toEqual([b.x, b.z])
    })
    expect(heldTicks).toBeGreaterThan(60)
    expect(holdMax).toBeGreaterThan(T.holdRange - 10); expect(holdMax).toBeLessThan(T.holdRange + 8)
    expect(minGap).toBeGreaterThan(2 * HR)
    expect(berthed).toBe(true) // after A left (60 s), B went in
  })
  it('traders use only the gate dock (Q338, interim: slot 0, whose lane is the routes\' berth line; the side docks get traders with the per-dock legs): ships arriving one after another all take slot 0 at the leg\'s end, only one is berthed at a time (the others hold 80 m out), never overlap, and the next gets in after the first leaves', () => {
    const { w, r } = home()
    const tr = spawnTraffic(1, w.routes)
    tr.ships.length = 0
    const mk = (id: number, fromEnd: number): Trader => { const t = spawnAt(w.routes, { route: 0, leg: 'back', fromEnd, hull: 'cargoA' }).ships[0]!; t.id = id; return t }
    const ships = [mk(0, 160), mk(1, 260), mk(2, 360)]
    tr.ships.push(...ships)
    let held = false, minGap = Infinity, maxBerthed = 0, firstErr = Infinity
    const berthedEver = new Set<number>()
    run(tr, { seed: 1, routes: w.routes }, 240, () => {
      for (let i = 0; i < 3; i++) for (let j = i + 1; j < 3; j++) minGap = Math.min(minGap, Math.hypot(ships[i]!.x - ships[j]!.x, ships[i]!.z - ships[j]!.z))
      const berthed = ships.filter((t) => t.behaviour === 'berthed' && t.leg === 'out') // (a berthed ship's leg is the one it leaves on)
      maxBerthed = Math.max(maxBerthed, berthed.length)
      for (const t of ships) { if (t.behaviour === 'holding') held = true; if (t.behaviour === 'berthed') berthedEver.add(t.id); expect(t.dock, `ship ${t.id} always slot 0`).toBe(0) }
      if (ships[0]!.behaviour === 'berthed') { const [ex, ez] = pointAt(r.back, r.back.length); firstErr = Math.min(firstErr, Math.hypot(ships[0]!.x - ex, ships[0]!.z - ez)) }
    })
    expect(firstErr, 'the first ship lies at the end of its leg, the berth of the gate dock').toBeLessThan(3)
    expect(maxBerthed, 'one berth: never two berthed at the village').toBeLessThanOrEqual(1)
    expect(minGap).toBeGreaterThan(2 * HR)
    expect(held).toBe(true) // the others had no dock to go to
    expect(berthedEver.size, 'the others got in later, one after another').toBeGreaterThanOrEqual(2)
  })
  it('with dockLevel 1 the village has one berth: the second ship holds like before; with level 0 nobody berths', () => {
    const { w } = home()
    for (const [level, expectBerthed] of [[1, 1], [0, 0]] as const) {
      const tr = spawnTraffic(1, w.routes); tr.ships.length = 0
      const mk = (id: number, fromEnd: number): Trader => { const t = spawnAt(w.routes, { route: 0, leg: 'back', fromEnd, hull: 'cargoA' }).ships[0]!; t.id = id; return t }
      tr.ships.push(mk(0, 160), mk(1, 260))
      run(tr, { seed: 1, routes: w.routes, dockLevel: () => level }, 60)
      expect(tr.ships.filter((t) => t.behaviour === 'berthed'), `level ${level}`).toHaveLength(expectBerthed)
    }
  })
  it('a route with a village of no built dock at either end is dormant (Q338): it spawns no traders, the other ships keep their ids, liners are never dormant; the traffic key tells the states apart', () => {
    const w = getWorld(1), level = (vi: number): number => (vi === 1 ? 0 : 3), dormant = dormantRoute(level)
    const dormantRoutes = w.routes.filter((r) => dormant(r))
    expect(dormantRoutes.length).toBeGreaterThan(0)
    for (const r of dormantRoutes) { expect(r.kind).toBe('trade'); expect(r.from === 1 || r.to === 1).toBe(true) }
    expect(w.routes.filter((r) => r.kind === 'liner').every((r) => !dormant(r))).toBe(true)
    expect(w.routes.filter((r) => r.kind === 'trade' && r.from !== 1 && r.to !== 1).every((r) => !dormant(r))).toBe(true)
    const all = spawnTraffic(1, w.routes), some = spawnTraffic(1, w.routes, dormant)
    const n = Math.max(1, Math.round(T.shipsPerRoute))
    expect(some.ships).toHaveLength(all.ships.length - n * dormantRoutes.length)
    const dormantIdx = new Set(dormantRoutes.map((r) => w.routes.indexOf(r)))
    for (const t of some.ships) expect(dormantIdx.has(t.route), `ship ${t.id} is not on a dormant route`).toBe(false)
    // the other ships keep their ids: a ship of a route that touches no dormant village is the very same ship as in the full spawn
    const same = (t: Trader): Trader | undefined => all.ships.find((q) => q.id === t.id)
    for (const t of some.ships) { const q = same(t)!; expect(q, `ship ${t.id} exists in the full spawn`).toBeDefined(); expect(q.route).toBe(t.route) }
    for (const t of some.ships.filter((t) => { const r = w.routes[t.route]!; return r.kind === 'trade' && r.from !== 1 && r.to !== 1 })) {
      const q = same(t)!
      expect([t.x, t.z, t.heading, t.along]).toEqual([q.x, q.z, q.heading, q.along])
    }
    expect(trafficKey(1, w.routes, dormant)).not.toBe(trafficKey(1, w.routes))
    expect(trafficKey(1, w.routes, () => false)).toBe(trafficKey(1, w.routes))
    expect(dormantRoute(() => 0)(w.routes.find((r) => r.kind === 'liner')!)).toBe(false)
    // the save round-trips with the same dormant set (the reviewer's find: it used to demand every route's ships, so a game with a dormant route never loaded its traffic), ids included; without the set it does not load
    const key = trafficKey(1, w.routes, dormant), back = decodeTraffic(encodeTraffic(some, key), key, w.routes, dormant)
    expect(back?.ships.map((t) => [t.id, t.route, t.leg])).toEqual(some.ships.map((t) => [t.id, t.route, t.leg]))
    expect(decodeTraffic(encodeTraffic(some, key), key, w.routes)).toBeUndefined()
  })
  it('Q302: while the player holds a dock the trade berth crossing its lane is claimed: a trader bound there holds out at sea (traders use only the gate dock, Q338) and goes in once the player is gone; without playerDock nothing changes', () => {
    const { w } = home()
    const mkTr = (): Traffic => { const tr = spawnTraffic(1, w.routes); tr.ships.length = 0; const t = spawnAt(w.routes, { route: 0, leg: 'back', fromEnd: 260, hull: 'cargoA' }).ships[0]!; t.id = 0; tr.ships.push(t); return tr }
    const dest = w.routes[0]!.from
    const a = mkTr(), b = mkTr(), c = mkTr()
    const until = (tr: Traffic, ctx: TrafficCtx, seconds: number): boolean => { let seen = false; run(tr, ctx, seconds, () => { if (tr.ships[0]!.behaviour === 'berthed') seen = true }); return seen }
    expect(until(a, { seed: 1, routes: w.routes }, 80), 'without playerDock it goes in').toBe(true); expect(a.ships[0]!.dock).toBe(0)
    for (const [tr, ctx] of [[b, { seed: 1, routes: w.routes, playerDock: { village: dest, berths: [0] } }], [c, { seed: 1, routes: w.routes, dockLevel: () => 1, playerDock: { village: dest, berths: [0] } }]] as const) {
      expect(until(tr, ctx, 80), 'the player is in front of the only dock it may use: it never goes in').toBe(false)
      expect(tr.ships[0]!.behaviour).toBe('holding')
    }
    expect(until(b, { seed: 1, routes: w.routes }, 60), 'the player has undocked (the claim is gone): it goes in').toBe(true); expect(b.ships[0]!.dock).toBe(0)
  })
  it('Q302 / Q368: berthClaims sees a berthed ship and one arriving within the hold range + 6 m (86 m), not one 100 m or 400 m out (those hold for the player anyway), and nothing at another village', () => {
    const { w } = home()
    const tr = spawnTraffic(1, w.routes); tr.ships.length = 0
    const mk = (id: number, fromEnd: number, dock: number): Trader => { const t = spawnAt(w.routes, { route: 0, leg: 'back', fromEnd, hull: 'cargoA' }).ships[0]!; t.id = id; t.dock = dock; return t }
    const a = mk(0, 0, 0); a.behaviour = 'berthed'; a.leg = 'out'; a.along = 0
    const b = mk(1, 60, 1), c = mk(2, 400, 2), d = mk(3, 100, 2)
    tr.ships.push(a, b, c, d)
    const home0 = w.routes[0]!.from
    expect([...berthClaims(tr, w.routes, home0)].sort()).toEqual([0, 1])
    expect(T.holdRange + 6).toBe(86)
    tr.ships.splice(0, 1) // (the berthed ship gone: only the one 60 m out claims, and the one 100 m out does not)
    expect([...berthClaims(tr, w.routes, home0)]).toEqual([1])
    expect(berthClaims(tr, w.routes, w.routes[0]!.to).size).toBe(0)
  })
  it('docker loading counts only the home dock: a ship in slot 1 does not make berthedAt true', () => {
    const { w } = home()
    const tr = spawnAt(w.routes, { route: 0, leg: 'out', fromEnd: 0, berthed: 30 })
    const r = w.routes[0]!, t = tr.ships[0]!
    expect(berthedAt(tr, w.routes, r.from)).toBe(true)
    t.dock = 1
    expect(berthedAt(tr, w.routes, r.from)).toBe(false)
  })
  it('the spawn never puts two ships within 25 m, nor a sailing ship within 60 m of a leg end (seeds 1-100; SOAK; else seeds 1-8)', () => {
    for (let seed = 1; seed <= tier(8, 100); seed++) {
      const w = getWorld(seed), tr = spawnTraffic(seed, w.routes)
      for (let i = 0; i < tr.ships.length; i++) {
        const a = tr.ships[i]!, l = legOf(w.routes[a.route]!, a.leg)
        if (a.behaviour !== 'berthed') { expect(a.along, `seed ${seed} ship ${i}`).toBeGreaterThanOrEqual(Math.min(60, l.length / 3) - 1e-6); expect(l.length - a.along, `seed ${seed} ship ${i}`).toBeGreaterThanOrEqual(Math.min(60, l.length / 3) - 1e-6) }
        for (let j = i + 1; j < tr.ships.length; j++) expect(Math.hypot(a.x - tr.ships[j]!.x, a.z - tr.ships[j]!.z), `seed ${seed} ships ${i},${j}`).toBeGreaterThanOrEqual(25)
      }
    }
  }, ciTime(120000))
  it('a whole multi-route world (seeds 1, 2, 7, 12 for 10 minutes; SOAK; else seeds 1, 7 for 5 minutes): never two ships in one dock slot (at most 3 berthed at a village), no two hulls overlap, every ship makes progress', () => {
    for (const seed of tier([1, 7], [1, 2, 7, 12])) {
      const w = getWorld(seed), tr = spawnTraffic(seed, w.routes)
      expect(w.routes.length, `seed ${seed}`).toBeGreaterThan(1)
      const berthedAt = (): string[] => tr.ships.filter((t) => t.behaviour === 'berthed').map((t) => { const r = w.routes[t.route]!; return `${r.kind}:${t.leg === 'out' ? r.from : r.to}` }) // (a liner anchorage and a trade berth are different places)
      const start = berthedAt()
      expect(new Set(start).size, `seed ${seed} spawn`).toBe(start.length) // (the spawn puts one ship per berth, in slot 0)
      let closest = Infinity
      const trips = tr.ships.map(() => 0), was = tr.ships.map((t) => t.behaviour === 'berthed')
      run(tr, { seed, routes: w.routes, hash: w.hash }, tier(300, 600), () => { // (5 min, was 4: seed 1's route 3 back leg ran 1,686 m after the rounded dune corners (2026-11-25), and its slow tow needed about 4.5 min; Q714 cut that leg to 562 m, the 5 min are kept)
        const at = tr.ships.filter((t) => t.behaviour === 'berthed').map((t) => { const r = w.routes[t.route]!; return `${r.kind}:${t.leg === 'out' ? r.from : r.to}:${r.kind === 'liner' ? 0 : t.dock}` })
        if (new Set(at).size !== at.length) throw new Error(`seed ${seed}: two ships in one dock slot`)
        for (let i = 0; i < tr.ships.length; i++) {
          const b = tr.ships[i]!.behaviour === 'berthed'; if (b && !was[i]) trips[i]!++; was[i] = b
          for (let j = i + 1; j < tr.ships.length; j++) closest = Math.min(closest, Math.hypot(tr.ships[i]!.x - tr.ships[j]!.x, tr.ships[i]!.z - tr.ships[j]!.z))
        }
      })
      expect(closest, `seed ${seed}`).toBeGreaterThan(2 * MIN_R)
      expect(Math.min(...trips), `seed ${seed} arrivals`).toBeGreaterThanOrEqual(1)
    }
  }, ciTime(120000))
  it('Q558 S2: a storm crossing the whole fleet (seeds 1, 7 for 6 min; SOAK: seeds 1, 2, 7, 12 for 15 min): no NaN, no two hulls overlap, ships hunker or turn but none stays hunkered once the storm has died, and the fleet still makes trips', () => {
    let hunkeredAll = 0
    for (const seed of tier([1, 7], [1, 2, 7, 12])) {
      const w = getWorld(seed), tr = spawnTraffic(seed, w.routes), st = newStorms(seed)
      const cx = tr.ships.reduce((a, t) => a + t.x, 0) / tr.ships.length, cz = tr.ships.reduce((a, t) => a + t.z, 0) / tr.ships.length
      st.list.push({ id: 1, x: cx - 900, z: cz, dx: 1, dz: 0, speed: 7, radius: 300, age: 0, life: 300, p0: 0, p1: 0, warned: true, bornX: cx - 900, bornZ: cz, tier: 'dust' })
      const view = { strengthAt: (x: number, z: number): number => stormStrengthAt(st, x, z), arrival: (x: number, z: number, h: number): number => stormArrival(st, x, z, h) }
      let closest = Infinity, hunkered = 0, trips = 0
      const was = tr.ships.map((t) => t.behaviour === 'berthed'), ctx: TrafficCtx = { seed, routes: w.routes, hash: w.hash, storm: view }
      run(tr, ctx, tier(360, 900), () => {
        stepStorms(st, { wind: { dx: 1, dz: 0 }, player: { x: cx, z: cz }, spawn: false }, FRAME)
        for (let i = 0; i < tr.ships.length; i++) {
          const t = tr.ships[i]!, b = t.behaviour === 'berthed'
          if (b && !was[i]) trips++; was[i] = b
          if (t.behaviour === 'hunkered') hunkered++
          expect(Number.isFinite(t.x + t.z + t.speed), `seed ${seed} ship ${t.id}`).toBe(true)
          for (let j = i + 1; j < tr.ships.length; j++) closest = Math.min(closest, Math.hypot(t.x - tr.ships[j]!.x, t.z - tr.ships[j]!.z))
        }
      })
      expect(st.list.length, `seed ${seed}: the storm has died`).toBe(0)
      expect(tr.ships.filter((t) => t.behaviour === 'hunkered'), `seed ${seed}: nobody still hunkered`).toHaveLength(0)
      expect(closest, `seed ${seed}`).toBeGreaterThan(2 * MIN_R)
      expect(trips, `seed ${seed} trips`).toBeGreaterThan(0)
      hunkeredAll += hunkered
    }
    expect(hunkeredAll, 'the storm made some ship hunker').toBeGreaterThan(0)
  }, ciTime(180000))
  it('hull circles of two ships that overlap are pushed apart silently (none is pushed into the other, a berthed one stays)', () => {
    const { w, r } = home()
    const tr = spawnTraffic(1, w.routes), [a, b] = tr.ships as [Trader, Trader]
    tr.ships.length = 2
    Object.assign(a, spawnAt(w.routes, { route: 0, leg: 'out', fromEnd: r.out.length - 400 }).ships[0]!, { id: 0 })
    Object.assign(b, a, { id: 1, x: a.x + 3, z: a.z + 2 })
    stepTraffic(tr, { seed: 1, routes: w.routes }, FRAME)
    for (const ha of hullColliders(a, a.hull)) for (const hb of hullColliders(b, b.hull)) expect(Math.hypot(ha.x - hb.x, ha.z - hb.z)).toBeGreaterThanOrEqual(2 * HR - 1e-6)
  })
})

describe('steering round things', () => {
  const still = { steer: 0, gearDelta: 0, brake: 0 }
  it('the trade-ship-blocked scene (real player physics, wind on the beam, engine idle): the ship is steered round the parked player without ever touching it, and still berths within twice the free time', () => {
    const sc = sceneByName('trade-ship-blocked')!
    expect(sc).toBeDefined()
    const w = getWorld(sc.seed), props = newPropStream(sc.seed, w.villages.map((v) => v.village)), hash = layered(w.hash, props.hash), wind = sceneWind(sc)
    setPads(w.pads)
    try {
      const go = (parked: boolean): { t: number; hits: number; closest: number } => {
        const tr = spawnAt(w.routes, sc.traffic!.spawn), t = tr.ships[0]!, player = sceneStart(sc)
        updatePropStream(props, player.x, player.z, Infinity)
        let hits = 0, closest = Infinity, done = -1
        for (let i = 0; i < 120 * 60 && done < 0; i++) {
          stepTraffic(tr, { seed: sc.seed, routes: w.routes, hash, player: parked ? { x: player.x, z: player.z, vx: player.vx, vz: player.vz } : undefined }, FRAME)
          if (parked) {
            stepShip(player, still, wind, sc.seed, FRAME, chained(w.hash, props.hash, buildHash(hullColliders(t, t.hull))))
            if (player.impact > 0) hits++
            closest = Math.min(closest, Math.hypot(t.x - player.x, t.z - player.z))
          }
          if (t.behaviour === 'berthed') done = i * FRAME
        }
        return { t: done, hits, closest }
      }
      const free = go(false), blocked = go(true)
      expect(free.t).toBeGreaterThan(0); expect(blocked.t).toBeGreaterThan(0)
      expect(blocked.t).toBeLessThan(2 * free.t)
      expect(blocked.hits).toBe(0)
      expect(blocked.closest).toBeGreaterThan(8) // hulls 5 m and 3 m half-length apart at least, with the clearance
    } finally { setPads([]) }
  }, ciTime(60_000))
  it('a ship rams a player who is in its way and cannot be steered round: the player is bumped (a hit) and never inside the hull', () => {
    const player = newShip(0, 0, 0)
    player.gear = player.fromGear = 0
    const ship = hullColliders({ x: 14, z: 0, heading: Math.PI / 2, vx: -8, vz: 0 }, 'cargoA')
    let hit = 0
    for (let i = 0; i < 180; i++) {
      for (const c of ship) c.x -= 8 * FRAME
      stepShip(player, still, { dx: 0, dz: 0, speed: 0 }, 1, FRAME, buildHash(ship))
      if (player.impact >= TUNING.collision.rumbleMin) hit++
    }
    expect(hit).toBeGreaterThan(0)
  })
  it('a ship boxed in by rocks backs out (recovering), and after three failures far from the player jumps ahead; near the player it keeps trying', () => {
    const w = getWorld(1), r = route(1), tr = spawnAt(w.routes, { route: 0, leg: 'out', fromEnd: r.out.length - 120 }), t = tr.ships[0]!
    const [fx, fz] = [-Math.sin(t.heading), -Math.cos(t.heading)]
    const wall: Collider[] = Array.from({ length: 31 }, (_, i) => i - 15).map((k) => ({ x: t.x + fx * 30 - fz * k * 6, z: t.z + fz * 30 + fx * k * 6, r: 5, kind: 'rock' as const })) // a wall across the lane, 30 m ahead and 180 m wide
    const hash = buildHash(wall), seen = new Set<string>()
    const far = { x: t.x + 5000, z: t.z, vx: 0, vz: 0 }
    const along0 = t.along
    run(tr, { seed: 1, routes: w.routes, hash, player: { x: t.x, z: t.z, vx: 0, vz: 0 } }, 30, () => seen.add(t.behaviour))
    expect(seen.has('recovering')).toBe(true) // (it never touched the wall: nothing overlapped at the end)
    for (const h of hullColliders(t, t.hull)) for (const o of wall) expect(Math.hypot(h.x - o.x, h.z - o.z)).toBeGreaterThanOrEqual(HR + o.r - 0.3)
    const tr2 = spawnAt(w.routes, { route: 0, leg: 'out', fromEnd: r.out.length - 120 }), t2 = tr2.ships[0]!
    run(tr2, { seed: 1, routes: w.routes, hash, player: far }, 180)
    expect(t2.along < 20 || t2.along > along0 + 100).toBe(true) // it skipped the jam (Q300 re-baseline: route 0 is only 502 m long now and a jam 300 m along it never reset into a jump, so the scene starts 120 m along: the jump carries the ship to the end of the leg, where it berths at along 0)
  })
  it('a ship far from the player steps coarsely: it moves only every coarseTicks ticks, along the route, and keeps pace with a near one', () => {
    const w = getWorld(1), r = route(1)
    const mk = (): Traffic => spawnAt(w.routes, { route: 0, leg: 'out', fromEnd: r.out.length - 100 })
    const near = mk(), far = mk(), farPlayer = { x: 5000, z: 5000, vx: 0, vz: 0 }
    let moves = 0, prev = [far.ships[0]!.x, far.ships[0]!.z]
    for (let i = 0; i < 15 * 60; i++) {
      stepTraffic(near, { seed: 1, routes: w.routes }, FRAME) // (no player: every ship steps in full)
      stepTraffic(far, { seed: 1, routes: w.routes, player: farPlayer }, FRAME)
      const f = far.ships[0]!
      if (f.x !== prev[0] || f.z !== prev[1]) { moves++; prev = [f.x, f.z] }
    }
    expect(moves).toBeLessThanOrEqual(15 * 60 / T.coarseTicks + 1)
    expect(Math.abs(far.ships[0]!.along - near.ships[0]!.along)).toBeLessThan(25)
  })
})

describe('saving the ships', () => {
  it('the storage key is v2, and the key covers liner routes', async () => {
    const { trafficStorageKey } = await import('../src/sim/traffic.ts')
    expect(trafficStorageKey(5)).toBe('shifting-sands:traffic:v2:seed5')
    const rs = getRoutes(1), k = trafficKey(1, rs), liner = { ...rs[0]!, kind: 'liner' as const }
    expect(trafficKey(1, [...rs, liner])).not.toBe(k)
    expect(trafficKey(1, [...rs, { ...liner, kind: 'trade' as const }])).not.toBe(trafficKey(1, [...rs, liner]))
  })
  it('a saved set comes back as it was (round trip), and is dropped for another world, ship count, version or damaged text', () => {
    const w = getWorld(1), tr = spawnTraffic(1, w.routes)
    run(tr, { seed: 1, routes: w.routes }, 20)
    const key = trafficKey(1, w.routes), text = encodeTraffic(tr, key), back = decodeTraffic(text, key, w.routes)!
    expect(back).toBeDefined()
    expect(back.ships).toHaveLength(tr.ships.length)
    for (const [i, t] of tr.ships.entries()) {
      const b = back.ships[i]!
      expect(b.x).toBeCloseTo(t.x, 1); expect(b.z).toBeCloseTo(t.z, 1); expect(b.heading).toBeCloseTo(t.heading, 1); expect(b.behaviour).toBe(t.behaviour); expect(b.leg).toBe(t.leg); expect(b.hull).toBe(t.hull); expect(b.timer).toBeCloseTo(t.timer, 1)
    }
    expect(decodeTraffic(text, trafficKey(2, w.routes), w.routes)).toBeUndefined() // another seed
    expect(decodeTraffic(text, key + 'x', w.routes)).toBeUndefined()
    expect(decodeTraffic(text.replace('"v":2', '"v":1'), key, w.routes)).toBeUndefined() // a v1 text is rejected
    expect(decodeTraffic(JSON.stringify({ v: 1, key, ships: tr.ships.map((t) => [t.route, 0, 0, t.x, t.z, 0, 0, 0, 0]) }), key, w.routes)).toBeUndefined() // (nine numbers)
    expect(decodeTraffic(text.slice(0, 40), key, w.routes)).toBeUndefined()
    expect(decodeTraffic(null, key, w.routes)).toBeUndefined()
    const saved = T.shipsPerRoute
    try { T.shipsPerRoute = saved + 1; expect(decodeTraffic(text, trafficKey(1, w.routes), w.routes)).toBeUndefined() } finally { T.shipsPerRoute = saved }
    const resumed = back, again = decodeTraffic(text, key, w.routes)!
    run(resumed, { seed: 1, routes: w.routes }, 10); run(again, { seed: 1, routes: w.routes }, 10)
    expect(snap(resumed)).toEqual(snap(again)) // a loaded set steps deterministically
  })
})

describe('the models and their hulls', () => {
  const KINDS = Object.keys(HULLS) as HullKind[]
  it('every hull model is shipped (water/), measured and has a texture; a hull is as long and wide as its model: its circles cover the length and the width', () => {
    const shipped = readdirSync('public/assets/models/water').filter((f) => f.endsWith('.glb')).map((f) => `water/${f.slice(0, -4)}`).concat(readdirSync('public/assets/models').filter((f) => f.startsWith('nature-') || f.startsWith('ship-pirate-')).map((f) => f.slice(0, -4))) // (the canoe is a Nature Kit model)
    for (const k of KINDS) {
      const h = HULLS[k]
      expect(shipped, k).toContain(h.model)
      expect(MODEL_FOOTPRINTS[h.model], k).toBeDefined()
      if (!h.circles.length) continue
      const skiff = h.role === 'skiff' // (a skiff is one circle: shorter than its model)
      const len = MODEL_FOOTPRINTS[h.model]!.size[2] * h.scale, wid = MODEL_FOOTPRINTS[h.model]!.size[0] * h.scale
      if (!skiff) expect(Math.max(...h.circles.map((c) => Math.abs(c.off) + c.r)), `${k} length ${len}`).toBeGreaterThanOrEqual(len / 2 - 0.5)
      expect(Math.min(...h.circles.map((c) => c.r)), `${k} width ${wid}`).toBeGreaterThanOrEqual(wid / 2 - 0.6)
    }
    expect(shipLength('cargoA')).toBeCloseTo(15.8, 1)
    expect(readdirSync('public/assets/models/water/Textures')).toContain('colormap.png')
  })
  it('hullColliders follows the hull table: one circle of kind ship per hull circle at its offset along the heading, with its radius, carrying the ship velocity', () => {
    const p = { x: 10, z: 20, heading: 0.7, vx: 3, vz: -4 }
    for (const k of KINDS) {
      const cs = hullColliders(p, k), h = HULLS[k]
      expect(cs, k).toHaveLength(h.circles.length)
      h.circles.forEach((c, i) => {
        const o = cs[i]!
        expect(o.kind).toBe('ship'); expect(o.r).toBe(c.r); expect([o.vx, o.vz]).toEqual([3, -4])
        expect(Math.hypot(o.x - p.x, o.z - p.z), `${k} circle ${i}`).toBeCloseTo(Math.abs(c.off), 9)
        expect((o.x - p.x) * -Math.sin(p.heading) + (o.z - p.z) * -Math.cos(p.heading)).toBeCloseTo(c.off, 9) // (+ = bow)
      })
    }
    expect(hullColliders(p, 'cargoA')[0]).toEqual(expect.objectContaining({ x: 10, z: 20 }))
  })
})

describe('the hull mix (Q237)', () => {
  it('each trade ship has a hull picked by weight from its own stream, the same every time; all four trade hulls turn up over seeds 1-60 (SOAK; else 1-20) and nothing else', () => {
    const count: Record<string, number> = {}
    for (let seed = 1; seed <= tier(20, 60); seed++) {
      const routes = getRoutes(seed), a = spawnTraffic(seed, routes), b = spawnTraffic(seed, routes)
      expect(a.ships.map((t) => t.hull)).toEqual(b.ships.map((t) => t.hull))
      for (const t of a.ships) if (routes[t.route]!.kind === 'trade') count[t.hull] = (count[t.hull] ?? 0) + 1
    }
    expect(Object.keys(count).sort()).toEqual(['cargoA', 'cargoB', 'tow', 'tug'])
    expect(count.cargoA!).toBeGreaterThan(count.tug!) // weights 3 : 2 : 2 : 1
    expect(count.cargoB!).toBeGreaterThan(count.tug!)
  })
  it('the hull is the last draw: ship positions, behaviours and timers equal what the old single-draw spawn gave (the draw after u changes nothing else)', () => {
    // the same spawn with the hull draw skipped must place every ship identically: replay stream(seed, "ship:i") with just one draw
    for (const seed of [1, 2, 3, 12]) {
      const routes = getRoutes(seed), n = Math.max(1, Math.round(T.shipsPerRoute)), tr = spawnTraffic(seed, routes)
      let id = 0
      for (const r of routes) {
        if (r.kind === 'liner') continue
        for (let j = 0; j < n; j++, id++) {
          const u = (j + 0.2 + 0.6 * stream(seed, `ship:${id}`)()) / n, t = tr.ships[id]!
          expect(t.route, `seed ${seed} ship ${id}`).toBe(r.index)
          // which half of the round trip the draw put the ship in is visible in its leg (the slide only moves it along the same leg)
          expect(t.leg, `seed ${seed} ship ${id}`).toBe(u < 0.5 ? 'out' : 'back')
        }
      }
    }
  })
  it('placement and the spawn use the ship\'s own hull: a liner is longer than a tug', () => {
    expect(shipLength('liner')).toBeGreaterThan(shipLength('linerSmall'))
    expect(shipLength('linerSmall')).toBeGreaterThan(shipLength('tow'))
    expect(shipLength('tow')).toBeGreaterThan(shipLength('tug'))
  })
  it('spawnAt takes a hull and a kind: a tow boat on route 0, the big liner on the first liner route', () => {
    const w = getWorld(1)
    expect(spawnAt(w.routes, { route: 0, leg: 'out', fromEnd: 200, hull: 'tow' }).ships[0]!.hull).toBe('tow')
    expect(spawnAt(w.routes, { route: 0, leg: 'out', fromEnd: 200 }).ships[0]!.hull).toBe('cargoA')
    const li = w.routes.findIndex((r) => r.kind === 'liner')
    if (li < 0) { expect(spawnAt(w.routes, { kind: 'liner', leg: 'out', fromEnd: 200 }).ships).toHaveLength(0); return }
    const t = spawnAt(w.routes, { kind: 'liner', leg: 'out', fromEnd: 200 }).ships[0]!
    expect([t.hull, t.route]).toEqual(['liner', li])
  })
  it('a large hull keeps off rocks: a liner and a tow boat sail a whole leg of every route of seeds 1-12 with the hull within 0.3 m of nothing static', () => {
    for (const seed of [1, 2, 3, 5, 7, 12]) {
      const w = getWorld(seed)
      setPads(w.pads)
      try {
        for (const hull of ['liner', 'tow'] as HullKind[]) {
          const r = w.routes[0]
          if (!r) continue
          const tr = spawnAt(w.routes, { route: 0, leg: 'out', fromEnd: r.out.length - 80, hull }), t = tr.ships[0]!
          const props = newPropStream(seed, w.villages.map((v) => v.village)), hash = layered(w.hash, props.hash)
          let overlap = 0
          for (let i = 0; i < 400 * 60 && t.leg === 'out'; i++) {
            if (i % 120 === 0) updatePropStream(props, t.x, t.z, Infinity)
            stepTraffic(tr, { seed, routes: w.routes, hash }, FRAME)
            if (i % 20 === 0) for (const h of hullColliders(t, hull)) for (const o of nearby(hash, h.x, h.z, h.r)) overlap = Math.max(overlap, h.r + o.r - Math.hypot(h.x - o.x, h.z - o.z))
          }
          expect(overlap, `seed ${seed} ${hull}`).toBeLessThanOrEqual(0.3)
        }
      } finally { setPads([]) }
    }
  }, ciTime(120_000))
  it('a tow boat carries its deck load on the out leg and while berthed at the from end, not on the back leg or berthed at the to end; other hulls never carry one', () => {
    const w = getWorld(1), r = w.routes[0]!
    const tow = spawnAt(w.routes, { route: 0, leg: 'out', fromEnd: r.out.length - 100, hull: 'tow' }).ships[0]!
    expect(deckLoaded(tow, w.routes)).toBe(true)
    tow.behaviour = 'berthed'; tow.leg = 'out'; expect(deckLoaded(tow, w.routes)).toBe(true) // waiting to leave
    tow.leg = 'back'; expect(deckLoaded(tow, w.routes)).toBe(false) // unloaded at the far berth
    tow.behaviour = 'cruising'; expect(deckLoaded(tow, w.routes)).toBe(false)
    expect(deckLoaded({ ...tow, hull: 'cargoA', leg: 'out' }, w.routes)).toBe(false)
    // it toggles over a round trip: a tow boat arriving at the end of the out leg flips to the back leg, empty
    const tr = spawnAt(w.routes, { route: 0, leg: 'out', fromEnd: 60, hull: 'tow' }), t = tr.ships[0]!
    expect(deckLoaded(t, w.routes)).toBe(true)
    run(tr, { seed: 1, routes: w.routes }, 18) // (it berths after ~13 s and waits 20 s or more)
    expect(t.behaviour).toBe('berthed'); expect(t.leg).toBe('back'); expect(deckLoaded(t, w.routes)).toBe(false)
  })
})

describe('liners (Q240)', () => {
  const withLiner = (max = 100): number[] => { // (the first seeds of 1-100 with a liner route; stops planning routes once `max` are found)
    const out: number[] = []
    for (let seed = 1; seed <= 100 && out.length < max; seed++) if (getRoutes(seed).some((r) => r.kind === 'liner')) out.push(seed)
    return out
  }
  it('two ships per liner route, the big liner berthed at the from end and the small one at the to end, waiting liners.waitMin..waitMax; trade ships are unchanged', () => {
    const seeds = withLiner(5)
    for (const seed of seeds) {
      const routes = getRoutes(seed), tr = spawnTraffic(seed, routes)
      expect(tr.ships).toHaveLength(shipCount(routes))
      for (const r of routes.filter((x) => x.kind === 'liner')) {
        const ls = tr.ships.filter((t) => t.route === r.index)
        expect(ls.map((t) => t.hull)).toEqual(['liner', 'linerSmall'])
        expect(ls.map((t) => t.behaviour)).toEqual(['berthed', 'berthed'])
        expect(ls.map((t) => t.leg)).toEqual(['out', 'back'])
        for (const t of ls) { expect(t.timer).toBeGreaterThanOrEqual(TUNING.liners.waitMin - 1e-9); expect(t.timer).toBeLessThanOrEqual(TUNING.liners.waitMax + 1e-9) }
      }
    }
  })
  it('a liner anchorage and a trade berth in the same village do not block each other, and two liners never share an anchorage', () => {
    const seed = withLiner(1)[0]
    if (seed === undefined) return // (no liner routes yet: coder B adds them)
    const w = getWorld(seed), li = w.routes.find((r) => r.kind === 'liner')!
    const tr = spawnTraffic(seed, w.routes)
    // a trade ship sitting at the liner's destination village does not hold the liner out
    const trade = tr.ships.find((t) => w.routes[t.route]!.kind === 'trade')!
    const liner = spawnAt(w.routes, { kind: 'liner', leg: 'out', fromEnd: 150 }).ships[0]!
    Object.assign(trade, { behaviour: 'berthed', route: w.routes.findIndex((r) => r.kind === 'trade' && (r.from === li.to || r.to === li.to)) })
    if (trade.route >= 0) {
      trade.leg = w.routes[trade.route]!.from === li.to ? 'out' : 'back'
      const one: Traffic = { ships: [trade, Object.assign(liner, { id: 9 })], tick: 0 }
      let held = false
      run(one, { seed, routes: w.routes }, 60, () => { if (liner.behaviour === 'holding') held = true })
      expect(held).toBe(false)
    }
    // two liners over 15 minutes (SOAK; else 5): never both berthed at one village
    const both = spawnTraffic(seed, w.routes)
    both.ships = both.ships.filter((t) => w.routes[t.route]!.kind === 'liner')
    run(both, { seed, routes: w.routes, hash: w.hash }, tier(300, 900), () => {
      const at = both.ships.filter((t) => t.behaviour === 'berthed').map((t) => (t.leg === 'out' ? w.routes[t.route]!.from : w.routes[t.route]!.to))
      if (new Set(at).size !== at.length) throw new Error('two liners in one anchorage')
    })
  }, ciTime(60_000))
})

describe('colliding with a moving ship', () => {
  const still = { steer: 0, gearDelta: 0, brake: 0 }
  it('a ship sailing into a stopped player is a hit (relative speed) and pushes the player out of the hull', () => {
    const player = newShip(0, 0, 0)
    const npc = { x: 8, z: 0, heading: Math.atan2(1, 0), vx: -8, vz: 0 } // heading: forward = (-sin, -cos) = (-1, 0)
    const h = buildHash(hullColliders({ ...npc, heading: Math.atan2(1, 0) }, 'cargoA'))
    expect(resolveShip(h, player)).toBeGreaterThan(CA.speed * 0.5)
    expect(player.x).toBeLessThan(0) // pushed away from the oncoming ship (it is at +x)
    expect(player.vx).toBeLessThanOrEqual(0.5)
  })
  it('moving along with the ship at its speed (no relative motion) is no hit', () => {
    const player = newShip(0, 0, 0)
    player.vx = -8
    const h = buildHash([{ x: 4.9, z: 0, r: HR, kind: 'ship', vx: -8, vz: 0 }]) // touching, same velocity
    expect(resolveShip(h, player)).toBe(0)
    expect(player.vx).toBeCloseTo(-8, 6)
  })
  it('a static collider still behaves as before (no velocity = at rest)', () => {
    const player = newShip(0, 0, 0)
    player.vx = -8
    const h = buildHash([{ x: -4, z: 0, r: 2, kind: 'rock' }])
    expect(resolveShip(h, player)).toBeGreaterThan(0)
  })
  it('chained() searches every layer; the camera is not pulled in by a ship (freeFraction ignores kind ship)', () => {
    const a = buildHash([{ x: 100, z: 0, r: 5, kind: 'rock' }]), b = buildHash([{ x: 0, z: 100, r: 5, kind: 'prop' }]), c = buildHash([{ x: 0, z: 0, r: 2.8, kind: 'ship' }])
    const h = chained(a, undefined, b, c)!
    expect(h.all).toHaveLength(1); expect(h.extra!.all).toHaveLength(1); expect(h.extra!.extra!.all).toHaveLength(1)
    expect(chained(undefined, undefined)).toBeUndefined()
    expect(chained(a)).toBe(a)
    expect(freeFraction(layered(undefined, c), -20, 5, 0, 20, 5, 0, 0, 1)).toBe(1)
  })
  it('a player stopped on the berth: the arriving ship gives way (it stops short instead of ploughing in), and the hulls never overlap over 40 s', () => {
    const w = getWorld(1), r = w.routes[0]!
    setPads(w.pads)
    try {
      const tr = spawnAt(w.routes, { route: 0, leg: 'back', fromEnd: 90 }), t = tr.ships[0]!
      const player = newShip(r.berthFrom.x, r.berthFrom.z, 0) // sits on the berth; the ship comes in and nudges it
      player.heading = r.berthFrom.heading; player.gear = player.fromGear = 0 // engine idle: it sits there
      let hits = 0, maxImpact = 0
      for (let i = 0; i < 40 * 60; i++) {
        stepTraffic(tr, { seed: 1, routes: w.routes, hash: w.hash, player: { x: player.x, z: player.z, vx: player.vx, vz: player.vz } }, FRAME)
        const h = buildHash(hullColliders(t, t.hull))
        stepShip(player, still, { dx: 0, dz: 0, speed: 0 }, 1, FRAME, h)
        if (player.impact > 0) { hits++; maxImpact = Math.max(maxImpact, player.impact) }
        for (const cc of hullColliders(t, t.hull)) expect(Math.hypot(player.x - cc.x, player.z - cc.z)).toBeGreaterThan(TUNING.collision.hullRadius * 0.5)
      }
      expect(maxImpact).toBeLessThan(0.01) // (the parked player drifts a hair in the wind and may brush the waiting ship's circle: a graze of 0.0003 at most, no hit)
      void hits
      expect(Math.hypot(t.x - r.berthFrom.x, t.z - r.berthFrom.z)).toBeGreaterThan(6) // it did not get to the berth point: the player is there
    } finally { setPads([]) }
  })
})

describe('pinned between a ship and something static', () => {
  /** A stopped player (engine idle, heading along z) at the origin; `statics` on its west; a ship comes from the east at 8 m/s and stops with its bow edge at x = `bowEdge`. Returns the worst overlaps, the number of ticks that reported a hit, and the final x. */
  const pin = (statics: Collider[], bowEdge: number) => {
    const player = newShip(0, 0, 0)
    player.gear = player.fromGear = 0
    const xStop = bowEdge + HO + HR
    let wall = 0, hull = 0, hits = 0
    for (let t = 0; t < 14; t += FRAME) {
      const x = Math.max(xStop, 36 - CA.speed * t), v = x > xStop ? -CA.speed : 0
      const ship = hullColliders({ x, z: 0, heading: Math.PI / 2, vx: v, vz: 0 }, 'cargoA')
      stepShip(player, still, { dx: 0, dz: 0, speed: 0 }, 1, FRAME, buildHash([...statics, ...ship]))
      if (player.impact >= TUNING.collision.rumbleMin) hits++ // (a hit the rumble would play)
      for (const [hx, hz] of [[0, TUNING.collision.hullSpacing], [0, 0], [0, -TUNING.collision.hullSpacing]].map(([a, b]) => [player.x + a!, player.z + b!] as const)) {
        for (const o of ship) hull = Math.max(hull, HR + TUNING.collision.hullRadius - Math.hypot(hx - o.x, hz - o.z))
        for (const o of statics) wall = Math.max(wall, o.r + TUNING.collision.hullRadius - Math.hypot(hx - o.x, hz - o.z))
      }
    }
    return { wall, hull, hits, x: player.x }
  }
  const still = { steer: 0, gearDelta: 0, brake: 0 }
  const row = (x: number): Collider[] => Array.from({ length: 11 }, (_, i) => ({ x, z: -14 + i * 2.8, r: 1.4, kind: 'wall' as const }))
  it('between a village wall row and the ship that does not leave room: the ship wins cleanly (no overlap with its hull), the wall is overlapped by less than the shortfall, and the hit is reported a bounded number of times', () => {
    const r = pin(row(-7), -1.5) // the player needs its edge at -1.5 - 2.2 = x <= -3.7; the wall allows x >= -3.4
    expect(r.hull).toBeLessThan(0.1)
    expect(r.wall).toBeLessThan(0.4) // the shortfall is 0.3 m
    expect(r.hits).toBeLessThanOrEqual(2)
  })
  it('between a rock and the ship: the same', () => {
    const rock: Collider[] = [{ x: -7.5, z: 0, r: 2.6, kind: 'rock' }, { x: -7.5, z: 5, r: 2.6, kind: 'rock' }, { x: -7.5, z: -5, r: 2.6, kind: 'rock' }] // the shortfall is 1.0 m
    const r = pin(rock, -1.5)
    expect(r.hull).toBeLessThan(0.1)
    expect(r.wall).toBeLessThan(1.2)
    expect(r.hits).toBeLessThanOrEqual(2)
  })
  it('with room to spare the ship just bumps the player: one report', () => {
    const r = pin(row(-30), -1.5)
    expect(r.wall).toBe(0)
    expect(r.hits).toBeLessThanOrEqual(2)
    expect(r.hits).toBeGreaterThanOrEqual(1)
  })
  it('the camera is not pulled in by the ship: freeFraction ignores ship colliders (decisions.md), also with the ship between the player and the camera', () => {
    const ship = buildHash(hullColliders({ x: 0, z: 10, heading: 0, vx: 0, vz: 0 }, 'cargoA'))
    expect(freeFraction(ship, 0, 5, 0, 0, 5, 20, 0, 1)).toBe(1)
  })
})

describe('planning', () => {
  it('a rebuild of the same world (second setVillage: resetWorldCache + routes) does not replan, a new seed does', () => {
    getWorld(1).routes
    const n = planCount
    resetWorldCache(); getWorld(1).routes
    resetWorldCache(); getWorld(1).routes
    expect(planCount).toBe(n)
    resetWorldCache(); getWorld(2).routes
    expect(planCount).toBe(n + 1)
    const saved = TUNING.village.padRadius
    try { TUNING.village.padRadius = saved + 1; resetWorldCache(); getWorld(2).routes; expect(planCount).toBe(n + 2) } finally { TUNING.village.padRadius = saved; resetWorldCache() }
  })
})

describe('the trade-ship scenes', () => {
  it('trade-ship: the home ship comes in and is berthed 14 +- 2 s after the scene starts, within 25 m of the player at the dock; only these scenes spawn scripted ships', () => {
    const sc = sceneByName('trade-ship')!
    expect(sc).toBeDefined()
    expect(SCENES.filter((s) => s.traffic).map((s) => s.name)).toEqual(['trade-ship', 'trade-ship-blocked', 'fleet-harbor', 'liner-anchorage', 'skiffs', 'crew-harbor', 'village-docks', 'night-fleet', 'marina-skiff', 'trophy-liner', 'trophy-liner-small', 'nightwatch-keeper', 'homecoming-whole', 'dock-approach-busy'])
    const w = getWorld(sc.seed), tr = spawnAt(w.routes, sc.traffic!.spawn), t = tr.ships[0]!, s = sceneStart(sc)
    expect(tr.ships).toHaveLength(1)
    expect(Math.hypot(t.x - w.routes[0]!.berthFrom.x, t.z - w.routes[0]!.berthFrom.z)).toBeGreaterThan(60) // still some way off at the start
    let at = -1
    for (let i = 0; i < 40 * 60 && at < 0; i++) { stepTraffic(tr, { seed: sc.seed, routes: w.routes, hash: w.hash }, FRAME); if (t.behaviour === 'berthed') at = i * FRAME }
    expect(at).toBeGreaterThan(12); expect(at).toBeLessThan(16)
    expect(Math.hypot(s.x - t.x, s.z - t.z)).toBeLessThan(25)
  })
  it('trade-ship-blocked parks the player on the lane 150 m from the berth, facing along it', () => {
    const sc = sceneByName('trade-ship-blocked')!, w = getWorld(sc.seed), r = w.routes[0]!, s = sceneStart(sc), [x, z] = pointAt(r.back, r.back.length - 150)
    expect(Math.hypot(s.x - x, s.z - z)).toBeLessThan(1e-6)
    expect(Math.hypot(s.vx, s.vz)).toBe(0)
  })
  it('a scene without `traffic` has the usual ships (two per route)', () => {
    expect(sceneByName('noon')!.traffic).toBeUndefined()
  })
})

describe('trade ships give way to rifts and skiffs (reviewer 2026-11-13)', () => {
  /** The closest the ship's centre gets to the point over `seconds` of steering (no player: the full, every-tick model). */
  const closestTo = (seed: number, x: number, z: number, hash: ReturnType<typeof buildHash> | undefined, skiffs: TrafficCtx['skiffs'], seconds = 40): number => {
    const routes = getRoutes(seed), leg = routes[0]!.out
    const tr = spawnAt(routes, { route: 0, leg: 'out', fromEnd: leg.length - 20 })
    const ctx: TrafficCtx = { seed, routes, hash, skiffs }
    let closest = Infinity
    for (let i = 0; i < Math.round(seconds / FRAME); i++) {
      stepTraffic(tr, ctx, FRAME)
      const t = tr.ships[0]!
      closest = Math.min(closest, Math.hypot(t.x - x, t.z - z))
    }
    return closest
  }
  it('a rift circle across the route is steered round (the free ship passes straight through its centre)', () => {
    const seed = 1, leg = getRoutes(seed)[0]!.out, [x, z] = pointAt(leg, 80)
    const rift: Collider = { x, z, r: 6, kind: 'rift' }
    const free = closestTo(seed, x, z, undefined, undefined)
    const blocked = closestTo(seed, x, z, buildHash([rift]), undefined)
    expect(free).toBeLessThan(2)
    expect(blocked).toBeGreaterThan(rift.r)
  })
  it('a skiff on the route is steered round (its circle is a threat to the trader)', () => {
    const seed = 1, leg = getRoutes(seed)[0]!.out, [x, z] = pointAt(leg, 80)
    const skiff = { x, z, heading: 0, vx: 0, vz: 0, hull: 'row' as const }
    const r = HULLS.row.circles[0]!.r
    const free = closestTo(seed, x, z, undefined, undefined)
    const steered = closestTo(seed, x, z, undefined, [skiff])
    expect(free).toBeLessThan(r + 1)
    expect(steered).toBeGreaterThan(r + 2)
  })
})

describe('queue and save robustness (reviewer 2026-11-13)', () => {
  it('a berthed ship leaves within queueLeave seconds while another ship is holding for its berth, and keeps its wait otherwise', () => {
    const w = getWorld(1)
    for (const holdingNearby of [true, false]) {
      const tr = spawnTraffic(1, w.routes), [a, b] = tr.ships as [Trader, Trader]
      tr.ships.length = 2
      Object.assign(a, spawnAt(w.routes, { route: 0, leg: 'out', fromEnd: w.routes[0]!.out.length }).ships[0]!, { id: 0 })
      a.behaviour = 'berthed'; a.timer = 100; a.speed = 0; a.vx = a.vz = 0
      Object.assign(b, spawnAt(w.routes, { route: 0, leg: 'back', fromEnd: 300 }).ships[0]!, { id: 1 })
      b.behaviour = holdingNearby ? 'holding' : 'cruising'
      stepTraffic(tr, { seed: 1, routes: w.routes }, FRAME)
      if (holdingNearby) expect(a.timer).toBeLessThanOrEqual(T.queueLeave)
      else expect(a.timer).toBeGreaterThan(90)
    }
  })
  it('the saved hull order is pinned (append only) and a hull of the wrong role for its route is rejected', () => {
    expect(HULL_KINDS.slice(0, 11)).toEqual(['cargoA', 'cargoB', 'tow', 'tug', 'liner', 'linerSmall', 'row', 'speed', 'fishing', 'sail', 'ghost'])
    expect(HULL_KINDS.slice(11)).toEqual(['canoe', 'pirateMedium', 'pirateSmall', 'sailboat', 'pirateLarge'])
    expect(HULL_KINDS).toHaveLength(Object.keys(HULLS).length)
    const w = getWorld(1), key = trafficKey(1, w.routes), tr = spawnTraffic(1, w.routes)
    const good = encodeTraffic(tr, key)
    expect(decodeTraffic(good, key, w.routes)).toBeDefined()
    const bad = JSON.parse(good) as { ships: number[][] }
    bad.ships[0]![9] = HULL_KINDS.indexOf('row') // a skiff hull on a trade route
    expect(decodeTraffic(JSON.stringify(bad), key, w.routes)).toBeUndefined()
  })
})
