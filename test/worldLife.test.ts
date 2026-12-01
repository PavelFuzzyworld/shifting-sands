// Q793 (Pavel 2026-11-29): traffic follows the docks built and the story stage (src/sim/worldLife.ts, and the ctx pieces it feeds: skiffs, traffic, trains).
import { describe, expect, it } from 'vitest'
import { fillSkiffs, PIER_SPOTS, pierSpot, stepSkiffs, type BigShip, type SkiffCtx } from '../src/sim/skiffs.ts'
import { getWorld } from '../src/sim/world.ts'
import { spawnTraffic, stepTraffic, shipCount, shipIds, trafficKey, type Traffic, type TrafficCtx } from '../src/sim/traffic.ts'
import { stepRiders } from '../src/sim/ownWayHome.ts'
import type { Riding } from '../src/sim/scatter.ts'
import { makeTrainCtx } from '../src/sim/trainWorld.ts'
import { encodeTrains, newTrains, pickDest, stepTrains, wander, type Person } from '../src/sim/trains.ts'
import { TUNING } from '../src/sim/tuning.ts'
import { linerIdle, lifeShare, servedVillages, skiffCount, tradersPerRoute } from '../src/sim/worldLife.ts'

const FRAME = 1 / 60

describe('worldLife: the pure numbers', () => {
  it('servedVillages are the ones with a dock; lifeShare is built / possible', () => {
    const docks = [{ level: 1, max: 3 }, { level: 0, max: 2 }, { level: 2, max: 2 }, { level: 0, max: 1 }]
    expect([...servedVillages(docks)]).toEqual([0, 2])
    expect(lifeShare(docks)).toBeCloseTo(3 / 8)
    expect(lifeShare([])).toBe(1)
    expect(lifeShare([{ level: 9, max: 2 }])).toBe(1) // (never above every dock built)
  })
  it('skiffCount: countMin with no dock .. count with every dock, countSafe after the base', () => {
    const S = TUNING.skiffs
    expect(skiffCount(0, false)).toBe(S.countMin)
    expect(skiffCount(1, false)).toBe(S.count)
    expect(skiffCount(0.5, false)).toBeGreaterThan(S.countMin)
    expect(skiffCount(0.5, false)).toBeLessThan(S.count)
    expect(skiffCount(0, true)).toBe(S.countSafe)
    expect([S.countMin, S.count, S.countSafe]).toEqual([3, 8, 12]) // (Pavel's answer 10)
  })
  it('tradersPerRoute: the default before the base, 3 after it', () => {
    expect(tradersPerRoute(false)).toBeUndefined()
    expect(tradersPerRoute(true)).toBe(3)
    expect(TUNING.traffic.shipsPerRoute).toBe(2)
  })
  it('linerIdle: only a liner route with a village that is not served', () => {
    const w = getWorld(1), liner = w.routes.find((r) => r.kind === 'liner')!, trade = w.routes.find((r) => r.kind === 'trade')!
    expect(linerIdle(new Set([liner.from]))(liner)).toBe(true)
    expect(linerIdle(new Set([liner.from, liner.to]))(liner)).toBe(false)
    expect(linerIdle(new Set())(trade)).toBe(false)
  })
})

describe('skiffs: count and served', () => {
  const ctxFor = (seed: number, extra: Partial<SkiffCtx> = {}): SkiffCtx => {
    const w = getWorld(seed), vil = w.villages[0]!.village
    const bigShips: BigShip[] = spawnTraffic(seed, w.routes).ships.filter((t) => t.behaviour === 'berthed').map((t) => ({ id: t.id, hull: t.hull, x: t.x, z: t.z, heading: t.heading, vx: 0, vz: 0 }))
    return { seed, villages: w.villages.map((q) => q.village), islands: w.islands, bigShips, player: { x: vil.cx + vil.harbor[0] * 150, z: vil.cz + vil.harbor[1] * 150, vx: 0, vz: 0 }, hash: w.hash, tick: 0, ...extra }
  }
  const run = (c: SkiffCtx, seconds: number, n?: number) => { const st = fillSkiffs(c.seed, c); for (let i = 0; i < seconds / FRAME; i++) { c.tick = i; stepSkiffs(st, c, FRAME); n !== undefined && expect(st.skiffs.length).toBeLessThanOrEqual(n) } return st }
  const snap = (st: ReturnType<typeof run>): number[][] => st.skiffs.map((s) => [s.id, s.x, s.z, s.heading, s.speed, s.timer])
  it('with count and served left out, or the full count and every village, the draws are identical', () => {
    const w = getWorld(1), all = new Set(w.villages.map((_, i) => i))
    expect(snap(run(ctxFor(1), 30))).toEqual(snap(run(ctxFor(1, { count: TUNING.skiffs.count, served: all }), 30)))
  })
  it('never holds more than `count`, from the first fill on', () => {
    const st = run(ctxFor(1, { count: 3 }), 90, 3)
    expect(st.skiffs.length).toBeLessThanOrEqual(3)
    expect(fillSkiffs(1, ctxFor(1, { count: 12 })).skiffs.length).toBeGreaterThan(fillSkiffs(1, ctxFor(1, { count: 3 })).skiffs.length)
  })
  it('a village with no dock gets no skiff at its piers: nobody moors or sails to it', () => {
    const w = getWorld(1), served = new Set([0]), c = ctxFor(1, { served })
    const st = fillSkiffs(1, c)
    for (let i = 0; i < 120 / FRAME; i++) {
      c.tick = i; stepSkiffs(st, c, FRAME)
      for (const s of st.skiffs) if (s.target.kind === 'pier') expect(served.has(s.target.village), `skiff ${s.id} bound for village ${s.target.village}`).toBe(true)
    }
    expect(PIER_SPOTS.length).toBeGreaterThan(0)
    expect(pierSpot(w.villages[0]!.village, 0).x).toBeTypeOf('number')
  })
})

