import { describe, expect, it } from 'vitest'
import { blockingBerths, clearOfShips, dockFrame, feasibilityJob, flipFrame, lanePoint, newRun, offerDock, hullAt, pathClear, planDocking, planEnd, planMakeWay, planUndocking, poseClear, poseClearOfShips, stepRun, TRADE_REACH, yieldBlocked, type DockPlan, type PathLeg } from '../src/sim/autodock.ts'
import { chained, type ColliderHash } from '../src/sim/collision.ts'
import { newPropStream, updatePropStream } from '../src/sim/props.ts'
import { setPads } from '../src/sim/terrain.ts'
import { TUNING } from '../src/sim/tuning.ts'
import { getWorld } from '../src/sim/world.ts'
import { SCENES, sceneByName, sceneStart, sceneTraffic } from '../src/sim/testScenes.ts'
import { berthClaims } from '../src/sim/traffic.ts'
import { hullColliders } from '../src/sim/traffic.ts'
import { forward, speedOf } from '../src/sim/shipPhysics.ts'
import { DOCK_LANE } from '../src/sim/villageSpec.ts'
import { QUAY_W } from '../src/sim/village.ts'
import { tier, ciTime, CI_PERF } from './soak.ts'

const D = TUNING.dock
const wrap = (a: number): number => Math.atan2(Math.sin(a), Math.cos(a))
const worlds = new Map<number, { hash: ColliderHash | undefined; villages: ReturnType<typeof getWorld>['villages'] }>()
/** The whole static world of a seed as the game builds it: the villages' colliders and every prop tile of every village's surroundings. */
function staticWorld(seed: number) {
  let w = worlds.get(seed)
  if (!w) {
    const world = getWorld(seed)
    setPads(world.pads)
    const st = newPropStream(seed, world.villages.map((v) => v.village))
    for (const v of world.villages) updatePropStream(st, v.village.cx, v.village.cz, Infinity)
    w = { hash: chained(world.hash, st.hash), villages: world.villages }
    worlds.set(seed, w)
  }
  setPads(getWorld(seed).pads)
  return w
}

describe('dock geometry', () => {
  it('the trade reach is the cargo ship\'s 8.0 m, and a dock\'s lane is crossed by its own trade berth only (Q338: one lane per wall side; a change of the geometry shows here)', () => {
    expect(TRADE_REACH).toBeCloseTo(8.0, 6)
    const v = getWorld(1).villages[1]!.village // (a city: three docks)
    expect(v.docks).toHaveLength(3)
    expect(blockingBerths(v, 0)).toEqual([0])
    expect(blockingBerths(v, 1)).toEqual([1])
    expect(blockingBerths(v, 2)).toEqual([2])
    expect(blockingBerths({ ...v, docks: v.docks.slice(0, 1) }, 1)).toEqual([]) // an unbuilt slot has no lane
    expect(blockingBerths({ ...v, docks: [] }, 0)).toEqual([])
    expect(dockFrame(v, 1, 3)).toBeUndefined()
    expect(dockFrame({ ...v, docks: v.docks.slice(0, 1) }, 1, 1)).toBeUndefined() // not built: no frame, so no docking there
    expect(getWorld(1).villages[0]!.village.docks).toHaveLength(2) // (Q821: the home is a medium village: two docks, in the perfect world both built)
    expect(dockFrame(getWorld(1).villages[0]!.village, 0, 1)).toBeDefined()
    expect(dockFrame(getWorld(1).villages[0]!.village, 0, 2)).toBeUndefined()
  })
  it('the lane runs along the wall: lanePoint(f, s) is s m along the ship\'s forward direction (negative: before the moor), at right angles to the way out of the wall; the flipped frame is the same dock the other way', () => {
    for (const vi of [0, 1]) {
      const v = getWorld(1).villages[vi]!.village
      for (const d of v.docks) {
        const f = dockFrame(v, vi, d.slot)!
        expect(lanePoint(f, 0)).toEqual({ x: f.moor.x, z: f.moor.z })
        const p = lanePoint(f, 30), q = lanePoint(f, -30)
        expect(Math.hypot(p.x - f.moor.x, p.z - f.moor.z)).toBeCloseTo(30, 9)
        expect(Math.hypot(q.x - f.moor.x, q.z - f.moor.z)).toBeCloseTo(30, 9)
        expect(f.out[0] * f.across[0] + f.out[1] * f.across[1], `slot ${d.slot}: the lane is along the wall`).toBeCloseTo(0, 9)
        const [fx, fz] = forward(f.moor.heading)
        expect(fx).toBeCloseTo(f.out[0], 9); expect(fz).toBeCloseTo(f.out[1], 9) // the ship faces along the lane
        // across points from the quay (and its wall) toward the moor: the ship lies on the open side
        expect((f.moor.x - d.pier.x) * f.across[0] + (f.moor.z - d.pier.z) * f.across[1]).toBeCloseTo(DOCK_LANE - QUAY_W - 0.6, 6)
        const g = flipFrame(f)
        expect(g.out).toEqual([-f.out[0], -f.out[1]]); expect(g.across).toEqual(f.across); expect(g.moor.x).toBe(f.moor.x)
        expect(Math.abs(wrap(g.moor.heading - f.moor.heading - Math.PI))).toBeLessThan(1e-9)
        expect(dockFrame(v, vi, d.slot, -1)).toEqual(g)
        if (d.slot === 0) { expect(f.across[0]).toBeCloseTo(v.harbor[0], 9); expect(f.across[1]).toBeCloseTo(v.harbor[1], 9) } // the gate dock's way out is the harbor direction
      }
    }
  })
})

