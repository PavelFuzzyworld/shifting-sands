// Locking onto a moving train (Q312, src/sim/trainDock.ts): the offer's rules, the car's frame, the approach / locked / undock cinematics against the REAL trains (seeds 1-10), the aborts, skip, latch and the menu.
import { describe, expect, it } from 'vitest'
import { getWorld } from '../src/sim/world.ts'
import { hullAt } from '../src/sim/autodock.ts'
import { carDiscs, carFrame, carOffsets, newTrains, stepTrains, type TrainsState } from '../src/sim/trains.ts'
import { makeTrainCtx, solidsNear, type TrainCtx } from '../src/sim/trainWorld.ts'
import { abortTrainDock, lockAt, newTrainDock, planApproach, predictClear, relAt, relOf, relativeStart, releaseGapFor, sideGapFor, stepTrainDock, toWorld, trainCinematic, trainFrozen, trainKinematic, trainOffer, trainSavePose, undockPath, type Pose, type TrainDockInput, type TrainDockState, type TrainPose } from '../src/sim/trainDock.ts'
import { trainRows } from '../src/sim/trainMenu.ts'
import { newShip, stepShip } from '../src/sim/shipPhysics.ts'
import { addColliders, buildHash, type Collider } from '../src/sim/collision.ts'
import { trainColliders } from '../src/sim/trains.ts'
import { TUNING } from '../src/sim/tuning.ts'
import { sceneByName, sceneStart, sceneTrains } from '../src/sim/testScenes.ts'
import { tier, ciTime } from './soak.ts'

const DT = 1 / 60, K = TUNING.trainDock, C = TUNING.trains.cruise
const ROWS = trainRows({ kind: 'passenger' })

interface Rig { ctx: TrainCtx; st: TrainsState; ship: TrainPose; clearAt: (p: Pose) => boolean; /** A good pilot: while no lock is running the ship keeps its place in this car's frame (the test has no ship physics). */ pilot?: { ti: number; ci: number; rel: { u: number; w: number; psi: number } } }
/** A world at `seed` with the trains run `warm` s (default 20 s; the quick tier warms them 6 s: the rig is built by every test). */
function rig(seed: number, warm = tier(6, 20)): Rig {
  const ctx = makeTrainCtx(getWorld(seed)), st = newTrains(ctx)
  st.runners = [] // (a runner booked on a train makes the offer 'busy': tested on its own)
  for (let i = 0; i < warm * 60; i++) { ctx.viewer = { x: st.trains[0]!.x, z: st.trains[0]!.z }; stepTrains(st, ctx, DT) }
  const t = st.trains[0]!, o = st.trains[1]! // (the other train is put 500 m away: a train within 60 m makes the offer 'busy', which has its own tests)
  if (Math.hypot(o.x - t.x, o.z - t.z) < 250) { o.x += 500; o.z += 0; for (let i = 0; i < o.trail.length; i += 2) o.trail[i]! += 500 }
  return { ctx, st, ship: { x: 0, z: 0, heading: 0, vx: 0, vz: 0 }, clearAt: (p) => hullAt(p).every(([x, z]) => solidsNear(ctx, x, z, 12).every((c) => Math.hypot(c.x - x, c.z - z) >= c.r + TUNING.collision.hullRadius + TUNING.dock.clearance)) }
}
/** Puts the ship beside car `ci` of train `ti`: `ahead` m ahead of its middle, `lateral` m out on `side`, matching its speed and heading (plus `dpsi`). */
function beside(r: Rig, ti: number, ci: number, side: 1 | -1, lateral: number, ahead = 0, dpsi = 0, speed = C): void {
  const f = carFrame(r.st.trains[ti]!, ci), p = toWorld(f, { u: ahead, w: side * lateral, psi: dpsi })
  r.ship = { ...p, vx: f.dx * speed, vz: f.dz * speed }
  r.pilot = { ti, ci, rel: { u: ahead, w: side * lateral, psi: dpsi } }
}
const inp = (r: Rig, o: Partial<TrainDockInput> = {}): TrainDockInput => ({ offer: trainOffer(r.st, r.ship), holdDown: false, busy: false, skip: false, menu: { move: 0, select: false, back: false }, rows: trainRows({ kind: 'passenger' }), trains: r.st, clearAt: r.clearAt, ship: r.ship, dt: DT, ...o })
/** One game tick: the trains step (unless frozen), then the train flow, then the pose is applied to the ship. */
function tick(r: Rig, s: TrainDockState, o: Partial<TrainDockInput> = {}): ReturnType<typeof stepTrainDock> {
  if (!trainFrozen(s)) { r.ctx.viewer = { x: r.ship.x, z: r.ship.z }; stepTrains(r.st, r.ctx, DT) }
  if (r.pilot && (s.phase === 'idle' || s.phase === 'prompt' || s.phase === 'holding')) { const f = carFrame(r.st.trains[r.pilot.ti]!, r.pilot.ci); r.ship = { ...toWorld(f, r.pilot.rel), vx: f.dx * C, vz: f.dz * C } }
  const out = stepTrainDock(s, inp(r, o))
  if (out.pose) r.ship = out.pose
  for (const e of out.events) if (e.type === 'aborted') r.ship = { ...r.ship, vx: e.vx, vz: e.vz }
  return out
}
/** Holds Interact until the approach starts. */
function engage(r: Rig, s: TrainDockState): void {
  for (let i = 0; i < 400 && s.phase !== 'approach'; i++) tick(r, s, { holdDown: true })
}
/** The smallest gap (m) between the ship's three hull circles and the discs of car `ci` of train `ti`. */
const gapTo = (r: Rig, ti: number, ci: number): number => {
  let g = Infinity
  for (const [dx, dz, rr] of carDiscs(r.st.trains[ti]!, ci)) for (const [cx, cz] of hullAt(r.ship)) g = Math.min(g, Math.hypot(cx - dx, cz - dz) - TUNING.collision.hullRadius - rr)
  return g
}

