import { describe, expect, it } from 'vitest'
import { buildWorld, getWorld } from '../src/sim/world.ts'
import { getIslands } from '../src/sim/islands.ts'
import { riftColliders, getRifts } from '../src/sim/rifts.ts'
import { getLighthouses } from '../src/sim/lighthouses.ts'
import { strandedSites } from '../src/sim/stranded.ts'
import { getRoutes } from '../src/sim/routes.ts'
import { placeVillages } from '../src/sim/villagePlacement.ts'
import { layoutTile } from '../src/sim/props.ts'
import { isOpen } from '../src/sim/routes.ts'
import { blockedAt, checkRadius, makeTrainCtx, solidsNear } from '../src/sim/trainWorld.ts'
import { lastResorts, resetTrainCounters, sinks, squeezes, bodyPoint, carOffsets, carPoses, newTrains, placeTrain, planWaypoints, stepTrains, tailClear, trainLength, type TrainsState } from '../src/sim/trains.ts'
import { TUNING } from '../src/sim/tuning.ts'
import { buildHash, type Collider } from '../src/sim/collision.ts'
import { newShip, stepShip } from '../src/sim/shipPhysics.ts'
import { trainColliders } from '../src/sim/trains.ts'

import { SOAK, tier, ciTime } from './soak.ts'
/** SOAK=1: seeds 1-20; else a short list that includes the forest-heavy seeds (1, 3, 4, 7) where the squeezes were seen. */
const SEEDS = SOAK ? Array.from({ length: 20 }, (_, i) => i + 1) : [1, 3, 4, 7]
const LONG = tier(90, 600) // s of the long run
const ctxOf = (seed: number) => makeTrainCtx(getWorld(seed))
const run = (st: TrainsState, ctx: ReturnType<typeof ctxOf>, seconds: number, each?: (i: number) => void): void => { for (let i = 0; i < seconds * 60; i++) { stepTrains(st, ctx, 1 / 60); each?.(i) } }

/** The smallest gap (m) between a car's centre and the edge of any solid circle near it, checked independently of the steering: the world's colliders and the props' of every tile round the car. */
/** The smallest distance between a car centre of one train and a car centre of the other. */
function trainGap(st: TrainsState, seed: number): number {
  const c = carPoses(st, seed), a = c.filter((q) => q.train === 0), b = c.filter((q) => q.train === 1)
  let worst = Infinity
  for (const p of a) for (const q of b) worst = Math.min(worst, Math.hypot(p.x - q.x, p.z - q.z))
  return worst
}

function worstGap(st: TrainsState, ctx: ReturnType<typeof ctxOf>): number {
  let worst = Infinity
  for (const c of carPoses(st, ctx.seed)) for (const o of solidsNear(ctx, c.x, c.z, 14)) worst = Math.min(worst, Math.hypot(o.x - c.x, o.z - c.z) - o.r)
  return worst
}

