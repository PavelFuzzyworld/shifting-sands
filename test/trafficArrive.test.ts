// Q368: ships that stuck at a dock for ever ("The dock is in use"), hulls that overlapped, vessels that did not see each other.
// This file: the arrival timeout, the occupied berth, the parked-player soak (the SOAK tier is the 40-minute probe on the bad spots) and the awareness matrix.
import { describe, expect, it } from 'vitest'
import { layered } from '../src/sim/collision.ts'
import { newPropStream, updatePropStream } from '../src/sim/props.ts'
import { directionAt, pointAt } from '../src/sim/routes.ts'
import { right } from '../src/sim/axes.ts'
import { fillSkiffs, stepSkiffs, type BigShip } from '../src/sim/skiffs.ts'
import { newTrains, runnerPoses, stepTrains, RUNNER_HULL } from '../src/sim/trains.ts'
import { makeTrainCtx } from '../src/sim/trainWorld.ts'
import { berthClaims, hullColliders, spawnAt, spawnTraffic, stepTraffic, type Traffic, type TrafficCtx } from '../src/sim/traffic.ts'
import { setPads } from '../src/sim/terrain.ts'
import { TUNING } from '../src/sim/tuning.ts'
import { getWorld } from '../src/sim/world.ts'
import { tier } from './soak.ts'

const T = TUNING.traffic
const FRAME = 1 / 60
const w1 = getWorld(1)
const run = (tr: Traffic, ctx: TrafficCtx, seconds: number, each?: (t: number) => void): void => {
  for (let i = 0; i < Math.round(seconds / FRAME); i++) { stepTraffic(tr, ctx, FRAME); each?.(i * FRAME) }
}
/** A world context with the props round (x, z) in the hash, like the game's. */
function ctxAt(seed: number, p?: { x: number; z: number }): TrafficCtx {
  const w = getWorld(seed), props = newPropStream(seed, w.villages.map((v) => v.village))
  updatePropStream(props, p?.x ?? 0, p?.z ?? 0, Infinity)
  return { seed, routes: w.routes, hash: layered(w.hash, props.hash), player: p ? { x: p.x, z: p.z, vx: 0, vz: 0 } : undefined, dockLevel: (vi) => w.villages[vi]!.village.docks.length }
}

describe('Q368: arriving at a berth', () => {
  it('a ship that reaches the last metre of its leg off to one side and turned round berths within 30 s anyway (and leaves within waitMax + 30 s), with another ship holding for it and the player 20 m behind the berth', () => {
    setPads(w1.pads)
    try {
      const leg = w1.routes[4]!.back, [ex, ez] = pointAt(leg, leg.length), [dx, dz] = directionAt(leg, leg.length), h = Math.atan2(-dx, -dz), [rx, rz] = right(h)
      const [px, pz] = pointAt(leg, leg.length - 20)
      const tr = spawnAt(w1.routes, { route: 4, leg: 'back', fromEnd: 0.4 }), a = tr.ships[0]!
      a.x = ex + rx * 3.5; a.z = ez + rz * 3.5; a.heading = a.chosen = h + 2.5; a.speed = 0; a.vx = a.vz = 0
      const b = spawnAt(w1.routes, { route: 4, leg: 'back', fromEnd: 150, hull: 'cargoB' }).ships[0]!; b.id = 1
      tr.ships.push(b)
      const ctx = ctxAt(1, { x: px, z: pz })
      let aIn = -1, aOut = -1, bIn = -1
      run(tr, ctx, 40 + T.waitMax + 40, (t) => {
        if (aIn < 0 && a.behaviour === 'berthed') aIn = t
        if (aIn >= 0 && aOut < 0 && a.behaviour !== 'berthed') aOut = t
        if (bIn < 0 && b.behaviour === 'berthed') bIn = t
      })
      expect(aIn, 'ship A berthed').toBeGreaterThan(0); expect(aIn).toBeLessThan(30)
      expect(aOut - aIn, 'A left').toBeLessThanOrEqual(T.waitMax + 30)
      expect(aOut).toBeGreaterThan(0)
      expect(bIn, 'the ship that held for it berthed afterwards').toBeGreaterThan(aOut)
    } finally { setPads([]) }
  })
  it('a ship already inside the hold range when the berth is taken stops short of the berthed hull instead of driving into it, and both visits complete', () => {
    setPads(w1.pads)
    try {
      const tr = spawnAt(w1.routes, { route: 4, leg: 'out', fromEnd: w1.routes[4]!.out.length, berthed: 12 }), a = tr.ships[0]! // (A lies where route 4 'out' starts: the arrival end of its 'back' leg)
      const b = spawnAt(w1.routes, { route: 4, leg: 'back', fromEnd: 70, hull: 'cargoB' }).ships[0]!; b.id = 1
      tr.ships.push(b)
      const ctx = ctxAt(1)
      let aOut = -1, bIn = -1, bOut = -1, gap = Infinity, bStopped = false
      run(tr, ctx, 12 + T.waitMax + 60, (t) => {
        if (aOut < 0 && a.behaviour !== 'berthed') aOut = t
        if (bIn < 0 && b.behaviour === 'berthed') bIn = t
        if (bIn >= 0 && bOut < 0 && b.behaviour !== 'berthed') bOut = t
        if (a.behaviour === 'berthed' && b.behaviour !== 'berthed' && !bStopped && Math.abs(b.speed) < 0.05 && t > 1) { bStopped = true; gap = Math.hypot(a.x - b.x, a.z - b.z) }
      })
      expect(bStopped, 'B stopped while A was berthed').toBe(true)
      expect(gap, 'B stopped well short of A').toBeGreaterThanOrEqual(15)
      expect(aOut, 'A left (hurried by the holder, queueLeave)').toBeGreaterThan(0)
      expect(bIn, 'B berthed after A left').toBeGreaterThan(aOut)
      expect(bOut, 'B left too').toBeGreaterThan(bIn)
    } finally { setPads([]) }
  })
  it('berthClaims: a ship 100 m out does not make the dock "taken" for the player (ships farther than holdRange + 6 hold for the player\'s claim anyway)', () => {
    const tr = spawnAt(w1.routes, { route: 4, leg: 'back', fromEnd: 100 }), r = w1.routes[4]!
    expect(berthClaims(tr, w1.routes, r.from).size).toBe(0)
    tr.ships[0]!.along = r.back.length - 70
    expect([...berthClaims(tr, w1.routes, r.from)]).toEqual([0])
  })
})