describe('planning a docking', () => {
  it('seeds 1-30 (SOAK; else 1-3), every village, every built dock: from 21 starts on the open side every one where a ship can lie plans, each plan ends exactly on the moor (one of the two ways the ship can lie), stays within the limits and is clear; undocking is clear', () => {
    const fails: string[] = []
    let plans = 0, blockedUndock = 0, ms = 0
    for (let seed = 1; seed <= tier(3, 30); seed++) {
      const sw = staticWorld(seed)
      for (const wv of sw.villages) {
        const v = wv.village
        for (const d of v.docks) {
          const f = dockFrame(v, wv.index, d.slot)!
          let ok = 0, possible = 0
          for (let k = -3; k <= 3; k++) {
            // (Q338: the starts fan out over the open side of the dock, `across` = out of the wall, 45 m from the moor)
            const ang = k * 25 * Math.PI / 180, ox = f.across[0] * Math.cos(ang) - f.across[1] * Math.sin(ang), oz = f.across[0] * Math.sin(ang) + f.across[1] * Math.cos(ang)
            const x = f.moor.x + ox * 45, z = f.moor.z + oz * 45
            const toMoor = Math.atan2(-(f.moor.x - x), -(f.moor.z - z)) // heading that faces the moor
            for (const off of [0, 50, -50]) {
              const heading = toMoor + off * Math.PI / 180
              if (!poseClear(sw.hash, seed, { x, z, heading })) continue // (Q443: a start where no ship can lie (in a solid, past the rim) is not a start: seed 29 village 4 slot 2 had 18 of 21 such)
              possible++
              const t0 = performance.now()
              const plan = planDocking({ x, z, heading, speed: 3 }, f, sw.hash, seed)
              ms = Math.max(ms, performance.now() - t0)
              const tag = `seed ${seed} village ${wv.index} slot ${d.slot} bearing ${k * 25} off ${off}`
              if (typeof plan === 'string') { fails.push(`${tag}: ${plan}`); continue }
              ok++; plans++
              expect(plan.length, tag).toBeLessThanOrEqual(D.maxPath + 1e-9)
              const first = plan.legs[0]!.pose(0), end = planEnd(plan)
              expect(Math.hypot(first.x - x, first.z - z), tag).toBeLessThan(1e-6)
              expect(Math.abs(wrap(first.heading - heading)), tag).toBeLessThan(1e-9)
              expect(Math.hypot(end.x - f.moor.x, end.z - f.moor.z), tag).toBeLessThan(1e-6)
              // the plan's frame is the way the ship lies: the dock's own or the flipped one, and the plan ends facing along that frame's lane
              expect([wrap(f.moor.heading), wrap(f.moor.heading + Math.PI)].some((h) => Math.abs(wrap(plan.frame.moor.heading - h)) < 1e-9), tag).toBe(true)
              expect(Math.abs(wrap(end.heading - plan.frame.moor.heading)), tag).toBeLessThan(1e-9)
              // forward only, unless the way straight ahead is blocked: then the back-off fallback may reverse first (Q443: seed 20 village 2 slot 1 bearing 50 off -50 starts 1 m short of a palm's clearance)
              const [hx, hz] = [-Math.sin(heading), -Math.cos(heading)], aheadClear = pathClear(sw.hash, seed, (s) => ({ x: x + hx * s, z: z + hz * s, heading }), D.backOffs[0]!)
              if (aheadClear) expect(plan.legs.some((l) => l.kind === 'reverse'), `${tag}: forward only`).toBe(false)
              for (const leg of plan.legs) {
                expect(pathClear(sw.hash, seed, leg.pose, leg.length), tag).toBe(true)
                let prev = leg.pose(0)
                for (let s = 0.25; s < leg.length + 0.25; s += 0.25) {
                  const q = leg.pose(Math.min(s, leg.length)), ds = Math.min(s, leg.length) - (s - 0.25) // (the arc step, not the chord)
                  if (ds > 1e-6 && leg.kind === 'curve' && Math.abs(wrap(q.heading - prev.heading)) / ds > 1 / Math.min(...D.turnRadii) + 1e-6) throw new Error(`${tag}: curvature`)
                  prev = q
                }
              }
            }
          }
          if (ok < possible) fails.push(`seed ${seed} village ${wv.index} slot ${d.slot}: only ${ok} of the ${possible} start poses where a ship can lie plan`)
          // undocking: one straight forward run along the lane, the way the ship lay (either way), clear, ending facing along the lane
          for (const fr of [f, flipFrame(f)]) {
            const un = planUndocking(fr, sw.hash, seed), tag = `seed ${seed} v${wv.index} slot ${d.slot} ${fr === f ? 'with' : 'against'} +t`
            expect(un.legs.map((l) => l.kind), tag).toEqual(['out'])
            expect(un.length, tag).toBeGreaterThanOrEqual(D.leadOutMin)
            const ue = planEnd(un), want = lanePoint(fr, un.length)
            expect(Math.hypot(ue.x - want.x, ue.z - want.z), tag).toBeLessThan(1e-9)
            expect(Math.abs(wrap(ue.heading - fr.moor.heading)), `${tag}: it ends facing along the lane`).toBeLessThan(1e-9)
            for (const leg of un.legs) expect(pathClear(sw.hash, seed, leg.pose, leg.length), `undock clear ${tag}`).toBe(true)
            if (un.blocked) blockedUndock++
          }
        }
      }
    }
    expect(plans).toBeGreaterThan(tier(100, 1000))
    expect(ms, 'slowest plan (ms)').toBeLessThan(250 * CI_PERF) // (CI_PERF: CI 8x, only gross regressions; see test/soak.ts)
    expect(fails.filter((f) => f.includes('only')), fails.slice(0, 20).join('\n')).toEqual([])
    expect(blockedUndock).toBe(0)
  }, ciTime(240000))
  it('the staged feasibility job (the offer\'s availability check, 2 units a frame) gives the same yes / no as planDocking from many poses round the piers, and needs more than one step only when the direct plan fails', () => {
    const sw = staticWorld(1); let n = 0, multi = 0
    for (const [vi, wv] of sw.villages.entries()) for (const d of wv.village.docks) {
      const f = dockFrame(wv.village, vi, d.slot)!
      for (let k = 0; k < 12; k++) {
        const a = k * 2.4, r = 5 + (k % 8) * 6, ship = { x: f.moor.x + Math.cos(a) * r, z: f.moor.z + Math.sin(a) * r, heading: k * 0.9, speed: 0 }
        const job = feasibilityJob(ship, f, sw.hash, 1); let res: boolean | undefined, steps = 0
        do { res = job.step(2); steps++ } while (res === undefined && steps < 50)
        expect(res, `pose ${k}`).toBe(typeof planDocking(ship, f, sw.hash, 1) !== 'string')
        if (steps > 1) multi++; n++
      }
    }
    expect(n).toBeGreaterThan(20); expect(multi, 'some poses need the back-off search').toBeGreaterThan(0)
  })
  it('a ship already on the moor pose docks at once (no legs)', () => {
    const v = getWorld(1).villages[0]!.village, f = dockFrame(v, 0, 0)!
    const plan = planDocking({ x: f.moor.x + 0.5, z: f.moor.z, heading: f.moor.heading + 0.05, speed: 0 }, f, undefined, 1) as DockPlan
    expect(plan.legs).toHaveLength(0)
    expect(planEnd(plan)).toEqual(f.moor)
  })
  it('Q443: a plan that backs off first lies the way its direct part chose (the back-off plan kept the dock\'s own frame, its end faced the other way): a pose that really needs the back-off is found and its end faces the moor\'s way', () => {
    // (Q821: the villages moved when the home became a medium and the pinned pose of seed 20 no longer needs a back-off: search the poses beside the piers for one that does, and assert the back-off happened)
    let found = 0
    for (const seed of [20, 1, 2, 3, 4, 5, 6]) {
      const sw = staticWorld(seed)
      for (const wv of sw.villages) for (const d of wv.village.docks) {
        const f = dockFrame(wv.village, wv.index, d.slot)!
        for (const bear of [-2, -1, 0, 1, 2]) for (const dist of [25, 35, 45]) for (const off of [-80, -50, -20, 20, 50, 80]) {
          const ang = 2 * 25 * bear / 2 * Math.PI / 180, ox = f.across[0] * Math.cos(ang) - f.across[1] * Math.sin(ang), oz = f.across[0] * Math.sin(ang) + f.across[1] * Math.cos(ang)
          const x = f.moor.x + ox * dist, z = f.moor.z + oz * dist, heading = Math.atan2(-(f.moor.x - x), -(f.moor.z - z)) + off * Math.PI / 180
          const plan = planDocking({ x, z, heading, speed: 3 }, f, sw.hash, seed)
          if (typeof plan === 'string' || plan.legs[0]!.speed !== TUNING.dock.backSpeed || plan.pauseAfter[0] !== TUNING.dock.turnPause) continue
          found++
          expect(plan.legs[0]!.kind === 'reverse' || plan.legs[0]!.kind === 'in', 'the first leg is the straight back-off').toBe(true)
          expect(Math.abs(wrap(planEnd(plan).heading - plan.frame.moor.heading)), `seed ${seed} village ${wv.index} slot ${d.slot} bearing ${bear} dist ${dist} off ${off}`).toBeLessThan(1e-9)
        }
      }
    }
    expect(found, 'poses that need the back-off').toBeGreaterThan(0)
  })
  it('docking plans (seeds 1-12; SOAK; else 1-4) from the moor and from 1-20 m along the lane either side of it, facing along the lane either way (Q338: it comes from either end; the new game starts at the moor facing along the wall), and ends on the moor', () => {
    for (let seed = 1; seed <= tier(4, 12); seed++) {
      const sw = staticWorld(seed), v = sw.villages[0]!.village, f = dockFrame(v, 0, 0)!
      for (const d of [0, 1, 3, 10, 20, -1, -3, -10, -20]) for (const hd of [f.moor.heading, f.moor.heading + Math.PI]) {
        const p0 = lanePoint(f, d), tag = `seed ${seed} ${d} m along the lane, facing ${hd === f.moor.heading ? 'with' : 'against'} it`
        const plan = planDocking({ x: p0.x, z: p0.z, heading: hd, speed: 0 }, f, sw.hash, seed)
        expect(typeof plan, tag).not.toBe('string')
        const p = plan as DockPlan, end = planEnd(p)
        expect(end.x, tag).toBeCloseTo(f.moor.x, 6); expect(end.z, tag).toBeCloseTo(f.moor.z, 6)
      }
    }
  })
  it('undocking with a trader berthed in every other berth (seeds 1-20; SOAK; else 1-4): the forward run never sweeps or ends in a ship (blocking berths excepted: those are never held while the player is docked)', () => {
    let plans = 0, blocked = 0
    for (let seed = 1; seed <= tier(4, 20); seed++) {
      const sw = staticWorld(seed)
      for (const e of sw.villages) {
        const v = e.village
        for (const dk of v.docks) {
          const f = dockFrame(v, e.index, dk.slot)!, held = new Set(blockingBerths(v, dk.slot))
          const ships = v.docks.filter((o) => !held.has(o.slot)).flatMap((o) => hullColliders({ x: o.berth.x, z: o.berth.z, heading: o.berth.heading, vx: 0, vz: 0 }, 'cargoA', false))
          const plan = planUndocking(f, sw.hash, seed, ships); plans++
          if (plan.blocked) { blocked++; continue }
          for (const leg of plan.legs) expect(clearOfShips(leg.pose, leg.length, ships), `seed ${seed} village ${e.index} slot ${dk.slot}`).toBe(true)
          expect(poseClearOfShips(planEnd(plan), ships)).toBe(true)
        }
      }
    }
    expect(plans).toBeGreaterThan(tier(10, 50))
    expect(blocked, 'plain forward runs').toBeLessThan(plans)
  }, ciTime(120000))
  it('far away: too long', () => {
    const v = getWorld(1).villages[0]!.village, f = dockFrame(v, 0, 0)!
    expect(planDocking({ x: f.moor.x + 400 * f.out[0], z: f.moor.z + 400 * f.out[1], heading: 0, speed: 0 }, f, undefined, 1)).toBe('tooLong')
  })
})