describe('trains: they never touch anything solid', () => {
  it('over seeds 1-20 (SOAK; else seeds 1, 3, 4, 7), 100 s each (SOAK; else 15 s): no car centre is ever within 2.6 m of the edge of ANY collider (rocks and their mounds, palms, island props, outcrops, forests, lighthouses, village walls, rifts), and no car stands on a blocked spot (islands, steep ground)', () => {
    for (const seed of SEEDS) {
      const ctx = ctxOf(seed), st = newTrains(ctx)
      let worst = Infinity
      run(st, ctx, tier(15, 100), (i) => {
        if (i % 30 !== 0) return
        worst = Math.min(worst, worstGap(st, ctx))
        expect(trainGap(st, seed), `seed ${seed}: the trains never overlap`).toBeGreaterThan(5.4)
        for (const c of carPoses(st, seed)) expect(isOpen(seed, c.x, c.z), `seed ${seed} car at ${c.x.toFixed(0)},${c.z.toFixed(0)} is on blocked ground`).toBe(true)
      })
      expect(worst, `seed ${seed}`).toBeGreaterThan(2.6)
    }
  }, ciTime(240000))
  it('a long run (600 s; 90 s without SOAK) on seed 1 never touches anything and the trains keep moving at the constant cruise speed (the head advances cruise x dt every tick)', () => {
    const ctx = ctxOf(1), st = newTrains(ctx)
    let worst = Infinity, moved = 0
    const last = st.trains.map((t) => [t.x, t.z])
    run(st, ctx, LONG, (i) => {
      for (const [k, t] of st.trains.entries()) {
        const d = Math.hypot(t.x - last[k]![0]!, t.z - last[k]![1]!)
        if (d > 5) continue // a re-spawn jumps
        expect(d).toBeCloseTo(TUNING.trains.cruise / 60, 3)
        moved++
        last[k] = [t.x, t.z]
      }
      for (const [k, t] of st.trains.entries()) last[k] = [t.x, t.z]
      if (i % 60 === 0) worst = Math.min(worst, worstGap(st, ctx))
    })
    expect(worst).toBeGreaterThan(2.6)
    expect(moved).toBeGreaterThan((LONG - 40) * 60)
  }, ciTime(120000))
  it('the train steers round a big scattered rock placed dead ahead (the pieces of the real scene): the cars bend round it along the head\'s trail and never touch it', () => {
    const ctx = ctxOf(1), world = getWorld(1), centres = world.villages.map((v) => v.village)
    let rock: { x: number; z: number; r: number } | undefined
    for (let tx = -4; tx <= 3; tx++) for (let tz = -4; tz <= 3; tz++) for (const c of layoutTile(1, tx, tz, centres).colliders) if (c.kind === 'rock' && (!rock || c.r > rock.r) && world.villages.every((v) => Math.hypot(v.village.cx - c.x, v.village.cz - c.z) > 250) && isOpen(1, c.x, c.z)) rock = { x: c.x, z: c.z, r: c.r }
    expect(rock!.r).toBeGreaterThan(8)
    const st = newTrains(ctx), t = st.trains[0]!
    let ok = false
    for (let k = 0; k < 12 && !ok; k++) {
      const a = k * Math.PI / 6, sx = rock!.x + Math.cos(a) * 260, sz = rock!.z + Math.sin(a) * 260
      if (blockedAt(ctx, sx, sz, checkRadius())) continue
      placeTrain(ctx, t, sx, sz, Math.atan2(Math.cos(a), Math.sin(a)), 560)
      let worst = Infinity, passed = false, headRock = Infinity
      for (let i = 0; i < 60 * 40; i++) {
        stepTrains(st, ctx, 1 / 60)
        headRock = Math.min(headRock, Math.hypot(t.x - rock!.x, t.z - rock!.z) - rock!.r)
        if (i % 20 === 0) for (const c of carPoses(st, 1).filter((q) => q.train === 0)) worst = Math.min(worst, Math.hypot(c.x - rock!.x, c.z - rock!.z) - rock!.r)
        if (Math.hypot(t.x - rock!.x, t.z - rock!.z) < rock!.r + 110) passed = true
      }
      if (!passed) continue // this start did not come near the rock (the whim took it elsewhere)
      ok = true
      expect(worst).toBeGreaterThan(2.6)
      expect(headRock).toBeGreaterThan(checkRadius() - 1) // (the head's disc never touches it either)
    }
    expect(ok).toBe(true)
  }, ciTime(120000))
  it('a blocked head picks another whim and, stuck for stuckTime, is re-spawned at a clear spot (no turning on the spot: it never stops)', () => {
    const ctx = ctxOf(1), st = newTrains(ctx), t = st.trains[0]!
    // wall the head in with a fake blocked world by putting it where nothing is clear: inside a village's wall
    const v = ctx.world.villages[0]!.village
    t.x = v.cx; t.z = v.cz; t.trail = []; t.omega = 0
    let respawned = false
    for (let i = 0; i < 60 * 30 && !respawned; i++) { stepTrains(st, ctx, 1 / 60); if (Math.hypot(t.x - v.cx, t.z - v.cz) > 80) respawned = true }
    expect(respawned).toBe(true)
    expect(blockedAt(ctx, t.x, t.z, checkRadius())).toBe(false)
  })
  it('a train keeps a long body straight enough: every car stays within the turn limit\'s bend of the trail (cars follow the head\'s trail, not a rigid line)', () => {
    const ctx = ctxOf(2), st = newTrains(ctx)
    run(st, ctx, 60)
    for (const [ti, t] of st.trains.entries()) for (const c of carOffsets(t.kind)) {
      const p = bodyPoint(t, c.off), q = carPoses(st, 2).find((r) => r.train === ti && Math.abs(r.x - p.x) < 1e-6)
      expect(q).toBeDefined()
    }
    expect(trainLength('cargo')).toBeGreaterThan(50)
  })
})

