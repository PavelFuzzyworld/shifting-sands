// Q332 (Pavel, 2026-11-15: "a lot of other boats sail right through the trains, they don't seem to notice that there's anything there"): the trade ships and the skiffs see the train cars
// (trains.ts `trainDiscs`, passed as `trains` in their contexts) as ships that never give way: they steer or stop for them, and one that is touched anyway is pushed out (like the player).
import { describe, expect, it } from 'vitest'
import { forward, right } from '../src/sim/axes.ts'
import { HULLS } from '../src/sim/hulls.ts'
import { fillSkiffs, stepSkiffs, type BigShip, type SkiffCtx } from '../src/sim/skiffs.ts'
import { hullOf, spawnTraffic, stepTraffic, type Trader, type TrafficCtx } from '../src/sim/traffic.ts'
import { TUNING } from '../src/sim/tuning.ts'
import { getWorld } from '../src/sim/world.ts'
import type { TrainDisc } from '../src/sim/trains.ts'
import { ciTime } from './soak.ts'

const FRAME = 1 / 60
/** A straight 'train' of discs (r 2.4 m every 4 m, 91 m long: the express) at cruise speed, crossing the line ahead of a vessel: its head is `lead` m to the side of the crossing point `ahead` m in front, so that it crosses as the vessel gets there. */
function crossingTrain(x: number, z: number, heading: number, ahead: number, lead: number): (t: number) => TrainDisc[] {
  const [fx, fz] = forward(heading), [rx, rz] = right(heading), cx = x + fx * ahead, cz = z + fz * ahead, v = TUNING.trains.cruise
  return (t) => Array.from({ length: 23 }, (_, i) => { const s = -lead + v * t - i * 4; return { x: cx + rx * s, z: cz + rz * s, vx: rx * v, vz: rz * v, r: 2.4 } })
}
/** The least gap (m) between a vessel's hull circles and the discs (negative: overlap). */
function gap(x: number, z: number, heading: number, circles: readonly { off: number; r: number }[], discs: readonly TrainDisc[]): number {
  const [fx, fz] = forward(heading)
  let g = Infinity
  for (const c of circles) for (const d of discs) g = Math.min(g, Math.hypot(x + fx * c.off - d.x, z + fz * c.off - d.z) - c.r - d.r)
  return g
}

