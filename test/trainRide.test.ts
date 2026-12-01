// Q597: riding a train with your boat (src/sim/trainDock.ts coupling / riding / uncoupling, src/sim/trains.ts the ride slot), against the REAL trains.
import { describe, expect, it } from 'vitest'
import { getWorld } from '../src/sim/world.ts'
import { bodyLength, carOffsets, decodeTrains, encodeTrains, futureSlotFrame, newTrains, slotFrame, slotOffset, stepTrains, trainCars, trainLength, type TrainsState } from '../src/sim/trains.ts'
import { makeTrainCtx, type TrainCtx } from '../src/sim/trainWorld.ts'
import { abortTrainDock, beginCouple, resumeRide, beginUncouple, uncoupleSide, boatFit, lockAt, newTrainDock, relOf, stepTrainDock, toWorld, trainFrozen, trainKinematic, trainRiding, trainSavePose, type TrainDockEvent, type TrainDockInput, type TrainDockState, type TrainPose } from '../src/sim/trainDock.ts'
import { TUNING } from '../src/sim/tuning.ts'
import { ciTime, tier } from './soak.ts'
import { heightAt } from '../src/sim/terrain.ts'
import { aerialEye, boatEye, groundLos, lookTarget, newLookState, stepTrackside, trainPath, tugEye, type ShotEnv } from '../src/sim/lookAround.ts'
import { blockedAt, solidsNear } from '../src/sim/trainWorld.ts'
import { freeFraction } from '../src/sim/collision.ts'
import { carFrame, carPoseOf } from '../src/sim/trains.ts'
import { VESSELS } from '../src/sim/vessel.ts'

const DT = 1 / 60, C = TUNING.trains.cruise, BOAT = { len: 14, hw: 1.8, centre: 0.5 }

/** The game's own viewer (the ship): the ridden train is SEEN, so it never respawns under the player. Off (the viewer far away) for the older tests: a blocked train may sink, which ends the ride, and they test that. */
let VIEWER_NEAR = false
interface Rig { ctx: TrainCtx; st: TrainsState; ship: TrainPose }
function rig(seed: number, warm = tier(6, 20)): Rig {
  const ctx = makeTrainCtx(getWorld(seed)), st = newTrains(ctx)
  st.runners = []
  for (let i = 0; i < warm * 60; i++) { ctx.viewer = { x: st.trains[0]!.x, z: st.trains[0]!.z }; stepTrains(st, ctx, DT) }
  const t = st.trains[0]!, o = st.trains[1]!
  if (Math.hypot(o.x - t.x, o.z - t.z) < 250) { o.x += 500; for (let i = 0; i < o.trail.length; i += 2) o.trail[i]! += 500 }
  return { ctx, st, ship: { x: 0, z: 0, heading: 0, vx: 0, vz: 0 } }
}
const inp = (r: Rig, o: Partial<TrainDockInput> = {}): TrainDockInput => ({ offer: undefined, holdDown: false, busy: false, skip: false, trains: r.st, ship: r.ship, dt: DT, ...o })
function tick(r: Rig, s: TrainDockState, o: Partial<TrainDockInput> = {}): TrainDockEvent[] {
  if (!trainFrozen(s)) { r.ctx.viewer = { x: r.ship.x + (VIEWER_NEAR ? 0 : 2000), z: r.ship.z } ; stepTrains(r.st, r.ctx, DT) } // (the viewer far away: a blocked train may sink, which ends the ride: tested on its own)
  const out = stepTrainDock(s, inp(r, o))
  if (out.pose) r.ship = out.pose
  return out.events
}
/** Locked beside car 1 of the express, then Ride along. */
function coupled(seed = 1): { r: Rig; s: TrainDockState; events: TrainDockEvent[] } {
  const r = rig(seed), s = newTrainDock()
  r.ship = lockAt(s, r.st, 0, 1, 1)
  const e = beginCouple(s, r.st, BOAT, r.ship)!
  const events: TrainDockEvent[] = [e]
  if (e.type === 'coupleStart' && e.jumped) r.ship = { ...e.jumped, vx: 0, vz: 0 }
  for (let i = 0; i < 60 * 20 && s.phase === 'coupling'; i++) events.push(...tick(r, s)) // (a scene: the game reads no Interact (holdDown false) even with the Cross that chose Ride along still held)
  return { r, s, events }
}