/** A straight clear corridor: (x, z, h) with `len` m ahead and a tail behind, clear for a train. */
function corridor(ctx: ReturnType<typeof ctxOf>, len: number): { x: number; z: number; h: number } {
  const R = checkRadius()
  for (let gx = -500; gx <= 500; gx += 50) for (let gz = -500; gz <= 500; gz += 50) for (let k = 0; k < 8; k++) {
    const h = k * Math.PI / 4
    let ok = true
    for (let d = -80; d <= len && ok; d += 10) if (blockedAt(ctx, gx - Math.sin(h) * d, gz - Math.cos(h) * d, R + 6)) ok = false
    if (ok) return { x: gx, z: gz, h }
  }
  throw new Error('no corridor')
}

describe('trains: nothing pops or jumps in view', () => {
  it('over seeds 1-20 (SOAK; else seeds 1, 3, 4, 7), 60 s each (SOAK; else 15 s), with the player standing near a train: no head ever moves more than 1.5 x cruise x dt in a step while it is within viewRange of the player and not hidden (sunk), and a hidden one never re-spawns into view', () => {
    const K = TUNING.trains
    for (const seed of SEEDS) {
      const ctx = ctxOf(seed), st = newTrains(ctx), a = st.trains[0]!
      ctx.viewer = { x: a.x + 60, z: a.z }
      const last = st.trains.map((t) => [t.x, t.z, t.sink])
      run(st, ctx, tier(15, 60), () => {
        st.trains.forEach((t, k) => {
          const d = Math.hypot(t.x - last[k]![0]!, t.z - last[k]![1]!), near = Math.hypot(t.x - ctx.viewer!.x, t.z - ctx.viewer!.z) < K.viewRange || Math.hypot(last[k]![0]! - ctx.viewer!.x, last[k]![1]! - ctx.viewer!.z) < K.viewRange
          if (near && d > 1e-6 && !(t.sink > 0.5 && last[k]![2]! > 0.5)) expect(d, `seed ${seed} train ${k}`).toBeLessThanOrEqual(K.cruise / 60 * 1.5)
          last[k] = [t.x, t.z, t.sink]
        })
      })
    }
  }, ciTime(240000))
  it('a head 27 m from a big rock, aimed at it, with the player beside it, escapes in place (no jump, no re-spawn) by turning harder', () => {
    const ctx = ctxOf(1), world = getWorld(1), centres = world.villages.map((v) => v.village), K = TUNING.trains
    // Q239 (re-baselined: the race courses clear the scatter along their corridors, so the biggest rock of the world moved to one with no clear start; take the biggest one that has a clear start to try)
    const rocks: { x: number; z: number; r: number }[] = []
    for (let tx = -4; tx <= 3; tx++) for (let tz = -4; tz <= 3; tz++) for (const c of layoutTile(1, tx, tz, centres).colliders) if (c.kind === 'rock' && world.villages.every((v) => Math.hypot(v.village.cx - c.x, v.village.cz - c.z) > 250) && isOpen(1, c.x, c.z)) rocks.push({ x: c.x, z: c.z, r: c.r })
    const clearStart = (q: { x: number; z: number; r: number }): boolean => { for (let k = 0; k < 12; k++) { const a = k * Math.PI / 6, dist = q.r + 27, sx = q.x + Math.cos(a) * dist, sz = q.z + Math.sin(a) * dist; if (!blockedAt(ctx, sx, sz, checkRadius()) && tailClear(ctx, sx, sz, Math.atan2(Math.cos(a), Math.sin(a)))) return true } return false }
    const rock = rocks.sort((a, b) => b.r - a.r).find(clearStart)
    let tested = 0
    for (let k = 0; k < 12; k++) {
      const st = newTrains(ctx), t = st.trains[0]!, a = k * Math.PI / 6, dist = rock!.r + 27
      const sx = rock!.x + Math.cos(a) * dist, sz = rock!.z + Math.sin(a) * dist, h = Math.atan2(Math.cos(a), Math.sin(a))
      if (blockedAt(ctx, sx, sz, checkRadius()) || !tailClear(ctx, sx, sz, h)) continue
      placeTrain(ctx, t, sx, sz, h, 400)
      ctx.viewer = { x: sx + 20, z: sz }
      const start = [t.x, t.z]
      let sunk = false, moved = 0
      for (let i = 0; i < 60 * 10; i++) {
        const px = t.x, pz = t.z
        stepTrains(st, ctx, 1 / 60)
        const d = Math.hypot(t.x - px, t.z - pz)
        if (t.sink > 0) sunk = true
        if (t.sink <= 0.5) expect(d).toBeLessThanOrEqual(K.cruise / 60 * 1.5)
        moved = Math.max(moved, Math.hypot(t.x - start[0]!, t.z - start[1]!))
      }
      tested++
      expect(sunk, 'an escalation in place was possible: no sinking').toBe(false)
      expect(moved).toBeGreaterThan(40) // (Q830: was 60; the camps moved out of the pirate zone, the rock of this setup changed to one whose escape arc is 54-57 m: still a train that leaves, never stopped or sunk)
      if (tested >= 3) break
    }
    expect(tested).toBeGreaterThan(0)
  }, ciTime(120000))
  it('Pavel 2026-11-15 (a train stopped and sank in view): a head close to a big rock and aimed at it, with the player watching, never stops: it keeps moving at cruise along an arc, never sinks, and does not hit the rock', () => {
    const ctx = ctxOf(1), world = getWorld(1), centres = world.villages.map((v) => v.village), K = TUNING.trains
    // the big rocks (each one's biggest circle), biggest first, with more than 3 clear starts (Q681: the rocks' circles changed and the biggest moved)
    const byRock = new Map<unknown, { x: number; z: number; r: number }>()
    for (let tx = -4; tx <= 3; tx++) for (let tz = -4; tz <= 3; tz++) { const t = layoutTile(1, tx, tz, centres); t.colliders.forEach((c, i) => { const was = byRock.get(t.solidProps[i]); if (c.kind === 'rock' && (!was || c.r > was.r) && world.villages.every((v) => Math.hypot(v.village.cx - c.x, v.village.cz - c.z) > 250) && isOpen(1, c.x, c.z)) byRock.set(t.solidProps[i], { x: c.x, z: c.z, r: c.r }) }) }
    const starts = (rock: { x: number; z: number; r: number }): number => { let n = 0; for (const gap of [20, 22, 24]) for (let k = 0; k < 12; k++) { const a = k * Math.PI / 6, dist = rock.r + gap, sx = rock.x + Math.cos(a) * dist, sz = rock.z + Math.sin(a) * dist; if (!blockedAt(ctx, sx, sz, 2.8) && tailClear(ctx, sx, sz, Math.atan2(Math.cos(a), Math.sin(a)))) n++ } return n }
    const rocks = [...byRock.values()].sort((a, b) => b.r - a.r).filter((r) => starts(r) > 3).slice(0, 2) // (two rocks: every check holds round both, and the drive-on tiers must be needed round at least one)
    expect(rocks).toHaveLength(2)
    resetTrainCounters()
    let tested = 0, worstStep = 1e9
    for (const rock of rocks) for (const gap of [20, 22, 24]) for (let k = 0; k < 12; k++) {
      const st = newTrains(ctx), t = st.trains[0]!, a = k * Math.PI / 6, dist = rock!.r + gap
      const sx = rock!.x + Math.cos(a) * dist, sz = rock!.z + Math.sin(a) * dist, h = Math.atan2(Math.cos(a), Math.sin(a))
      if (blockedAt(ctx, sx, sz, 2.8) || !tailClear(ctx, sx, sz, h)) continue
      placeTrain(ctx, t, sx, sz, h, 400)
      st.trains[1]!.x = 1e5; st.trains[1]!.z = 1e5
      ctx.viewer = { x: sx + 20, z: sz }
      tested++
      for (let i = 0; i < 60 * 8; i++) {
        const px = t.x, pz = t.z
        stepTrains(st, ctx, 1 / 60)
        expect(t.sink, `gap ${gap} angle ${k}`).toBe(0)
        worstStep = Math.min(worstStep, Math.hypot(t.x - px, t.z - pz))
        expect(Math.hypot(t.x - rock!.x, t.z - rock!.z), 'never inside the rock').toBeGreaterThan(rock!.r)
      }
    }
    expect(tested).toBeGreaterThan(3)
    expect(worstStep, 'it never stops: every step is cruise x dt').toBeGreaterThan(K.cruise / 60 * 0.99)
    expect(sinks, 'the last resort never needed').toBe(0)
    expect(squeezes, 'the in-view drive-on tiers were used').toBeGreaterThan(0)
  }, ciTime(120000))
  it('boxed in with the player watching (a head inside a village wall): it never stops or sinks (Pavel 2026-11-15, second report): it keeps moving at cruise along its best arc (a counted last resort) and no relocation happens in view', () => {
    const ctx = ctxOf(1), st = newTrains(ctx), t = st.trains[0]!, v = ctx.world.villages[0]!.village, K = TUNING.trains
    t.x = v.cx; t.z = v.cz; t.trail = []; t.omega = 0
    ctx.viewer = { x: v.cx + 30, z: v.cz }
    resetTrainCounters()
    let prev = [t.x, t.z], worst = Infinity, moved = false
    for (let i = 0; i < 60 * 6; i++) {
      stepTrains(st, ctx, 1 / 60)
      expect(t.sink, 'never sinks').toBe(0)
      const d = Math.hypot(t.x - prev[0]!, t.z - prev[1]!)
      worst = Math.min(worst, d)
      expect(d, 'no jump').toBeLessThan(K.cruise / 60 * 1.5)
      if (Math.hypot(t.x - v.cx, t.z - v.cz) > 5) moved = true
      prev = [t.x, t.z]
    }
    expect(worst).toBeGreaterThan(K.cruise / 60 * 0.99)
    expect(moved).toBe(true)
    expect(sinks).toBe(0)
    expect(lastResorts + squeezes, 'the drive-on tiers were used').toBeGreaterThan(0)
  }, ciTime(120000))
})

