// Q238 slice 4: village skiffs go on errands to the houseboat villages and lie at the end of the quay (src/sim/skiffs.ts `marinaTip`): where they lie, that it is clear of the quay, the houseboats and the player's
// mooring lane, that the way there is open water the flood reaches, that they get there, wait and sail home, that never more than one is at a village, and that the Almanac has the houseboat villages' entry.
import { describe, expect, it } from 'vitest'
import { ALMANAC_ORDER } from '../src/sim/almanac.ts'
import { ALMANAC_TEXT } from '../src/content/almanac.ts'
import { clearOfShips, dockFrame, flipFrame, lanePoint, planDocking, planUndocking, poseClear, poseClearOfShips, type DockPlan } from '../src/sim/autodock.ts'
import { buildHash, chained } from '../src/sim/collision.ts'
import { HULLS } from '../src/sim/hulls.ts'
import { getMarinas, marinaDockSource, marinaProps, marinaVi, toWorld, type Marina } from '../src/sim/marinas.ts'
import { berthStarts, FILL_CELL, floodGrid, isOpenBoat, reachedAt } from '../src/sim/routes.ts'
import { alongsidePoint, fillSkiffs, lineClearOfSolids, lineOpen, marinaTip, moorAtMarina, newSkiffs, stepSkiffs, type BigShip, type Skiff, type SkiffCtx, type Skiffs } from '../src/sim/skiffs.ts'
import { hullColliders, spawnTraffic } from '../src/sim/traffic.ts'
import { setPads } from '../src/sim/terrain.ts'
import { TUNING } from '../src/sim/tuning.ts'
import { getWorld } from '../src/sim/world.ts'
import { SOAK, ciTime, tier } from './soak.ts'

const FRAME = 1 / 60
const R = HULLS.sail.circles[0]!.r // (every skiff but the canoe: the biggest circle)
const SEEDS = [1, 2, 3, 4, 5, 6, 7, 8, 14, 18]
const circlesOf = (m: Marina): { x: number; z: number; r: number }[] => marinaProps(m).flatMap((p) => p.circles ?? [])
const local = (m: Marina, x: number, z: number): [number, number] => { const c = Math.cos(m.yaw), s = Math.sin(m.yaw); return [(x - m.x) * c + (z - m.z) * s, -(x - m.x) * s + (z - m.z) * c] }
const flood = (seed: number): ReturnType<typeof floodGrid> => floodGrid((x, z) => isOpenBoat(seed, x, z, -1, -1, 0), Math.ceil(TUNING.world.size / FILL_CELL), FILL_CELL, berthStarts(seed))

