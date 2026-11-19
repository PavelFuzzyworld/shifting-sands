// Q368: ships that stuck at a dock for ever ("The dock is in use"), hulls that overlapped, vessels that did not see each other.
// This file: the arrival timeout, the occupied berth, the parked-player soak (the SOAK tier is the 40-minute probe on the bad spots) and the awareness matrix.
import { describe, expect, it } from 'vitest'
import { hullOf as playerHullOf, layered } from '../src/sim/collision.ts'
import { newPropStream, updatePropStream } from '../src/sim/props.ts'
import { directionAt, pointAt } from '../src/sim/routes.ts'
import { right } from '../src/sim/axes.ts'
import { fillSkiffs, stepSkiffs, type BigShip } from '../src/sim/skiffs.ts'
import { alongsidePoint, newTrains, runnerDock, runnerPoses, stepTrains, RUNNER_HULL } from '../src/sim/trains.ts'
import { makeTrainCtx } from '../src/sim/trainWorld.ts'
import { berthClaims, clearBerths, hullColliders, spawnAt, spawnTraffic, stepTraffic, type Traffic, type TrafficCtx } from '../src/sim/traffic.ts'
import { setPads } from '../src/sim/terrain.ts'
import { TUNING } from '../src/sim/tuning.ts'
import { getWorld } from '../src/sim/world.ts'
import { tier, ciTime } from './soak.ts'