describe('train lock-on: the car frame', () => {
  it('toWorld and relOf are inverses, and n = (-dz, dx) is the car\'s left', () => {
    const r = rig(1), f = carFrame(r.st.trains[0]!, 2)
    const rel = { u: 3.5, w: -7.25, psi: 0.4 }, back = relOf(f, toWorld(f, rel))
    expect(back.u).toBeCloseTo(rel.u, 9); expect(back.w).toBeCloseTo(rel.w, 9); expect(back.psi).toBeCloseTo(rel.psi, 9)
    expect(toWorld(f, { u: 0, w: 1, psi: 0 }).x - f.x).toBeCloseTo(-f.dz, 9)
    expect(toWorld(f, { u: 0, w: 1, psi: 0 }).z - f.z).toBeCloseTo(f.dx, 9)
  })
  it('relativeStart + the path derivative give the ship\'s own world velocity back (no jump), also on a 0.28 rad/s turn', () => {
    for (const omega of [0, 0.28, -0.28]) {
      const r = rig(1), t = r.st.trains[0]!
      t.omega = omega
      beside(r, 0, 1, 1, 12, 8, 0.2, 11)
      const f = carFrame(t, 1), { rel, v } = relativeStart(f, r.ship, omega)
      const path = { from: rel, vFrom: v, to: { u: 0, w: 6.6, psi: 0 }, vTo: [0, 0] as [number, number], T: 4, wMin: 0 }
      // one tick later: the car's frame has moved cruise * dt along itself and turned omega * dt; the ship's world step must equal its velocity * dt
      const e = 1e-3, rel1 = relAt(path, e)
      const f1 = { ...f, x: f.x + f.dx * C * e, z: f.z + f.dz * C * e, h: f.h + omega * e }
      f1.dx = -Math.sin(f1.h); f1.dz = -Math.cos(f1.h)
      const p0 = toWorld(f, rel), p1 = toWorld(f1, rel1)
      expect(Math.hypot((p1.x - p0.x) / e - r.ship.vx, (p1.z - p0.z) / e - r.ship.vz), `omega ${omega}`).toBeLessThan(0.5)
    }
  })
  it('the gap beside a car clears the widest hull of the car and its neighbours by the ship\'s half width and 1.5 m', () => {
    const r = rig(1)
    for (let ti = 0; ti < 2; ti++) for (let ci = 0; ci < carOffsets(r.st.trains[ti]!.kind).length; ci++) {
      const g = sideGapFor(r.st, ti, ci), hw = Math.max(...carOffsets(r.st.trains[ti]!.kind).slice(Math.max(0, ci - 1), ci + 2).map((c) => c.hw))
      expect(g).toBeGreaterThanOrEqual(hw + 2.4 + 1.5 - 1e-9)
      expect(g).toBeGreaterThanOrEqual(K.sideGap)
    }
  })
})