describe('traffic: idleLiner and the trader count', () => {
  const ctxFor = (routes: ReturnType<typeof getWorld>['routes'], extra: Partial<TrafficCtx> = {}): TrafficCtx => ({ seed: 1, routes, ...extra })
  const liners = (tr: Traffic, routes: TrafficCtx['routes']) => tr.ships.filter((t) => routes[t.route]!.kind === 'liner')
  it('a berthed liner leaves after its wait; with idleLiner it stays at anchor, and starts again when the idling stops', () => {
    const w = getWorld(1), seconds = TUNING.liners.waitMax + 30
    const free = spawnTraffic(1, w.routes), idle = spawnTraffic(1, w.routes)
    const a = ctxFor(w.routes), b = ctxFor(w.routes, { idleLiner: (r) => r.kind === 'liner' })
    for (let i = 0; i < seconds / FRAME; i++) { stepTraffic(free, a, FRAME); stepTraffic(idle, b, FRAME) }
    expect(liners(free, w.routes).some((t) => t.behaviour !== 'berthed')).toBe(true)
    expect(liners(idle, w.routes).every((t) => t.behaviour === 'berthed')).toBe(true)
    for (let i = 0; i < 20 / FRAME; i++) stepTraffic(idle, a, FRAME)
    expect(liners(idle, w.routes).some((t) => t.behaviour !== 'berthed')).toBe(true)
  })
  it('with idleLiner undefined, or never true, nothing changes', () => {
    const w = getWorld(1), x = spawnTraffic(1, w.routes), y = spawnTraffic(1, w.routes), z = ctxFor(w.routes, { idleLiner: () => false })
    for (let i = 0; i < 60 / FRAME; i++) { stepTraffic(x, ctxFor(w.routes), FRAME); stepTraffic(y, z, FRAME) }
    expect(y.ships.map((t) => [t.x, t.z, t.heading, t.timer])).toEqual(x.ships.map((t) => [t.x, t.z, t.heading, t.timer]))
  })
  it('perRoute: 3 per trade route (ids, count and key follow), the default untouched', () => {
    const w = getWorld(1), trade = w.routes.filter((r) => r.kind === 'trade').length, lin = w.routes.filter((r) => r.kind === 'liner').length
    expect(spawnTraffic(1, w.routes).ships).toHaveLength(2 * trade + 2 * lin)
    expect(spawnTraffic(1, w.routes, undefined, 2).ships.map((t) => [t.id, t.x, t.z])).toEqual(spawnTraffic(1, w.routes).ships.map((t) => [t.id, t.x, t.z]))
    const busy = spawnTraffic(1, w.routes, undefined, 3)
    expect(busy.ships).toHaveLength(3 * trade + 2 * lin)
    expect(shipCount(w.routes, 3)).toBe(busy.ships.length)
    expect(shipIds(w.routes, undefined, 3)).toEqual(busy.ships.map((t) => t.id))
    expect(new Set(busy.ships.map((t) => t.id)).size).toBe(busy.ships.length)
    expect(trafficKey(1, w.routes, undefined, 3)).not.toBe(trafficKey(1, w.routes))
    expect(trafficKey(1, w.routes, undefined, 2)).toBe(trafficKey(1, w.routes))
  })
  it('with every trade route dormant the ids still differ between 2 and 3 a route (the liners shift), so the respawn is decided by ids', () => {
    const w = getWorld(1), dormant = () => true
    const two = shipIds(w.routes, dormant), three = shipIds(w.routes, dormant, 3)
    expect(three).toHaveLength(two.length)
    expect(three).not.toEqual(two)
  })
  it('riders are not lost when the traffic is respawned for the busier world: each is still riding, home or waiting', () => {
    const w = getWorld(1), before = spawnTraffic(1, w.routes), after = spawnTraffic(1, w.routes, undefined, 3)
    const riding: Riding[] = before.ships.filter((t) => w.routes[t.route]!.kind === 'trade').map((t, i) => {
      const r = w.routes[t.route]!
      return { id: i, ship: t.id, route: t.route, from: t.leg === 'out' ? r.from : r.to, to: t.leg === 'out' ? r.to : r.from }
    })
    const res = stepRiders([], riding, after.ships, w.routes, undefined, () => 0)
    const seen = new Set<number>([...res.riding.map((r) => r.id), ...res.waiting.map((q) => q.id), ...res.events.filter((e) => e.type === 'home' || e.type === 'arrived').map((e) => e.id)])
    expect(riding.length).toBeGreaterThan(0)
    expect(seen.size).toBe(riding.length)
    // where they end up: still riding means the ship of that id exists on the same route; the others stand ashore at the village they were bound for
    for (const r of res.riding) { const sh = after.ships.find((q) => q.id === r.ship)!; expect(sh.route).toBe(r.route) }
    for (const q of res.waiting) expect(riding.find((r) => r.id === q.id)!.to).toBe(q.vi)
    for (const e of res.events) if (e.type === 'arrived') expect(riding.find((r) => r.id === e.id)!.to).toBe(e.vi)
  })
})

