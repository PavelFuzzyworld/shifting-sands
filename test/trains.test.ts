import { describe, expect, it } from 'vitest'
import { getWorld } from '../src/sim/world.ts'
import { CONSISTS, FERRY, carFrame, futureCarFrame, trainColliders, RUNNER_HULL, TRAIN_MODELS, carHalfWidth, alongsidePoint, bodyPoint, carLength, carOffsets, carPoses, census, decodeTrains, encodeTrains, interceptTime, nearestTrain, newTrains, personPoses, planDots, runnerDock, runnerPoses, stepTrains, trainGlows, trainLength, trainMarks, trainStats, trainVessels, trainsKey, type TrainsState } from '../src/sim/trains.ts'
import { makeTrainCtx } from '../src/sim/trainWorld.ts'
import { HULLS } from '../src/sim/hulls.ts'
import { MODEL_FOOTPRINTS } from '../src/sim/modelFootprints.ts'
import { newExplored, reveal } from '../src/sim/explored.ts'
import { heightAt } from '../src/sim/terrain.ts'
import { sceneByName, sceneTrains } from '../src/sim/testScenes.ts'
import { TUNING } from '../src/sim/tuning.ts'
import { SOAK, tier, ciTime } from './soak.ts'

const ctx = makeTrainCtx(getWorld(1))
const run = (st: TrainsState, seconds: number, each?: () => void): void => { for (let i = 0; i < seconds * 60; i++) { stepTrains(st, ctx, 1 / 60); each?.() } }
/** Runs for at most `seconds` (always all of them under SOAK) and stops as soon as `done()` is true: the same assertions, minutes less when the event comes early. */
const runUntil = (st: TrainsState, seconds: number, done: () => boolean, each?: () => void): void => { for (let i = 0; i < seconds * 60 && !(done() && !SOAK); i++) { stepTrains(st, ctx, 1 / 60); each?.() } }

describe('trains: the consists', () => {
  it('every model is in the footprint table and the cars are laid end to end behind the head with the gap between them', () => {
    for (const m of TRAIN_MODELS) expect(MODEL_FOOTPRINTS[m], m).toBeDefined()
    for (const kind of ['passenger', 'cargo'] as const) {
      const o = carOffsets(kind)
      expect(o).toHaveLength(CONSISTS[kind].length)
      expect(o[0]!.off - o[0]!.len / 2).toBeCloseTo(0, 9)
      for (let i = 1; i < o.length; i++) expect(o[i]!.off - o[i - 1]!.off).toBeCloseTo((o[i - 1]!.len + o[i]!.len) / 2 + TUNING.trains.carGap, 9)
      expect(o[o.length - 1]!.off + o[o.length - 1]!.len / 2).toBeCloseTo(trainLength(kind), 9)
    }
    expect(carLength(CONSISTS.passenger[1]!)).toBeCloseTo(MODEL_FOOTPRINTS['water/boat-house-a']!.size[2] * 2, 6)
    expect(CONSISTS.cargo[CONSISTS.cargo.length - 1]!.flip).toBe(true)
    // Q317: the boats: houseboats (all four kinds) with ferries between them in the express, a tug leading each train, cargo hulls in the freight
    const ex = CONSISTS.passenger.map((c) => c.model)
    expect(ex[0]).toMatch(/boat-tug/)
    expect(ex.filter((m) => m.startsWith('water/boat-house-')).length).toBeGreaterThanOrEqual(4)
    expect(new Set(ex.filter((m) => m.startsWith('water/boat-house-'))).size).toBeGreaterThanOrEqual(3)
    for (let i = 1; i < ex.length - 1; i++) if (!ex[i]!.includes('boat-house')) expect(ex[i - 1]).toMatch(/boat-house|boat-tug/) // (a ferry always follows a houseboat or the tug)
    expect(CONSISTS.cargo.map((c) => c.model).filter((m) => m.includes('ship-cargo')).length).toBeGreaterThanOrEqual(3)
    // every hull is no wider than the discs the steering and the other train's avoid stand for (BODY_R 2.8 m), and the runners' side offset clears the widest hull by >= 3 m (runner hull half width + 3)
    for (const c of [...CONSISTS.passenger, ...CONSISTS.cargo]) { expect(carHalfWidth(c), c.model).toBeLessThanOrEqual(2.75); expect(carLength(c), c.model).toBeGreaterThan(8); expect(carLength(c), c.model).toBeLessThan(14) }
    const runnerHw = MODEL_FOOTPRINTS[HULLS[RUNNER_HULL].model]!.size[0] / 2 * HULLS[RUNNER_HULL].scale
    expect(TUNING.trains.side - Math.max(...[...CONSISTS.passenger, ...CONSISTS.cargo].map(carHalfWidth)) - runnerHw).toBeGreaterThanOrEqual(3)
    expect(TUNING.trains.carGap).toBeGreaterThanOrEqual(2) // (a rope and a buoy fit between two hulls)
  })
})