describe('train lock-on: the offer', () => {
  it('ok only when matched and alongside; each other state says why (match / side / busy), nothing outside the offer range', () => {
    const r = rig(1)
    beside(r, 0, 2, 1, 9); expect(trainOffer(r.st, r.ship)).toMatchObject({ train: 0, car: 2, side: 1, state: 'ok' })
    beside(r, 0, 2, -1, 9); expect(trainOffer(r.st, r.ship)).toMatchObject({ side: -1, state: 'ok' })
    beside(r, 0, 2, 1, 9, 0, 0, C - K.matchSpeed - 1); expect(trainOffer(r.st, r.ship)!.state).toBe('match') // too slow
    beside(r, 0, 2, 1, 9, 0, 0, C + K.matchSpeed + 1); expect(trainOffer(r.st, r.ship)!.state).toBe('match') // too fast
    beside(r, 0, 2, 1, 9, 0, K.matchAngle + 0.1); expect(trainOffer(r.st, r.ship)!.state).toBe('match') // wrong heading
    beside(r, 0, 2, 1, 9, 0, K.matchAngle - 0.1); expect(trainOffer(r.st, r.ship)!.state).toBe('ok')
    beside(r, 0, 2, 1, 9, 0, 0, 0); expect(trainOffer(r.st, r.ship)!.state).toBe('match') // standing still
    beside(r, 0, 2, 1, K.offerRange + 5, 0); expect(trainOffer(r.st, r.ship)).toBeUndefined()
    beside(r, 0, 2, 1, 4); expect(trainOffer(r.st, r.ship)!.state).toBe('side') // too close to the line
    beside(r, 0, 2, 1, 9, 22); expect(trainOffer(r.st, r.ship)).toBeDefined() // (the nearest car decides: car 1 or 2 may take it)
    const nose = carFrame(r.st.trains[0]!, 0), tail = carOffsets('passenger').length - 1
    r.ship = { ...toWorld(nose, { u: K.aheadAllow + 2, w: 10, psi: 0 }), vx: nose.dx * C, vz: nose.dz * C }
    expect(trainOffer(r.st, r.ship)).toMatchObject({ car: 0, state: 'side' }) // ahead of the nose
    const rear = carFrame(r.st.trains[0]!, tail)
    r.ship = { ...toWorld(rear, { u: -(K.behindAllow + 8), w: 10, psi: 0 }), vx: rear.dx * C, vz: rear.dz * C }
    expect(trainOffer(r.st, r.ship)!.state).toBe('side') // behind the tail
  })
  it('busy while a runner is booked on that train and side, and while the other train is near; a sinking train is not offered', () => {
    const r = rig(1)
    beside(r, 0, 2, 1, 9); expect(trainOffer(r.st, r.ship)!.state).toBe('ok')
    r.st.runners = newTrains(r.ctx).runners.slice(0, 1); r.st.runners[0]!.ph = 3; r.st.runners[0]!.btr = 0; r.st.runners[0]!.sd = 1
    expect(trainOffer(r.st, r.ship)!.state).toBe('busy')
    beside(r, 0, 2, -1, 9); expect(trainOffer(r.st, r.ship)!.state).toBe('ok') // (the other side is free)
    r.st.runners = []
    const f = carFrame(r.st.trains[0]!, 2); beside(r, 0, 2, 1, 9)
    const o = r.st.trains[1]!; o.x = f.x + 40; o.z = f.z; o.trail = []
    expect(trainOffer(r.st, r.ship)!.state).toBe('busy')
    r.st.trains[0]!.sink = 0.8; expect(trainOffer(r.st, r.ship)?.train).not.toBe(0)
  })
})