describe('the autopilot', () => {
  const sw1 = () => staticWorld(1)
  function runPlan(plan: DockPlan, v0: number, blockWhen?: (tick: number) => boolean): { ticks: number; poses: { x: number; z: number; heading: number }[]; vs: number[]; run: ReturnType<typeof newRun> } {
    const run = newRun(plan, v0), poses: { x: number; z: number; heading: number }[] = [], vs: number[] = []
    let ticks = 0
    for (;;) {
      const r = stepRun(plan, run, 1 / 60, blockWhen?.(ticks) ?? false)
      poses.push(r.pose); vs.push(run.v); ticks++
      if (r.done) break
      if (ticks > 60000) throw new Error('never finished')
    }
    return { ticks, poses, vs, run }
  }
  /** A start 30 m before the quay and 25 m out on the open side, facing the moor: the plan is a curve to the lead-in on the lane and the straight run (Q338: forward only). */
  const startOf = (f: ReturnType<typeof dockFrame> & {}): { x: number; z: number; heading: number; speed: number } => {
    const x = f.moor.x - 30 * f.out[0] + 25 * f.across[0], z = f.moor.z - 30 * f.out[1] + 25 * f.across[1]
    return { x, z, heading: Math.atan2(-(f.moor.x - x), -(f.moor.z - z)), speed: 3 }
  }
  it('a docking run: smooth speed (no jump above the accel limit), never above the leg speed, heading rate within the radius, finishes exactly on the moor', () => {
    const sw = sw1(), v = sw.villages[1]!.village, f = dockFrame(v, 1, 0)!
    const plan = planDocking(startOf(f), f, sw.hash, 1)
    if (typeof plan === 'string') throw new Error(plan)
    const r = runPlan(plan, 3)
    expect(r.ticks).toBeLessThan(2 * plan.length / 0.1 * 60)
    const end = r.poses[r.poses.length - 1]!
    expect(Math.hypot(end.x - f.moor.x, end.z - f.moor.z)).toBeLessThan(1e-6)
    expect(Math.abs(wrap(end.heading - plan.frame.moor.heading))).toBeLessThan(1e-9)
    const lim = Math.max(D.accel, 2 * D.decel, D.inAccel * 2) / 60 + 1e-9
    for (let i = 1; i < r.vs.length - 1; i++) {
      if (Math.abs(r.vs[i]! - r.vs[i - 1]!) > lim && r.vs[i - 1]! > 0) { /* a leg change resets to 0: checked below */ if (r.vs[i]! !== 0) throw new Error(`speed jump at tick ${i}: ${r.vs[i - 1]} -> ${r.vs[i]}`) }
      expect(r.vs[i]!).toBeLessThanOrEqual(Math.max(D.cruise, D.inSpeed, 3) + 1e-9)
      const a = r.poses[i - 1]!, b = r.poses[i]!, ds = Math.hypot(b.x - a.x, b.z - a.z)
      expect(Math.abs(wrap(b.heading - a.heading))).toBeLessThanOrEqual(ds / Math.min(...D.turnRadii) * (1 + 1e-3) + 1e-9)
    }
  })
  it('forward only (Q338, Pavel 2026-11-16): the moor faces along the lane (the wall), the plan is a curve and a straight run with no reverse leg and no stop between them, the velocity never points backwards, the ship ends still', () => {
    const sw = sw1(), v = sw.villages[1]!.village, f = dockFrame(v, 1, 0)!
    const [fx, fz] = [-Math.sin(f.moor.heading), -Math.cos(f.moor.heading)] // the bow's direction
    expect(fx * f.out[0] + fz * f.out[1]).toBeGreaterThan(0.99) // it faces along the lane
    expect(fx * f.across[0] + fz * f.across[1]).toBeCloseTo(0, 9) // and at right angles to the way out of the wall
    const plan = planDocking(startOf(f), f, sw.hash, 1)
    if (typeof plan === 'string') throw new Error(plan)
    expect(plan.legs.map((l) => l.kind)).toEqual(['curve', 'in'])
    expect(plan.pauseAfter).toEqual([0, 0])
    const r = runPlan(plan, 3)
    for (let i = 1; i < r.poses.length - 1; i++) { // the whole way: moving along the heading, never backwards
      const a = r.poses[i - 1]!, b = r.poses[i]!, dx = b.x - a.x, dz = b.z - a.z
      expect(dx * -Math.sin(b.heading) + dz * -Math.cos(b.heading)).toBeGreaterThanOrEqual(-1e-9)
    }
    expect(r.vs[r.vs.length - 1]).toBe(0)
    expect(Math.min(...r.vs.slice(1, -30))).toBeGreaterThan(0) // never stopped on the way (the creep floor)
  })
  it('a ship already on the lane before the quay, facing along it, drives straight on (one run, no curve); from the other end the plan flips to the way it faces', () => {
    const sw = sw1(), v = sw.villages[1]!.village, f = dockFrame(v, 1, 0)!, g = flipFrame(f)
    for (const [fr, tag] of [[f, 'with'], [g, 'against']] as const) {
      const p0 = lanePoint(fr, -20), plan = planDocking({ x: p0.x, z: p0.z, heading: fr.moor.heading, speed: 2 }, f, sw.hash, 1)
      if (typeof plan === 'string') throw new Error(plan)
      expect(plan.legs.map((l) => l.kind), tag).toEqual(['in'])
      expect(plan.length, tag).toBeCloseTo(20, 6) // (closer than the nearest lead-in point, turnOut[0] = 26 m: only the straight run reaches the moor)
      expect(plan.frame.out[0], tag).toBeCloseTo(fr.out[0], 9); expect(plan.frame.out[1], tag).toBeCloseTo(fr.out[1], 9)
    }
  })
  it('undocking drives straight on along the lane (forward only, no reverse and no U-turn), leadOut m, and ends facing along the lane at outSpeed', () => {
    const sw = sw1(), v = sw.villages[1]!.village, f = dockFrame(v, 1, 0)!, plan = planUndocking(f, sw.hash, 1)
    expect(plan.blocked).toBeUndefined()
    expect(plan.legs.map((l) => l.kind)).toEqual(['out'])
    expect(plan.pauseAfter).toEqual([0])
    expect(plan.length).toBe(D.leadOut)
    const r = runPlan(plan, 0)
    for (const q of r.poses) expect(Math.abs(wrap(q.heading - f.moor.heading)), 'the heading never changes').toBeLessThan(1e-9)
    const first = r.poses[Math.floor(r.poses.length * 0.05)]!
    expect((first.x - f.moor.x) * f.out[0] + (first.z - f.moor.z) * f.out[1]).toBeGreaterThan(0) // moving forward from the first moment
    const end = r.poses[r.poses.length - 1]!, want = lanePoint(f, D.leadOut)
    expect(Math.hypot(end.x - want.x, end.z - want.z)).toBeLessThan(1e-6)
    expect(Math.abs(wrap(end.heading - f.moor.heading))).toBeLessThan(1e-9)
    expect(r.run.v).toBe(D.outSpeed)
    const flip = planUndocking(flipFrame(f), sw.hash, 1) // (a ship that lay the other way leaves the other way)
    expect(planEnd(flip).x - f.moor.x).toBeCloseTo(-(end.x - f.moor.x), 6)
  })
  it('blocked: the ship stops within 2 s and goes on afterwards; blockedT counts', () => {
    const leg: PathLeg = { kind: 'curve', length: 100, pose: (s) => ({ x: s, z: 0, heading: 0 }), speed: 4, accel: 1.5, decel: 1.2, endSpeed: 0 }
    const plan: DockPlan = { frame: dockFrame(getWorld(1).villages[0]!.village, 0, 0)!, legs: [leg], pauseAfter: [0], length: 100 }
    const run = newRun(plan, 0)
    for (let i = 0; i < 300; i++) stepRun(plan, run, 1 / 60, false)
    expect(run.v).toBeGreaterThan(3)
    for (let i = 0; i < 120; i++) stepRun(plan, run, 1 / 60, true)
    expect(run.v).toBe(0)
    const s0 = run.s
    for (let i = 0; i < 180; i++) stepRun(plan, run, 1 / 60, true)
    expect(run.s).toBe(s0)
    expect(run.blockedT).toBeCloseTo(5, 6)
    stepRun(plan, run, 1 / 60, false)
    expect(run.blockedT).toBe(0)
    for (let i = 0; i < 600; i++) stepRun(plan, run, 1 / 60, false)
    expect(run.s).toBeGreaterThan(s0 + 5)
  })
  it('yieldBlocked: a circle on the next yieldAhead metres blocks, one beyond or beside does not', () => {
    const pose = (s: number) => ({ x: s, z: 0, heading: Math.PI / 2 }) // forward = (-1, 0)... heading pi/2 faces -x; the hull circles are along x anyway
    expect(yieldBlocked(pose, 0, 50, [{ x: 6, z: 0, r: 2 }])).toBe(true)
    expect(yieldBlocked(pose, 0, 50, [{ x: 30, z: 0, r: 2 }])).toBe(false)
    expect(yieldBlocked(pose, 0, 50, [{ x: 6, z: 20, r: 2 }])).toBe(false)
    expect(yieldBlocked(pose, 0, 50, [])).toBe(false)
  })
})