const T = TUNING.traffic
const FRAME = 1 / 60
const w1 = getWorld(1)
const run = (tr: Traffic, ctx: TrafficCtx, seconds: number, each?: (t: number) => void): void => {
  for (let i = 0; i < Math.round(seconds / FRAME); i++) { stepTraffic(tr, ctx, FRAME); each?.(i * FRAME) }
}
/** A world context with the props round (x, z) in the hash, like the game's. */
/** The player's real hull circles (collision.ts `hullOf`, the sand ship's three) for a context with a heading. */
const PLAYER_CIRCLES = playerHullOf({}).offs.map((off) => ({ off, r: playerHullOf({}).radius }))
function ctxAt(seed: number, p?: { x: number; z: number; heading?: number }): TrafficCtx {
  const w = getWorld(seed), props = newPropStream(seed, w.villages.map((v) => v.village))
  updatePropStream(props, p?.x ?? 0, p?.z ?? 0, Infinity)
  return { seed, routes: w.routes, hash: layered(w.hash, props.hash), player: p ? { x: p.x, z: p.z, vx: 0, vz: 0, ...(p.heading !== undefined ? { heading: p.heading, circles: PLAYER_CIRCLES } : {}) } : undefined, dockLevel: (vi) => w.villages[vi]!.village.docks.length }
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
      let aIn = -1, aOut = -1, bIn = -1, aErr = Infinity
      run(tr, ctx, 40 + T.waitMax + 40, (t) => {
        if (aIn < 0 && a.behaviour === 'berthed') { aIn = t; const [bdx, bdz] = directionAt(leg, leg.length); aErr = Math.abs(Math.atan2(Math.sin(a.heading - Math.atan2(-bdx, -bdz)), Math.cos(a.heading - Math.atan2(-bdx, -bdz)))) }
        if (aIn >= 0 && aOut < 0 && a.behaviour !== 'berthed') aOut = t
        if (bIn < 0 && b.behaviour === 'berthed') bIn = t
      })
      expect(aIn, 'ship A berthed').toBeGreaterThan(0); expect(aIn).toBeLessThan(30)
      expect(aErr, 'A lies within 0.6 rad of the berth heading (it turned before berthing)').toBeLessThan(T.arriveTurn + 0.05)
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

describe('Q365: the player waiting in line', () => {
  it('clearBerths (the line ran out of time): the ship lying in the dock and one coming in are moved off; the dock is then free', () => {
    const r = w1.routes[4]!, tr = spawnAt(w1.routes, { route: 4, leg: 'back', fromEnd: 30 })
    const b = spawnAt(w1.routes, { route: 4, leg: 'out', fromEnd: 0 }).ships[0]!; b.id = 1; b.along = 0; b.behaviour = 'berthed'; b.dock = 0; tr.ships.push(b)
    expect([...berthClaims(tr, w1.routes, r.from)]).toEqual([0])
    expect(clearBerths(tr, w1.routes, r.from, [0])).toBe(2)
    expect(berthClaims(tr, w1.routes, r.from).size).toBe(0)
    expect(tr.ships[0]!.behaviour).toBe('holding'); expect(b.behaviour).toBe('departing'); expect(b.along).toBeGreaterThanOrEqual(60)
  })
  it('clearBerths never stacks hulls (two ships coming in, one already holding at the hold point), keeps clear of the player, and the moved ships stay out of the claim while the player waits', () => {
    setPads(w1.pads)
    try {
      const r = w1.routes[4]!, leg = r.back, tr = spawnAt(w1.routes, { route: 4, leg: 'back', fromEnd: 30 })
      const b = spawnAt(w1.routes, { route: 4, leg: 'back', fromEnd: 50 }).ships[0]!; b.id = 1; tr.ships.push(b)
      const c = spawnAt(w1.routes, { route: 4, leg: 'back', fromEnd: T.holdRange }).ships[0]!; c.id = 2; c.behaviour = 'holding'; tr.ships.push(c)
      const [px, pz] = pointAt(leg, leg.length - T.holdRange - 26) // (the player right where the second spot would be)
      clearBerths(tr, w1.routes, r.from, [0], { x: px, z: pz })
      for (let i = 0; i < tr.ships.length; i++) for (let j = i + 1; j < tr.ships.length; j++) expect(Math.hypot(tr.ships[i]!.x - tr.ships[j]!.x, tr.ships[i]!.z - tr.ships[j]!.z), `ships ${i} ${j}`).toBeGreaterThanOrEqual(25)
      for (const t of tr.ships) expect(Math.hypot(t.x - px, t.z - pz)).toBeGreaterThanOrEqual(19)
      const ctx: TrafficCtx = { ...ctxAt(1, { x: px, z: pz }), playerDock: { village: r.from, berths: [0], queued: true } }
      run(tr, ctx, 5, () => expect(berthClaims(tr, w1.routes, r.from).size).toBe(0))
    } finally { setPads([]) }
  })
  it('a ship already inside the hold range goes on to its berth ahead of a player waiting in line, and stops for a player docking (the plain reservation)', () => {
    setPads(w1.pads)
    try {
      const r = w1.routes[4]!, berthed = (queued: boolean): boolean => {
        const tr = spawnAt(w1.routes, { route: 4, leg: 'back', fromEnd: 40 }), ctx: TrafficCtx = { ...ctxAt(1), playerDock: { village: r.from, berths: [0], queued } }
        let got = false
        run(tr, ctx, 40, () => { got ||= tr.ships[0]!.behaviour === 'berthed' })
        return got
      }
      expect(berthed(true), 'goes first').toBe(true)
      expect(berthed(false), 'stops for a docking player').toBe(false)
    } finally { setPads([]) }
  })
})

describe('Q368 review: holders and runners', () => {
  it('berthClaims: a ship holding INSIDE the hold range (the berth was taken after it came in) still claims dock 0; one holding at the hold point, 80 m out, claims none', () => {
    const r = w1.routes[4]!, mk = (fromEnd: number): ReturnType<typeof spawnAt> => { const tr = spawnAt(w1.routes, { route: 4, leg: 'back', fromEnd }); tr.ships[0]!.behaviour = 'holding'; return tr }
    expect([...berthClaims(mk(40), w1.routes, r.from)]).toEqual([0])
    expect(berthClaims(mk(80), w1.routes, r.from).size).toBe(0)
  })
  it('a runner reaches its pier although the player is parked in its pier lane (it passes the player hull), and a runner alongside a train is not shoved off its place by a vessel on top of it', () => {
    setPads(w1.pads)
    try {
      const tctx = makeTrainCtx(w1), st = newTrains(tctx), r = st.runners.find((q) => q.vi === 1)!, d = runnerDock(1, 1), V = w1.villages[1]!.village
      r.ph = 4; r.t = 0; r.btr = -1; r.v = 0; r.x = d.x + V.harbor[0] * 50; r.z = d.z + V.harbor[1] * 50; r.heading = Math.atan2(V.harbor[0], V.harbor[1])
      tctx.viewer = { x: d.x, z: d.z } // (in view: no relocation to save it)
      tctx.player = { x: d.x + V.harbor[0] * 7, z: d.z + V.harbor[1] * 7, r: 5, kind: 'ship', vx: 0, vz: 0 }
      let at = -1
      for (let i = 0; i < 120 * 60 && at < 0; i++) { stepTrains(st, tctx, FRAME); if ((r.ph as number) === 5) at = i * FRAME; if (i % 600 === 0 && process.env.DBG) console.log('R', i / 60, r.ph, (r.x - d.x).toFixed(1), (r.z - d.z).toFixed(1), r.v.toFixed(1)) }
      expect(at, 'the runner docked').toBeGreaterThan(0)
      const q = newTrains(tctx), c = q.runners[0]!, tr = q.trains[0]!
      c.ph = 3; c.btr = 0; c.sd = 1; c.t = 0
      const a = alongsidePoint(tr, c.sd); c.x = a.x; c.z = a.z; c.v = 14
      tctx.ships = [{ x: a.x, z: a.z, r: 6, kind: 'ship', vx: 0, vz: 0 }]; tctx.player = { x: a.x, z: a.z, r: 5, kind: 'ship', vx: 0, vz: 0 }
      stepTrains(q, tctx, 1 / 20)
      const b = alongsidePoint(tr, c.sd)
      expect(c.ph, 'still alongside').toBe(3)
      expect(Math.hypot(b.x - c.x, b.z - c.z), 'kept its place beside the car').toBeLessThan(3)
    } finally { setPads([]) }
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
        const p = SPOTS[name]!, tr = spawnTraffic(1, w1.routes), ctx = ctxAt(1, { x: p[0], z: p[1], heading: B.heading })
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
        expect(worstA, `${name}: longest time an arriving ship stood within 12 m of the stop without berthing`).toBeLessThanOrEqual(name === 'ahead12' || name === 'behind20' ? 120 : 60) // (the player parked 12 m ahead of the stop or 20 m behind it sits IN the lane: the ship turns and works round it; seed 1 measured 86 s)
      } finally { setPads([]) }
    }, ciTime(600_000))
})