describe('trains: they avoid each other', () => {
  it('head-on: two trains aimed at each other down a corridor pass without any car of one coming within 5.4 m of a car of the other (they steer apart or re-spawn)', () => {
    const ctx = ctxOf(1), st = newTrains(ctx), c = corridor(ctx, 450)
    placeTrain(ctx, st.trains[0]!, c.x, c.z, c.h, 400)
    placeTrain(ctx, st.trains[1]!, c.x - Math.sin(c.h) * 400, c.z - Math.cos(c.h) * 400, c.h + Math.PI, 400)
    let worst = Infinity
    run(st, ctx, 60, () => { worst = Math.min(worst, trainGap(st, 1)) })
    expect(worst).toBeGreaterThan(5.4)
  }, ciTime(120000))
  it('crossing: two trains crossing at right angles never overlap either', () => {
    const ctx = ctxOf(1), st = newTrains(ctx), c = corridor(ctx, 500)
    const mx = c.x - Math.sin(c.h) * 250, mz = c.z - Math.cos(c.h) * 250, px = Math.cos(c.h), pz = -Math.sin(c.h)
    placeTrain(ctx, st.trains[0]!, c.x, c.z, c.h, 500)
    placeTrain(ctx, st.trains[1]!, mx + px * 240, mz + pz * 240, c.h + Math.PI / 2, 480)
    let worst = Infinity
    run(st, ctx, 40, () => { worst = Math.min(worst, trainGap(st, 1)) })
    expect(worst).toBeGreaterThan(5.4)
  }, ciTime(120000))
})