describe('the quay-end berth', () => {
  it('lies past the quay\'s end, off the mooring lane, clear of every quay and houseboat circle by its hull (seeds 1-8, 14, 18, both marinas, both ends)', () => {
    for (const seed of SEEDS) for (const m of getMarinas(seed)) {
      const cs = circlesOf(m)
      for (const side of [1, -1] as const) {
        const t = marinaTip(m, side), [u, v] = local(m, t.x, t.z)
        expect(u, 'u').toBeCloseTo(TUNING.skiffs.marinaTipU, 6)
        expect(v, 'v').toBeCloseTo(side * TUNING.skiffs.marinaTipV, 6)
        for (const c of cs) expect(Math.hypot(c.x - t.x, c.z - t.z) - c.r - R, `seed ${seed}/${m.index} side ${side}`).toBeGreaterThan(0.5)
        // the mooring lane: the player's ship lies at u = -laneOff, the widest hull (a trader's, 2.8 m circles) spans 2.8 m each side: the skiff's hull stays clear of that whole band along the lane
        expect(u - R - (-TUNING.marinas.laneOff + 2.8), `seed ${seed}/${m.index} the lane band`).toBeGreaterThan(1)
        // and of the berthed trader's circles themselves
        for (const c of HULLS.cargoA.circles) { const [px, pz] = toWorld(m, -TUNING.marinas.laneOff, c.off); expect(Math.hypot(px - t.x, pz - t.z) - c.r - R).toBeGreaterThan(1) }
        // the nose points away from the quay's middle (it leaves straight ahead, away from the berth)
        const [fx, fz] = [-Math.sin(t.heading), -Math.cos(t.heading)], [qx, qz] = toWorld(m, 0, side * 6.25)
        expect((qx - t.x) * fx + (qz - t.z) * fz).toBeLessThan(0)
        // open water, reached by the flood
        expect(isOpenBoat(seed, t.x, t.z, -1, -1, -12), `seed ${seed}/${m.index} open water`).toBe(true)
      }
    }
  })
  it('the way in is water: open from the tip to the lane every metre, along the lane out to its entry / exit point every 10 m, and the flood reaches those points (the lane\'s reach is Q625\'s)', () => {
    for (const seed of SEEDS) {
      const grid = flood(seed)
      for (const m of getMarinas(seed)) {
        const h = marinaDockSource(m).docks[0]!.berth
        for (const side of [1, -1] as const) {
          const t = marinaTip(m, side), [lx, lz] = toWorld(m, -TUNING.marinas.laneOff, side * TUNING.skiffs.marinaTipV), end = side === 1 ? h.exit : h.entry
          for (let d = 0; d <= 1; d += 1 / 8) expect(isOpenBoat(seed, t.x + (lx - t.x) * d, t.z + (lz - t.z) * d, -1, -1, -8), `seed ${seed}/${m.index} tip to lane ${d}`).toBe(true)
          const len = Math.hypot(end.x - lx, end.z - lz)
          for (let d = 0; d <= len; d += 10) expect(isOpenBoat(seed, lx + (end.x - lx) * d / len, lz + (end.z - lz) * d / len, -1, -1, 0), `seed ${seed}/${m.index} lane ${d}`).toBe(true)
          expect(reachedAt(grid, end.x, end.z, 1.5 * FILL_CELL), `seed ${seed}/${m.index} side ${side}`).toBe(true)
        }
      }
    }
  })
})

/** The world's pieces plus the houseboat villages' props, the player parked at the marina's berth (docked there) or `where`. */
function ctxFor(seed: number, m: Marina, player: { x: number; z: number }): SkiffCtx & { hash: NonNullable<SkiffCtx['hash']> } {
  const w = getWorld(seed)
  const bigShips: BigShip[] = []
  return { seed, villages: w.villages.map((q) => q.village), islands: w.islands, bigShips, player: { ...player, vx: 0, vz: 0 }, hash: chained(w.hash, buildHash(circlesOf(m).map((c) => ({ ...c, kind: 'prop' as const }))))!, tick: 0 }
}
const target = (s: Skiff): string => s.target.kind