describe('Q368: a player parked near Saltwick\'s gate dock (seed 1)', () => {
  const B = w1.villages[1]!.village.docks[0]!, fx = -Math.sin(B.heading), fz = -Math.cos(B.heading), ax = -fz, az = fx
  const SPOTS: Record<string, [number, number]> = { besideIn: [B.x - ax * 9, B.z - az * 9], besideOut: [B.x + ax * 9, B.z + az * 9], ahead25: [B.x + fx * 25, B.z + fz * 25], behind35: [B.x - fx * 35, B.z - fz * 35], ahead12: [B.x + fx * 12, B.z + fz * 12], behind20: [B.x - fx * 20, B.z - fz * 20] }
  const minutes = tier(6, 40), names = tier(['besideIn'], Object.keys(SPOTS))
  for (const name of names)
    it(`${name}: trade ships keep arriving (>= ${tier(2, 20)} in ${minutes} min) and no arriving ship stays non-berthed within 12 m of its stop for over 60 s (a ship leaving a berth that the parked player blocks is not counted)`, () => {
      setPads(w1.pads)
      try {
        const p = SPOTS[name]!, tr = spawnTraffic(1, w1.routes), ctx = ctxAt(1, { x: p[0], z: p[1] })
        const was = tr.ships.map((t) => t.behaviour === 'berthed'), nearA = tr.ships.map(() => 0)
        let arrivals = 0, worstA = 0
        const trade = tr.ships.map((t) => w1.routes[t.route]!.kind === 'trade')
        run(tr, ctx, minutes * 60, () => {
          tr.ships.forEach((t, i) => {
            if (!trade[i]) return
            const d = Math.hypot(t.x - B.x, t.z - B.z), b = t.behaviour === 'berthed'
            if (b && !was[i]! && d < 5) arrivals++
            was[i] = b
            nearA[i] = !b && d < 12 && t.behaviour !== 'departing' ? nearA[i]! + FRAME : 0
            worstA = Math.max(worstA, nearA[i]!)
          })
        })
        expect(arrivals, `${name} arrivals`).toBeGreaterThanOrEqual(tier(2, 20))
        expect(worstA, `${name}: longest time an arriving ship stood within 12 m of the stop without berthing`).toBeLessThanOrEqual(60)
      } finally { setPads([]) }
    }, 600_000)
})

