import { describe, expect, it } from 'vitest'
import { blockingBerths, clearOfShips, dockFrame, feasibilityJob, lanePoint, newRun, offerDock, hullAt, pathClear, planDocking, planEnd, planUndocking, poseClear, poseClearOfShips, stepRun, TRADE_REACH, yieldBlocked, type DockPlan, type PathLeg } from '../src/sim/autodock.ts'
import { chained, type ColliderHash } from '../src/sim/collision.ts'
import { newPropStream, updatePropStream } from '../src/sim/props.ts'
import { setPads } from '../src/sim/terrain.ts'
import { TUNING } from '../src/sim/tuning.ts'
import { getWorld } from '../src/sim/world.ts'
import { SCENES, sceneByName, sceneStart, sceneTraffic } from '../src/sim/testScenes.ts'
import { berthClaims } from '../src/sim/traffic.ts'
import { hullColliders } from '../src/sim/traffic.ts'
import { speedOf } from '../src/sim/shipPhysics.ts'
import { tier } from './soak.ts'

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
  it('the trade reach is the cargo ship\'s 8.0 m, and today each dock lane is crossed by its own trade berth only (a change of the geometry shows here)', () => {
    expect(TRADE_REACH).toBeCloseTo(8.0, 6)
    const v = getWorld(1).villages[0]!.village
    expect(blockingBerths(v, 0)).toEqual([0])
    expect(blockingBerths(v, 1)).toEqual([1])
    expect(blockingBerths(v, 2)).toEqual([2])
    expect(blockingBerths({ ...v, docks: v.docks.slice(0, 1) }, 1)).toEqual([]) // an unbuilt slot has no lane
    expect(dockFrame(v, 0, 3)).toBeUndefined()
  })
  it('the lane runs out along the harbor direction from the moor point', () => {
    const v = getWorld(1).villages[0]!.village, f = dockFrame(v, 0, 1)!
    expect(lanePoint(f, 0)).toEqual({ x: f.moor.x, z: f.moor.z })
    const p = lanePoint(f, 30)
    expect(Math.hypot(p.x - f.moor.x, p.z - f.moor.z)).toBeCloseTo(30, 9)
    expect((p.x - f.moor.x) * v.harbor[0] + (p.z - f.moor.z) * v.harbor[1]).toBeCloseTo(30, 9)
  })
})