describe('Q368: every vessel sees every other (the awareness matrix)', () => {
  type Kind = 'trader' | 'skiff' | 'runner'
  /** Steps traders, skiffs and runners together near village `vi`, wired like main.ts, and returns the deepest overlap (m) of two hulls' circles per pair of kinds. */
  function overlaps(seed: number, vi: number, minutes: number, blind = false): Record<string, number> {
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
        const runners = runnerPoses(trains), seen = blind ? [] : runners // (blind: the baseline, nobody sees the runners and the runners see nobody)
        stepTraffic(tr, { ...ctx, skiffs: sk.skiffs, runners: seen }, FRAME)
        stepSkiffs(sk, skCtx(seen, i), FRAME)
        if (!blind) { tctx.ships = [...tr.ships.flatMap((t) => hullColliders(t, t.hull)), ...sk.skiffs.flatMap((k) => hullColliders(k, k.hull))]; tctx.player = { x: px, z: pz, r: 5, kind: 'ship' as const, vx: 0, vz: 0 } }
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
      const base = overlaps(seed, vi, tier(3, 12), true).trips! // (the same world with nobody seeing anybody)
      expect(worst.trips, `the runners still make trips with the other vessels about (${base} without)`).toBeGreaterThanOrEqual(Math.max(1, Math.floor(0.6 * base)))
      for (const [k, v] of Object.entries(worst)) if (k !== 'trips') expect(v, `${k} (seed ${seed}, village ${vi})`).toBeLessThanOrEqual(0.3)
    }, ciTime(600_000))
})