describe('trains: served villages', () => {
  const ctx = makeTrainCtx(getWorld(1))
  const person = (rng: number): Person => ({ loc: 0, at: 0, dest: 1, tr: 0, to: 0, d: 0, t: 0, rng, model: 'a' as never })
  it('pickDest and wander choose a served village, with a fallback to the old choice when none fits', () => {
    for (let k = 1; k < 30; k++) {
      const p = person(k * 7919)
      expect([2, 3]).toContain(pickDest(p, 5, 0, [], new Set([0, 2, 3])))
      const q = person(k * 104729); q.rv = [2]
      expect(wander(q, 5, new Set([0, 2, 3]))).toBe(3)
    }
    expect(pickDest(person(5), 5, 0, [], new Set([0]))).not.toBe(0) // (nothing else is served: the old choice)
    const a = person(42), b = person(42)
    expect(pickDest(a, 5, 0, [])).toBe(pickDest(b, 5, 0, [], new Set([0, 1, 2, 3, 4]))) // (all served: the same draw)
  })
  it('a runner at an unserved village stays at its pier; everything else is as before when every village is served', () => {
    const n = ctx.world.villages.length, all = new Set(Array.from({ length: n }, (_, i) => i))
    const plain = newTrains(ctx), every = newTrains({ ...ctx, served: all })
    const c1 = { ...ctx }, c2 = { ...ctx, served: all }
    for (let i = 0; i < 30 * 60; i++) { stepTrains(plain, c1, FRAME); stepTrains(every, c2, FRAME) }
    expect(JSON.stringify(encodeTrains(every))).toBe(JSON.stringify(encodeTrains(plain)))
    const st = newTrains({ ...ctx, served: new Set([0, 1]) }), c3 = { ...ctx, served: new Set([0, 1]) }
    for (let i = 0; i < 240 * 60; i++) stepTrains(st, c3, FRAME)
    for (const r of st.runners) if (r.vi > 1) expect(r.ph, `runner ${r.vi}`).toBe(0)
    for (const p of st.pass) if (p.loc === 0 && p.at <= 1) expect([0, 1]).toContain(p.dest)
  })
  it('a person at a served village who wants an unserved one picks again, exactly once', () => {
    const served = new Set([0, 1]), c = { ...ctx, served }, st = newTrains(c)
    const p = st.pass[0]!
    p.loc = 0; p.at = 0; p.dest = 3; p.site = undefined
    const rng0 = p.rng
    stepTrains(st, c, FRAME)
    expect(served.has(p.dest)).toBe(true)
    expect(p.dest).not.toBe(p.at)
    const rng1 = p.rng
    expect(rng1).not.toBe(rng0)
    stepTrains(st, c, FRAME)
    expect(p.rng).toBe(rng1) // (no second draw: it is satisfied)
  })
  it('a rescued traveller (site) whose home has no dock keeps travelling (no thrash) and gets home once the dock is built', () => {
    const served = new Set([0, 1]), c = { ...ctx, served }, st = newTrains(c)
    const p = st.pass[0]!
    p.loc = 0; p.at = 0; p.dest = 3; p.site = 77; p.rv = undefined
    for (const o of st.pass) if (o !== p) { o.loc = 0; o.at = 1; o.dest = 0 }
    let changes = 0, last = `${p.loc}:${p.at}`
    const DT = 0.25, TRAVEL = 900, HOME = 3600 // (seconds of coarse steps: the travelling stretch, and the limit for getting home once the dock is built)
    for (let i = 0; i < TRAVEL / DT; i++) {
      stepTrains(st, c, DT)
      const k = `${p.loc}:${p.at}`; if (k !== last) { changes++; last = k }
      expect(p.dest).toBe(3)
      expect(p.loc === 0 && p.at === 3).toBe(false)
    }
    expect(changes, 'it travels').toBeGreaterThan(0)
    expect(changes, 'no thrashing every tick').toBeLessThan(TRAVEL / 2) // (a state change at most every 2 s)
    expect(st.pass).toHaveLength(TUNING.trains.passengers)
    served.add(3)
    let home = -1
    for (let i = 0; i < HOME / DT && home < 0; i++) { stepTrains(st, c, DT); if (p.loc === 0 && p.at === 3) home = i * DT }
    expect(home, 'home after the dock is built').toBeGreaterThanOrEqual(0)
  }, 120000)
})
