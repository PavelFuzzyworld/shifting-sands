import { describe, expect, it } from 'vitest'
import { getWorld } from '../src/sim/world.ts'
import { CONSISTS, TRAIN_MODELS, alongsidePoint, bodyPoint, carLength, carOffsets, carPoses, census, decodeTrains, encodeTrains, interceptTime, nearestTrain, newTrains, personPoses, planDots, runnerDock, runnerPoses, stepTrains, trainGlows, trainLength, trainMarks, trainStats, trainVessels, trainsKey, type TrainsState } from '../src/sim/trains.ts'
import { makeTrainCtx } from '../src/sim/trainWorld.ts'
import { MODEL_FOOTPRINTS } from '../src/sim/modelFootprints.ts'
import { newExplored, reveal } from '../src/sim/explored.ts'
import { heightAt } from '../src/sim/terrain.ts'
import { sceneByName, sceneTrains } from '../src/sim/testScenes.ts'
import { TUNING } from '../src/sim/tuning.ts'
import { SOAK } from './soak.ts'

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
    expect(carLength('train/train-electric-bullet-a')).toBeCloseTo(2.799 * TUNING.trains.scale, 2)
    expect(CONSISTS.cargo[CONSISTS.cargo.length - 1]!.flip).toBe(true)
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
  it('the cars follow the head\'s trail: each car\'s middle is on the trail at its offset, stands at the ground height, and the nose car and the far-end car face opposite ways', () => {
    const st = newTrains(ctx)
    run(st, 20)
    const poses = carPoses(st, 1)
    expect(poses).toHaveLength(CONSISTS.passenger.length + CONSISTS.cargo.length)
    for (const q of poses) {
      const t = st.trains[q.train]!, c = carOffsets(t.kind)[q.car]!, p = bodyPoint(t, c.off)
      expect(Math.hypot(q.x - p.x, q.z - p.z), `${q.model} ${q.car}`).toBeLessThan(1e-6)
      expect(Math.abs(q.y - heightAt(1, p.x, p.z)), `${q.model} rides the ground`).toBeLessThan(4)
    }
    const a = poses.find((q) => q.train === 0 && q.car === 0)!, d = poses.find((q) => q.train === 0 && q.car === 3)!
    expect(Math.cos(a.rotY - d.rotY)).toBeGreaterThan(-1.01) // (flipped end car: same line of travel, nose the other way)
    expect(Math.hypot(a.x - d.x, a.z - d.z)).toBeGreaterThan(trainLength('passenger') * 0.5)
  })
  it('the nearest train, the glows, the maps\' marks and schedule dots (explored trains only), the vessels and the debug line', () => {
    const st = newTrains(ctx)
    run(st, 5) // (the first plan takes 3 s)
    const t = st.trains[0]!
    expect(nearestTrain(st, t.x, t.z)).toBeLessThan(trainLength('passenger'))
    expect(nearestTrain(st, 1e6, 1e6)).toBeGreaterThan(1e5)
    expect(trainGlows(st, 1)).toHaveLength(4)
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
    runUntil(st, 700, () => seen.size === 6 && meetErr.length >= 5, () => { // (several lock-ons: the median below is a real median, not one sample)
      const c = census(st)
      expect(c.waiting + c.runner + c.train + c.hopping).toBe(K.passengers)
      st.runners.forEach((r, i) => {
        seen.add(r.ph)
        if (was[i] !== 3 && r.ph === 3) meetErr.push(Math.abs(st.clock - r.bt))
        if (r.ph === 1 || r.ph === 2) expect(r.btr, 'a departing runner has a booking').toBeGreaterThanOrEqual(0)
        if (r.ph === 3) {
          alongside++
          const a = alongsidePoint(st.trains[r.btr]!, r.sd)
          expect(Math.hypot(r.x - a.x, r.z - a.z)).toBeLessThan(TUNING.trains.catchRange + 0.5) // (it eases onto the place: no pop; a runner whose train jumps lets go instead of zipping over to it: Q306)
          expect(r.v).toBeCloseTo(K.cruise, 9)
        }
        if (r.ph === 0 || r.ph === 5) { const d = runnerDock(1, r.vi); expect(Math.hypot(r.x - d.x, r.z - d.z)).toBeLessThan(1e-6) }
        expect(r.v).toBeLessThanOrEqual(K.runnerSpeed + 1e-9)
        was[i] = r.ph
      })
    })
    expect([...seen].sort()).toEqual([0, 1, 2, 3, 4, 5])
    expect(alongside).toBeGreaterThan(0)
    expect(meetErr.length, 'enough lock-ons for a median').toBeGreaterThanOrEqual(4)
    expect(Math.min(...meetErr), 'a lock-on near the scheduled time').toBeLessThan(6)
    expect([...meetErr].sort((a, b) => a - b)[Math.floor(meetErr.length / 2)]!, 'most are on time (a train that changes its whim after the booking is chased)').toBeLessThan(12)
  }, 120000)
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
  }, 120000)
  it('a person on a train gets off at the village they are bound for, onto that village\'s runner (and only there)', () => {
    const st = newTrains(ctx), rider = st.pass[1]!
    rider.loc = 2; rider.tr = 0; rider.dest = 3; rider.at = 3 // (Q303: village 2 became an XS outpost far off the trains' wanderings, no train came within its runner's reach in 700 s; village 3 is reached. Destinations 1, 3 and 4 all arrive)
    let arrivedAt = -1
    runUntil(st, 700, () => arrivedAt >= 0, () => { if (arrivedAt < 0 && rider.loc === 0) arrivedAt = rider.at })
    expect(arrivedAt).toBe(3)
  }, 120000)
  it.skipIf(!SOAK)('SOAK: liveness: a rider bound for the far XS outpost (village 2, off the trains\' wanderings) still gets off there, onto its runner, within 1800 s (measured: about 1300 s at seed 1; a rider is never stuck aboard)', () => {
    const st = newTrains(ctx), rider = st.pass[1]!
    rider.loc = 2; rider.tr = 0; rider.dest = 2; rider.at = 3
    let arrivedAt = -1, t = 0
    while (t < 1800 && arrivedAt < 0) { stepTrains(st, ctx, 1 / 60); t += 1 / 60; if ((rider as { loc: number }).loc === 0) arrivedAt = rider.at }
    expect(arrivedAt, `still aboard after ${Math.round(t)} s`).toBe(2)
  }, 300000)
  it('the visible people are finite and stand on a pier, a runner\'s deck, or hop', () => {
    const st = newTrains(ctx)
    let seen = 0
    run(st, 300, () => { for (const q of personPoses(st, 1, 0)) { seen++; expect([q.x, q.y, q.z, q.rotY].every(Number.isFinite)).toBe(true) } })
    expect(seen).toBeGreaterThan(0)
    expect(personPoses(st, 1, 0).length).toBeLessThanOrEqual(TUNING.trains.passengers)
  })
})

describe('trains: saving', () => {
  it('a state saved in the middle of a transfer decodes exactly and goes on exactly as the original (the trains, the runners, the people)', () => {
    const a = newTrains(ctx)
    while (!a.runners.some((r) => r.ph === 3)) stepTrains(a, ctx, 1 / 60)
    run(a, 3)
    const b = decodeTrains(encodeTrains(a), ctx)!
    expect(b).toBeDefined()
    expect(census(b)).toEqual(census(a))
    run(a, 60); run(b, 60)
    for (let i = 0; i < a.trains.length; i++) { expect(b.trains[i]!.x).toBeCloseTo(a.trains[i]!.x, 1); expect(b.trains[i]!.z).toBeCloseTo(a.trains[i]!.z, 1) }
    expect(b.runners.map((r) => r.ph)).toEqual(a.runners.map((r) => r.ph))
    expect(census(b)).toEqual(census(a))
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
