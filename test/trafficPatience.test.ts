// Q443: patience, sitting out and making way. A cargo ship leaving Saltwick's gate dock (seed 1) beside a parked player boat used to freeze for good on the x86 CI (the player was a 5 m cover circle,
// the quay a ring of circles, all nine headings blocked). It now gives less room the longer it is jammed, an arriving ship yields to a leaving one, and a player who is IN LINE to dock moves aside.
import { describe, expect, it } from 'vitest'
import { dockFrame, planDocking } from '../src/sim/autodock.ts'
import { blockingBerths } from '../src/sim/autodock.ts'
import { newDock, stepDock, type DockEvent, type DockInput } from '../src/sim/dockFlow.ts'
import { forward } from '../src/sim/axes.ts'
import { hullOf as playerHullOf, layered, nearby } from '../src/sim/collision.ts'
import { HULLS } from '../src/sim/hulls.ts'
import { newPropStream, updatePropStream } from '../src/sim/props.ts'
import { setPads } from '../src/sim/terrain.ts'
import { berthClaims, heldByPlayer, hullColliders, takeHail, leavingLane, spawnAt, stepTraffic, waitsForPlayer, type Trader, type TrafficCtx } from '../src/sim/traffic.ts'
import { planMakeWay } from '../src/sim/autodock.ts'
import { villageRows } from '../src/sim/villageMenu.ts'
import { getWorld } from '../src/sim/world.ts'
import { TUNING } from '../src/sim/tuning.ts'
import { ciTime } from './soak.ts'

const FRAME = 1 / 60, w1 = getWorld(1)
const B = w1.villages[1]!.village.docks[0]!, fx = -Math.sin(B.heading), fz = -Math.cos(B.heading), ax = -fz, az = fx
const props = newPropStream(1, w1.villages.map((v) => v.village)); updatePropStream(props, B.x, B.z, Infinity)
const HASH = layered(w1.hash, props.hash)
const PC = playerHullOf({}).offs.map((off) => ({ off, r: playerHullOf({}).radius }))
const at = (f: number, a: number): { x: number; z: number } => ({ x: B.x + fx * f + ax * a, z: B.z + fz * f + az * a })
type P = { x: number; z: number }
const ctxOf = (p: P, extra: Partial<TrafficCtx> = {}): TrafficCtx => ({ seed: 1, routes: w1.routes, hash: HASH, player: Object.freeze({ x: p.x, z: p.z, vx: 0, vz: 0, heading: B.heading, circles: PC }), dockLevel: (vi) => w1.villages[vi]!.village.docks.length, ...extra })
/** A cargo ship about to leave Saltwick's gate dock (route 1 'out', slot 0), moved to `f` m along the lane and `a` m across it. */
function leaver(f: number, a: number): { tr: ReturnType<typeof spawnAt>; s: Trader } {
  const tr = spawnAt(w1.routes, { route: 1, leg: 'out', fromEnd: 1e9, berthed: 0.01 }), s = tr.ships[0]!, p = at(f, a)
  s.x = p.x; s.z = p.z
  return { tr, s }
}
/** The smallest gap (m) between a trader's real hull circles and the player's (negative: they overlap). */
function gap(s: Trader, p: P): number {
  const [sx, sz] = forward(s.heading), h = HULLS[s.hull].circles
  let g = Infinity
  for (const c of h) for (const q of PC) g = Math.min(g, Math.hypot(s.x + sx * c.off - (p.x + fx * q.off), s.z + sz * c.off - (p.z + fz * q.off)) - c.r - q.r)
  return g
}
const withPads = (fn: () => void): void => { setPads(w1.pads); try { fn() } finally { setPads([]) } }