describe('trains: they never stop', () => {
  it('a frozen clock (dt 0) changes nothing, and the state is what newTrains says: two trains, a runner per village, the people spread over the villages', () => {
    const st = newTrains(ctx), n = ctx.world.villages.length
    expect(st.trains.map((t) => t.kind)).toEqual(['passenger', 'cargo'])
    expect(st.runners).toHaveLength(n)
    expect(st.pass).toHaveLength(TUNING.trains.passengers)
    expect(census(st)).toEqual({ waiting: 6, runner: 0, train: 0, hopping: 0 })
    for (const p of st.pass) expect(p.dest).not.toBe(p.at)
    const before = JSON.stringify(encodeTrains(st))
    for (let i = 0; i < 100; i++) stepTrains(st, ctx, 0)
    expect(JSON.stringify(encodeTrains(st))).toBe(before)
  })
  it('the cars follow the head\'s trail: each car\'s middle is on the trail at its offset, stands at the ground height, and every car faces along the trail (only the freight\'s tail tug is turned round, pushing)', () => {
    const st = newTrains(ctx)
    run(st, 20)
    const poses = carPoses(st, 1)
    expect(poses).toHaveLength(CONSISTS.passenger.length + CONSISTS.cargo.length)
    for (const q of poses) {
      const t = st.trains[q.train]!, c = carOffsets(t.kind)[q.car]!, p = bodyPoint(t, c.off)
      expect(Math.hypot(q.x - p.x, q.z - p.z), `${q.model} ${q.car}`).toBeLessThan(1e-6)
      expect(Math.abs(q.y - heightAt(1, p.x, p.z)), `${q.model} rides the ground`).toBeLessThan(4)
    }
    const a = poses.find((q) => q.train === 0 && q.car === 0)!, d = poses.find((q) => q.train === 0 && q.car === CONSISTS.passenger.length - 1)!
    for (const q of poses) { // (the drawn heading is the trail's direction there, or its opposite for a flipped car: the line of travel is the same)
      const align = Math.abs(Math.cos(q.rotY - Math.atan2(q.fx, q.fz)))
      expect(align, `${q.model} ${q.car} lies along the trail`).toBeGreaterThan(0.99)
    }
    expect(poses.filter((q) => q.flip).map((q) => `${q.train}:${q.car}`)).toEqual([`1:${CONSISTS.cargo.length - 1}`])
    expect(Math.hypot(a.x - d.x, a.z - d.z)).toBeGreaterThan(trainLength('passenger') * 0.5)
  })
  it('the express\'s ferries are the open-deck cargo hull ship-cargo-c (Pavel\'s choice 2026-11-15; the liner option and ?ferry= are gone)', () => {
    const ex = CONSISTS.passenger.map((c) => c.model)
    expect(ex.filter((m) => m === FERRY.model)).toHaveLength(2)
    expect(FERRY.model).toBe('water/ship-cargo-c')
    expect(ex).not.toContain('water/ship-ocean-liner-small')
  })
  it('a transfer hop stays short (Q317): the door is the car nearest the middle, where the runner lies, for both trains: no passenger flies along the train', () => {
    const st = newTrains(ctx)
    let hops = 0, far = 0
    runUntil(st, 900, () => hops > 40, () => { // (quick tier: stops after 40 hops; SOAK: all 900 s)
      for (const r of st.runners) {
        if (r.ph !== 3) continue
        const poses = personPoses(st, 1, 0)
        st.pass.forEach((p) => {
          if (p.loc !== 3 || p.at !== r.vi || p.d > 0 || (p.to !== 2 && !(p.to === 1 && r.ph === 3))) return
          const q = poses.find((o) => o.key === `rails:${st.pass.indexOf(p)}`)
          if (!q) return
          hops++; far = Math.max(far, Math.hypot(q.x - r.x, q.z - r.z))
        })
      }
    })
    expect(hops).toBeGreaterThan(0)
    expect(far).toBeLessThanOrEqual(10) // (7 m of door side + up to catchRange 3 m of the runner still easing in; the runner lies beside the DOOR car since Q335: beside the train's middle a cargo hop reached 11.3 m; the old car-1 door was 22-29 m off)
  }, ciTime(120000))
  it('the nearest train, the glows, the maps\' marks and schedule dots (explored trains only), the vessels and the debug line', () => {
    const st = newTrains(ctx)
    run(st, 5) // (the first plan takes 3 s)
    const t = st.trains[0]!
    expect(nearestTrain(st, t.x, t.z)).toBeLessThan(trainLength('passenger'))
    expect(nearestTrain(st, 1e6, 1e6)).toBeGreaterThan(1e5)
    expect(trainGlows(st, 1)).toHaveLength(4)
    expect(trainGlows(st, 1).every((g) => st.trains[g.train] !== undefined)).toBe(true) // (Q760: each lamp names its train, so a hidden train's lamps go with its cars and the ridden one's stay)
    { const [f, r] = trainGlows(st, 1), b = bodyPoint(t, 10); expect((f!.x - b.x) * f!.dx + (f!.z - b.z) * f!.dz).toBeGreaterThan(0); expect((r!.x - b.x) * r!.dx + (r!.z - b.z) * r!.dz).toBeGreaterThan(0); expect(Math.hypot(f!.dx, f!.dz)).toBeCloseTo(1, 6) } // (Q630: the head lamp faces forward, the tail lamp backward)
    { t.ride = { after: CONSISTS[t.kind].length - 1, len: 6, hw: 2, open: 1, want: 1, on: true }; expect(trainGlows(st, 1)).toHaveLength(3); t.ride = undefined } // (Q630: a boat riding at the END: no tail lamp facing it)
    const ex = newExplored()
    expect(trainMarks(st, ex)).toEqual([])
    expect(planDots(st, ex)).toEqual([])
    TUNING.trains.showPlan = true // off by default since 2026-11-15 (Pavel); the dots still work when switched on
    reveal(ex, t.x, t.z)
    expect(trainMarks(st, ex).map((m) => m.kind)).toContain('passenger')
    expect(planDots(st, ex).length).toBeGreaterThan(5)
    TUNING.trains.showPlan = false
    expect(planDots(st, ex)).toEqual([])
    const v = trainVessels(st, 1, t.x, t.z)
    expect(v.length).toBeGreaterThanOrEqual(carOffsets('passenger').length)
    for (const q of v.filter((w) => w.id.startsWith('train'))) expect(Math.hypot(q.vx, q.vz)).toBeCloseTo(TUNING.trains.cruise, 6)
    expect(trainVessels(st, 1, t.x + 9000, t.z)).toEqual([])
    expect(trainStats(st)).toMatch(/trains passenger .*runners .*people waiting/)
    expect(runnerPoses(st)).toHaveLength(ctx.world.villages.length)
  })
})