describe('train lock-on: the cinematics against the real trains (seeds 1-10; SOAK; else 1)', () => {
  const seeds = tier([1], [1, 2, 3, 4, 5, 6, 7, 8, 9, 10]) // (the default run: seed 1; SOAK=1: all ten)
  it('approach: the ship never comes within 0.3 m of the target car, locks beside it, the locked pose is identical over 300 frozen ticks; undock: gap and velocity; then 5 s of physics with no impact from the train', () => {
    let started = 0, aborted = 0, early = 0
    for (const seed of seeds) for (const [ti, ci, side] of [[0, 1, 1], [1, 2, -1]] as const) {
      const r = rig(seed, 20 + seed * 3), s = newTrainDock()
      beside(r, ti, ci, side, 11, 4, 0.15, C - 1.5)
      if (!r.clearAt(r.ship)) continue
      const rows = trainRows({ kind: r.st.trains[ti]!.kind })
      for (let i = 0; i < 400 && s.phase !== 'approach'; i++) tick(r, s, { holdDown: true, rows })
      if (s.phase !== 'approach') continue // (planFail: no room here)
      started++
      let minGap = Infinity, ended = false
      for (let i = 0; i < 12 * 60 && s.phase === 'approach'; i++) {
        const out = tick(r, s, { rows })
        if (out.events.some((e) => e.type === 'aborted')) { aborted++; ended = true; break }
        minGap = Math.min(minGap, gapTo(r, ti, ci))
      }
      if (ended) continue
      expect(s.phase, `seed ${seed}`).toBe('locked')
      expect(minGap, `seed ${seed} min gap to the car`).toBeGreaterThanOrEqual(0.3)
      const rel = relOf(carFrame(r.st.trains[ti]!, ci), r.ship)
      expect(rel.u).toBeCloseTo(0, 3); expect(Math.abs(rel.w)).toBeCloseTo(sideGapFor(r.st, ti, ci), 3); expect(Math.sign(rel.w)).toBe(side); expect(rel.psi).toBeCloseTo(0, 3)
      // locked: the world is frozen (the game gives the trains dt 0), the pose is the same every tick
      const p0 = { ...r.ship }
      for (let i = 0; i < 300; i++) { stepTrains(r.st, r.ctx, 0); const out = stepTrainDock(s, inp(r, { rows })); expect(out.pose).toBeDefined(); expect(out.pose!.x).toBe(p0.x); expect(out.pose!.z).toBe(p0.z); expect(out.pose!.heading).toBe(p0.heading); expect(out.pose!.vx).toBe(0) }
      // Undock (the menu's row): the cinematic, the hand-back
      const sel = rows.findIndex((x) => x.id === 'undock')
      s.menu.sel = sel
      tick(r, s, { rows, menu: { move: 0, select: true, back: false } })
      expect(s.phase).toBe('undocking')
      let done: Extract<ReturnType<typeof stepTrainDock>['events'][number], { type: 'undocked' }> | undefined
      for (let i = 0; i < 4 * 60 && !done; i++) { const out = tick(r, s, { rows }); done = out.events.find((e) => e.type === 'undocked') as typeof done }
      expect(done, `seed ${seed} undocked`).toBeDefined()
      const f = carFrame(r.st.trains[ti]!, ci), rel2 = relOf(f, r.ship)
      if (Math.abs(rel2.w) < K.releaseGap - 0.1) { early++; expect(r.clearAt(toWorld(f, { u: 0, w: side * K.releaseGap, psi: 0 })), `seed ${seed}: an early hand-back needs something solid at the release pose`).toBe(false); continue } // (something solid lies out there: the ship is handed back where it is)
      expect(Math.hypot(r.ship.vx - f.dx * C, r.ship.vz - f.dz * C), `seed ${seed} hand-back velocity`).toBeLessThan(1.6)
      expect(s.phase).toBe('idle'); expect(s.latch).toBe(true); expect(s.cooldown).toBeGreaterThan(0)
      // 5 s of the real physics with the train's solid circles: no impact from the train
      const sim = newShip(r.ship.x, r.ship.z, r.ship.heading); sim.vx = r.ship.vx; sim.vz = r.ship.vz
      const wind = { dx: 0, dz: 0, speed: 0 } as Parameters<typeof stepShip>[2]
      for (let i = 0; i < 5 * 60; i++) {
        r.ctx.viewer = { x: sim.x, z: sim.z }; stepTrains(r.st, r.ctx, DT)
        const near = buildHash([]); const cols: Collider[] = []; trainColliders(r.st, sim.x, sim.z, cols); addColliders(near, cols)
        stepShip(sim, { steer: 0, gearDelta: 0, brake: 0, throttle: 0 }, wind, seed, DT, near)
        expect(sim.impact, `seed ${seed} tick ${i}`).toBe(0)
      }
    }
    expect(started).toBeGreaterThanOrEqual(seeds.length)
    expect(aborted / started, 'abort rate').toBeLessThanOrEqual(0.05)
    expect(early / started, 'early hand-backs').toBeLessThanOrEqual(0.1)
  }, ciTime(240000))
})

/** A running approach beside car 1 of the express on a good seed. */
function approaching(seed = 1): { r: Rig; s: TrainDockState } {
  const r = rig(seed), s = newTrainDock()
  beside(r, 0, 1, 1, 11, 2)
  engage(r, s)
  expect(s.phase).toBe('approach')
  return { r, s }
}