describe('offering a dock', () => {
  const v = () => getWorld(1).villages[1]!.village // (Saltwick, a city with three docks, 62 m between slot 0 and the side docks, 88 m between the side docks)
  const ship = (dx: number, dz: number, sp = 0) => ({ x: v().docks[0]!.x + dx, z: v().docks[0]!.z + dz, vx: sp, vz: 0 })
  const none = (): ReadonlySet<number> => new Set()
  /** The scenes' start: 42 m before dock 0's moor on its lane, 44 m from dock 2's moor (on the -a wall), 96 m from dock 1's. */
  const between = () => { const f = dockFrame(v(), 1, 0)!, p = lanePoint(f, -42); return { x: p.x, z: p.z, vx: 0, vz: 0 } }
  it('nothing for a village not found yet; the nearest built dock otherwise; nothing beyond the range', () => {
    expect(offerDock([{ vi: 1, found: false, village: v() }], ship(0, 0), none)).toBeUndefined()
    const o = offerDock([{ vi: 1, found: true, village: v() }], ship(0, 0), none)!
    expect(o).toMatchObject({ vi: 1, slot: 0, state: 'ok' })
    const far = offerDock([{ vi: 1, found: true, village: v() }], ship(D.offerRange + 30, 0), none)
    expect(far === undefined || far.dist <= D.offerRange).toBe(true)
    expect(offerDock([{ vi: 1, found: true, village: v() }], ship(500, 500), none)).toBeUndefined()
    for (const slot of [1, 2]) {
      const d = v().docks[slot]!, near = offerDock([{ vi: 1, found: true, village: v() }], { x: d.x + 2, z: d.z, vx: 0, vz: 0 }, none)!
      expect(near.slot).toBe(slot)
    }
    // an unbuilt dock is never offered: with only slot 0 built, standing at slot 2's moor offers nothing (slot 0 is 62 m away)
    const d2 = v().docks[2]!, one = { ...v(), docks: v().docks.slice(0, 1) }
    expect(offerDock([{ vi: 1, found: true, village: one }], { x: d2.x, z: d2.z, vx: 0, vz: 0 }, none)).toBeUndefined()
    expect(offerDock([{ vi: 1, found: true, village: { ...v(), docks: [] } }], ship(0, 0), none)).toBeUndefined() // (no dock at all: nothing to stop at)
  })
  it('too fast above offerSpeed; a claimed blocking berth moves the offer to the next dock in range (or taken when all in range are claimed)', () => {
    expect(offerDock([{ vi: 1, found: true, village: v() }], ship(0, 0, D.offerSpeed + 1), none)!.state).toBe('tooFast')
    const claimed = (): ReadonlySet<number> => new Set([0])
    expect(offerDock([{ vi: 1, found: true, village: v() }], ship(0, 0), claimed), 'from the moor of slot 0 the others are out of range: taken').toMatchObject({ slot: 0, state: 'taken' })
    const o = offerDock([{ vi: 1, found: true, village: v() }], between(), claimed)!
    expect(o).toMatchObject({ slot: 2, state: 'ok' }) // dock 2 is in range of the scene start
    const all = (): ReadonlySet<number> => new Set([0, 1, 2])
    expect(offerDock([{ vi: 1, found: true, village: v() }], between(), all)).toMatchObject({ slot: 0, state: 'taken' }) // (Q302 2026-11-15: the HUD says the dock is in use, not silence; the nearest one)
  })
})

