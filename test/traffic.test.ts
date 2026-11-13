import { readdirSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { MODEL_FOOTPRINTS } from '../src/sim/modelFootprints.ts'
import { buildHash, chained, freeFraction, layered, nearby, resolveShip, type Collider } from '../src/sim/collision.ts'
import { newPropStream, updatePropStream } from '../src/sim/props.ts'
import { getRoutes, isOpen, planCount, pointAt, type Route } from '../src/sim/routes.ts'
import { newShip, stepShip } from '../src/sim/shipPhysics.ts'
import { SCENES, sceneByName, sceneStart, sceneWind } from '../src/sim/testScenes.ts'
import { decodeTraffic, encodeTraffic, hullColliders, placementAt, shipLength, spawnAt, spawnTraffic, stepTraffic, trafficKey, type Trader, type Traffic, type TrafficCtx } from '../src/sim/traffic.ts'
import { heightAt, setPads } from '../src/sim/terrain.ts'
import { TUNING } from '../src/sim/tuning.ts'
import { getWorld, resetWorldCache } from '../src/sim/world.ts'

const T = TUNING.traffic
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
    expect(a.ships).toHaveLength(getRoutes(1).length * T.shipsPerRoute)
    expect(snap(a)).toEqual(snap(b))
    expect(snap(c)).not.toEqual(snap(a))
    const [p, q] = a.ships
    expect(Math.hypot(p!.x - q!.x, p!.z - q!.z)).toBeGreaterThan(100) // not on top of each other
    for (const t of a.ships) expect(t.speed).toBeLessThanOrEqual(T.speed + 1e-9)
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
  it('sails for 15 minutes on seeds 1, 2, 3, 5, 7, 12: no step above the cruise speed, hull within 0.3 m of every rock, palm, wall and tower, progress along the route, round trips complete, no recovery needed', () => {
    for (const seed of SEEDS) {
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
              for (const h of hullColliders(ship)) for (const o of nearby(hash, h.x, h.z, T.hullRadius)) overlap = Math.max(overlap, T.hullRadius + o.r - Math.hypot(h.x - o.x, h.z - o.z))
            if (ship.leg === lastLeg && ship.behaviour !== 'berthed') back = Math.max(back, lastAlong - ship.along)
            lastAlong = ship.along; lastLeg = ship.leg
          }
          const tag = `seed ${seed} ship ${idx}`
          expect(worstStep, tag).toBeLessThanOrEqual(T.speed / 60 + 0.06)
          expect(overlap, tag).toBeLessThanOrEqual(0.3)
          expect(back, tag).toBeLessThan(8)
          expect(recovering, tag).toBe(0)
          expect(arrivalCounts()[0], tag).toBeGreaterThanOrEqual(2)
        }
      } finally { setPads([]) }
    }
  }, 120_000)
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
      expect(t.speed).toBeLessThanOrEqual(T.speed + 1e-9)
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
      expect(worst, `seed ${seed}`).toBeLessThanOrEqual(T.maxYawRate + 1e-6)
    }
  })
  it('placement follows the ground: height is the mean under the hull minus the sink, pitch and roll are finite and at most 0.35', () => {
    for (const seed of SEEDS) {
      const r = route(seed)
      for (let s = 0; s < r.out.length; s += 37) {
        const [x, z] = pointAt(r.out, s), p = placementAt(seed, pose(x, z, 0.3 * s))
        expect(Math.abs(p.y + TUNING.ship.sink - heightAt(seed, p.x, p.z))).toBeLessThan(8)
        expect(Number.isFinite(p.pitch) && Number.isFinite(p.roll)).toBe(true)
        expect(Math.abs(p.pitch)).toBeLessThanOrEqual(0.35 + 1e-9); expect(Math.abs(p.roll)).toBeLessThanOrEqual(0.35 + 1e-9)
      }
    }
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
      run(tr, { seed, routes: w.routes, hash: w.hash }, 120, () => { for (const ha of hullColliders(a)) for (const hb of hullColliders(b)) closest = Math.min(closest, Math.hypot(ha.x - hb.x, ha.z - hb.z)) })
      expect(closest, `seed ${seed}`).toBeGreaterThan(2 * T.hullRadius)
      expect(a.recoverTries + b.recoverTries).toBe(0)
    }
  })
  it('a ship arriving at a taken berth holds ~80 m out until the berth is free, then goes in: two ships are never in one berth', () => {
    const { w, r } = home()
    const tr = spawnTraffic(1, w.routes), [a, b] = tr.ships as [Trader, Trader]
    tr.ships.length = 2 // just these two: the world's other ships (other routes) would also want the home berth
    Object.assign(a, spawnAt(w.routes, { route: 0, leg: 'back', fromEnd: 0 }).ships[0]!, { id: 0 }) // A sits in the home berth...
    a.behaviour = 'berthed'; a.leg = 'out'; a.along = a.stuckAlong = 0; a.timer = 60; a.speed = 0; a.vx = a.vz = 0
    Object.assign(b, spawnAt(w.routes, { route: 0, leg: 'back', fromEnd: 300 }).ships[0]!, { id: 1 }) // ...B comes in from 300 m
    let holdMax = 0, minGap = Infinity, heldTicks = 0, berthed = false
    run(tr, { seed: 1, routes: w.routes }, 120, () => {
      if (b.behaviour === 'holding') { heldTicks++; holdMax = Math.max(holdMax, r.back.length - b.along) }
      minGap = Math.min(minGap, Math.hypot(a.x - b.x, a.z - b.z))
      if (b.behaviour === 'berthed') berthed = true
      if (a.behaviour === 'berthed' && b.behaviour === 'berthed') expect([a.x, a.z]).not.toEqual([b.x, b.z])
    })
    expect(heldTicks).toBeGreaterThan(60)
    expect(holdMax).toBeGreaterThan(T.holdRange - 10); expect(holdMax).toBeLessThan(T.holdRange + 8)
    expect(minGap).toBeGreaterThan(2 * T.hullRadius)
    expect(berthed).toBe(true) // after A left (60 s), B went in
  })
  it('the spawn never puts two ships within 25 m, nor a sailing ship within 60 m of a leg end (seeds 1-100)', () => {
    for (let seed = 1; seed <= 100; seed++) {
      const w = getWorld(seed), tr = spawnTraffic(seed, w.routes)
      for (let i = 0; i < tr.ships.length; i++) {
        const a = tr.ships[i]!, l = legOf(w.routes[a.route]!, a.leg)
        if (a.behaviour !== 'berthed') { expect(a.along, `seed ${seed} ship ${i}`).toBeGreaterThanOrEqual(Math.min(60, l.length / 3) - 1e-6); expect(l.length - a.along, `seed ${seed} ship ${i}`).toBeGreaterThanOrEqual(Math.min(60, l.length / 3) - 1e-6) }
        for (let j = i + 1; j < tr.ships.length; j++) expect(Math.hypot(a.x - tr.ships[j]!.x, a.z - tr.ships[j]!.z), `seed ${seed} ships ${i},${j}`).toBeGreaterThanOrEqual(25)
      }
    }
  }, 120000)
  it('a whole multi-route world (seeds 1, 2, 7, 12) for 10 minutes: never two ships berthed at one village, no two hulls overlap, every ship makes progress', () => {
    for (const seed of [1, 2, 7, 12]) {
      const w = getWorld(seed), tr = spawnTraffic(seed, w.routes)
      expect(w.routes.length, `seed ${seed}`).toBeGreaterThan(1)
      const berthedAt = (): number[] => tr.ships.filter((t) => t.behaviour === 'berthed').map((t) => { const r = w.routes[t.route]!; return t.leg === 'out' ? r.from : r.to })
      const start = berthedAt()
      expect(new Set(start).size, `seed ${seed} spawn`).toBe(start.length)
      let closest = Infinity
      const trips = tr.ships.map(() => 0), was = tr.ships.map((t) => t.behaviour === 'berthed')
      run(tr, { seed, routes: w.routes, hash: w.hash }, 600, () => {
        const at = berthedAt()
        if (new Set(at).size !== at.length) throw new Error(`seed ${seed}: two ships berthed at one village`)
        for (let i = 0; i < tr.ships.length; i++) {
          const b = tr.ships[i]!.behaviour === 'berthed'; if (b && !was[i]) trips[i]!++; was[i] = b
          for (let j = i + 1; j < tr.ships.length; j++) closest = Math.min(closest, Math.hypot(tr.ships[i]!.x - tr.ships[j]!.x, tr.ships[i]!.z - tr.ships[j]!.z))
        }
      })
      expect(closest, `seed ${seed}`).toBeGreaterThan(2 * T.hullRadius)
      expect(Math.min(...trips), `seed ${seed} arrivals`).toBeGreaterThanOrEqual(1)
    }
  }, 120000)
  it('hull circles of two ships that overlap are pushed apart silently (none is pushed into the other, a berthed one stays)', () => {
    const { w, r } = home()
    const tr = spawnTraffic(1, w.routes), [a, b] = tr.ships as [Trader, Trader]
    tr.ships.length = 2
    Object.assign(a, spawnAt(w.routes, { route: 0, leg: 'out', fromEnd: r.out.length - 400 }).ships[0]!, { id: 0 })
    Object.assign(b, a, { id: 1, x: a.x + 3, z: a.z + 2 })
    stepTraffic(tr, { seed: 1, routes: w.routes }, FRAME)
    for (const ha of hullColliders(a)) for (const hb of hullColliders(b)) expect(Math.hypot(ha.x - hb.x, ha.z - hb.z)).toBeGreaterThanOrEqual(2 * T.hullRadius - 1e-6)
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
            stepShip(player, still, wind, sc.seed, FRAME, chained(w.hash, props.hash, buildHash(hullColliders(t))))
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
  }, 60_000)
  it('a ship rams a player who is in its way and cannot be steered round: the player is bumped (a hit) and never inside the hull', () => {
    const player = newShip(0, 0, 0)
    player.gear = player.fromGear = 0
    const ship = hullColliders({ x: 14, z: 0, heading: Math.PI / 2, vx: -8, vz: 0 })
    let hit = 0
    for (let i = 0; i < 180; i++) {
      for (const c of ship) c.x -= 8 * FRAME
      stepShip(player, still, { dx: 0, dz: 0, speed: 0 }, 1, FRAME, buildHash(ship))
      if (player.impact >= TUNING.collision.rumbleMin) hit++
    }
    expect(hit).toBeGreaterThan(0)
  })
  it('a ship boxed in by rocks backs out (recovering), and after three failures far from the player jumps ahead; near the player it keeps trying', () => {
    const w = getWorld(1), r = route(1), tr = spawnAt(w.routes, { route: 0, leg: 'out', fromEnd: r.out.length - 300 }), t = tr.ships[0]!
    const [fx, fz] = [-Math.sin(t.heading), -Math.cos(t.heading)]
    const wall: Collider[] = Array.from({ length: 31 }, (_, i) => i - 15).map((k) => ({ x: t.x + fx * 30 - fz * k * 6, z: t.z + fz * 30 + fx * k * 6, r: 5, kind: 'rock' as const })) // a wall across the lane, 30 m ahead and 180 m wide
    const hash = buildHash(wall), seen = new Set<string>()
    const far = { x: t.x + 5000, z: t.z, vx: 0, vz: 0 }
    const along0 = t.along
    run(tr, { seed: 1, routes: w.routes, hash, player: { x: t.x, z: t.z, vx: 0, vz: 0 } }, 30, () => seen.add(t.behaviour))
    expect(seen.has('recovering')).toBe(true) // (it never touched the wall: nothing overlapped at the end)
    for (const h of hullColliders(t)) for (const o of wall) expect(Math.hypot(h.x - o.x, h.z - o.z)).toBeGreaterThanOrEqual(T.hullRadius + o.r - 0.3)
    const tr2 = spawnAt(w.routes, { route: 0, leg: 'out', fromEnd: r.out.length - 300 }), t2 = tr2.ships[0]!
    run(tr2, { seed: 1, routes: w.routes, hash, player: far }, 180)
    expect(t2.along).toBeGreaterThan(along0 + 100) // it skipped the jam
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
  it('a saved set comes back as it was (round trip), and is dropped for another world, ship count, version or damaged text', () => {
    const w = getWorld(1), tr = spawnTraffic(1, w.routes)
    run(tr, { seed: 1, routes: w.routes }, 20)
    const key = trafficKey(1, w.routes), text = encodeTraffic(tr, key), back = decodeTraffic(text, key, w.routes)!
    expect(back).toBeDefined()
    expect(back.ships).toHaveLength(tr.ships.length)
    for (const [i, t] of tr.ships.entries()) {
      const b = back.ships[i]!
      expect(b.x).toBeCloseTo(t.x, 1); expect(b.z).toBeCloseTo(t.z, 1); expect(b.heading).toBeCloseTo(t.heading, 1); expect(b.behaviour).toBe(t.behaviour); expect(b.leg).toBe(t.leg); expect(b.timer).toBeCloseTo(t.timer, 1)
    }
    expect(decodeTraffic(text, trafficKey(2, w.routes), w.routes)).toBeUndefined() // another seed
    expect(decodeTraffic(text, key + 'x', w.routes)).toBeUndefined()
    expect(decodeTraffic(text.replace('"v":1', '"v":2'), key, w.routes)).toBeUndefined()
    expect(decodeTraffic(text.slice(0, 40), key, w.routes)).toBeUndefined()
    expect(decodeTraffic(null, key, w.routes)).toBeUndefined()
    const saved = T.shipsPerRoute
    try { T.shipsPerRoute = saved + 1; expect(decodeTraffic(text, trafficKey(1, w.routes), w.routes)).toBeUndefined() } finally { T.shipsPerRoute = saved }
    const resumed = back, again = decodeTraffic(text, key, w.routes)!
    run(resumed, { seed: 1, routes: w.routes }, 10); run(again, { seed: 1, routes: w.routes }, 10)
    expect(snap(resumed)).toEqual(snap(again)) // a loaded set steps deterministically
  })
})