describe('Q597: the ride slot in the train', () => {
  it('trainCars / bodyLength / slotOffset: no ride = the consist; a slot behind a car pushes the cars behind back by its open share; at the end it only lengthens the body', () => {
    const t = rig(1, 1).st.trains[0]!, n = carOffsets('passenger').length, G = TUNING.trains.carGap
    expect(trainCars(t)).toEqual(carOffsets('passenger')); expect(bodyLength(t)).toBe(trainLength('passenger')); expect(slotOffset(t)).toBeUndefined(); expect(slotFrame(t)).toBeUndefined()
    for (const open of [0, 0.5, 1]) {
      t.ride = { after: 2, len: 14, hw: 2, open, want: 1 }
      const cars = trainCars(t), base = carOffsets('passenger')
      for (let i = 0; i < n; i++) expect(cars[i]!.off).toBeCloseTo(base[i]!.off + (i > 2 ? open * (14 + G) : 0), 9)
      expect(bodyLength(t)).toBeCloseTo(trainLength('passenger') + open * (14 + G), 9)
      expect(slotOffset(t)).toBeCloseTo(base[2]!.off + base[2]!.len / 2 + G + 7, 9)
    }
    t.ride = { after: n - 1, len: 14, hw: 2, open: 1, want: 1 }
    expect(slotOffset(t)).toBeCloseTo(trainLength('passenger') + G + 7, 9)
    expect(trainCars(t)).toEqual(carOffsets('passenger'))
  })
  it('the slot opens and closes smoothly with the world time, and goes once closed; it is never saved', () => {
    const r = rig(1, 1), t = r.st.trains[0]!
    t.ride = { after: 2, len: 14, hw: 2, open: 0, want: 1 }
    for (let i = 0; i < 60; i++) stepTrains(r.st, r.ctx, DT)
    expect(t.ride!.open).toBeCloseTo(1 / TUNING.trainRide.open, 3)
    const enc = encodeTrains(r.st)
    expect(enc).not.toContain('ride'); expect(decodeTrains(enc, r.ctx)?.trains[0]?.ride).toBeUndefined()
    t.ride!.want = 0
    for (let i = 0; i < 60 * (TUNING.trainRide.open + 1); i++) stepTrains(r.st, r.ctx, DT)
    expect(t.ride).toBeUndefined()
  })
  it('boatFit: the length over the hull circles and the middle along them', () => {
    expect(boatFit([4, 0, -4], 1.5)).toEqual({ len: 11, centre: 0 })
    expect(boatFit([5, -3], 1)).toEqual({ len: 10, centre: 1 })
  })
})