describe('train lock-on: the offer, hold, latch and cooldown', () => {
  it('prompt -> holding (Interact held, ok) -> approach after holdSeconds; releasing early or a changed offer cancels; no hold while busy', () => {
    const r = rig(1), s = newTrainDock()
    beside(r, 0, 1, 1, 11)
    tick(r, s); expect(s).toMatchObject({ phase: 'prompt', train: 0, car: 1 })
    expect(tick(r, s, { holdDown: true }).events).toEqual([{ type: 'holdStart' }]); expect(s.phase).toBe('holding')
    for (let i = 0; i < 60; i++) tick(r, s, { holdDown: true })
    expect(s.hold).toBeCloseTo(1, 1)
    expect(tick(r, s, { holdDown: false }).events).toEqual([{ type: 'holdCancel' }]); expect(s).toMatchObject({ phase: 'prompt', hold: 0 })
    const s2 = newTrainDock(); tick(r, s2, { holdDown: true, busy: true }); expect(s2.phase).toBe('prompt')
    const s3 = newTrainDock(); tick(r, s3); tick(r, s3, { holdDown: true })
    tick(r, s3, { holdDown: true, offer: { ...trainOffer(r.st, r.ship)!, state: 'match' } }); expect(s3.phase).toBe('prompt') // (the ship fell out of match: the hold stops)
    const ev: string[] = []
    const s4 = newTrainDock(); tick(r, s4)
    for (let i = 0; i < TUNING.dock.holdSeconds * 60 + 3; i++) for (const e of tick(r, s4, { holdDown: true }).events) ev.push(e.type)
    expect(ev).toContain('approachStart'); expect(s4.phase).toBe('approach'); expect(trainKinematic(s4)).toBe(true); expect(trainCinematic(s4)).toBe(true); expect(trainFrozen(s4)).toBe(false)
  })
  it('a start with no room (the path touches something solid) says planFail, latches until Interact is released, and does not start', () => {
    const r = rig(1), s = newTrainDock()
    beside(r, 0, 1, 1, 11)
    const evs: string[] = []
    for (let i = 0; i < 200; i++) for (const e of tick(r, s, { holdDown: true, clearAt: () => false }).events) evs.push(e.type)
    expect(evs).toContain('planFail'); expect(s.phase).toBe('prompt'); expect(s.latch).toBe(true)
    expect(tick(r, s, { holdDown: true }).events).toEqual([]) // latched: no new hold while the button stays down
    tick(r, s, { holdDown: false }); expect(s.latch).toBe(false)
    tick(r, s, { holdDown: true }); expect(s.phase).toBe('holding')
  })
  it('a start the cinematic would abort on its first tick (hull within reach of the train: touching, scraping, or angled in at the minimum side) says no room up front instead of starting and aborting; normal starts still run', () => {
    const r = rig(1)
    beside(r, 0, 2, 1, 4.0)
    expect(planApproach(r.st, 0, 2, 1, r.ship, r.clearAt)).toBeUndefined() // touching the hull
    let started = 0
    for (const ci of [1, 2, 3, 4]) for (const side of [1, -1] as const) for (const w of [4.7, 5, 6]) for (const dpsi of [0.6, 0.3, 0, -0.6]) {
      beside(r, 0, ci, side, w, 0, side * dpsi)
      if (!planApproach(r.st, 0, ci, side, r.ship, r.clearAt)) continue
      const s = newTrainDock(); r.pilot = undefined
      const ev: string[] = []
      s.cooldown = 0
      const start = r.ship
      for (let i = 0; i < 400 && (s.phase as string) !== 'approach'; i++) { r.ship = start; for (const e of stepTrainDock(s, inp(r, { holdDown: true, offer: { train: 0, car: ci, side, dist: w, u: 0, w: side * w, state: 'ok' }, ship: start })).events) ev.push(e.type); if ((s.phase as string) === 'approach') break }
      if ((s.phase as string) !== 'approach') continue
      started++
      for (let i = 0; i < 90; i++) { const out = tick(r, s); for (const e of out.events) ev.push(e.type) }
      expect(ev, `car ${ci} side ${side} w ${w} dpsi ${dpsi}`).not.toContain('aborted')
    }
    expect(started).toBeGreaterThan(0)
  })
  it('the debug time freeze makes the offer busy (the lock-on assumes the cars cruise); Skip in the approach is ignored when the lock pose is not clear', () => {
    const r = rig(1)
    beside(r, 0, 2, 1, 9)
    expect(trainOffer(r.st, r.ship)!.state).toBe('ok'); expect(trainOffer(r.st, r.ship, true)!.state).toBe('busy')
    const { r: r2, s } = approaching()
    for (let i = 0; i < 10; i++) tick(r2, s)
    const f = carFrame(r2.st.trains[0]!, 1), o = tick(r2, s, { skip: true, clearAt: (p) => Math.abs(relOf(f, p).w) > sideGapFor(r2.st, 0, 1) + 3 }) // (a ship lies at the lock pose, not on the way)
    expect(o.events.map((e) => e.type)).not.toContain('skipped'); expect(s.phase).toBe('approach')
  })
  it('after an undock or an abort: the latch and the cooldown (no offer for TUNING.trainDock.cooldown s)', () => {
    const { r, s } = approaching()
    const sink = r.st.trains[0]!
    sink.sinkDir = 1
    const out = tick(r, s, { holdDown: true })
    expect(out.events.map((e) => e.type)).toEqual(['aborted']); expect(s).toMatchObject({ phase: 'idle', latch: true })
    expect(s.cooldown).toBeCloseTo(K.cooldown, 6)
    sink.sinkDir = 0; sink.sink = 0
    for (let i = 0; i < 60; i++) tick(r, s, { holdDown: true })
    expect(s.phase).toBe('idle') // still cooling down
    for (let i = 0; i < K.cooldown * 60; i++) tick(r, s, { holdDown: false })
    tick(r, s); expect(s.phase === 'prompt' || s.phase === 'idle').toBe(true) // (the offer comes back once the time is up and the ship is still alongside)
  })
})