describe('Q368: every vessel sees every other (the awareness matrix)', () => {
  type Kind = 'trader' | 'skiff' | 'runner'
  /** Steps traders, skiffs and runners together near village `vi`, wired like main.ts, and returns the deepest overlap (m) of two hulls' circles per pair of kinds. */
  function overlaps(seed: number, vi: number, minutes: number): Record<string, number> {
    const w = getWorld(seed), vil = w.villages[vi]!.village, px = vil.cx + vil.harbor[0] * 90, pz = vil.cz + vil.harbor[1] * 90
    setPads(w.pads)
    try {
      const ctx = ctxAt(seed, { x: px, z: pz }), tr = spawnTraffic(seed, w.routes), tctx = makeTrainCtx(w), trains = newTrains(tctx)
      tctx.viewer = { x: px, z: pz }
      const skCtx = (runners: ReturnType<typeof runnerPoses>, tick: number) => ({ seed, villages: w.villages.map((q) => q.village), islands: w.islands, bigShips: tr.ships.map((t): BigShip => ({ id: t.id, hull: t.hull, x: t.x, z: t.z, heading: t.heading, vx: t.vx, vz: t.vz, moving: t.behaviour !== 'berthed' })), player: { x: px, z: pz, vx: 0, vz: 0 }, hash: ctx.hash, tick, runners })
      let sk = fillSkiffs(seed, skCtx([], 0))
      const worst: Record<string, number> = {}, phase = trains.runners.map((r) => r.ph)
      let trips = 0
      for (let i = 0; i < minutes * 3600; i++) {
        const runners = runnerPoses(trains)
        stepTraffic(tr, { ...ctx, skiffs: sk.skiffs, runners }, FRAME)
        stepSkiffs(sk, skCtx(runners, i), FRAME)
        tctx.ships = [...tr.ships.flatMap((t) => hullColliders(t, t.hull)), ...sk.skiffs.flatMap((k) => hullColliders(k, k.hull)), { x: px, z: pz, r: 5, kind: 'ship' as const, vx: 0, vz: 0 }]
        stepTrains(trains, tctx, FRAME)
        trains.runners.forEach((r, k) => { if (r.ph === 5 && phase[k] !== 5) trips++; phase[k] = r.ph })
        if (i % 6) continue
        const phaseOf = (id: string): number => trains.runners.find((q) => `run${q.vi}` === id)!.ph
        const all: { kind: Kind; id: string; berthed: boolean; cols: ReturnType<typeof hullColliders> }[] = [
          ...tr.ships.map((t) => ({ kind: 'trader' as Kind, id: `t${t.id}`, berthed: t.behaviour === 'berthed', cols: hullColliders(t, t.hull) })),
          ...sk.skiffs.map((k) => ({ kind: 'skiff' as Kind, id: `s${k.id}`, berthed: k.behaviour !== 'travelling', cols: hullColliders(k, k.hull) })),
          // (only runners under way: one alongside a train, phase 3, is placed by the Ridge Line's choreography, and a docked one lies in the pier's geometry, 0.5 m from a trader's departing lane at the worst: neither is steering)
          ...runnerPoses(trains).filter((r) => phaseOf(r.id) === 2 || phaseOf(r.id) === 4).map((r) => ({ kind: 'runner' as Kind, id: r.id, berthed: false, cols: hullColliders(r, RUNNER_HULL) })),
        ]
        for (let a = 0; a < all.length; a++)
          for (let b = a + 1; b < all.length; b++) {
            const A = all[a]!, B = all[b]!
            if (A.berthed && B.berthed) continue
            const key = [A.kind, B.kind].sort().join('/')
            for (const ca of A.cols) for (const cb of B.cols) { const o = ca.r + cb.r - Math.hypot(ca.x - cb.x, ca.z - cb.z); if (o > (worst[key] ?? -Infinity)) worst[key] = o }
          }
      }
      worst.trips = trips
      return worst
    } finally { setPads([]) }
  }
  for (const [seed, vi] of tier([[1, 1]], [[1, 1], [1, 0], [2, 1], [3, 1]]) as [number, number][])
    it(`seed ${seed}, village ${vi}, ${tier(3, 12)} min with the player parked off the harbour: no two vessels' hulls (traders, skiffs, runners) ever overlap by more than 0.3 m`, () => {
      const worst = overlaps(seed, vi, tier(3, 12))
      console.log('OVERLAPS', seed, vi, JSON.stringify(Object.fromEntries(Object.entries(worst).map(([k, v]) => [k, +v.toFixed(2)]))))
      expect(worst.trips, 'the runners still make trips with the other vessels about').toBeGreaterThanOrEqual(tier(1, 3))
      for (const [k, v] of Object.entries(worst)) if (k !== 'trips') expect(v, `${k} (seed ${seed}, village ${vi})`).toBeLessThanOrEqual(0.3)
    }, 600_000)
})