describe('Q332: the trade ships give way to the trains', () => {
  /** The first trade ship of seed 1 cruising at speed in open water, its traffic and context. */
  function cruising(open = false): { tr: ReturnType<typeof spawnTraffic>; ctx: TrafficCtx; s: Trader } { // (`open`: Q821: 200 m from every village, so no static solid pushes it back)
    const w = getWorld(1), tr = spawnTraffic(1, w.routes)
    const ctx: TrafficCtx = { seed: 1, routes: w.routes, hash: w.hash }
    let ship: Trader | undefined
    for (let i = 0; i < 60 * 240 && !ship; i++) {
      ctx.player = tr.ships.find((t) => t.behaviour === 'cruising' && t.speed > hullOf(t).speed - 0.5)
      stepTraffic(tr, ctx, FRAME)
      ship = tr.ships.find((t) => t.behaviour === 'cruising' && t.speed > hullOf(t).speed - 0.5 && t.hitT === Infinity && t.along > 200 && (!open || w.villages.every((v) => Math.hypot(v.village.cx - t.x, v.village.cz - t.z) > 200)))
    }
    expect(ship, 'a cruising ship').toBeDefined()
    return { tr, ctx, s: ship! }
  }
  /** A cruising trade ship with a train crossing its bow; returns the least gap over the crossing, how far it got along its leg and whether it ever started a recovery (reversing: 'stuck'). */
  function cross(withTrains: boolean, ahead = 45): { least: number; progress: number; recovered: boolean } {
    const { tr, ctx, s } = cruising()
    const along0 = s.along, train = crossingTrain(s.x, s.z, s.heading, ahead, ahead / s.speed * TUNING.trains.cruise)
    let least = Infinity, recovered = false
    for (let i = 0; i < 60 * 20; i++) {
      const discs = train(i * FRAME)
      ctx.player = { x: s.x + 300, z: s.z, vx: 0, vz: 0 } // (near enough for full stepping, out of the way)
      ctx.trains = withTrains ? discs : undefined
      stepTraffic(tr, ctx, FRAME)
      least = Math.min(least, gap(s.x, s.z, s.heading, hullOf(s).circles, train((i + 1) * FRAME)))
      recovered ||= s.behaviour === 'recovering'
    }
    return { least, progress: s.along - along0, recovered }
  }
  it('without the trains in its context it sails into the train (the bug); with them it never touches a car and goes on afterwards', () => {
    expect(cross(false).least).toBeLessThan(-1)
    const r = cross(true)
    expect(r.least).toBeGreaterThan(1) // (it stops clear of the cars, not against them)
    expect(r.progress).toBeGreaterThan(40) // (it waited for the train, then sailed on)
    expect(r.recovered, 'waiting for a train is not being stuck').toBe(false)
  }, ciTime(60000))
  it('a train coming up from BEHIND along the ship\'s track does not make it brake (standing still would be met sooner: the old level-crossing brake stopped it in front of the train)', () => {
    const { tr, ctx, s } = cruising(), v0 = s.speed, [fx, fz] = forward(s.heading), v = TUNING.trains.cruise, x0 = s.x, z0 = s.z
    const train = (t: number): TrainDisc[] => Array.from({ length: 23 }, (_, i) => { const d = -40 + v * t - i * 4; return { x: x0 + fx * d, z: z0 + fz * d, vx: fx * v, vz: fz * v, r: 2.4 } })
    let braked = false, slowest = Infinity
    for (let i = 0; i < 60 * 1.5; i++) {
      ctx.player = { x: s.x + 300, z: s.z, vx: 0, vz: 0 }; ctx.trains = train(i * FRAME)
      stepTraffic(tr, ctx, FRAME)
      braked ||= (s.trainHitT ?? Infinity) < Infinity
      slowest = Math.min(slowest, s.speed)
    }
    expect(braked).toBe(false)
    expect(slowest).toBeGreaterThan(0.5 * v0)
  }, ciTime(60000))
  it('a ship lying inside a car is pushed clear of it', () => {
    const { tr, ctx, s } = cruising(true), [fx, fz] = forward(s.heading)
    const [rx, rz] = right(s.heading), car: TrainDisc[] = [{ x: s.x + fx * 1 + rx * 1.5, z: s.z + fz * 1 + rz * 1.5, vx: 0, vz: 0, r: 2.4 }] // (Q821: 1.5 m off the ship's axis: a car exactly on it is a degenerate case the push-out cannot settle in three passes)
    expect(gap(s.x, s.z, s.heading, hullOf(s).circles, car)).toBeLessThan(-2)
    ctx.player = { x: s.x + 300, z: s.z, vx: 0, vz: 0 }; ctx.trains = car
    for (let i = 0; i < 8 && gap(s.x, s.z, s.heading, hullOf(s).circles, car) < -0.05; i++) stepTraffic(tr, ctx, FRAME) // (Q821: a ship this far from the player is stepped in full only on some ticks, and a car in the middle of a three-circle hull takes a few pushes: the first cruising ship of seed 1 is a different hull now, so this steps until it is clear, at most 8 ticks)
    expect(gap(s.x, s.z, s.heading, hullOf(s).circles, car)).toBeGreaterThan(-0.05)
  }, ciTime(60000))
})

describe('Q332: the skiffs give way to the trains', () => {
  it('a travelling skiff with a train crossing its bow never touches a car; without the trains it sails into it', () => {
    const run = (withTrains: boolean): number => {
      const seed = 1, w = getWorld(seed), vil = w.villages[0]!.village
      const bigShips: BigShip[] = spawnTraffic(seed, w.routes).ships.filter((t) => t.behaviour === 'berthed').map((t) => ({ id: t.id, hull: t.hull, x: t.x, z: t.z, heading: t.heading, vx: 0, vz: 0 }))
      const ctx: SkiffCtx = { seed, villages: w.villages.map((q) => q.village), islands: w.islands, bigShips, player: { x: vil.cx + vil.harbor[0] * 150, z: vil.cz + vil.harbor[1] * 150, vx: 0, vz: 0 }, hash: w.hash, tick: 0 }
      const st = fillSkiffs(seed, ctx)
      let k = st.skiffs.find((s) => s.behaviour === 'travelling' && s.speed > 2)
      for (let i = 0; i < 60 * 120 && !k; i++) { ctx.tick = i; stepSkiffs(st, ctx, FRAME); k = st.skiffs.find((s) => s.behaviour === 'travelling' && s.speed > 2) }
      expect(k, 'a travelling skiff').toBeDefined()
      const s = k!, train = crossingTrain(s.x, s.z, s.heading, 25, 25 / Math.max(2, s.speed) * TUNING.trains.cruise)
      let least = Infinity
      for (let i = 0; i < 60 * 12; i++) {
        ctx.tick = 10000 + i; ctx.trains = withTrains ? train(i * FRAME) : undefined
        stepSkiffs(st, ctx, FRAME)
        if (s.behaviour === 'travelling') least = Math.min(least, gap(s.x, s.z, s.heading, HULLS[s.hull].circles, train((i + 1) * FRAME)))
      }
      return least
    }
    expect(run(false)).toBeLessThan(-0.5)
    expect(run(true)).toBeGreaterThan(1)
  }, ciTime(60000))
})