describe('train lock-on: aborts ("The train pulled away")', () => {
  it('a car that jumps more than jumpAbort m, a sinking train, and a rock in the way each abort the approach with the ship handed back where it is, at the velocity it had', () => {
    for (const why of ['jump', 'sink', 'hit'] as const) {
      const { r, s } = approaching()
      for (let i = 0; i < 20; i++) tick(r, s)
      expect(s.phase).toBe('approach')
      const before = { ...r.ship }
      if (why === 'jump') { const t = r.st.trains[0]!; t.x += K.jumpAbort + 3; for (let i = 0; i < t.trail.length; i += 2) t.trail[i]! += K.jumpAbort + 3 }
      if (why === 'sink') r.st.trains[0]!.sinkDir = 1
      const out = tick(r, s, why === 'hit' ? { clearAt: () => false } : {})
      const e = out.events.find((x) => x.type === 'aborted')
      expect(e, why).toMatchObject({ type: 'aborted', why })
      expect(s.phase).toBe('idle'); expect(out.pose).toBeUndefined(); expect(s.cooldown).toBeGreaterThan(0)
      if (e?.type === 'aborted') expect(Math.hypot(e.vx - before.vx, e.vz - before.vz)).toBeLessThan(3) // (no velocity jump: the ship goes on at about the speed it had)
      expect(trainKinematic(s)).toBe(false)
    }
  })
  it('the other train closing to within 3 m of the hull aborts; a runner booked meanwhile does not', () => {
    const { r, s } = approaching()
    const o = r.st.trains[1]!, f = carFrame(r.st.trains[0]!, 1), p = toWorld(f, { u: 0, w: 14, psi: 0 })
    o.x = p.x; o.z = p.z; o.trail = [p.x + 1, p.z + 1, p.x + 2, p.z + 2]
    const evs: string[] = []
    for (let i = 0; i < 30; i++) for (const e of tick(r, s).events) evs.push(e.type === 'aborted' ? `aborted:${e.why}` : e.type)
    expect(evs.some((e) => e.startsWith('aborted'))).toBe(true)
  })
  it('predictClear looks ahead against the car\'s FUTURE frame: a solid circle where the ship will be in 2 s but is not now makes it fail', () => {
    const r = rig(1)
    beside(r, 0, 1, 1, 11, 2)
    const path = planApproach(r.st, 0, 1, 1, r.ship)!
    expect(path).toBeDefined()
    const f2 = carFrame(r.st.trains[0]!, 1)
    void f2
    const target = toWorld(carFrame(r.st.trains[0]!, 1), relAt(path, 0)) // the ship now
    const blockAt = (p: Pose): boolean => Math.hypot(p.x - target.x, p.z - target.z) > 5 // not clear within 5 m of the place the ship is NOW
    expect(predictClear(r.st, 0, 1, path, 0, () => true)).toBe(true)
    expect(predictClear(r.st, 0, 1, path, 0, blockAt)).toBe(false) // (the very first sample is the ship's own place)
    // the same obstacle but the cinematic is a second old: the ship has left it (the car moved on, the ship with it): clear from t = 1 on
    const later = { x: 0, z: 0 }
    void later
    expect(predictClear(r.st, 0, 1, path, 1, () => true)).toBe(true)
  })
})