describe('Q597: coupling, riding and leaving', () => {
  it('Ride along from the menu: coupling (only its last seconds shown: a jump along the side) ends IN LINE behind the last car, riding, the world running', () => {
    const { r, s, events } = coupled()
    expect(events.map((e) => e.type)).toContain('coupled')
    expect(s.phase).toBe('riding'); expect(trainRiding(s)).toBe(true); expect(trainKinematic(s)).toBe(true); expect(trainFrozen(s)).toBe(false)
    const t = r.st.trains[0]!, f = slotFrame(t)!, rel = relOf(f, r.ship)
    expect(rel.u).toBeCloseTo(-BOAT.centre, 6); expect(rel.w).toBeCloseTo(0, 6); expect(rel.psi).toBeCloseTo(0, 6)
    expect(t.ride).toMatchObject({ after: carOffsets('passenger').length - 1, open: 1 })
  })
  it('the coupling moves smoothly after its start (no step bigger than the train\'s plus the coupling\'s speed)', () => {
    const r = rig(2), s = newTrainDock()
    r.ship = lockAt(s, r.st, 0, 1, -1)
    const e = beginCouple(s, r.st, BOAT, r.ship)!
    if (e.type === 'coupleStart' && e.jumped) r.ship = { ...e.jumped, vx: 0, vz: 0 }
    let prev = { x: r.ship.x, z: r.ship.z }, worst = 0
    for (let i = 0; i < 60 * 20 && s.phase === 'coupling'; i++) { tick(r, s); const d = Math.hypot(r.ship.x - prev.x, r.ship.z - prev.z); worst = Math.max(worst, d); prev = { x: r.ship.x, z: r.ship.z } }
    expect(s.phase).toBe('riding')
    expect(worst).toBeLessThan((C + TUNING.trainRide.coupleRate * 2) * DT)
  })
  it('riding: the boat IS the slot every tick, at the train\'s speed, until the train ends it (sinks or jumps: rideEnded, at rest)', () => {
    for (const seed of tier([1, 3], [1, 2, 3, 4, 5])) {
      const { r, s } = coupled(seed)
      for (let i = 0; i < 60 * tier(10, 60) && s.phase === 'riding'; i++) {
        const ev = tick(r, s)
        if (s.phase !== 'riding') { expect(ev.map((e) => e.type)).toContain('rideEnded'); break }
        const f = slotFrame(r.st.trains[0]!)!, p = toWorld(f, { u: -BOAT.centre, w: 0, psi: 0 })
        expect(Math.hypot(r.ship.x - p.x, r.ship.z - p.z), `seed ${seed}`).toBeLessThan(1e-9)
        expect(Math.hypot(r.ship.vx - f.dx * C, r.ship.vz - f.dz * C)).toBeLessThan(1e-9)
      }
    }
  })
  it('a sinking train ends the ride at once; abortTrainDock clears the slot', () => {
    const { r, s } = coupled()
    r.st.trains[0]!.sinkDir = 1
    const ev = stepTrainDock(s, inp(r)).events
    expect(ev).toEqual([{ type: 'rideEnded', why: 'sink' }]); expect(s.phase).toBe('idle'); expect(r.st.trains[0]!.ride?.want).toBe(0)
    const b = coupled()
    abortTrainDock(b.s, b.r.st)
    expect(b.s.phase).toBe('idle'); expect(b.s.slot).toBeUndefined(); expect(b.r.st.trains[0]!.ride).toBeUndefined()
  })
  it('leaving: Interact must be released first (the Cross that chose Ride), then held for the dock hold time; the boat swings out and is handed back at the train\'s speed; the slot closes', () => {
    const { r, s } = coupled()
    for (let i = 0; i < 60 * 3; i++) tick(r, s, { holdDown: true }) // (still the held Cross: latched)
    expect(s.phase).toBe('riding'); expect(s.hold).toBe(0)
    tick(r, s)
    const evs: string[] = []
    for (let i = 0; i < 60 * 3 && s.phase === 'riding'; i++) evs.push(...tick(r, s, { holdDown: true }).map((e) => e.type))
    expect(evs[0]).toBe('leaveStart'); expect(evs).toContain('uncoupleStart'); expect(s.phase).toBe('uncoupling')
    const hand: TrainDockEvent[] = []
    for (let i = 0; i < 60 * 5 && s.phase === 'uncoupling'; i++) hand.push(...tick(r, s))
    const u = hand.find((e) => e.type === 'undocked')
    expect(u).toBeDefined(); expect(s.phase).toBe('idle')
    if (u?.type === 'undocked') expect(Math.hypot(u.vx, u.vz)).toBeCloseTo(Math.hypot(C, TUNING.trainDock.releaseOut), 1)
    expect(r.st.trains[0]!.ride?.want ?? 0).toBe(0)
  })
  it('letting go early cancels the leave hold; beginUncouple works only while riding; the save pose while riding lies beside the train', () => {
    const { r, s } = coupled()
    tick(r, s)
    const a = [...tick(r, s, { holdDown: true }), ...tick(r, s, { holdDown: true })].map((e) => e.type)
    expect(a).toEqual(['leaveStart']); expect(s.hold).toBeGreaterThan(0)
    expect(tick(r, s).map((e) => e.type)).toEqual(['leaveCancel']); expect(s.hold).toBe(0)
    const p = trainSavePose(s, r.st)!, rel = relOf(slotFrame(r.st.trains[0]!)!, p)
    expect(Math.abs(rel.w)).toBeCloseTo(TUNING.trainDock.releaseGap, 6)
    const idle = newTrainDock(); expect(beginUncouple(idle, r.st)).toBeUndefined()
    expect(beginUncouple(s, r.st)?.type).toBe('uncoupleStart')
  })
  it('a coupling with no room (the world not clear along the side) is refused and leaves no slot', () => {
    const r = rig(1), s = newTrainDock()
    r.ship = lockAt(s, r.st, 0, 1, 1)
    expect(beginCouple(s, r.st, BOAT, r.ship, () => false)).toBeUndefined()
    expect(s.phase).toBe('locked'); expect(r.st.trains[0]!.ride).toBeUndefined()
  })
  it('review: the Cross that chose Ride along stays latched through the coupling (a scene reads no Interact), so holding it on into the ride does not leave', () => {
    const { r, s } = coupled()
    expect(s.latch).toBe(true)
    for (let i = 0; i < 60 * 3; i++) tick(r, s, { holdDown: true })
    expect(s.phase).toBe('riding'); expect(s.hold).toBe(0)
  })
  it('Skip during the coupling goes straight into the ride; the ropes show only while riding (ride.on)', () => {
    const r = rig(1), s = newTrainDock()
    r.ship = lockAt(s, r.st, 0, 1, 1)
    beginCouple(s, r.st, BOAT, r.ship)
    expect(r.st.trains[0]!.ride!.on).toBeFalsy()
    const ev = tick(r, s, { skip: true }).map((e) => e.type)
    expect(ev).toEqual(['skipped', 'coupled']); expect(s.phase).toBe('riding'); expect(r.st.trains[0]!.ride!.on).toBe(true)
    beginUncouple(s, r.st); expect(r.st.trains[0]!.ride!.on).toBe(false)
  })
  it('leaving goes out on the other side when the boat\'s own side is not clear', () => {
    const { r, s } = coupled()
    const own = s.side, f = () => slotFrame(r.st.trains[0]!)!
    beginUncouple(s, r.st, (p) => Math.sign(relOf(f(), p).w) !== own || Math.abs(relOf(f(), p).w) < 1)
    expect(s.side).toBe(-own)
  })
  it('Q644: the stick held as the leave hold completes picks the side (right = +n, the boat\'s right: it faces along the train); the boat ends up on that side', () => {
    for (const steer of [1, -1] as const) {
      const { r, s } = coupled()
      tick(r, s)
      for (let i = 0; i < 60 * 3 && s.phase === 'riding'; i++) tick(r, s, { holdDown: true, steer })
      expect(s.phase).toBe('uncoupling'); expect(s.side).toBe(steer)
      for (let i = 0; i < 60 * 5 && s.phase === 'uncoupling'; i++) tick(r, s)
      const rel = relOf(slotFrame(r.st.trains[0]!) ?? carFrame(r.st.trains[0]!, s.car), r.ship)
      expect(Math.sign(rel.w)).toBe(steer)
      // (the boat's right: its heading turned right (steering decreases it) swings the bow toward +n)
      const h = r.ship.heading, d = { x: Math.sin(h), z: Math.cos(h) }, n = { x: -d.z, z: d.x }, h2 = h - 0.1, d2 = { x: Math.sin(h2), z: Math.cos(h2) }
      expect((d2.x - d.x) * n.x + (d2.z - d.z) * n.z).toBeGreaterThan(0)
    }
  })
  it('Q642 wiring: the game floors the boat view\'s eye over the ground under it (boatEye gets the height field)', async () => {
    const src = (await import('node:fs')).readFileSync('src/main.ts', 'utf8')
    expect(src).toMatch(/boatEye\(\{ x: sim\.x, y: ship\.pos3D\.y, z: sim\.z, heading: sim\.heading, pitch: sim\.pitch \}, playerVessel, \(x, z\) => heightAt\(SEED, x, z\)\)/)
    expect(src).toMatch(/Math\.max\(e\.y, heightAt\(SEED, e\.x, e\.z\) \+ TUNING\.lookAround\.eyeFloor\)/) // (and again in the game; the boat's eye is rigid with its hull since 2026-11-25, no low-pass)
  })
  it('Q644 wiring: the game passes the move stick\'s steering axis into the train flow (and the leave hook takes one)', async () => {
    const src = (await import('node:fs')).readFileSync('src/main.ts', 'utf8')
    expect(src).toMatch(/lapse: trainLapse, steer: leaveSteerNow\(padStick\.x\) \}\)/); expect(src).toMatch(/const leaveSteerNow = [^\n]*steer: touchOut\.steer \}\)\.steerX\n/) // (review: no tilt in it)
    expect((await import('node:fs')).readFileSync('src/sim/shipPhysics.ts', 'utf8')).toMatch(/s\.heading -= input\.steer \* turn \* dt/) // (steering right LOWERS the heading: the bow swings toward +n, the boat's right; the side test below rests on it); expect(src).toMatch(/steer: x\.steer/); expect(src).toMatch(/trainLeaveNow: \(steer = 0\)/)
  })
  it('Q644: a stick-chosen side that is not clear falls back to the other side', () => {
    for (const steer of [1, -1] as const) {
      const { r, s } = coupled(), f = () => slotFrame(r.st.trains[0]!)!
      beginUncouple(s, r.st, (p) => Math.sign(relOf(f(), p).w) !== steer || Math.abs(relOf(f(), p).w) < 1, steer)
      expect(s.side).toBe(-steer)
    }
  })
  it('Q644: a light touch of the stick (under leaveSteer) does not count; no stick: away from the coming curve, on straight track the side it came in on', () => {
    const { r, s } = coupled()
    expect(uncoupleSide(s, r.st, TUNING.trainDock.leaveSteer * 0.9 * -s.side)).toBe(uncoupleSide(s, r.st, 0))
    let curved = 0, straight = 0
    for (let i = 0; i < 60 * 90 && (curved === 0 || straight === 0); i++) {
      tick(r, s)
      if (i % 15) continue
      const t = r.st.trains[0]!, f0 = slotFrame(t)!, f1 = futureSlotFrame(t, TUNING.trainDock.undockSeconds + 3)!, dh = Math.atan2(Math.sin(f1.h - f0.h), Math.cos(f1.h - f0.h))
      if (Math.abs(dh) >= TUNING.trainDock.leaveCurve) { expect(uncoupleSide(s, r.st, 0)).toBe(dh > 0 ? 1 : -1); curved++ } // (a positive turn is toward -n: the boat leaves on +n, away from it)
      else { expect(uncoupleSide(s, r.st, 0)).toBe(s.side); straight++ }
    }
    expect(curved).toBeGreaterThan(0); expect(straight).toBeGreaterThan(0)
  })
  it('resumeRide (a reload mid-ride): straight into the ride at the end, latched, at the train\'s speed; a sinking train: nothing changes', () => {
    const r = rig(1), s = newTrainDock()
    const p = resumeRide(s, r.st, 0, -1, BOAT)!
    expect(s).toMatchObject({ phase: 'riding', slot: 'end', train: 0, side: -1, latch: true })
    expect(r.st.trains[0]!.ride).toMatchObject({ after: carOffsets('passenger').length - 1, open: 1, on: true })
    const rel = relOf(slotFrame(r.st.trains[0]!)!, p); expect(rel.u).toBeCloseTo(-BOAT.centre, 6); expect(rel.w).toBeCloseTo(0, 6)
    expect(Math.hypot(p.vx, p.vz)).toBeCloseTo(C, 6)
    r.ship = p
    for (let i = 0; i < 30; i++) tick(r, s, { holdDown: true })
    expect(s.phase).toBe('riding'); expect(s.hold).toBe(0) // (a button held through the load does nothing)
    const b = rig(1, 1), s2 = newTrainDock(); b.st.trains[0]!.sinkDir = 1
    expect(resumeRide(s2, b.st, 0, 1, BOAT)).toBeUndefined(); expect(s2.phase).toBe('idle'); expect(b.st.trains[0]!.ride).toBeUndefined()
  })
})