/** A sail skiff 90 m out on the lane side, at local (-60, side * 60), heading to the tip. */
function errand(seed: number, m: Marina, side: 1 | -1, hull: Skiff['hull'] = 'sail'): { st: Skiffs; ctx: ReturnType<typeof ctxFor>; skiff: Skiff; started: boolean } {
  const berth = marinaDockSource(m).docks[0]!.berth, ctx = ctxFor(seed, m, berth), st = newSkiffs()
  // a trader lying where the skiff can sail to from the quay's end (a ring round the village is searched for open water and a clear line that keeps off the berth): the place it sails home to when the errand is done
  const t0 = marinaTip(m, side)
  found: for (let r = 90; r <= 260; r += 40)
    for (let k = 0; k < 24; k++) {
      const a = (k / 24) * 2 * Math.PI, bx = m.cx + Math.cos(a) * r, bz = m.cz + Math.sin(a) * r, ship = { id: 7, hull: 'cargoA' as const, x: bx, z: bz, heading: a, vx: 0, vz: 0 }
      if (!isOpenBoat(seed, bx, bz, -1, -1, -20)) continue
      const [px, pz] = alongsidePoint(ship)
      let clear = lineOpen(seed, t0.x, t0.z, px, pz, -1, -1, m.index) && lineClearOfSolids(ctx, { x: t0.x, z: t0.z, hull: 'sail' }, px, pz)
      for (let q = 0; clear && q <= 100; q++) { const [u, v] = local(m, t0.x + (px - t0.x) * q / 100, t0.z + (pz - t0.z) * q / 100); if (u >= -13 && u <= -0.5 && Math.abs(v) <= 11.5) clear = false }
      if (clear) { ctx.bigShips = [ship]; break found }
    }
  // the start: a spot 60-120 m out on the skiff's side of the quay (the side of its end) with a clear straight line to the end that keeps off the berth
  const t = marinaTip(m, side)
  let x = NaN, z = NaN
  start: for (let r = 60; r <= 120; r += 20)
    for (let k = 0; k < 36; k++) {
      const a = (k / 36) * 2 * Math.PI, px = t.x + Math.cos(a) * r, pz = t.z + Math.sin(a) * r, [u, v] = local(m, px, pz)
      if (u > -20 || v * side < 15 || !isOpenBoat(seed, px, pz, -1, -1, -12) || !lineOpen(seed, px, pz, t.x, t.z, -1, -1, m.index) || !lineClearOfSolids(ctx, { x: px, z: pz, hull: 'sail' }, t.x, t.z)) continue
      x = px; z = pz; break start
    }
  const skiff: Skiff = { id: 900, hull, x, z, heading: Math.atan2(-(t.x - x), -(t.z - z)), vx: 0, vz: 0, behaviour: 'travelling', target: { kind: 'marina', marina: m.index, spot: side === 1 ? 1 : 0, ...t }, speed: 0, yawRate: 0, timer: 0, stuckT: 0, stuckD: Math.hypot(t.x - x, t.z - z), recoverTries: 0, va: -1, vb: -1, marina: m.index, trips: 1, turnK: 0, chosen: 0, hitT: Infinity, near: [] }
  st.skiffs.push(skiff); st.serial = 901
  return { st, ctx, skiff, started: !Number.isNaN(x) }
}