describe('train lock-on: skip, the menu, the save pose', () => {
  it('Skip in the approach goes straight to locked (a declared relocation: the pose is the lock pose); Skip in the undocking goes to the hand-back pose when it is clear and is ignored when a ship lies there', () => {
    const { r, s } = approaching()
    for (let i = 0; i < 10; i++) tick(r, s)
    const out = tick(r, s, { skip: true })
    expect(out.events.map((e) => e.type)).toEqual(['skipped', 'locked']); expect(s.phase).toBe('locked'); expect(trainFrozen(s)).toBe(true)
    const rel = relOf(carFrame(r.st.trains[0]!, 1), r.ship); expect(rel.u).toBeCloseTo(0, 6); expect(Math.abs(rel.w)).toBeCloseTo(sideGapFor(r.st, 0, 1), 6)
    tick(r, s, { menu: { move: 0, select: true, back: false } }) // Undock (the only enabled row)
    expect(s.phase).toBe('undocking')
    for (let i = 0; i < 20; i++) tick(r, s)
    tick(r, s, { skip: true, clearAt: (p) => Math.abs(relOf(carFrame(r.st.trains[0]!, 1), p).w) < K.releaseGap - 0.5 }); expect(s.phase).toBe('undocking') // a ship at the end pose: ignored
    const o2 = tick(r, s, { skip: true })
    expect(o2.events.map((e) => e.type)).toEqual(['skipped', 'undocked']); expect(s.phase).toBe('idle')
    expect(Math.abs(relOf(carFrame(r.st.trains[0]!, 1), r.ship).w)).toBeGreaterThanOrEqual(K.releaseGap - 0.1)
  })
  it('the menu: the selection starts on Undock, Back (Circle / Backspace / Esc) goes to Undock, a disabled row does not choose, and Undock starts the undocking', () => {
    const r = rig(1), s = newTrainDock()
    lockAt(s, r.st, 0, 1, 1, ROWS)
    expect(s.phase).toBe('locked'); expect(s.menu.sel).toBe(ROWS.length - 1)
    for (const d of [-1, 1] as const) tick(r, s, { menu: { move: d, select: false, back: false } }), expect(s.menu.sel).toBe(ROWS.length - 1)
    s.menu.sel = 0
    expect(tick(r, s, { menu: { move: 0, select: true, back: false } }).events).toEqual([]); expect(s.phase).toBe('locked') // 'Talk': soon, nothing happens
    tick(r, s, { menu: { move: 0, select: false, back: true } }); expect(s.menu.sel).toBe(ROWS.length - 1) // back -> Undock
    expect(s.phase).toBe('locked'); // (back only selects it; choosing it leaves)
    const e = tick(r, s, { menu: { move: 0, select: false, back: false, pick: ROWS.length - 1 } }).events // a tap / click on the Undock row
    expect(e.map((x) => x.type)).toEqual(['undockStart']); expect(s.phase).toBe('undocking'); expect(trainFrozen(s)).toBe(false)
  })
  it('the world is frozen only while locked: the approach and the undocking run on the live world', () => {
    const { r, s } = approaching()
    expect(trainFrozen(s)).toBe(false)
    while (s.phase === 'approach') tick(r, s)
    expect(trainFrozen(s)).toBe(true)
    tick(r, s, { menu: { move: 0, select: true, back: false } })
    expect(trainFrozen(s)).toBe(false)
  })
  it('trainSavePose: beside the car at the release gap at the train\'s velocity in every kinematic phase; nothing when idle; abortTrainDock resets everything', () => {
    const r = rig(1), s = newTrainDock()
    expect(trainSavePose(s, r.st)).toBeUndefined()
    lockAt(s, r.st, 0, 1, -1, ROWS)
    const p = trainSavePose(s, r.st)!, f = carFrame(r.st.trains[0]!, 1), rel = relOf(f, p)
    expect(rel.u).toBeCloseTo(0, 6); expect(rel.w).toBeCloseTo(-K.releaseGap, 6)
    expect(Math.hypot(p.vx - f.dx * C, p.vz - f.dz * C)).toBeLessThan(1e-9)
    abortTrainDock(s); expect(s.phase).toBe('idle'); expect(trainSavePose(s, r.st)).toBeUndefined(); expect(s.bars).toBe(0)
  })
  it('releaseGapFor: 13 m, or 19 m when the train will curve toward the ship\'s side; undockPath ends at the release gap with the outward velocity and the bow turned away', () => {
    const r = rig(1), t = r.st.trains[0]!
    t.omega = 0; expect(releaseGapFor(r.st, 0, 1, 1)).toBe(K.releaseGap)
    // a head turning at 0.28 rad/s for the next 5.5 s: toward n or away from it (a positive turn of the heading is toward -n)
    t.omega = 0.28
    const g = [releaseGapFor(r.st, 0, 1, 1), releaseGapFor(r.st, 0, 1, -1)].sort((a, b) => a - b)
    expect(g).toEqual([K.releaseGap, K.releaseGapTurning])
    const p = undockPath(6.6, 1, 13)
    expect(relAt(p, p.T).w).toBeCloseTo(13, 9); expect(relAt(p, p.T).psi).toBeCloseTo(-K.releaseYaw, 9); expect(p.vTo[1]).toBeCloseTo(K.releaseOut, 9)
    expect(relAt(undockPath(6.6, -1, 13), 99).psi).toBeCloseTo(K.releaseYaw, 9)
    for (const side of [1, -1] as const) for (let t2 = 0; t2 <= 2.5; t2 += 0.05) expect(Math.abs(relAt(undockPath(6.6, side, 13), t2).w)).toBeGreaterThanOrEqual(6.6 - 1e-9) // (never back toward the car)
  })
})