describe('planning a docking', () => {
  it('seeds 1-30 (SOAK; else 1-3), every village, every built dock: from 21 starts on the sea side at least 15 plan, each plan ends exactly on the moor, stays within the limits and is clear; undocking is clear', () => {
    const fails: string[] = []
    let plans = 0, blockedUndock = 0, ms = 0
    for (let seed = 1; seed <= tier(3, 30); seed++) {
      const sw = staticWorld(seed)
      for (const wv of sw.villages) {
        const v = wv.village
        for (const d of v.docks) {
          const f = dockFrame(v, wv.index, d.slot)!
          let ok = 0
          for (let k = -3; k <= 3; k++) {
            const ang = k * 25 * Math.PI / 180, ox = f.out[0] * Math.cos(ang) - f.out[1] * Math.sin(ang), oz = f.out[0] * Math.sin(ang) + f.out[1] * Math.cos(ang)
            const x = f.moor.x + ox * 45, z = f.moor.z + oz * 45
            const toMoor = Math.atan2(-(f.moor.x - x), -(f.moor.z - z)) // heading that faces the moor
            for (const off of [0, 50, -50]) {
              const heading = toMoor + off * Math.PI / 180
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
              expect(Math.abs(wrap(end.heading - f.moor.heading)), tag).toBeLessThan(1e-9)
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
          if (ok < 15) fails.push(`seed ${seed} village ${wv.index} slot ${d.slot}: only ${ok} of 21 start poses plan`)
          const un = planUndocking(f, sw.hash, seed)
          expect(un.length, `seed ${seed} v${wv.index} slot ${d.slot}`).toBeGreaterThanOrEqual(D.leadOutMin)
          const ue = planEnd(un)
          if (!un.blocked) expect(Math.abs(wrap(ue.heading - (f.moor.heading + Math.PI))), `seed ${seed} v${wv.index} slot ${d.slot}: the undock ends facing out`).toBeLessThan(1e-9)
          for (const leg of un.legs) expect(pathClear(sw.hash, seed, leg.pose, leg.length), `undock clear seed ${seed} v${wv.index} slot ${d.slot}`).toBe(true)
          if (un.blocked) blockedUndock++
        }
      }
    }
    expect(plans).toBeGreaterThan(tier(100, 1000))
    expect(ms, 'slowest plan (ms)').toBeLessThan(250)
    expect(fails.filter((f) => f.includes('only')), fails.slice(0, 20).join('\n')).toEqual([])
    expect(blockedUndock).toBe(0)
  }, 240000)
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
  it('docking is offered and plans (seeds 1-12; SOAK; else 1-4) at distance 0 and just off the moor, facing out or in (the new game starts at the moor facing out; a reload while docked restores it facing in)', () => {
    for (let seed = 1; seed <= tier(4, 12); seed++) {
      const sw = staticWorld(seed), v = sw.villages[0]!.village, f = dockFrame(v, 0, 0)!
      for (const d of [0, 1, 3, 10, 20]) for (const hd of [f.moor.heading, f.moor.heading + Math.PI]) {
        const plan = planDocking({ x: f.moor.x + f.out[0] * d, z: f.moor.z + f.out[1] * d, heading: hd, speed: 0 }, f, sw.hash, seed)
        expect(typeof plan, `seed ${seed} ${d} m out, heading ${hd === f.moor.heading ? 'in' : 'out'}`).not.toBe('string')
        const p = plan as DockPlan
        expect(planEnd(p).x).toBeCloseTo(f.moor.x, 6); expect(planEnd(p).z).toBeCloseTo(f.moor.z, 6)
      }
    }
  })
  it('undocking with a trader berthed in every other berth (seeds 1-20; SOAK; else 1-4): the plan never sweeps or ends in a ship (blocking berths excepted: those are never held while the player is docked)', () => {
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
    expect(blocked, 'plain back-outs').toBeLessThan(plans)
  }, 120000)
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
  it('a docking run: smooth speed (no jump above the accel limit), never above the leg speed, heading rate within the radius, finishes exactly on the moor', () => {
    const sw = sw1(), v = sw.villages[1]!.village, f = dockFrame(v, 1, 0)!
    const heading = Math.atan2(-(f.moor.x - (f.moor.x + 45 * f.out[0])), -(f.moor.z - (f.moor.z + 45 * f.out[1])))
    const plan = planDocking({ x: f.moor.x + 45 * f.out[0], z: f.moor.z + 45 * f.out[1], heading, speed: 3 }, f, sw.hash, 1)
    if (typeof plan === 'string') throw new Error(plan)
    const r = runPlan(plan, 3)
    expect(r.ticks).toBeLessThan(2 * plan.length / 0.1 * 60)
    const end = r.poses[r.poses.length - 1]!
    expect(Math.hypot(end.x - f.moor.x, end.z - f.moor.z)).toBeLessThan(1e-6)
    expect(Math.abs(wrap(end.heading - f.moor.heading))).toBeLessThan(1e-9)
    const lim = Math.max(D.accel, 2 * D.decel, D.inAccel * 2) / 60 + 1e-9
    for (let i = 1; i < r.vs.length - 1; i++) {
      if (Math.abs(r.vs[i]! - r.vs[i - 1]!) > lim && r.vs[i - 1]! > 0) { /* a leg change resets to 0: checked below */ if (r.vs[i]! !== 0) throw new Error(`speed jump at tick ${i}: ${r.vs[i - 1]} -> ${r.vs[i]}`) }
      expect(r.vs[i]!).toBeLessThanOrEqual(Math.max(D.cruise, D.inSpeed, 3) + 1e-9)
      const a = r.poses[i - 1]!, b = r.poses[i]!, ds = Math.hypot(b.x - a.x, b.z - a.z)
      expect(Math.abs(wrap(b.heading - a.heading))).toBeLessThanOrEqual(ds / Math.min(...D.turnRadii) * (1 + 1e-3) + 1e-9)
    }
  })
  it('bow first (Q302, Pavel 2026-11-15): the moor faces IN, the last leg drives in forward (the velocity points toward the village), no stop between the curve and the run, the ship ends still', () => {
    const sw = sw1(), v = sw.villages[1]!.village, f = dockFrame(v, 1, 0)!
    expect(Math.abs(wrap(f.moor.heading - (v.docks[0]!.heading + Math.PI)))).toBeLessThan(1e-9)
    const [fx, fz] = [-Math.sin(f.moor.heading), -Math.cos(f.moor.heading)] // the bow's direction
    expect(fx * f.out[0] + fz * f.out[1]).toBeLessThan(-0.99) // it faces against the lane's outward direction: into the village
    const heading = Math.atan2(-(f.moor.x + 45 * f.out[0] - f.moor.x), -(f.moor.z + 45 * f.out[1] - f.moor.z))
    const plan = planDocking({ x: f.moor.x + 45 * f.out[0], z: f.moor.z + 45 * f.out[1], heading, speed: 3 }, f, sw.hash, 1)
    if (typeof plan === 'string') throw new Error(plan)
    expect(plan.legs.map((l) => l.kind)).toEqual(['curve', 'in'])
    expect(plan.pauseAfter).toEqual([0, 0])
    const r = runPlan(plan, 3)
    for (let i = r.poses.length - 400; i < r.poses.length - 1; i++) { // the last metres: moving along the heading, never backwards
      const a = r.poses[i - 1]!, b = r.poses[i]!, dx = b.x - a.x, dz = b.z - a.z
      expect(dx * -Math.sin(b.heading) + dz * -Math.cos(b.heading)).toBeGreaterThanOrEqual(-1e-9)
    }
    expect(r.vs[r.vs.length - 1]).toBe(0)
    expect(Math.min(...r.vs.slice(1, -30))).toBeGreaterThan(0) // never stopped on the way (the creep floor)
  })
  it('undocking backs straight out along the lane (stern first), pauses, then U-turns beside the lane and ends facing out at outSpeed', () => {
    const sw = sw1(), v = sw.villages[1]!.village, f = dockFrame(v, 1, 0)!, plan = planUndocking(f, sw.hash, 1)
    expect(plan.blocked).toBeUndefined()
    expect(plan.legs.map((l) => l.kind)).toEqual(['reverse', 'curve'])
    expect(plan.pauseAfter).toEqual([D.turnPause, 0])
    const r = runPlan(plan, 0)
    const first = r.poses[Math.floor(r.poses.length * 0.05)]!
    expect((first.x - f.moor.x) * f.out[0] + (first.z - f.moor.z) * f.out[1]).toBeGreaterThan(0) // moving out while still facing in
    expect(Math.abs(wrap(first.heading - f.moor.heading))).toBeLessThan(1e-9)
    const end = r.poses[r.poses.length - 1]!
    expect(Math.abs(wrap(end.heading - (f.moor.heading + Math.PI)))).toBeLessThan(1e-9)
    expect(r.run.v).toBe(D.outSpeed)
    expect(Math.hypot(end.x - f.moor.x, end.z - f.moor.z)).toBeGreaterThan(D.backOut[0]!)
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
  const v = () => getWorld(1).villages[0]!.village
  const ship = (dx: number, dz: number, sp = 0) => ({ x: v().docks[0]!.x + dx, z: v().docks[0]!.z + dz, vx: sp, vz: 0 })
  const none = (): ReadonlySet<number> => new Set()
  it('nothing for a village not found yet; the nearest built dock otherwise; nothing beyond the range', () => {
    expect(offerDock([{ vi: 0, found: false, village: v() }], ship(0, 0), none)).toBeUndefined()
    const o = offerDock([{ vi: 0, found: true, village: v() }], ship(0, 0), none)!
    expect(o).toMatchObject({ vi: 0, slot: 0, state: 'ok' })
    const far = offerDock([{ vi: 0, found: true, village: v() }], ship(D.offerRange + 30, 0), none)
    expect(far === undefined || far.dist <= D.offerRange).toBe(true)
    expect(offerDock([{ vi: 0, found: true, village: v() }], ship(500, 500), none)).toBeUndefined()
    const d2 = v().docks[2]!, near2 = offerDock([{ vi: 0, found: true, village: v() }], { x: d2.x + 2, z: d2.z, vx: 0, vz: 0 }, none)!
    expect(near2.slot).toBe(2)
  })
  it('too fast above offerSpeed; a claimed blocking berth moves the offer to the next dock (or taken when all are claimed)', () => {
    expect(offerDock([{ vi: 0, found: true, village: v() }], ship(0, 0, D.offerSpeed + 1), none)!.state).toBe('tooFast')
    const claimed = (): ReadonlySet<number> => new Set([0])
    const o = offerDock([{ vi: 0, found: true, village: v() }], ship(0, 0), claimed)!
    expect(o.slot).not.toBe(0)
    const all = (): ReadonlySet<number> => new Set([0, 1, 2])
    expect(offerDock([{ vi: 0, found: true, village: v() }], ship(0, 0), all)).toMatchObject({ slot: 0, state: 'taken' }) // (Q302 2026-11-15: the HUD says the dock is in use, not silence)
  })
})

describe('the dock scenes (Q302)', () => {
  const docks = SCENES.filter((s) => s.dock)
  it('there are four: approach, approach-busy, menu, home', () => {
    expect(docks.map((s) => s.name)).toEqual(['dock-approach', 'dock-approach-busy', 'dock-menu', 'dock-home'])
  })
  it('every dock scene starts clear of the static world, still, at the dock\'s moor (docked) or inside the offer range on its lane (approach); an approach plans', () => {
    for (const sc of docks) {
      const sw = staticWorld(sc.seed), s = sceneStart(sc), v = sw.villages[sc.dock!.village]!.village, f = dockFrame(v, sc.dock!.village, sc.dock!.slot)!
      expect(speedOf(s), sc.name).toBe(0)
      expect(pathClear(sw.hash, sc.seed, () => ({ x: s.x, z: s.z, heading: s.heading }), 0), sc.name).toBe(true)
      const dist = Math.hypot(s.x - f.moor.x, s.z - f.moor.z)
      if (sc.dock!.at === 'docked') expect(dist, sc.name).toBeLessThan(1e-9)
      else {
        expect(dist, sc.name).toBeLessThan(D.offerRange); expect(dist, sc.name).toBeGreaterThan(D.instantDist)
        const plan = planDocking({ x: s.x, z: s.z, heading: s.heading, speed: 0 }, f, sw.hash, sc.seed)
        expect(typeof plan, sc.name).not.toBe('string')
      }
    }
  })
  it('dock-approach-busy: the trader in the berth that crosses dock 1\'s lane claims it, so dock 2 is offered; without the trader dock 1 is', () => {
    const sc = sceneByName('dock-approach-busy')!, w = getWorld(sc.seed), s = sceneStart(sc), tr = sceneTraffic(w.routes, sc)
    const vil = w.villages.map((e) => ({ vi: e.index, found: true, village: e.village }))
    const ship = { x: s.x, z: s.z, vx: 0, vz: 0 }
    expect(offerDock(vil, ship, (vi) => berthClaims(tr, w.routes, vi))).toMatchObject({ vi: 1, slot: 1 })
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