describe('the dock scenes (Q302, Q338)', () => {
  const docks = SCENES.filter((s) => s.dock && s.dock.village < 100 && !s.race && !s.photoReq && !s.builder && !s.operator) // (a place id from 100 up is a houseboat village: test/marinaVisit.test.ts; the race scenes: test/raceWiring.test.ts; the photo-request scenes: test/photoRequestWiring.test.ts; the builder scene: test/builder.test.ts)
  it('there are twelve: approach, approach-busy, menu, home, the welcome talk, the replies test talk (Q591 slice 8), the new game, the village dial, the harbour, the homecoming at the dock, the first-sail tips, the almanac', () => {
    expect(docks.map((s) => s.name)).toEqual(['dock-approach', 'dock-approach-busy', 'dock-menu', 'dock-home', 'talk-welcome', 'talk-choices', 'first-sail-tips', 'almanac', 'new-game', 'village-dial', 'village-harbour', 'homecoming-dock', 'housecats'])
  })
  it('every dock scene names a dock that is built in the perfect world; starts clear of the static world, still, at the dock\'s moor (docked) or on its lane inside the offer range (approach); an approach plans', () => {
    for (const sc of docks) {
      const sw = staticWorld(sc.seed), s = sceneStart(sc), v = sw.villages[sc.dock!.village]!.village, f = dockFrame(v, sc.dock!.village, sc.dock!.slot)
      expect(f, `${sc.name}: village ${sc.dock!.village} has a dock ${sc.dock!.slot}`).toBeDefined()
      expect(speedOf(s), sc.name).toBe(0)
      expect(pathClear(sw.hash, sc.seed, () => ({ x: s.x, z: s.z, heading: s.heading }), 0), sc.name).toBe(true)
      const dist = Math.hypot(s.x - f!.moor.x, s.z - f!.moor.z)
      if (sc.dock!.at === 'docked') expect(dist, sc.name).toBeLessThan(1e-9)
      else {
        expect(dist, sc.name).toBeLessThan(D.offerRange); expect(dist, sc.name).toBeGreaterThan(D.instantDist)
        const plan = planDocking({ x: s.x, z: s.z, heading: s.heading, speed: 0 }, f!, sw.hash, sc.seed)
        expect(typeof plan, sc.name).not.toBe('string')
        // (on the lane before the quay, facing along it: a straight run in, or a short curve)
        expect((plan as DockPlan).legs.some((l) => l.kind === 'reverse'), sc.name).toBe(false)
      }
    }
  })
  it('dock-approach-busy: the trader in the berth of dock 1\'s lane claims it, so the next dock in range (dock 3, on the wall to its left) is offered; without the trader dock 1 is', () => {
    const sc = sceneByName('dock-approach-busy')!, w = getWorld(sc.seed), s = sceneStart(sc), tr = sceneTraffic(w.routes, sc)
    const vil = w.villages.map((e) => ({ vi: e.index, found: true, village: e.village }))
    const ship = { x: s.x, z: s.z, vx: 0, vz: 0 }
    expect(offerDock(vil, ship, (vi) => berthClaims(tr, w.routes, vi))).toMatchObject({ vi: 1, slot: 2 })
    expect(offerDock(vil, ship, () => new Set())).toMatchObject({ vi: 1, slot: 0 })
  })
})