describe('runners: the intercept maths', () => {
  it('a runner going straight at speed v meets a moving target at the time where |target + u t - runner| = v t (checked on several cases)', () => {
    for (const [rx, rz, v, tx, tz, ux, uz] of [[0, 0, 10, 100, 0, 5, 0], [0, 0, 24, 300, 80, -14, 3], [50, -20, 24, -200, 150, 0, 14], [0, 0, 24, 40, 0, 14, 0]] as const) {
      const t = interceptTime(rx, rz, v, tx, tz, ux, uz)!
      expect(t).toBeGreaterThanOrEqual(0)
      expect(Math.hypot(tx + ux * t - rx, tz + uz * t - rz)).toBeCloseTo(v * t, 6)
    }
    expect(interceptTime(0, 0, 10, 100, 0, 5, 0)).toBeCloseTo(20, 9)
    expect(interceptTime(0, 0, 4, 100, 0, 10, 0)).toBeUndefined()
    expect(interceptTime(5, 5, 4, 5, 5, 10, 0)).toBe(0)
  })
})

describe('runners: meeting the scheduled train', () => {
  it('runners book a waypoint of a broadcast schedule, leave in time, lock alongside close to the booked time, run with the train, and are back docked (people conserved at every tick)', () => {
    const st = newTrains(ctx), K = TUNING.trains
    const seen = new Set<number>(), meetErr: number[] = []
    const was = st.runners.map((r) => r.ph)
    let alongside = 0
    runUntil(st, 700, () => seen.size === 6 && meetErr.length >= 3, () => { // (quick tier: stops after 3 lock-ons, SOAK runs all 700 s; the median below is a median of what it saw)
      const c = census(st)
      expect(c.waiting + c.runner + c.train + c.hopping).toBe(K.passengers)
      st.runners.forEach((r, i) => {
        seen.add(r.ph)
        if (was[i] !== 3 && r.ph === 3) meetErr.push(Math.abs(st.clock - r.bt))
        if (r.ph === 1 || r.ph === 2) expect(r.btr, 'a departing runner has a booking').toBeGreaterThanOrEqual(0)
        if (r.ph === 3) {
          alongside++
          const a = alongsidePoint(st.trains[r.btr]!, r.sd)
          expect(Math.hypot(r.x - a.x, r.z - a.z)).toBeLessThan(2 * TUNING.trains.catchRange + 0.5) // (it eases onto the place: no pop; a solid beside the train may push it off for a moment: Q443 measured 5.9 m for 1.4 s, seed 1 runner 1 at 595 s, where it was catchRange + 0.5 before; a runner whose train jumps lets go instead of zipping over to it: Q306)
          expect(r.v).toBeCloseTo(K.cruise, 9)
        }
        if (r.ph === 0 || r.ph === 5) { const d = runnerDock(1, r.vi); expect(Math.hypot(r.x - d.x, r.z - d.z)).toBeLessThan(1e-6) }
        expect(r.v).toBeLessThanOrEqual(K.runnerSpeed + 1e-9)
        was[i] = r.ph
      })
    })
    expect([...seen].sort()).toEqual([0, 1, 2, 3, 4, 5])
    expect(alongside).toBeGreaterThan(0)
    expect(meetErr.length, 'enough lock-ons for a median').toBeGreaterThanOrEqual(tier(3, 4))
    expect(Math.min(...meetErr), 'a lock-on near the scheduled time').toBeLessThan(6)
    expect([...meetErr].sort((a, b) => a - b)[Math.floor(meetErr.length / 2)]!, 'most are on time (a train that changes its whim after the booking is chased)').toBeLessThan(12)
  }, ciTime(120000))
  it('the transfer moves people both ways: villagers go onto the train, people aboard bound for a village come off onto its runner and are delivered to the pier', () => {
    const st = newTrains(ctx)
    let toTrain = 0, toRunner = 0, toVillage = 0
    const was = st.pass.map((p) => p.loc)
    runUntil(st, 700, () => toTrain > 0 && toRunner > 0 && toVillage > 0, () => {
      st.pass.forEach((p, i) => {
        if (p.loc !== was[i]) {
          if (p.loc === 2) toTrain++
          if (p.loc === 1 && was[i] === 3) toRunner++
          if (p.loc === 0 && was[i] === 3) toVillage++
          was[i] = p.loc
        }
      })
    })
    expect(toTrain).toBeGreaterThan(0)
    expect(toRunner).toBeGreaterThan(0)
    expect(toVillage).toBeGreaterThan(0)
  }, ciTime(120000))
  it('a person on a train gets off at the village they are bound for, onto that village\'s runner (and only there)', () => {
    const st = newTrains(ctx), rider = st.pass[1]!
    rider.loc = 2; rider.tr = 0; rider.dest = 3; rider.at = 3 // (Q303: village 2 became an XS outpost far off the trains' wanderings, no train came within its runner's reach in 700 s; village 3 is reached. Destinations 1, 3 and 4 all arrive)
    let arrivedAt = -1
    runUntil(st, 700, () => arrivedAt >= 0, () => { if (arrivedAt < 0 && rider.loc === 0) arrivedAt = rider.at })
    expect(arrivedAt).toBe(3)
  }, ciTime(120000))
  it('Q331: a rider who has ridden riderGiveUp s gets off with the first runner that meets the train (never stuck aboard)', () => {
    const st = newTrains(ctx), rider = st.pass[1]!
    rider.loc = 2; rider.tr = 0; rider.dest = 2; rider.at = 3; rider.t = TUNING.trains.riderGiveUp // (bound for the far XS outpost, which its runner seldom reaches)
    let off = -1
    runUntil(st, 600, () => off >= 0, () => { if (off < 0 && rider.loc === 0) off = rider.at })
    expect(off).toBeGreaterThanOrEqual(0)
    expect(off).not.toBe(2) // (it got off before the outpost's runner came: the give-up path)
  }, ciTime(120000))
  it('Q621: landing at a village they did not want, a person keeps what they want (nobody settles); landing at the one they wanted, they pick a new place they have not been at lately', () => {
    const st = newTrains(ctx), stranded = st.pass[1]!, arrived = st.pass[2]!
    // (the end of the hop from a runner to the pier: the rider who gave up got off at village 3, wanting village 2; the other got to the village she wanted)
    stranded.loc = 3; stranded.to = 0; stranded.at = 3; stranded.dest = 2; stranded.d = 0; stranded.t = 0.01
    arrived.loc = 3; arrived.to = 0; arrived.at = 3; arrived.dest = 3; arrived.d = 0; arrived.t = 0.01; arrived.rv = [0, 1]
    run(st, 0.1)
    expect(stranded.loc).toBe(0); expect(stranded.at).toBe(3); expect(stranded.dest).toBe(2) // (Q331 set dest to 3: they lived there)
    expect(arrived.loc).toBe(0); expect(arrived.dest).not.toBe(3)
    expect(arrived.rv).toEqual([0, 1, 3])
    expect([0, 1, 3]).not.toContain(arrived.dest) // (a place not recently visited, while there is one)
  })
  it.skipIf(!SOAK)('SOAK: Q621: a rider who gave up gets off elsewhere, then boards a train again with the village they want unchanged and a fresh ride time', () => {
    const st = newTrains(ctx), rider = st.pass[1]!
    rider.loc = 2; rider.tr = 0; rider.dest = 2; rider.at = 3; rider.t = TUNING.trains.riderGiveUp
    let off = -1, again = false
    run(st, 3000, () => {
      if (off < 0 && rider.loc === 0) off = rider.at
      if (off >= 0 && !again && rider.loc === 2) { again = true; expect(rider.dest).toBe(2); expect(rider.t).toBeLessThan(60) }
    })
    expect(off).toBeGreaterThanOrEqual(0)
    expect(off).not.toBe(2)
    expect(again).toBe(true)
  }, ciTime(900000))
  it('Q331: a rider under riderGiveUp stays aboard a train its own runner does not meet, and its ride time counts up', () => {
    const st = newTrains(ctx), rider = st.pass[1]!
    rider.loc = 2; rider.tr = 0; rider.dest = 2; rider.at = 3; rider.t = 0
    run(st, 120)
    expect(rider.loc).toBe(2)
    expect(rider.t).toBeGreaterThan(119)
  }, ciTime(120000))
  it.skipIf(!SOAK)('SOAK: liveness: a rider bound for the far XS outpost (village 2, off the trains\' wanderings) still gets off there, onto its runner, within 1800 s (measured: about 1300 s at seed 1; a rider is never stuck aboard)', () => {
    const st = newTrains(ctx), rider = st.pass[1]!
    rider.loc = 2; rider.tr = 0; rider.dest = 2; rider.at = 3
    let arrivedAt = -1, t = 0
    while (t < 1800 && arrivedAt < 0) { stepTrains(st, ctx, 1 / 60); t += 1 / 60; if ((rider as { loc: number }).loc === 0) arrivedAt = rider.at }
    expect(arrivedAt, `still aboard after ${Math.round(t)} s`).toBe(2)
  }, ciTime(300000))
  it('the visible people are finite and stand on a pier, a runner\'s deck, or hop (300 s; SOAK; else 60 s)', () => {
    const st = newTrains(ctx)
    let seen = 0
    run(st, tier(60, 300), () => { for (const q of personPoses(st, 1, 0)) { seen++; expect([q.x, q.y, q.z, q.rotY].every(Number.isFinite)).toBe(true) } })
    expect(seen).toBeGreaterThan(0)
    expect(personPoses(st, 1, 0).length).toBeLessThanOrEqual(TUNING.trains.passengers)
  })
})