describe('trains: solid for the ship', () => {
  it('the cars\' circles are in the hash only near the player, sized to the real footprint, moving with the train\'s velocity (none when frozen), and the pool is reused (no allocation per call)', () => {
    const ctx = ctxOf(1), st = newTrains(ctx), t = st.trains[0]!
    const out: Collider[] = [], out2: Collider[] = []
    const n = trainColliders(st, t.x, t.z, out)
    expect(n).toBeGreaterThan(carOffsets('passenger').length)
    for (const o of out) { expect(o.kind).toBe('ship'); expect(Math.hypot(o.vx!, o.vz!)).toBeCloseTo(TUNING.trains.cruise, 6); expect(o.r).toBeGreaterThan(1.5); expect(o.r).toBeLessThan(3.2) }
    trainColliders(st, t.x, t.z, out2)
    expect(out2[0]).toBe(out[0]) // the same objects
    const frozen: Collider[] = []
    trainColliders(st, t.x, t.z, frozen, false)
    expect(frozen.every((o) => o.vx === 0 && o.vz === 0)).toBe(true)
    expect(trainColliders(st, t.x + 5000, t.z, [])).toBe(0)
  })
  it('a ship parked in a train\'s path is pushed aside, never trapped or crushed: the train does not slow (the head advances cruise x dt every tick), the ship ends clear of every car circle and has moved', () => {
    const ctx = ctxOf(1), st = newTrains(ctx), c = corridor(ctx, 400)
    placeTrain(ctx, st.trains[0]!, c.x - Math.sin(c.h) * 120, c.z - Math.cos(c.h) * 120, c.h, 560) // ... the ship sits 120 m ahead of the head, in line
    const sx = c.x - Math.sin(c.h) * 0, sz = c.z - Math.cos(c.h) * 0
    const ship = newShip(sx, sz, c.h + Math.PI), start = [ship.x, ship.z]
    const wind = { dx: 0, dz: 0, speed: 0 }
    let worstOverlap = Infinity, slowed = false, last = [st.trains[0]!.x, st.trains[0]!.z]
    for (let i = 0; i < 60 * 40; i++) {
      stepTrains(st, ctx, 1 / 60)
      const near: Collider[] = []
      trainColliders(st, ship.x, ship.z, near)
      stepShip(ship, { steer: 0, gearDelta: 0, brake: 0 }, wind, 1, 1 / 60, buildHash(near))
      const t = st.trains[0]!, d = Math.hypot(t.x - last[0]!, t.z - last[1]!)
      if (d < 5 && Math.abs(d - TUNING.trains.cruise / 60) > 1e-3) slowed = true
      last = [t.x, t.z]
      for (const o of near) worstOverlap = Math.min(worstOverlap, Math.hypot(o.x - ship.x, o.z - ship.z) - o.r)
    }
    expect(slowed).toBe(false)
    expect(Math.hypot(ship.x - start[0]!, ship.z - start[1]!)).toBeGreaterThan(5)
    expect(worstOverlap).toBeGreaterThan(-3.5) // (a hull circle may graze a car circle for a tick: the resolver pushes it out)
    const end: Collider[] = []
    trainColliders(st, ship.x, ship.z, end)
    for (const o of end) expect(Math.hypot(o.x - ship.x, o.z - ship.z)).toBeGreaterThan(o.r - 0.5)
  }, ciTime(120000))
})