describe('Q443: a ship leaving a dock beside the player', () => {
  it('squeezed between the quay and the parked player it waits, then gets by within 45 s (never moves in its first 5 s), never touching the player\'s real hull; the traffic code never writes the player', () => {
    withPads(() => {
      const P = at(0, -6.4), { tr, s } = leaver(-8, -1), ctx = ctxOf(P)
      let out = -1, minGap = Infinity, at5 = -1
      for (let i = 0; i < 45 * 60 && out < 0; i++) { stepTraffic(tr, ctx, FRAME); minGap = Math.min(minGap, gap(s, P)); if (s.along > 20) out = i * FRAME; if (i === 5 * 60) at5 = s.along }
      console.log('Q443 a1', { out, minGap, at5 })
      expect(at5, 'not moved at 5 s').toBeLessThan(1)
      expect(out, 'past 20 m along the leg within 45 s').toBeGreaterThan(5)
      expect(minGap, 'real hulls never overlap').toBeGreaterThan(0)
    })
  }, ciTime(60_000))
  it('beside the quay with no player near it passes the same way within 60 s (the quay\'s scallops give way a little)', () => {
    withPads(() => {
      const { tr, s } = leaver(-4, 1), ctx = ctxOf({ x: B.x + fx * 400, z: B.z + fz * 400 })
      let out = -1
      for (let i = 0; i < 60 * 60 && out < 0; i++) { stepTraffic(tr, ctx, FRAME); if (s.along > 20) out = i * FRAME }
      console.log('Q443 a2', { out })
      expect(out, 'past 20 m along the leg within 60 s').toBeGreaterThan(0)
    })
  }, ciTime(60_000))

  it('parked at (12, -5) for a minute with no dock flow, a leaving ship never runs into the boat\'s real hull (it once went 3.9 m into it after a recovery, with its patience still full)', () => {
    withPads(() => {
      const P = at(12, -5), tr = spawnAt(w1.routes, { route: 1, leg: 'out', fromEnd: 1e9, berthed: 3 }), s = tr.ships[0]!, ctx = ctxOf(P)
      let min = Infinity
      for (let i = 0; i < 60 * 60; i++) { stepTraffic(tr, ctx, FRAME); min = Math.min(min, gap(s, P)) }
      console.log('Q443 parked', { min })
      expect(min, 'never runs into the boat (touching to within 5 cm at most: the push-out stops at contact)').toBeGreaterThan(-0.05)
    })
  }, ciTime(60_000))
  it('an arriving ship jammed behind the leaving one yields: it sits out, the leaving one never does, they never both sit, and both visits complete', () => {
    withPads(() => {
      const P = at(0, -6.4), { tr, s: A } = leaver(-8, -1), ctx = ctxOf(P)
      const b = spawnAt(w1.routes, { route: 4, leg: 'back', fromEnd: 25, hull: 'cargoB' }).ships[0]!; b.id = 1; tr.ships.push(b)
      let aOut = -1, bIn = -1, bSat = 0, aSat = false, both = false, bRec = false
      for (let i = 0; i < 120 * 60; i++) {
        stepTraffic(tr, ctx, FRAME)
        const t = i * FRAME
        if (aOut < 0 && A.along > 20) aOut = t
        if (bIn < 0 && b.behaviour === 'berthed') bIn = t
        if (b.sitOut > 0 && !bSat) bSat = t
        if (A.sitOut > 0) aSat = true
        if (A.sitOut > 0 && b.sitOut > 0) both = true
        if (b.behaviour === 'recovering' && A.along < 20) bRec = true
      }
      console.log('Q443 b', { aOut, bIn, bSat, aSat, both, bRec })
      expect(bSat, 'the arriving ship sat out at least once').toBeGreaterThan(0)
      expect(aSat, 'the leaving ship never sat out').toBe(false)
      expect(both, 'never both at once').toBe(false)
      expect(bRec, 'the arriving ship never reversed while the leaving one was still at the dock').toBe(false)
      expect(aOut, 'the leaving ship got past 20 m').toBeGreaterThan(0)
      expect(aOut, 'and within 60 s').toBeLessThan(60)
      expect(bIn, 'the arriving ship berthed').toBeGreaterThan(aOut)
      expect(bIn, 'within 100 s').toBeLessThan(100)
    })
  }, ciTime(60_000))
  it('a ship whose sit-outs do not free its blocker sits out at most sitOutTries times, then reverses; once 12 m on, the count clears', () => {
    withPads(() => {
      const P = at(0, -6.4), { tr, s: A } = leaver(-8, -1), ctx = ctxOf(P)
      let a0: { x: number; z: number; h: number } | undefined
      const b = spawnAt(w1.routes, { route: 4, leg: 'back', fromEnd: 25, hull: 'cargoB' }).ships[0]!; b.id = 1; tr.ships.push(b)
      let most = 0, recAt = -1, cleared = -1, berthed = false
      for (let i = 0; i < 150 * 60; i++) {
        stepTraffic(tr, ctx, FRAME)
        const t = i * FRAME
        if (!a0 && b.sitOuts > 0) a0 = { x: A.x, z: A.z, h: A.heading } // (pinned from B's first sit-out: its sitting out never frees A)
        if (a0 && recAt < 0) { A.x = a0.x; A.z = a0.z; A.heading = A.chosen = a0.h; A.speed = 0; A.vx = A.vz = 0; A.patienceT = Math.max(A.patienceT, 1) }
        most = Math.max(most, b.sitOuts)
        if (recAt < 0 && b.behaviour === 'recovering') recAt = t
        if (b.behaviour === 'berthed') berthed = true
        if (recAt >= 0 && cleared < 0 && !berthed && b.sitOuts === 0) cleared = t
      }
      console.log('Q443 cap', { most, recAt, cleared })
      expect(most, 'sat out, but no more than sitOutTries times').toBe(TUNING.traffic.sitOutTries)
      expect(recAt, 'then reversed').toBeGreaterThan(0)
      expect(cleared, 'and the count cleared once it got 12 m on, before its visit ended (pin released at the reverse)').toBeGreaterThan(recAt)
    })
  }, ciTime(60_000))
})