describe('trains: saving', () => {
  it('a state saved in the middle of a transfer decodes exactly, every load of it goes on identically, and it goes on like the original (the trains, the runners, the people)', () => {
    const a = newTrains(ctx)
    while (!a.runners.some((r) => r.ph === 3)) stepTrains(a, ctx, 1 / 60)
    run(a, 3)
    const text = encodeTrains(a), b = decodeTrains(text, ctx)!, c = decodeTrains(text, ctx)!
    expect(b).toBeDefined()
    expect(encodeTrains(b)).toBe(text) // (the round trip loses nothing that is saved)
    expect(census(b)).toEqual(census(a))
    run(a, 20); run(b, 20); run(c, 20)
    // vs the original: the save rounds to 1 mm / 1 ms, so a timer can run out one tick earlier and a runner's day drifts by a tick (seen 2026-11-15 when the express got 1 m shorter);
    // the trains (which do not wait on timers) go on as before for the first 20 s, and nobody is lost or made. (Not longer: a train's steering picks one of a ladder of turn rates, and a
    // 1 mm difference can tip that pick, after which the two drift apart by decimetres and more; the SOAK's 60 s saw it at 57 s on world 1, 2026-11-25, once Q714 moved a lane.)
    for (let i = 0; i < a.trains.length; i++) { expect(b.trains[i]!.x).toBeCloseTo(a.trains[i]!.x, 1); expect(b.trains[i]!.z).toBeCloseTo(a.trains[i]!.z, 1) }
    if (SOAK) { run(a, 40); run(b, 40); run(c, 40) }
    expect(encodeTrains(c)).toBe(encodeTrains(b)) // (a load is deterministic: two loads of one save live the same 20 s, SOAK: a minute)
    const total = (st: TrainsState) => Object.values(census(st)).reduce((n, v) => n + v, 0)
    expect(total(b)).toBe(TUNING.trains.passengers); expect(total(a)).toBe(TUNING.trains.passengers) // (everyone is somewhere: waiting, on a runner, on a train or hopping)
    for (const r of b.runners) { expect([0, 1, 2, 3, 4, 5]).toContain(r.ph); expect([r.x, r.z, r.heading, r.v].every(Number.isFinite)).toBe(true) }
  })
  it('refuses another world, another version, garbage and out-of-range numbers', () => {
    const a = newTrains(ctx), text = encodeTrains(a)
    expect(decodeTrains(null, ctx)).toBeUndefined()
    expect(decodeTrains('{not json', ctx)).toBeUndefined()
    expect(decodeTrains(text.replace('"v":3', '"v":2'), ctx)).toBeUndefined()
    expect(decodeTrains(text.replace(/"key":"\d+"/, '"key":"99"'), ctx)).toBeUndefined()
    const bad = JSON.parse(text) as { trains: number[][] }
    bad.trains[0]![1] = 1e6
    expect(decodeTrains(JSON.stringify(bad), ctx)).toBeUndefined()
    const bad2 = JSON.parse(text) as { pass: unknown[][] }
    bad2.pass[0]![8] = 'chars/not-a-person'
    expect(decodeTrains(JSON.stringify(bad2), ctx)).toBeUndefined()
    const bad3 = JSON.parse(text) as { runners: number[][] }
    bad3.runners[0]![0] = 99
    expect(decodeTrains(JSON.stringify(bad3), ctx)).toBeUndefined()
    expect(trainsKey(7)).toBe('shifting-sands:trains:v3:seed7')
  })
})