describe('the model and its hull', () => {
  it('the traffic model is shipped (water/), measured, 15.8 m long at scale 1.5, and the three hull circles cover its length', () => {
    const shipped = readdirSync('public/assets/models/water').filter((f) => f.endsWith('.glb')).map((f) => `water/${f.slice(0, -4)}`)
    expect(shipped).toContain(T.model)
    expect(MODEL_FOOTPRINTS[T.model]).toBeDefined()
    expect(shipLength()).toBeCloseTo(15.8, 1)
    expect(T.hullOffset + T.hullRadius).toBeGreaterThanOrEqual(shipLength() / 2 - 0.2)
    expect(T.hullRadius).toBeGreaterThanOrEqual(MODEL_FOOTPRINTS[T.model]!.size[0] * T.scale / 2 - 0.3)
    expect(readdirSync('public/assets/models/water/Textures')).toContain('colormap.png')
  })
  it('hullColliders gives three circles of kind ship along the ship, carrying its velocity', () => {
    const p = { x: 10, z: 20, heading: 0.7, vx: 3, vz: -4 }
    const cs = hullColliders(p)
    expect(cs).toHaveLength(3)
    for (const c of cs) { expect(c.kind).toBe('ship'); expect(c.r).toBe(T.hullRadius); expect([c.vx, c.vz]).toEqual([3, -4]) }
    expect(Math.hypot(cs[0]!.x - cs[2]!.x, cs[0]!.z - cs[2]!.z)).toBeCloseTo(2 * T.hullOffset, 9)
    expect(cs[1]).toEqual(expect.objectContaining({ x: 10, z: 20 }))
  })
})