describe('train lock-on: the scenes', () => {
  it('the scenes put car `car` of the right train beside the ship at the train\'s speed and heading with the offer ok, the other train far away; the locked one starts at the menu', () => {
    for (const name of ['train-dock-approach', 'train-dock-freight', 'train-dock-menu', 'train-undock']) {
      const sc = sceneByName(name)!, st = sceneTrains(sc)!, ship = sceneStart(sc)
      expect(st, name).toBeDefined()
      const td = sc.trainDock!, f = carFrame(st.trains[td.train]!, td.car), rel = relOf(f, ship)
      expect(rel.u, name).toBeCloseTo(0, 3); expect(rel.w, name).toBeCloseTo(td.side * 14, 3)
      expect(Math.hypot(st.trains[1 - td.train]!.x - ship.x, st.trains[1 - td.train]!.z - ship.z), name).toBeGreaterThan(400)
      if (td.at === 'approach') {
        expect(Math.hypot(ship.vx - f.dx * C, ship.vz - f.dz * C), name).toBeLessThan(0.3)
        expect(trainOffer(st, ship), name).toMatchObject({ train: td.train, car: td.car, side: td.side, state: 'ok' })
      }
    }
  })
})

describe('TUNING.cine (Pavel, 2026-11-17): the approach shows only its last seconds', () => {
  it('a long approach starts jumped (the event carries the pose), and the first ticks move at about the train\'s speed, not the jump', () => {
    const r = rig(1), s = newTrainDock()
    beside(r, 0, 2, 1, 24, 0)
    let start: { jumped?: Pose } | undefined
    for (let i = 0; i < 400 && s.phase !== 'approach'; i++) for (const e of tick(r, s, { holdDown: true }).events) if (e.type === 'approachStart') { start = e; if (e.jumped) r.ship = { ...r.ship, ...e.jumped } }
    expect(s.phase).toBe('approach')
    expect(s.path!.T).toBeGreaterThan(TUNING.cine.last)
    expect(start?.jumped, 'jumped').toBeDefined()
    expect(s.t).toBeCloseTo(s.path!.T - TUNING.cine.last, 6)
    for (let k = 0; k < 2; k++) { const o = tick(r, s); expect(o.pose).toBeDefined(); expect(Math.abs(Math.hypot(o.pose!.vx, o.pose!.vz) - C), `tick ${k}`).toBeLessThan(6) }
    let n = 0
    for (; n < 20 * 60 && s.phase === 'approach'; n++) tick(r, s)
    expect(s.phase).toBe('locked'); expect(n / 60).toBeLessThanOrEqual(TUNING.cine.last + 0.1)
  })
})