describe('an errand', () => {
  it('a skiff sent to either end of a quay arrives, never touches the quay, a houseboat or the docked player\'s ship, lies at the spot, waits and sails away (seeds 1, 2, 5, both marinas)', () => {
    let skipped = 0, done = 0
    for (const seed of [1, 2, 5]) {
      const w = getWorld(seed)
      setPads(w.pads)
      try {
        for (const m of getMarinas(seed)) for (const side of [1, -1] as const) {
          const { st, ctx, started } = errand(seed, m, side), cs = circlesOf(m)
          if (!ctx.bigShips.length || !started) { skipped++; continue } // (no open water with a clear line home on this side), berth = marinaDockSource(m).docks[0]!.berth
          const ship = HULLS.cargoA.circles.map((c) => { const [x, z] = toWorld(m, -TUNING.marinas.laneOff, c.off); return { x, z, r: c.r } }) // (a trader's hull at the player's mooring)
          let closest = Infinity, closestShip = Infinity, arrivedAt = -1, leftAt = -1
          for (let i = 0; i < 240 * 60; i++) {
            ctx.tick = i
            stepSkiffs(st, ctx, FRAME)
            const me = st.skiffs.find((q) => q.id === 900)
            if (!me) break
            for (const h of hullColliders(me, me.hull)) {
              for (const c of cs) closest = Math.min(closest, Math.hypot(h.x - c.x, h.z - c.z) - h.r - c.r)
              for (const c of ship) closestShip = Math.min(closestShip, Math.hypot(h.x - c.x, h.z - c.z) - h.r - c.r)
            }
            if (arrivedAt < 0 && me.behaviour === 'moored' && target(me) === 'marina') arrivedAt = i / 60
            if (arrivedAt >= 0 && leftAt < 0 && me.behaviour === 'travelling' && !(me.target.kind === 'marina' && me.target.marina === m.index)) leftAt = i / 60
            if (leftAt >= 0 && i / 60 > leftAt + 20) break
          }
          const who = `seed ${seed}/${m.index} side ${side}`
          expect(arrivedAt, `${who}: arrived`).toBeGreaterThan(0)
          expect(closest, `${who}: the quay and the houseboats`).toBeGreaterThan(-0.3)
          expect(closestShip, `${who}: the docked ship`).toBeGreaterThan(0)
          expect(leftAt - arrivedAt, `${who}: waited`).toBeGreaterThanOrEqual(TUNING.skiffs.marinaWait[0] - 1)
          expect(leftAt, `${who}: sails on`).toBeGreaterThan(0)
          done++
        }
      } finally { setPads([]) }
    }
    expect(done, `ends tried (${skipped} skipped)`).toBeGreaterThanOrEqual(6)
  })
  it('lies exactly at its spot while it waits', () => {
    const seed = 1, w = getWorld(seed), m = getMarinas(seed)[0]!
    setPads(w.pads)
    try {
      const { st, ctx } = errand(seed, m, 1), t = marinaTip(m, 1)
      let at: { x: number; z: number } | undefined
      for (let i = 0; i < 200 * 60 && !at; i++) { ctx.tick = i; stepSkiffs(st, ctx, FRAME); const me = st.skiffs[0]!; if (me.behaviour === 'moored' && me.target.kind === 'marina' && i > 60 * 20) at = { x: me.x, z: me.z } }
      expect(at).toBeDefined()
      expect(Math.hypot(at!.x - t.x, at!.z - t.z)).toBeLessThan(0.5)
    } finally { setPads([]) }
  })
})

describe('errands in the running world', () => {
  /** The skiffs of the bubble round the marina (the player docked there) over `seconds`: the arrivals at its quay ends (a skiff that was not moored at one and now is), the most skiffs PHYSICALLY within 8 m of an end of it at once (whatever they are heading for), the longest a skiff stayed at an end, the deepest overlap with its solids. */
  function watch(seed: number, mi: number, seconds: number): { arrivals: number; atOnce: number; deepest: number; longest: number } {
    const w = getWorld(seed), m = getMarinas(seed)[mi]!
    setPads(w.pads)
    try {
      const tr = spawnTraffic(seed, w.routes), berth = marinaDockSource(m).docks[0]!.berth, ctx = ctxFor(seed, m, berth), cs = circlesOf(m), tips = [marinaTip(m, 1), marinaTip(m, -1)]
      ctx.bigShips = tr.ships.filter((t) => t.behaviour === 'berthed').map((t) => ({ id: t.id, hull: t.hull, x: t.x, z: t.z, heading: t.heading, vx: 0, vz: 0 }))
      const st = fillSkiffs(seed, ctx), was = new Map<number, boolean>(), since = new Map<number, number>()
      let arrivals = 0, atOnce = 0, deepest = -Infinity, longest = 0
      for (let i = 0; i < seconds * 60; i++) {
        ctx.tick = i
        stepSkiffs(st, ctx, FRAME)
        if (i % 6) continue
        let here = 0
        for (const s of st.skiffs) {
          const near = tips.some((t) => Math.hypot(s.x - t.x, s.z - t.z) < 8)
          if (near) { here++; since.set(s.id, since.get(s.id) ?? i / 60); longest = Math.max(longest, i / 60 - since.get(s.id)!) } else since.delete(s.id)
          const parked = near && s.behaviour === 'moored'
          if (parked && !was.get(s.id)) arrivals++
          was.set(s.id, parked)
          for (const h of hullColliders(s, s.hull)) for (const c of cs) deepest = Math.max(deepest, c.r + h.r - Math.hypot(h.x - c.x, h.z - c.z))
        }
        atOnce = Math.max(atOnce, here)
      }
      return { arrivals, atOnce, deepest, longest }
    } finally { setPads([]) }
  }
  it('skiffs round the big houseboat village of seed 1 go there now and then (never more than one at once) and never lie in its solids', () => {
    const r = watch(1, 0, tier(900, 3600))
    expect(r.atOnce).toBeLessThanOrEqual(1)
    expect(r.deepest).toBeLessThan(0.3)
    expect(r.arrivals, 'arrivals').toBeGreaterThanOrEqual(1)
    expect(r.longest, 'nobody idles at a quay end for ever').toBeLessThan(TUNING.skiffs.marinaWait[1] + 70)
  }, ciTime(tier(120_000, 600_000)))
  it.runIf(SOAK)('SOAK: seeds 1-10, both houseboat villages, 1 h each: at most one skiff at a village, no graze of its solids beyond the push-out\'s tolerance', () => {
    for (const seed of [1, 2, 3, 4, 5, 6, 7, 8, 9, 10]) for (const mi of [0, 1]) {
      if (!getMarinas(seed)[mi]) continue
      const r = watch(seed, mi, 3600)
      expect(r.atOnce, `seed ${seed}/${mi}`).toBeLessThanOrEqual(1)
      expect(r.deepest, `seed ${seed}/${mi}: deepest overlap with the quay or a houseboat`).toBeLessThan(0.3)
      expect(r.arrivals, `seed ${seed}/${mi}: visits in an hour`).toBeLessThanOrEqual(24)
    }
  }, ciTime(1_800_000))
})