describe('trains: the scenes', () => {
  it('train-runner: the home village\'s runner locks onto the express about 10 s in, with a villager waiting and a rider aboard bound for the village', () => {
    const st = sceneTrains(sceneByName('train-runner')!)!, r = st.runners[0]!
    expect(census(st).train).toBeGreaterThanOrEqual(1)
    let t = 0
    while (r.ph !== 3 && t < 40) { stepTrains(st, ctx, 1 / 60); t += 1 / 60 }
    expect(r.ph).toBe(3)
    expect(t).toBeLessThan(20)
  })
  it('train-bump: the express starts 150 m from the parked ship\'s spot, heading at it, and reaches it in about 11 s', () => {
    const sc = sceneByName('train-bump')!, st = sceneTrains(sc)!, t = st.trains[0]!
    const sx = t.x - Math.sin(t.h) * 150, sz = t.z - Math.cos(t.h) * 150
    let first = -1
    for (let i = 0; i < 60 * 20 && first < 0; i++) { stepTrains(st, ctx, 1 / 60); if (Math.hypot(t.x - sx, t.z - sz) < 12) first = i / 60 }
    expect(first).toBeGreaterThan(8)
    expect(first).toBeLessThan(14)
  })
  it('train-obstacle: the express starts 260 m from the big rock, heading at it', () => {
    const st = sceneTrains(sceneByName('train-obstacle')!)!
    expect(st.trains[0]!.trail.length).toBeGreaterThan(10)
  })
})