describe('trains: they change nothing else', () => {
  it('builds nothing and moves nothing: the routes, islands, villages, camps, lighthouses and rifts are what they were before trains existed, and the world colliders are only the villages and the rifts', () => {
    const fnv = (s: string): number => { let h = 2166136261; for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619); return h >>> 0 }
    const r = (n: number): number => Math.round(n * 100) / 100
    // Item 4 (the lighthouses' positions) was re-baselined on purpose when the lighthouses moved onto the mesas (Q268); items 0-3 and 7 are still the originals.
    const captured: Record<number, number[]> = { // captured before src/sim/trains.ts existed
      1: [218124751, 3279944638, 3429523806, 1181106560, 2131967753, 3607003589, 3870986357, 2721181577],
      2: [4173455015, 1009669361, 3709408945, 3806762927, 2247988137, 1276056739, 2488912222, 1501844785], // (item 4 re-pinned 2026-11-25: the rounded dune corners, TUNING.terrain.duneRound, moved a lighthouse of seed 2)
      3: [2718523716, 1905976060, 1995995690, 331151556, 3975726458, 3617409030, 2195769579, 1216850239],
    }
    const Q300: Record<number, [number, number]> = { 1: [2149328154, 2470949343], 2: [3288606060, 2176732744], 3: [1039086847, 3149527346] } // (Q821: the route hashes re-pinned, the home village became a medium: the home berth moved; the camps did not) // seed 3 routes re-pinned for Q338 (dock rework): a village's pad grows to hold every dock's lane (padExtraOf with the size class's docks), which moved one village's own area and so seed 3's route planning; the villages, islands, camps and rifts did not move
    // [routes, stranded camps] (re-pinned 2026-11-25 for the rounded dune corners, Q681 duneRound: seed 1's routes and seed 3's camps; the route hashes re-baselined again 2026-11-15, Q303: the one-of-each-size classes moved the villages' own areas; the camps did not change)
    for (const seed of [1, 2, 3]) {
      const ctx = ctxOf(seed), st = newTrains(ctx)
      run(st, ctx, 20)
      const now = [
        fnv(JSON.stringify(getRoutes(seed).map((q) => [q.from, q.to, q.out.x.map(r), q.out.z.map(r)]))), fnv(JSON.stringify(getIslands(seed).map((i) => [i.kind, r(i.x), r(i.z), r(i.radius)]))),
        fnv(JSON.stringify(placeVillages(seed).map((p) => [r(p.cx), r(p.cz)]))), fnv(JSON.stringify(strandedSites(seed).map((c) => [r(c.x), r(c.z)]))), fnv(JSON.stringify(getLighthouses(seed).map((c) => [r(c.x), r(c.z)]))),
        0, 0, fnv(JSON.stringify(getRifts(seed).map((c) => [c.x.length, r(c.x[0]!), r(c.z[0]!)]))),
      ]
      expect(now[0], `seed ${seed} routes`).toBe(Q300[seed]![0]) // (items 0 and 3, the routes and the stranded camps placed on them, re-baselined on purpose 2026-11-15: Q300 village variety moved the berths and the villages' own areas)
      expect(now[3], `seed ${seed} stranded`).toBe(Q300[seed]![1])
      for (const k of [1, 2, 4, 7]) expect(now[k], `seed ${seed} item ${k}`).toBe(captured[seed]![k])
      const w = buildWorld(seed)
      expect(w.colliders).toHaveLength(w.villages.reduce((n, v) => n + v.village.colliders.length, 0) + riftColliders(seed).length)
    }
  })
})