describe('poseClear (Q312): the body of pathClear\'s loop', () => {
  it('pathClear is poseClear at every sample: the same answer along a straight path through a collider and along a clear one', () => {
    const hash = { cell: 8, cells: new Map(), all: [] } as ColliderHash
    const open = (s: number) => ({ x: s, z: 0, heading: 0 })
    expect(poseClear(hash, 1, open(0))).toBe(true)
    expect(pathClear(hash, 1, open, 30)).toBe(true)
    const rim = TUNING.world.size / 2 - TUNING.world.rimWidth
    expect(poseClear(hash, 1, { x: rim + 5, z: 0, heading: 0 })).toBe(false) // (the rim)
    expect(pathClear(hash, 1, (s) => ({ x: rim - 10 + s, z: 0, heading: 0 }), 30)).toBe(false)
    expect(hullAt({ x: 10, z: 5, heading: 0 })).toHaveLength(3)
  })
})

describe('planMakeWay (Q443): the waiting boat moves aside for a ship leaving the dock', () => {
  const f = dockFrame(getWorld(1).villages[1]!.village, 1, 0)!
  const ship = (a: number) => { const q = lanePoint(f, 4); return { x: q.x - f.across[0] * a, z: q.z - f.across[1] * a, heading: f.moor.heading, speed: 0 } } // (a m to the open-water side of the lane's centreline, facing along it)
  const lat = (p: { x: number; z: number }): number => Math.abs((p.x - f.moor.x) * f.across[0] + (p.z - f.moor.z) * f.across[1])
  it('with nothing in the way it ends clear of every keep-end circle and well off the lane\'s centreline, in the open side, and stops there', () => {
    const me = { ...ship(-5) }, keepEnd = [{ x: f.moor.x, z: f.moor.z, r: 3 }]
    const plan = planMakeWay(me, f, [{ x: f.moor.x, z: f.moor.z, r: 3 }], keepEnd, undefined, 1)!
    expect(plan).toBeDefined()
    const e = planEnd(plan)
    expect(poseClearOfShips(e, keepEnd)).toBe(true)
    expect(lat(e)).toBeGreaterThanOrEqual(D.makeWayOff[0]! - 2)
    expect(plan.legs[0]!.endSpeed).toBe(0)
    expect(plan.legs).toHaveLength(1)
  })
  it('an end pose that lies in a keep-end circle is never chosen: the plan ends elsewhere, and with every end covered there is none (boxed in)', () => {
    const me = { ...ship(-5) }, first = planEnd(planMakeWay(me, f, [], [], undefined, 1)!)
    const block = [{ x: first.x, z: first.z, r: 6 }]
    const second = planMakeWay(me, f, [], block, undefined, 1)!
    expect(poseClearOfShips(planEnd(second), block)).toBe(true)
    expect(Math.hypot(planEnd(second).x - first.x, planEnd(second).z - first.z)).toBeGreaterThan(1)
    const all = [{ x: me.x, z: me.z, r: 120 }]
    expect(planMakeWay(me, f, [], all, undefined, 1)).toBeUndefined()
  })
})