describe('trains: the car frame (Q312)', () => {
  it('carFrame is the drawn car\'s frame: its middle, the direction of travel as carPoses draws it, the heading of that direction; futureCarFrame at tau 0 is the same and moves the car along the trail / the head\'s arc', () => {
    const st = newTrains(ctx)
    run(st, 20)
    const poses = carPoses(st, 1)
    for (let ti = 0; ti < 2; ti++) for (let ci = 0; ci < CONSISTS[st.trains[ti]!.kind].length; ci++) {
      const f = carFrame(st.trains[ti]!, ci), q = poses.find((p) => p.train === ti && p.car === ci)!
      expect(f.x).toBeCloseTo(q.x, 6); expect(f.z).toBeCloseTo(q.z, 6); expect(f.dx).toBeCloseTo(q.fx, 6); expect(f.dz).toBeCloseTo(q.fz, 6)
      expect(Math.hypot(f.dx, f.dz)).toBeCloseTo(1, 9); expect(-Math.sin(f.h)).toBeCloseTo(f.dx, 9); expect(-Math.cos(f.h)).toBeCloseTo(f.dz, 9)
      const g = futureCarFrame(st.trains[ti]!, ci, 0)
      expect(Math.hypot(g.x - f.x, g.z - f.z)).toBeLessThan(1e-6)
    }
  })
  it('futureCarFrame predicts the real thing: the car 1.5 s later is where futureCarFrame said (within a few metres while the steering holds), on the laid trail exactly for the cars behind', () => {
    const st = newTrains(ctx)
    run(st, 25)
    const t = st.trains[0]!, tau = 1.5, ci = 4
    const guess = futureCarFrame(t, ci, tau)
    const turning = Math.abs(t.omega)
    for (let i = 0; i < tau * 60; i++) stepTrains(st, ctx, 1 / 60)
    const real = carFrame(st.trains[0]!, ci)
    expect(Math.hypot(real.x - guess.x, real.z - guess.z)).toBeLessThan(turning > 0.2 ? 8 : 3)
  })
  it('trainColliders marks every circle with its train (owner train0 / train1), still when frozen; trainVessels(moving = false) has no velocity', () => {
    const st = newTrains(ctx)
    run(st, 5)
    const t = st.trains[0]!, out: import('../src/sim/collision.ts').Collider[] = []
    expect(trainColliders(st, t.x, t.z, out)).toBeGreaterThan(5)
    expect(out.every((c) => c.owner === 'train0' || c.owner === 'train1')).toBe(true); expect(out.some((c) => c.owner === 'train0')).toBe(true)
    const still: import('../src/sim/collision.ts').Collider[] = []
    trainColliders(st, t.x, t.z, still, false)
    expect(still.every((c) => c.vx === 0 && c.vz === 0)).toBe(true)
    const vs = trainVessels(st, 1, t.x, t.z), vf = trainVessels(st, 1, t.x, t.z, false)
    expect(vs.length).toBe(vf.length); expect(vs.some((v) => v.vx !== 0 || v.vz !== 0)).toBe(true); expect(vf.every((v) => v.vx === 0 && v.vz === 0)).toBe(true)
  })
})