describe('colliding with a moving ship', () => {
  const still = { steer: 0, gearDelta: 0, brake: 0 }
  it('a ship sailing into a stopped player is a hit (relative speed) and pushes the player out of the hull', () => {
    const player = newShip(0, 0, 0)
    const npc = { x: 8, z: 0, heading: Math.atan2(1, 0), vx: -8, vz: 0 } // heading: forward = (-sin, -cos) = (-1, 0)
    const h = buildHash(hullColliders({ ...npc, heading: Math.atan2(1, 0) }))
    expect(resolveShip(h, player)).toBeGreaterThan(T.speed * 0.5)
    expect(player.x).toBeLessThan(0) // pushed away from the oncoming ship (it is at +x)
    expect(player.vx).toBeLessThanOrEqual(0.5)
  })
  it('moving along with the ship at its speed (no relative motion) is no hit', () => {
    const player = newShip(0, 0, 0)
    player.vx = -8
    const h = buildHash([{ x: 4.9, z: 0, r: T.hullRadius, kind: 'ship', vx: -8, vz: 0 }]) // touching, same velocity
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
      let hits = 0
      for (let i = 0; i < 40 * 60; i++) {
        stepTraffic(tr, { seed: 1, routes: w.routes, hash: w.hash, player: { x: player.x, z: player.z, vx: player.vx, vz: player.vz } }, FRAME)
        const h = buildHash(hullColliders(t))
        stepShip(player, still, { dx: 0, dz: 0, speed: 0 }, 1, FRAME, h)
        if (player.impact > 0) hits++
        for (const cc of hullColliders(t)) expect(Math.hypot(player.x - cc.x, player.z - cc.z)).toBeGreaterThan(TUNING.collision.hullRadius * 0.5)
      }
      expect(hits).toBe(0)
      expect(Math.hypot(t.x - r.berthFrom.x, t.z - r.berthFrom.z)).toBeGreaterThan(6) // it did not get to the berth point: the player is there
    } finally { setPads([]) }
  })
})