describe('Q443: the player in line to dock makes way for a ship that cannot leave past it', () => {
  it('the boat moves aside (makeWay, then madeWay), the ship leaves, the dock is free and the boat docks, with no forced clearing and no overlapping hulls', () => {
    withPads(() => {
      const V = w1.villages[1]!.village, f = dockFrame(V, 1, 0)!, berths = blockingBerths(V, 0)
      const tr = spawnAt(w1.routes, { route: 1, leg: 'out', fromEnd: 1e9, berthed: 3 }), t = tr.ships[0]!
      const start = at(12, -5), me = { x: start.x, z: start.z, heading: B.heading, vx: 0, vz: 0 }
      const dock = newDock(); dock.phase = 'waiting'; dock.vi = 1; dock.slot = 0
      const events: DockEvent[] = [], rows = villageRows({ name: 'X', slot: 0, slots: 3, people: 10, lost: 0, home: 0, trading: true, aboardHere: 0, landing: false })
      const ctx = (): TrafficCtx => ctxOf(me, { player: { ...me, circles: PC }, playerDock: { village: 1, berths, queued: dock.phase === 'waiting' } })
      let docked = -1, madeWayPose: { x: number; z: number } | undefined, minGap = Infinity, forced = false
      for (let frame = 0; frame < 16 * 60 && docked < 0; frame++) {
        for (let k = 0; k < 8; k++) { const c = ctx(); stepTraffic(tr, c, FRAME) }
        const input: DockInput = {
          offer: undefined, holdDown: false, busy: false, skip: false, menu: { move: 0, select: false, back: false }, rows, blocked: false, dt: FRAME, worldDt: 8 * FRAME,
          plan: () => planDocking({ x: me.x, z: me.z, heading: me.heading, speed: 0 }, f, HASH, 1), unplan: () => { throw new Error('no undock') },
          ship: { x: me.x, z: me.z, heading: me.heading, speed: 0 },
          free: !berths.some((j) => berthClaims(tr, w1.routes, 1).has(j)),
          inTheWay: !!waitsForPlayer(tr, w1.routes, 1),
          makeWay: () => { const q = waitsForPlayer(tr, w1.routes, 1); return q ? planMakeWay({ x: me.x, z: me.z, heading: me.heading, speed: 0 }, f, hullColliders(q, q.hull), [...leavingLane(q, w1.routes), ...nearby(HASH, me.x, me.z, 60).filter((c) => c.kind === 'ship')], HASH, 1) : undefined },
        }
        const r = stepDock(dock, input)
        if (r.pose) { me.x = r.pose.x; me.z = r.pose.z; me.heading = r.pose.heading; me.vx = r.pose.vx; me.vz = r.pose.vz }
        for (const e of r.events) { events.push(e); if (e.type === 'madeWay') madeWayPose = { x: me.x, z: me.z }; if (e.type === 'queueForce') forced = true; if (e.type === 'docked') docked = frame / 60 }
        minGap = Math.min(minGap, gap(t, me)) // (the whole run)
      }
      const types = events.map((e) => e.type)
      console.log('Q443 c', { docked, types, madeWayPose, minGap })
      expect(types.indexOf('makeWay'), 'the boat made way').toBeGreaterThanOrEqual(0)
      expect(types.indexOf('madeWay'), 'then it was aside').toBeGreaterThan(types.indexOf('makeWay'))
      expect(forced, 'no queueForce before docking').toBe(false)
      expect(docked, 'docked within 16 real seconds').toBeGreaterThan(0)
      expect(dock.phase).toBe('docked')
      const lat = madeWayPose ? Math.abs((madeWayPose.x - B.x) * ax + (madeWayPose.z - B.z) * az) : 0
      expect(lat, 'moved aside at least 6 m off the lane centreline').toBeGreaterThanOrEqual(6)
      expect(minGap, 'the hulls never overlap (to within 5 cm), the whole run').toBeGreaterThan(-0.05)
    })
  }, ciTime(120_000))
})