describe('Q630: the headlights are directional (Pavel 2026-11-23: "can the torch be directional and just illuminate forward?")', () => {
  it('each glow faces out of its end; glowFacing is full ahead, weak square on, none from behind (the tug view)', async () => {
    const { glowFacing } = await import('../src/sim/trains.ts')
    const g = { x: 0, y: 3, z: 0, size: 10, kind: 'head' as const, train: 0, dx: 0, dz: -1 }
    expect(glowFacing(g, 0, 3, -50)).toBeCloseTo(1, 9)
    expect(glowFacing(g, 50, 3, 0)).toBeCloseTo((0.3 / 1.3) ** 2, 9)
    expect(glowFacing(g, 0, 4, 3)).toBe(0) // (the eye behind the lamp, on the tug's deck)
    expect(glowFacing(g, 30, 3, 30)).toBe(0)
  })
})

describe('Q641: the ridden train\'s headlamp pool (Pavel 2026-11-23: "yes please")', () => {
  it('sits poolAhead m ahead of the head lamp, along the way the train travels, poolUp m over the ground', async () => {
    const { headPool, trainGlows: tg } = await import('../src/sim/trains.ts')
    const { TUNING: K } = await import('../src/sim/tuning.ts')
    const { heightAt: h } = await import('../src/sim/terrain.ts')
    const st = newTrains(ctx); run(st, 5)
    const t = st.trains[0]!, p = headPool(t, 1)!, f = tg(st, 1)[0]!
    expect(Math.hypot(p.x - f.x, p.z - f.z)).toBeCloseTo(K.trains.poolAhead, 1)
    expect((p.x - f.x) * f.dx + (p.z - f.z) * f.dz).toBeGreaterThan(K.trains.poolAhead * 0.99)
    expect(p.y).toBeCloseTo(h(1, p.x, p.z) + K.trains.poolUp, 6)
    t.sink = 1; expect(headPool(t, 1)).toBeUndefined(); t.sink = 0
  })
})