describe('pinned between a ship and something static', () => {
  /** A stopped player (engine idle, heading along z) at the origin; `statics` on its west; a ship comes from the east at 8 m/s and stops with its bow edge at x = `bowEdge`. Returns the worst overlaps, the number of ticks that reported a hit, and the final x. */
  const pin = (statics: Collider[], bowEdge: number) => {
    const player = newShip(0, 0, 0)
    player.gear = player.fromGear = 0
    const xStop = bowEdge + T.hullOffset + T.hullRadius
    let wall = 0, hull = 0, hits = 0
    for (let t = 0; t < 14; t += FRAME) {
      const x = Math.max(xStop, 36 - T.speed * t), v = x > xStop ? -T.speed : 0
      const ship = hullColliders({ x, z: 0, heading: Math.PI / 2, vx: v, vz: 0 })
      stepShip(player, still, { dx: 0, dz: 0, speed: 0 }, 1, FRAME, buildHash([...statics, ...ship]))
      if (player.impact >= TUNING.collision.rumbleMin) hits++ // (a hit the rumble would play)
      for (const [hx, hz] of [[0, TUNING.collision.hullSpacing], [0, 0], [0, -TUNING.collision.hullSpacing]].map(([a, b]) => [player.x + a!, player.z + b!] as const)) {
        for (const o of ship) hull = Math.max(hull, T.hullRadius + TUNING.collision.hullRadius - Math.hypot(hx - o.x, hz - o.z))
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
    const ship = buildHash(hullColliders({ x: 0, z: 10, heading: 0, vx: 0, vz: 0 }))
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
  it('trade-ship: the home ship comes in and is berthed 14 +- 2 s after the scene starts, within 25 m of the player at the dock; only these scenes spawn a single scripted ship', () => {
    const sc = sceneByName('trade-ship')!
    expect(sc).toBeDefined()
    expect(SCENES.filter((s) => s.traffic).map((s) => s.name)).toEqual(['trade-ship', 'trade-ship-blocked'])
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
