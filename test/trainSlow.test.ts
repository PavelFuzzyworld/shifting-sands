// Q650 (Pavel 2026-11-23: "what about dropping train speed to 10 ms when player's t4 is round?"): a train near a player whose top speed is below cruise (a T4) slows to it, so the lock-on can be matched; the match and the speed band use the train's speed now.
import { describe, expect, it } from 'vitest'
import { getWorld } from '../src/sim/world.ts'
import { carFrame, decodeTrains, encodeTrains, newTrains, stepTrains, trainSpeed, type TrainsState } from '../src/sim/trains.ts'
import { makeTrainCtx, type TrainCtx } from '../src/sim/trainWorld.ts'
import { relVelocity, toWorld, trainOffer } from '../src/sim/trainDock.ts'
import { speedWindow } from '../src/sim/dockFlow.ts'
import { newLookState, stepTrackside, trainPath, type ShotEnv } from '../src/sim/lookAround.ts'
import { TUNING } from '../src/sim/tuning.ts'

const DT = 1 / 60, T = TUNING.trains, C = T.cruise, T4 = TUNING.tiers.shipLarge.speed
function world(seed = 1): { ctx: TrainCtx; st: TrainsState } {
  const ctx = makeTrainCtx(getWorld(seed)), st = newTrains(ctx)
  st.runners = []
  for (let i = 0; i < 120; i++) { ctx.viewer = { x: st.trains[0]!.x, z: st.trains[0]!.z }; stepTrains(st, ctx, DT) }
  const t = st.trains[0]!, o = st.trains[1]!
  if (Math.hypot(o.x - t.x, o.z - t.z) < 600) { o.x += 1500; for (let i = 0; i < o.trail.length; i += 2) o.trail[i]! += 1500 } // (the other train far away: it must not slow, and it must not make the offer 'busy')
  return { ctx, st }
}
/** Steps `s` seconds with the viewer `off` m to the side of train 0's car 1 (following it). */
function run(w: { ctx: TrainCtx; st: TrainsState }, s: number, slowFor: number | undefined, off: number, hold = -1): void {
  for (let i = 0; i < s * 60; i++) { const f = carFrame(w.st.trains[0]!, 1); w.ctx.viewer = { x: f.x - f.dz * off, z: f.z + f.dx * off }; w.ctx.slowFor = slowFor; w.ctx.holdTrain = hold; stepTrains(w.st, w.ctx, DT) }
}