describe('Q630: the look-around eyes while riding', () => {
  it('the tug view\'s eye rides with the tug\'s pitch (Pavel 2026-11-23: "the camera doesn\'t follow the lead tug"): over a ride it stays at least 2 m above the ground at the tug\'s BOW, so a climbing bow never rises round it', () => {
    let low = Infinity, steep = 0
    for (const seed of tier([1, 3], [1, 2, 3, 4, 5])) {
      const { r, s } = coupled(seed)
      for (let i = 0; i < 60 * tier(20, 60); i++) {
        tick(r, s)
        if (i % 6 !== 0) continue
        const t = r.st.trains[0]!, p = carPoseOf(t, 0, 0, seed), f = carFrame(t, 0), e = tugEye(p, f)
        const bx = f.x + f.dx * p.len / 2, bz = f.z + f.dz * p.len / 2
        low = Math.min(low, e.y - heightAt(seed, bx, bz)); steep = Math.max(steep, Math.abs(p.rotX))
      }
    }
    expect(steep, 'the ride must climb a real slope, or the test proves nothing (the old level eye: 1.45 m on 0.33 rad)').toBeGreaterThan(0.15)
    expect(low, `steepest pitch ${steep.toFixed(2)} rad`).toBeGreaterThanOrEqual(2)
  })
  it('for 60 s (quick: 20 s) on 5 seeds (quick: 2) the boat view\'s eye (every vessel) and the tug view\'s eye stay at least 1 m above the ground, and the boat view opens looking against the train travel direction', () => {
    for (const seed of tier([1, 3], [1, 2, 3, 4, 5])) { // (the quick tier: 2 seeds, 20 s; the soak: 5 seeds, 60 s)
      const { r, s } = coupled(seed)
      expect(trainRiding(s), `seed ${seed}`).toBe(true)
      let low = Infinity
      for (let i = 0; i < 60 * tier(20, 60); i++) {
        tick(r, s)
        const t = r.st.trains[0]!
        if (i % 6 !== 0) continue
        // (Q642 review: with the height field the boat eye's half of `low >= 1` only shows the floor is applied (eyeFloor 1.5 m by construction; the raw eye dipped to 0.92 m on seed 1); the floor itself: test/lookAround.test.ts, the game's wiring: the Q642 wiring test above; the tug's eye is the real check here)
        for (const v of VESSELS) { const e = boatEye({ x: r.ship.x, y: heightAt(seed, r.ship.x, r.ship.z), z: r.ship.z, heading: r.ship.heading }, v, (x, z) => heightAt(seed, x, z)); low = Math.min(low, e.y - heightAt(seed, e.x, e.z)) }
        const tg = tugEye(carPoseOf(t, 0, 0, seed), carFrame(t, 0)); low = Math.min(low, tg.y - heightAt(seed, tg.x, tg.z))
        // the boat view looks back: the point it looks at is BEHIND the boat (the head is ahead of it), the tug view looks ahead of the tug
        const b = boatEye({ x: r.ship.x, y: heightAt(seed, r.ship.x, r.ship.z), z: r.ship.z, heading: r.ship.heading }, 'sailboat'), bt = lookTarget(b, Math.PI, 0)
        const sf = slotFrame(t)! // (the train's direction of travel at the boat's slot, from the trail: not the boat's own heading)
        expect((bt.x - b.x) * sf.dx + (bt.z - b.z) * sf.dz, `seed ${seed} tick ${i}`).toBeLessThan(0)
        const ahead = lookTarget(tg, 0, 0), f = carFrame(t, 0)
        expect((ahead.x - tg.x) * f.dx + (ahead.z - tg.z) * f.dz).toBeGreaterThan(0)
      }
      expect(low, `seed ${seed}`).toBeGreaterThanOrEqual(1)
    }
  })
})