describe('Q641: the pool fades and is wired to the ridden train', () => {
  it('poolStep eases 0..1 over poolFade s; main.ts passes the ridden train; the quality ladder step names it', async () => {
    const { poolStep } = await import('../src/sim/trains.ts')
    const { TUNING: K } = await import('../src/sim/tuning.ts')
    const { readFileSync } = await import('node:fs')
    let on = 0; for (let i = 0; i < Math.round(K.trains.poolFade * 60 / 2); i++) on = poolStep(on, true, 1 / 60)
    expect(on).toBeGreaterThan(0.4); expect(on).toBeLessThan(0.6)
    for (let i = 0; i < 120; i++) on = poolStep(on, true, 1 / 60); expect(on).toBe(1)
    for (let i = 0; i < 120; i++) on = poolStep(on, false, 1 / 60); expect(on).toBe(0)
    expect(readFileSync('src/main.ts', 'utf8')).toMatch(/updateTrainGlows\(trainsState, trainCtx\?\.seed, lanternNight\(daylight\.night, stormHere\), trainRiding\(trainDock\) \? trainDock\.train : undefined, [^)]*\)/)
    expect(readFileSync('src/render/trains.ts', 'utf8')).toMatch(/CAPS\.lighthouseLight \? headPool\(t, seed\)/)
    expect(readFileSync('src/sim/quality.ts', 'utf8')).toMatch(/lighthouse \/ train lamps off/)
  })
})

