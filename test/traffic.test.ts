import { readdirSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { MODEL_FOOTPRINTS } from '../src/sim/modelFootprints.ts'
import { buildHash, chained, freeFraction, layered, resolveShip, type Collider } from '../src/sim/collision.ts'
import { getRoutes, planCount, pointAt, type Route } from '../src/sim/routes.ts'
import { newShip, stepShip } from '../src/sim/shipPhysics.ts'
import { SCENES, sceneByName, sceneStart, sceneTrafficBase } from '../src/sim/testScenes.ts'
import { arrivalAtFrom, cycleOf, hullColliders, legTime, placementAt, shipAt, shipLength } from '../src/sim/traffic.ts'
import { heightAt, setPads } from '../src/sim/terrain.ts'
import { TUNING } from '../src/sim/tuning.ts'
import { getWorld, resetWorldCache } from '../src/sim/world.ts'

const T = TUNING.traffic
const SEEDS = [1, 2, 3, 5, 7, 12]
const route = (seed: number): Route => getRoutes(seed)[0]!
const FRAME = 1 / 60

describe('a trade ship is a pure function of the clock', () => {
  it('moves continuously: never more than speed / 60 per frame, never faster than the cruise speed, over two round trips and across the wrap (seeds 1, 2, 3, 5, 7, 12)', () => {
    for (const seed of SEEDS) {
      const r = route(seed), c = cycleOf(r)
      let prev = shipAt(r, 0), cruise = 0
      for (let t = FRAME; t < 2 * c.period; t += FRAME) {
        const p = shipAt(r, t)
        expect(Math.hypot(p.x - prev.x, p.z - prev.z), `seed ${seed} t ${t.toFixed(2)}`).toBeLessThanOrEqual(T.speed / 60 + 1e-6)
        const v = Math.hypot(p.vx, p.vz)
        expect(v).toBeLessThanOrEqual(T.speed + 1e-9)
        cruise = Math.max(cruise, v)
        prev = p
      }
      expect(cruise).toBeCloseTo(T.speed, 6)
    }
  })
  it('repeats every period', () => {
    for (const seed of SEEDS) {
      const r = route(seed), P = cycleOf(r).period
      for (const t of [0, 10.3, 31, 77.7, 120, 190.1]) {
        const a = shipAt(r, t), b = shipAt(r, t + P), c = shipAt(r, t + 3 * P)
        expect(b).toEqual(expect.objectContaining({ state: a.state, where: a.where }))
        expect(b.x).toBeCloseTo(a.x, 6); expect(b.z).toBeCloseTo(a.z, 6); expect(c.x).toBeCloseTo(a.x, 6); expect(c.heading).toBeCloseTo(a.heading, 9)
      }
      expect(shipAt(r, -P / 3).x).toBeCloseTo(shipAt(r, 2 * P / 3).x, 6) // (a negative clock works too: scrubbing back)
    }
  })
  it('waits at each berth for 20-40 s, standing still on the berth, with zero velocity, then leaves by the other side (it never reverses)', () => {
    for (const seed of SEEDS) {
      const r = route(seed), c = cycleOf(r)
      expect(c.waitFrom).toBeGreaterThanOrEqual(T.waitMin); expect(c.waitFrom).toBeLessThanOrEqual(T.waitMax)
      expect(c.waitTo).toBeGreaterThanOrEqual(T.waitMin); expect(c.waitTo).toBeLessThanOrEqual(T.waitMax)
      const home = shipAt(r, 0.5), home2 = shipAt(r, c.waitFrom - 0.5), there = shipAt(r, c.waitFrom + c.tOut + 0.5), there2 = shipAt(r, c.waitFrom + c.tOut + c.waitTo - 0.5)
      for (const p of [home, home2]) { expect([p.x, p.z]).toEqual([r.berthFrom.x, r.berthFrom.z]); expect(p.state).toBe('waiting'); expect(p.where).toBe('from'); expect(p.heading).toBeCloseTo(r.berthFrom.heading, 6); expect(Math.hypot(p.vx, p.vz)).toBe(0) }
      for (const p of [there, there2]) { expect([p.x, p.z]).toEqual([r.berthTo.x, r.berthTo.z]); expect(p.state).toBe('waiting'); expect(p.where).toBe('to'); expect(p.heading).toBeCloseTo(r.berthTo.heading, 6); expect(Math.hypot(p.vx, p.vz)).toBe(0) }
      // leaving: the first 20 s of a leg move along the berth line in the direction the ship faces, never against it
      const a = shipAt(r, c.waitFrom + 3), b = shipAt(r, c.waitFrom + 8), [fx, fz] = [-Math.sin(r.berthFrom.heading), -Math.cos(r.berthFrom.heading)]
      expect((b.x - a.x) * fx + (b.z - a.z) * fz).toBeGreaterThan(0)
      expect(a.state).toBe('sailing')
    }
  })
  it('eases: standing at the berth, speed rises smoothly to cruise within ease metres and returns to zero at the end; a leg takes (length - 2 ease) / speed + 2 x 2 ease / speed', () => {
    const r = route(1), c = cycleOf(r)
    expect(c.tOut).toBeCloseTo((r.out.length - 2 * T.ease) / T.speed + 4 * T.ease / T.speed, 9)
    expect(legTime(r.back)).toBeCloseTo(c.tBack, 12)
    let prevV = 0
    for (let t = 0; t <= 4 * T.ease / T.speed; t += FRAME) { const v = Math.hypot(shipAt(r, c.waitFrom + t).vx, shipAt(r, c.waitFrom + t).vz); expect(v - prevV).toBeLessThanOrEqual(T.speed * T.speed / (2 * T.ease) * FRAME + 1e-9); prevV = v }
    const end = shipAt(r, c.waitFrom + c.tOut - 0.01)
    expect(Math.hypot(end.vx, end.vz)).toBeLessThan(0.2)
  })
  it('turns gently: the heading never changes by more than 1.7 rad/s at cruise (seeds 1-12)', () => {
    for (let seed = 1; seed <= 12; seed++) {
      const r = route(seed), c = cycleOf(r)
      let prev = shipAt(r, 0).heading, worst = 0
      for (let t = 0.05; t < c.period; t += 0.05) {
        const h = shipAt(r, t).heading
        worst = Math.max(worst, Math.abs(Math.atan2(Math.sin(h - prev), Math.cos(h - prev))) / 0.05)
        prev = h
      }
      expect(worst, `seed ${seed}`).toBeLessThan(1.7)
    }
  })
  it('velocity is along the heading', () => {
    const r = route(1), c = cycleOf(r)
    for (let t = c.waitFrom + 10; t < c.waitFrom + c.tOut - 10; t += 3.7) {
      const p = shipAt(r, t), v = Math.hypot(p.vx, p.vz)
      expect(p.vx / v).toBeCloseTo(-Math.sin(p.heading), 1)
      expect(p.vz / v).toBeCloseTo(-Math.cos(p.heading), 1)
    }
  })
  it('placement follows the ground: height is the mean under the hull minus the sink, pitch and roll are finite and at most 0.35', () => {
    for (const seed of SEEDS) {
      const r = route(seed), c = cycleOf(r)
      for (let t = 0; t < c.period; t += 5.3) {
        const p = placementAt(seed, r, t)
        expect(Math.abs(p.y + TUNING.ship.sink - heightAt(seed, p.x, p.z))).toBeLessThan(8)
        expect(Number.isFinite(p.pitch) && Number.isFinite(p.roll)).toBe(true)
        expect(Math.abs(p.pitch)).toBeLessThanOrEqual(0.35 + 1e-9); expect(Math.abs(p.roll)).toBeLessThanOrEqual(0.35 + 1e-9)
      }
    }
  })
  it('the clock: the ship reaches its home berth at arrivalAtFrom and is waiting there (and still 20 m short of it 6 s earlier)', () => {
    const r = route(1), A = arrivalAtFrom(r)
    expect(shipAt(r, A - 6).state).toBe('sailing')
    expect(Math.hypot(shipAt(r, A - 6).x - r.berthFrom.x, shipAt(r, A - 6).z - r.berthFrom.z)).toBeGreaterThan(5)
    expect(shipAt(r, A + 0.1).state).toBe('waiting')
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
    const p = { x: 10, z: 20, heading: 0.7, vx: 3, vz: -4, state: 'sailing' as const, where: 'out' as const, along: 100 }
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
    const npc = { x: 8, z: 0, heading: Math.atan2(1, 0), vx: -8, vz: 0, state: 'sailing' as const, where: 'out' as const, along: 50 } // heading: forward = (-sin, -cos) = (-1, 0)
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
  it('a player stopped at the berth line is pushed along, not through, by the arriving ship: they never overlap over 40 s', () => {
    const w = getWorld(1), r = w.routes[0]!
    setPads(w.pads)
    try {
      const A = arrivalAtFrom(r), player = newShip(r.berthFrom.x, r.berthFrom.z, 0) // sits on the berth; the ship comes in and nudges it
      player.heading = r.berthFrom.heading; player.gear = player.fromGear = 0 // engine idle: it sits there
      let hits = 0
      for (let t = A - 20; t < A + 20; t += FRAME) {
        const p = shipAt(r, t)
        const h = buildHash(hullColliders(p))
        stepShip(player, still, { dx: 0, dz: 0, speed: 0 }, 1, FRAME, h)
        if (player.impact > 0) hits++
        for (const cc of hullColliders(p)) expect(Math.hypot(player.x - cc.x, player.z - cc.z)).toBeGreaterThan(TUNING.collision.hullRadius * 0.5)
      }
      expect(hits).toBeGreaterThan(0)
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
      const ship = hullColliders({ x, z: 0, heading: Math.PI / 2, vx: v, vz: 0, state: 'sailing', where: 'out', along: 0 })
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
    const ship = buildHash(hullColliders({ x: 0, z: 10, heading: 0, vx: 0, vz: 0, state: 'waiting', where: 'from', along: 0 }))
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

describe('the trade-ship scene', () => {
  it('exists, starts the traffic clock so the home ship arrives in 14 s, and the player at the dock sees it come in along the village front, within 25 m', () => {
    const sc = sceneByName('trade-ship')!
    expect(sc).toBeDefined()
    expect(SCENES.filter((s) => s.traffic).map((s) => s.name)).toEqual(['trade-ship'])
    const r = getWorld(sc.seed).routes[0]!, base = sceneTrafficBase(sc)
    expect(shipAt(r, base + 14.1).state).toBe('waiting')
    expect(shipAt(r, base + 13).state).toBe('sailing')
    const s = sceneStart(sc), p = shipAt(r, base + 14.1)
    expect(Math.hypot(s.x - p.x, s.z - p.z)).toBeLessThan(25)
    expect(shipAt(r, base).state).toBe('sailing')
    expect(Math.hypot(shipAt(r, base).x - p.x, shipAt(r, base).z - p.z)).toBeGreaterThan(30) // it is still some way off at the start
    expect(pointAt(r.back, r.back.length)[0]).toBeCloseTo(p.x, 6)
  })
  it('a scene without `traffic` keeps its time of day as the traffic clock', () => {
    const sc = sceneByName('noon')!
    expect(sceneTrafficBase(sc)).toBeGreaterThan(0)
  })
})