describe('Q630 slice 2: the trackside shots on the real trains', () => {
  // (A window in which the other train comes within `lookAhead` of the head is not judged: the plan sees the other train only for its first `planSeesOther` s, so a meeting
  // later in the plan is a steering decision it cannot foresee (the game drops a stale plan, Q642 `planStale`). Since Q821 (the bigger home village) seed 2's trains meet at 56-74 s: 8.7 and 11 m off.)
  it('the broadcast path predicts the head: where `ahead(70)` said, 5 s later (70 m at cruise) the head is, within 3 m, on 5 seeds, whenever the other train stays beyond the look-ahead', () => {
    let judged = 0, windows = 0
    for (const seed of tier([1, 3], [1, 2, 3, 4, 5])) {
      const r = rig(seed, 8), t = r.st.trains[0]!, o = r.st.trains[1]!
      let worst = 0
      for (let k = 0; k < tier(3, 6); k++) {
        for (let i = 0; i < 60 * 4; i++) { r.ctx.viewer = { x: t.x + 2000, z: t.z }; stepTrains(r.st, r.ctx, DT) }
        const p = trainPath(t, r.st.clock).ahead(70)
        let near = Math.hypot(o.x - t.x, o.z - t.z)
        for (let i = 0; i < Math.round(70 / C * 60); i++) { r.ctx.viewer = { x: t.x + 2000, z: t.z }; stepTrains(r.st, r.ctx, DT); near = Math.min(near, Math.hypot(o.x - t.x, o.z - t.z)) }
        windows++
        if (near < TUNING.trains.lookAhead) continue
        judged++
        worst = Math.max(worst, Math.hypot(p.x - t.x, p.z - t.z))
      }
      expect(worst, `seed ${seed}`).toBeLessThan(3)
    }
    expect(judged, `${judged} of ${windows} windows judged`).toBeGreaterThanOrEqual(windows - tier(1, 4)) // (most windows are judged: the exclusion is the exception)
  })
  it('a ride in trackside: shots follow each other, the camera is at least 1.5 m above the ground, sees its foot when it starts, and the train passes within shotMiss of it (quick: 1 seed 45 s; soak: 5 seeds 120 s)', () => {
    for (const seed of tier([1], [1, 2, 3, 4, 5])) {
      const { r, s } = coupled(seed)
      const env: ShotEnv = {
        ground: (x, z) => heightAt(seed, x, z), ok: (x, z) => !blockedAt(r.ctx, x, z, 3), prepare: (x, z) => { solidsNear(r.ctx, x, z, 60) }, // (as the game: the props round the foot are built before the line of sight)
        los: (a, b) => groundLos(env.ground, a, b) && freeFraction(r.ctx.world.hash, a.x, a.y, a.z, b.x, b.y, b.z, 2, 0.5) >= 0.999 && freeFraction(r.ctx.tileHash, a.x, a.y, a.z, b.x, b.y, b.z, 2, 0.5) >= 0.999,
      }
      const ls = newLookState(); ls.view = 'trackside'
      let shots = 0, closest = Infinity, low = Infinity, aerialT = 0, blindAir = 0
      const ended: { why: string; closest: number }[] = []
      VIEWER_NEAR = true
      try {
        for (let i = 0; i < 60 * tier(45, 120) && s.phase === 'riding'; i++) {
          tick(r, s)
          if (s.phase !== 'riding') break
          const t = r.st.trains[0]!, path = trainPath(t, r.st.clock), before = ls.ends?.length ?? 0, res = stepTrackside(ls, path, env, DT)
          if ((ls.ends?.length ?? 0) > before) { ended.push({ why: ls.ends![ls.ends!.length - 1]!, closest }); closest = Infinity }
          if (!res) { const a = aerialEye(ls, path, env.ground, DT, env), mid = path.body(path.tail / 2); aerialT++; if (!env.los(a, { x: mid.x, y: heightAt(seed, mid.x, mid.z) + 2.5, z: mid.z })) blindAir++; continue } // (Q652: no ground shot = the aerial camera)
          if (res.cut) { shots++; const f = ls.shot!; expect(env.los(f, { x: f.fx, y: env.ground(f.fx, f.fz) + 2.5, z: f.fz }), `seed ${seed}: the foot is seen`).toBe(true) }
          low = Math.min(low, res.eye.y - heightAt(seed, res.eye.x, res.eye.z))
          const hd = path.body(0), f0 = ls.shot!; if ((hd.x - f0.fx) * f0.dx + (hd.z - f0.fz) * f0.dz < 0) continue // (Q642: reach is measured from the moment the head crosses the foot line, not from the cut, when the head is ~57 m off anyway)
          for (let d = 0; d <= path.tail; d += 6) { const p = path.body(d); closest = Math.min(closest, Math.hypot(p.x - res.eye.x, p.z - res.eye.z)) }
        }
      } finally { VIEWER_NEAR = false }
      const why = `seed ${seed}: ${shots} shots, phase ${s.phase}, ended ${ended.map((e) => `${e.why}@${e.closest.toFixed(0)}m`).join(' ')}`
      expect(s.phase, why).toBe('riding') // (the ride lasted: the ridden train is seen, so it does not respawn)
      expect(shots, why).toBeGreaterThanOrEqual(tier(3, 5)); expect(low, why).toBeGreaterThanOrEqual(1.5)
      expect(aerialT, why).toBeGreaterThan(0); expect(blindAir / aerialT, why).toBeLessThan(0.05) // (Q652: the aerial camera fills the gaps and sees the train's middle (the low-pass may lag a climb for a moment))
      expect(ended.length - ended.filter((e) => e.why === 'past').length, why).toBeLessThanOrEqual(1) // (all but at most one shot end because the boat went by; a share would fail 8 of 9)
      for (const e of ended) if (e.why === 'max') expect(e.closest, why).toBeLessThanOrEqual(TUNING.lookAround.shotMiss) // (a shot that ran out of time still had the train near)
      const within = ended.filter((e) => e.closest <= TUNING.lookAround.shotMiss).length
      expect(ended.length - within, why).toBeLessThanOrEqual(1)
    }
  }, ciTime(tier(30_000, 90_000))) // (Q642: the soak's 5 seeds x 120 s take ~40 s on the Mac, more than the 30 s default; CI multiplies by its slowdown)
})