describe('docking with a skiff at the quay end', () => {
  it('the player can dock at and undock from the village, both ways along the lane, with a skiff moored at either end (seeds 1, 2, 5, both villages)', () => {
    for (const seed of [1, 2, 5]) {
      const w = getWorld(seed)
      setPads(w.pads)
      try {
        for (const m of getMarinas(seed)) for (const side of [1, -1] as const) {
          const st = newSkiffs(), k = moorAtMarina(st, seed, m.index, side, 'sail')!, ships = hullColliders(k, k.hull).map((c) => ({ x: c.x, z: c.z, r: c.r }))
          const hash = chained(w.hash, buildHash(circlesOf(m).map((c) => ({ ...c, kind: 'prop' as const }))))!, f = dockFrame(marinaDockSource(m), marinaVi(m.index), 0)!
          for (const fr of [f, flipFrame(f)]) {
            const who = `seed ${seed}/${m.index} end ${side}`
            expect(poseClearOfShips({ x: fr.moor.x, z: fr.moor.z, heading: fr.moor.heading }, ships), `${who}: the moor is clear of the skiff`).toBe(true)
            const p = [42, 30, 60].map((back) => lanePoint(fr, -back)).find((q) => poseClear(hash, seed, { ...q, heading: fr.moor.heading }))
            expect(p, `${who}: a clear start`).toBeDefined()
            const plan = planDocking({ x: p!.x, z: p!.z, heading: fr.moor.heading, speed: 6 }, fr, hash, seed)
            expect(typeof plan, `${who}: a docking plan`).not.toBe('string')
            for (const leg of (plan as DockPlan).legs) expect(clearOfShips(leg.pose, leg.length, ships), `${who}: the docking path clears the skiff`).toBe(true)
            const un = planUndocking(fr, hash, seed, ships)
            expect(un.length).toBeGreaterThanOrEqual(TUNING.dock.leadOutMin)
            for (const leg of un.legs) expect(clearOfShips(leg.pose, leg.length, ships), `${who}: the undocking path clears the skiff`).toBe(true)
          }
        }
      } finally { setPads([]) }
    }
  })
})