describe('Q650: trains slow down for a slow ship', () => {
  it('a T4 near the train: it eases down to the T4\'s top speed (not at once), the far train keeps cruise; it holds while the ship stays within slowFar, and eases back once it is farther', () => {
    const w = world(), t = w.st.trains[0]!
    expect(trainSpeed(t)).toBe(C)
    run(w, 1, T4, 20); expect(trainSpeed(t)).toBeLessThan(C); expect(trainSpeed(t)).toBeGreaterThan(T4) // easing (slowAccel m/s^2), not a jump
    run(w, 4, T4, 20); expect(trainSpeed(t)).toBeCloseTo(T4, 6)
    expect(trainSpeed(w.st.trains[1]!)).toBe(C)
    run(w, 3, T4, (T.slowNear + T.slowFar) / 2); expect(trainSpeed(t)).toBeCloseTo(T4, 6) // (between the two ranges: it stays slow)
    run(w, 8, T4, T.slowFar + 60); expect(trainSpeed(t)).toBe(C); expect(t.v).toBeUndefined()
  })
  it('a top speed at or above cruise (every tier but the T4, unharmed), or no slowFor: no change', () => {
    for (const top of [C, TUNING.tiers.ship.speed, undefined]) { const w = world(); run(w, 3, top, 20); expect(trainSpeed(w.st.trains[0]!)).toBe(C) }
  })
  it('a slowed train moves at its slower speed (the head covers ~v m a second) and a far T4 does not start it slowing', () => {
    const w = world(), t = w.st.trains[0]!
    run(w, 6, T4, 20)
    const x0 = t.x, z0 = t.z; run(w, 1, T4, 20)
    expect(Math.hypot(t.x - x0, t.z - z0)).toBeGreaterThan(T4 * 0.9); expect(Math.hypot(t.x - x0, t.z - z0)).toBeLessThanOrEqual(T4 + 1e-6)
    const f = world(); run(f, 3, T4, T.slowNear + 40); expect(trainSpeed(f.st.trains[0]!)).toBe(C)
  })
  it('the lock-on matches the train\'s speed NOW: a T4 at full speed beside a slowed train matches, the same ship beside a train at cruise does not', () => {
    const w = world(), t = w.st.trains[0]!
    run(w, 6, T4, 20)
    const f = carFrame(t, 1), p = toWorld(f, { u: 0, w: 9, psi: 0 })
    expect(trainOffer(w.st, { ...p, vx: f.dx * (T4 - 2), vz: f.dz * (T4 - 2) })!.state).toBe('ok') // (even uphill, a little under top speed: within matchSpeed of 10)
    const c = world(), fc = carFrame(c.st.trains[0]!, 1), pc = toWorld(fc, { u: 0, w: 9, psi: 0 })
    expect(trainOffer(c.st, { ...pc, vx: fc.dx * (T4 - 2), vz: fc.dz * (T4 - 2) })!.state).toBe('match')
  })
  it('relVelocity: a ship moving with a slowed car has no velocity relative to it; the speed band is centred on the train\'s speed now', () => {
    const w = world(), t = w.st.trains[0]!
    run(w, 6, T4, 20)
    const f = carFrame(t, 1), v = trainSpeed(t), [a, b] = relVelocity(f, { u: 0, w: 0, psi: 0 }, { vx: f.dx * v, vz: f.dz * v }, t.omega, v)
    expect(Math.abs(a)).toBeLessThan(1e-9); expect(Math.abs(b)).toBeLessThan(1e-9)
    expect(speedWindow({ kind: 'train', state: 'match' }, T4)).toEqual({ lo: T4 - TUNING.trainDock.matchSpeed, hi: T4 + TUNING.trainDock.matchSpeed })
  })
  it('review: a train a flow runs on (holdTrain) keeps its speed, either way: no easing under a planned cinematic', () => {
    const w = world(), t = w.st.trains[0]!
    run(w, 1, T4, 20); const v1 = trainSpeed(t)
    run(w, 3, T4, 20, 0); expect(trainSpeed(t)).toBe(v1) // (held mid-ease)
    run(w, 3, T4, T.slowFar + 60, 0); expect(trainSpeed(t)).toBe(v1) // (and not released while held)
    run(w, 6, T4, 20); expect(trainSpeed(t)).toBeCloseTo(T4, 6)
  })
  it('review: a slowed train is saved with its speed and goes on at it after a load; a save of trains at cruise has no speeds field', () => {
    const ctx = makeTrainCtx(getWorld(1)), w = { ctx, st: newTrains(ctx) }, t = w.st.trains[0]! // (an untouched state: the save checks the runners and the places)
    expect(JSON.parse(encodeTrains(w.st)).speeds).toBeUndefined()
    run(w, 6, T4, 20)
    const back = decodeTrains(encodeTrains(w.st), w.ctx)!
    expect(trainSpeed(back.trains[0]!)).toBeCloseTo(T4, 3); expect(back.trains[0]!.slow).toBe(true); expect(trainSpeed(back.trains[1]!)).toBe(trainSpeed(w.st.trains[1]!))
    const odd = JSON.parse(encodeTrains(w.st)); odd.speeds = [['x', 1], [99, 0]]
    const b2 = decodeTrains(JSON.stringify(odd), w.ctx)!; expect(trainSpeed(b2.trains[0]!)).toBe(C); expect(trainSpeed(b2.trains[1]!)).toBe(C)
    expect(t.v).toBeDefined()
  })
  it('trackside fix: the schedule of a train held slow (a T4 riding it) is made at its speed, so the look-around trusts it (planned reaches shotLead; at cruise speed the plan was always stale and only the tug view showed)', () => {
    const w = world(), t = w.st.trains[0]!
    run(w, 6, T4, 20)
    let best = -Infinity, stale = 0
    for (let i = 0; i < 40 * 60; i++) { run(w, 1 / 60, T4, 20, 0); const p = trainPath(t, w.st.clock).planned; if (p === -1) stale++; else if (p !== undefined) best = Math.max(best, p) }
    expect(trainSpeed(t)).toBeCloseTo(T4, 6)
    expect(best).toBeGreaterThanOrEqual(TUNING.lookAround.shotLead)
    expect(stale).toBeLessThan(40 * 60 * 0.05) // (held at one speed: the plan is almost never stale)
    const flat: ShotEnv = { ground: () => 0, ok: () => true, los: () => true }, ls = newLookState(); ls.view = 'trackside'
    let shots = 0
    for (let i = 0; i < 40 * 60; i++) { run(w, 1 / 60, T4, 20, 0); if (stepTrackside(ls, trainPath(t, w.st.clock), flat, DT)?.cut) shots++ }
    expect(shots).toBeGreaterThanOrEqual(2) // (the symptom: no shot ever, only the tug's eye)
  })
})