describe('Q455: a parked player holds a leaving ship: it hails once, arrivals avoid its slot, it leaves when the player moves', () => {
  /** Saltwick's cargo ship ready to leave, the player parked IN its lane (12 m along, 5 m across), real circles. */
  const hold = (): { tr: ReturnType<typeof spawnAt>; s: Trader; P: P } => {
    const tr = spawnAt(w1.routes, { route: 1, leg: 'out', fromEnd: 1e9, berthed: 3 }), P = at(12, -5)
    return { tr, s: tr.ships[0]!, P }
  }
  it('hails exactly once, after hailAfter s of being held and not before; never while in line or in a cinematic; the held ship does not leave', () => {
    withPads(() => {
      const { tr, s, P } = hold(), ctx = ctxOf(P)
      let run = 0, gapT = 0, hails = 0, runAtHail = -1, held = false, early = false, atEarly = false
      for (let i = 0; i < 90 * 60; i++) {
        stepTraffic(tr, ctx, FRAME)
        if (heldByPlayer(s, w1.routes)) { run += FRAME; gapT = 0; held = true } else if ((gapT += FRAME) > 3.5) run = 0 // (the test's own count of the seconds held; a brief flicker of the predicate does not end an episode)
        if (takeHail(tr, w1.routes, true) || takeHail(tr, w1.routes, false, true)) early = true // (in line / in a cinematic: never hails, never consumes it)
        if (run < TUNING.traffic.hailAfter - 0.1 && takeHail(tr, w1.routes, false)) atEarly = true
        if (takeHail(tr, w1.routes, false)) { hails++; runAtHail = run }
      }
      console.log('Q455 a', { runAtHail, hails, along: s.along })
      expect(held, 'the ship was held by the player').toBe(true)
      expect(s.along, 'and never got out').toBeLessThan(10)
      expect(early, 'no hail while in line or in a cinematic').toBe(false)
      expect(atEarly, 'no hail before hailAfter').toBe(false)
      expect(hails, 'exactly one hail in the episode').toBe(1)
      expect(runAtHail, 'hailed after hailAfter s of being held').toBeGreaterThanOrEqual(TUNING.traffic.hailAfter - 0.1)
      expect(runAtHail, 'and not much later').toBeLessThan(TUNING.traffic.hailAfter + 1)
    })
  }, ciTime(60_000))
  it('when the player moves 400 m away the ship leaves within 30 s and is no longer held; a second hold of the same ship hails again', () => {
    withPads(() => {
      const { tr, s, P } = hold(), near = ctxOf(P), far = ctxOf({ x: B.x + fx * 400, z: B.z + fz * 400 })
      let hails = 0, i = 0
      for (; i < 60 * 60; i++) { stepTraffic(tr, near, FRAME); if (takeHail(tr, w1.routes, false)) hails++ }
      expect(hails, 'first episode hailed').toBe(1)
      expect(heldByPlayer(s, w1.routes), 'held before the player moves').toBe(true)
      const home = { x: s.x, z: s.z, heading: s.heading } // (where it lay: the held ship's own pose)
      let out = -1
      for (let k = 0; k < 40 * 60 && out < 0; k++) { stepTraffic(tr, far, FRAME); if (s.along > 20) out = k * FRAME; if (takeHail(tr, w1.routes, false)) hails++ }
      console.log('Q455 b', { out, hails, held: heldByPlayer(s, w1.routes) })
      expect(out, 'the ship left once the player moved').toBeGreaterThan(0)
      expect(out, 'within 30 s').toBeLessThan(30)
      expect(heldByPlayer(s, w1.routes), 'no longer held').toBe(false)
      expect(hails, 'no more hails while it left').toBe(1)
      // the same ship back at its berth (as if called back) with the player back in its lane: a new hold, a new hail
      s.x = home.x; s.z = home.z; s.heading = s.chosen = home.heading; s.speed = 0; s.vx = s.vz = 0; s.yawRate = 0; s.along = 0; s.stuckAlong = 0; s.stuckT = 0; s.behaviour = 'departing'
      for (let k = 0; k < 70 * 60; k++) { stepTraffic(tr, near, FRAME); if (takeHail(tr, w1.routes, false)) hails++ }
      console.log('Q455 b2', { hails, held: heldByPlayer(s, w1.routes) })
      expect(hails, 'the second hold of the same ship hailed exactly once more').toBe(2)
    })
  }, ciTime(60_000))
  it('an arriving ship does not take the held ship\'s slot nor stand jammed within 12 m of it', () => {
    withPads(() => {
      const { tr, s, P } = hold(), ctx = ctxOf(P)
      for (let i = 0; i < 40 * 60; i++) stepTraffic(tr, ctx, FRAME) // (held by now)
      expect(heldByPlayer(s, w1.routes), 'held').toBe(true)
      const b = spawnAt(w1.routes, { route: 4, leg: 'back', fromEnd: 60, hull: 'cargoB' }).ships[0]!; b.id = 1; tr.ships.push(b)
      let nearest = Infinity, jam = 0, berthedNear = false
      for (let i = 0; i < 60 * 60; i++) {
        stepTraffic(tr, ctx, FRAME)
        const d = Math.hypot(b.x - s.x, b.z - s.z); nearest = Math.min(nearest, d)
        if (d < 12 && b.hitT <= 3 && Math.abs(b.speed) < 0.05) jam += FRAME
        if (b.behaviour === 'berthed' && d < 12) berthedNear = true
      }
      // the player moves 400 m away: the held ship leaves and the arriving ship berths, within a bound
      const far = ctxOf({ x: B.x + fx * 400, z: B.z + fz * 400 }); let bIn = -1
      for (let i = 0; i < 90 * 60 && bIn < 0; i++) { stepTraffic(tr, far, FRAME); if (b.behaviour === 'berthed') bIn = i * FRAME }
      console.log('Q455 c', { nearest, jam, berthedNear, bBeh: b.behaviour, bDock: b.dock, bIn })
      expect(bIn, 'the arriving ship berths once the player has moved away').toBeGreaterThan(0)
      expect(bIn, 'within 30 s (measured 13.8 s)').toBeLessThan(30)
      expect(berthedNear, 'it never berthed on top of the held ship').toBe(false)
      expect(jam, 'never stood jammed within 12 m of the held ship').toBeLessThan(1)
    })
  }, ciTime(120_000))
})