describe('the old trips are untouched (Q534: the soak\'s pier-graze baselines)', () => {
  // Recorded by running src/sim/skiffs.ts AS IT WAS AT HEAD (before slice 4) for 600 s with the player 150 m off village `vi`'s harbour, no big ships, the world's own hash: [id, x, z, heading, trips] of every
  // skiff left. With the errand roll off (`TUNING.skiffs.marinaChance` 0) the present code must reproduce them exactly: the weighted draw, its random numbers, the steering of a skiff that passes a marina.
  // Q534 CI fix (2026-11-27): the pins are PER PLATFORM. V8's Math.sin / cos / atan2 / exp ... differ in the last bit between macOS arm64 and Linux x64 (a hash of 200 000 values each: 16 of 20
  // functions differ, node 22 on both), and 600 s of steering amplifies one bit into another trip. Linux x64 (the CI image) was recorded from src/sim/skiffs.ts as of f15d049 (before slice 4) in node:22-bookworm,
  // and the present code reproduced it there. Another platform has no pin: the test is skipped there (record one the same way to add it).
  // Q534 (2026-11-27): RE-RECORDED on both platforms from the present code (errand roll 0) after the skiff steering fix (a clear way is taken straight, no lasting starboard step) and the clear-side mooring: the pins now guard THAT behaviour against unplanned changes.
  const PINS: Record<string, Record<string, number[][]>> = {
    'darwin-arm64': {"1/0":[[0,-173.19,29.16,-2.804,10],[1,2.77,330,2.579,13],[3,-166.91,-158.51,1.642,19],[7,32.13,-83.17,0.089,23],[8,466.06,323.96,-2.186,24],[11,12.47,228.77,-2.957,19],[12,452.06,321.3,1.786,10],[13,-205.3,-113.39,-1.26,1]],"1/2":[[0,104.12,141.49,0.488,14],[1,1.38,176.93,-2.965,10],[3,-483.32,-172.56,1.014,32],[5,-552.19,65.97,2.04,64],[7,-477.42,-160.49,0.867,43],[8,-387.26,-162.08,-0.172,27],[12,20.96,266.01,-2.75,19],[13,-402.62,-81.36,-0.924,35]],"2/0":[[0,542.58,129.31,-2.753,31],[1,23.87,273.29,-0.515,34],[4,20.44,270.72,-2.548,19],[5,263.12,-129.89,0.401,13],[7,184.22,268.41,0.247,27],[8,496.45,111.75,1.345,13],[10,177.94,-79.97,2.314,3],[11,231.16,-57.4,-2.978,1]],"4/1":[[0,48.51,237.45,2.59,27],[1,362.98,-561.4,-0.319,17],[2,336.39,89.62,-2.396,40],[3,269.06,-276.73,-2.707,28],[6,262.38,-279.63,2.825,16],[7,207.77,-74.45,-2.939,18],[10,369.94,60.13,-0.734,12],[12,361.96,-572.31,2.815,21]]},
    'linux-x64': {"1/0":[[0,-173.19,29.16,-2.804,10],[1,2.77,330,2.579,13],[3,-166.91,-158.51,1.642,19],[7,32.13,-83.17,0.089,23],[8,466.06,323.96,-2.186,24],[11,12.46,228.67,-2.957,19],[12,452.06,321.3,1.786,10],[13,-205.3,-113.39,-1.26,1]],"1/2":[[0,104.12,141.49,0.488,14],[1,1.38,176.93,-2.965,10],[3,-483.32,-172.56,1.014,32],[5,-552.19,65.97,2.04,64],[7,-477.42,-160.49,0.867,43],[8,-387.26,-162.08,-0.172,27],[12,20.96,266.01,-2.75,19],[13,-402.62,-81.36,-0.924,35]],"2/0":[[0,542.58,129.31,-2.753,31],[1,23.87,273.29,-0.515,34],[4,20.44,270.72,-2.548,19],[5,263.24,-129.64,0.501,13],[7,184.22,268.41,0.247,27],[8,496.45,111.75,1.345,13],[10,177.94,-79.97,2.314,3],[11,231.16,-57.4,-2.978,1]],"4/1":[[0,48.51,237.45,2.59,27],[1,362.98,-561.4,-0.319,17],[2,336.39,89.62,-2.396,40],[3,269.06,-276.73,-2.707,28],[6,262.38,-279.63,2.825,16],[7,207.77,-74.45,-2.939,18],[10,369.94,60.13,-0.734,12],[12,361.96,-572.31,2.815,21]]},
  }
  const PIN = PINS[`${process.platform}-${process.arch}`]
  const round = (a: number[][]): number[][] => a.map(([id, x, z, h, t]) => [id!, Math.round(x! * 100) / 100, Math.round(z! * 100) / 100, Math.round(h! * 1000) / 1000, t!])
  it.skipIf(!PIN)('with the errand roll at 0 the skiffs of four villages on three seeds end exactly where the pre-errand code left them after 600 s (pinned per platform)', () => {
    const was = TUNING.skiffs.marinaChance
    TUNING.skiffs.marinaChance = 0
    try {
      for (const [seed, vi] of [[1, 0], [1, 2], [2, 0], [4, 1]] as const) {
        const w = getWorld(seed), vil = w.villages[vi]!.village
        setPads(w.pads)
        try {
          const ctx: SkiffCtx = { seed, villages: w.villages.map((q) => q.village), islands: w.islands, bigShips: [], player: { x: vil.cx + vil.harbor[0] * 150, z: vil.cz + vil.harbor[1] * 150, vx: 0, vz: 0 }, hash: w.hash, tick: 0 }
          const st = fillSkiffs(seed, ctx)
          for (let i = 0; i < 600 * 60; i++) { ctx.tick = i; stepSkiffs(st, ctx, FRAME) }
          expect(round(st.skiffs.map((q) => [q.id, q.x, q.z, q.heading, q.trips])), `seed ${seed} village ${vi}`).toEqual(PIN![`${seed}/${vi}`])
        } finally { setPads([]) }
      }
    } finally { TUNING.skiffs.marinaChance = was }
  }, 180_000)
  it('the errand roll is a stream of its own: it never moves a trip the old draw makes (errands on, a skiff that takes none is where it was)', () => {
    // with the roll on, skiffs that never roll an errand behave as with it off: the first 30 s of seed 1 village 0 (nothing rolled yet by a skiff that has not replanned) are identical
    const go = (chance: number): number[][] => {
      const was = TUNING.skiffs.marinaChance
      TUNING.skiffs.marinaChance = chance
      const w = getWorld(1), vil = w.villages[0]!.village
      setPads(w.pads)
      try {
        const ctx: SkiffCtx = { seed: 1, villages: w.villages.map((q) => q.village), islands: w.islands, bigShips: [], player: { x: vil.cx + vil.harbor[0] * 150, z: vil.cz + vil.harbor[1] * 150, vx: 0, vz: 0 }, hash: w.hash, tick: 0 }
        const st = fillSkiffs(1, ctx)
        for (let i = 0; i < 5 * 60; i++) { ctx.tick = i; stepSkiffs(st, ctx, FRAME) }
        return round(st.skiffs.map((q) => [q.id, q.x, q.z, q.heading, q.trips]))
      } finally { TUNING.skiffs.marinaChance = was; setPads([]) }
    }
    expect(go(0.0001)).toEqual(go(0))
  })
})

describe('the Almanac entry', () => {
  it('has the houseboat villages\' entry in the list order, with a title and text', () => {
    expect(ALMANAC_ORDER).toContain('marinas')
    expect(ALMANAC_TEXT.marinas.title.length).toBeGreaterThan(0)
    expect(ALMANAC_TEXT.marinas.text.length).toBeGreaterThan(0)
  })
})