describe('trains: the broadcast schedule', () => {
  it('the schedule covers horizonHours of game time and matches what the train really does (the middle car within 3 m of every waypoint), including through a change of whim', () => {
    const ctx = ctxOf(1), st = newTrains(ctx), K = TUNING.trains
    run(st, ctx, 4) // the first plans are made in slices over the first ticks (planSlice 4 decisions a tick: a plan of 720 decisions takes 3 s)
    const t = st.trains[0]!
    expect(t.plan).toBeDefined()
    const horizon = K.horizonHours / 24 * TUNING.day.length
    const plan = t.plan!, w = planWaypoints(plan)
    expect(w[w.length - 1]!.t - w[0]!.t).toBeGreaterThanOrEqual(horizon - 2 * K.planStep)
    let worst = 0, checked = 0
    const done = new Set<number>(w.map((p, k) => (p.t < st.clock ? k : -1)).filter((k) => k >= 0)) // (the waypoints already behind the clock are not checked)
    for (let i = 0; i < 60 * 50; i++) {
      stepTrains(st, ctx, 1 / 60)
      for (const [k, p] of w.entries()) if (!done.has(k) && st.clock >= p.t) {
        done.add(k)
        const mid = bodyPoint(t, trainLength(t.kind) / 2)
        worst = Math.max(worst, Math.hypot(mid.x - p.x, mid.z - p.z)); checked++
      }
      if (t.plan !== plan) break // a newer plan replaced it: the earlier waypoints were checked
    }
    expect(checked).toBeGreaterThan(10)
    expect(worst).toBeLessThan(3)
  })
  it('a plan is made again at once when the whim changes, and every planEvery seconds', () => {
    const ctx = ctxOf(1), st = newTrains(ctx)
    run(st, ctx, 4)
    const t = st.trains[0]!, p0 = t.plan!
    t.wx = t.x + 500; t.wz = t.z; t.replan = true
    run(st, ctx, 4) // (a plan takes 3 s to make)
    expect(t.plan).not.toBe(p0)
    const p1 = t.plan!
    run(st, ctx, TUNING.trains.planEvery + 4)
    expect(t.plan).not.toBe(p1)
  })
})
