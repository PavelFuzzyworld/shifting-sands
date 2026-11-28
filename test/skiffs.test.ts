import { describe, expect, it } from 'vitest'
import { forward, right } from '../src/sim/axes.ts'
import { buildHash, buried, chained, nearby, type Collider } from '../src/sim/collision.ts'
import { makeTrainCtx } from '../src/sim/trainWorld.ts'
import { HULLS } from '../src/sim/hulls.ts'
import { isOpen } from '../src/sim/routes.ts'
import { alongsideOffset, alongsidePoint, alongsideSide, fillSkiffs, PIER_SPOTS, pierSpot, skiffColliders, skiffPlacements, stepSkiffs, type BigShip, type Skiffs, type SkiffCtx } from '../src/sim/skiffs.ts'
import { hullColliders, spawnTraffic } from '../src/sim/traffic.ts'
import { heightAt, setPads } from '../src/sim/terrain.ts'
import { TUNING } from '../src/sim/tuning.ts'
import { getWorld } from '../src/sim/world.ts'

const FRAME = 1 / 60
const SEEDS = [1, 2, 3]
const S = TUNING.skiffs

/** The world's pieces for the skiffs: the ships at a berth or anchorage (spawnTraffic starts the liners berthed, and the first trade ships), the player parked `off` m out from village `v`. */
function ctxFor(seed: number, v = 0, off = 150, tick = 0): SkiffCtx {
  const w = getWorld(seed), vil = w.villages[v]!.village
  const bigShips: BigShip[] = spawnTraffic(seed, w.routes).ships.filter((t) => t.behaviour === 'berthed').map((t) => ({ id: t.id, hull: t.hull, x: t.x, z: t.z, heading: t.heading, vx: 0, vz: 0 }))
  return { seed, villages: w.villages.map((q) => q.village), islands: w.islands, bigShips, player: { x: vil.cx + vil.harbor[0] * off, z: vil.cz + vil.harbor[1] * off, vx: 0, vz: 0 }, hash: w.hash, tick }
}
const snap = (st: Skiffs): number[][] => st.skiffs.map((s) => [s.id, s.x, s.z, s.heading, s.speed, s.timer])
function run(st: Skiffs, ctx: SkiffCtx, seconds: number, each?: (i: number) => void): void {
  for (let i = 0; i < Math.round(seconds / FRAME); i++) { ctx.tick = i; stepSkiffs(st, ctx, FRAME); each?.(i) }
}

describe('skiffs', () => {
  it('fills deterministically: the same seed and player give the same skiffs; at most `count`, 60 m to the bubble from the player; hulls are skiff hulls', () => {
    let some = 0
    for (const seed of SEEDS) {
      const a = fillSkiffs(seed, ctxFor(seed)), b = fillSkiffs(seed, ctxFor(seed))
      expect(snap(a)).toEqual(snap(b))
      expect(a.skiffs.length).toBeLessThanOrEqual(S.count)
      some += a.skiffs.length
      const p = ctxFor(seed).player
      for (const s of a.skiffs) {
        expect(Math.hypot(s.x - p.x, s.z - p.z)).toBeGreaterThanOrEqual(60 - 1e-9)
        expect(Math.hypot(s.x - p.x, s.z - p.z)).toBeLessThanOrEqual(S.bubble + 1e-9)
        expect(HULLS[s.hull].role).toBe('skiff')
      }
    }
    expect(some).toBeGreaterThan(SEEDS.length) // (not empty: a few per seed)
  })
  it('is deterministic over time: two runs of 30 s give the same skiffs', () => {
    const go = (): number[][] => { const c = ctxFor(1), st = fillSkiffs(1, c); run(st, c, 30); return snap(st) }
    expect(go()).toEqual(go())
  })
  it('never holds more than `count` skiffs, even with a long run and a moving player; new ones appear 200 m or more from the player', () => {
    const seed = 2, c = ctxFor(seed), st = fillSkiffs(seed, c)
    let peak = 0
    const born = new Set(st.skiffs.map((s) => s.id))
    run(st, c, 120, (i) => {
      c.player.x += 0.15 // (a slow drift)
      peak = Math.max(peak, st.skiffs.length)
      if (i % 60 === 1) for (const s of st.skiffs) if (!born.has(s.id)) { born.add(s.id); if (s.trips === 0) expect(Math.hypot(s.x - c.player.x, s.z - c.player.z)).toBeGreaterThan(S.spawnMin - 1) }
    })
    expect(peak).toBeLessThanOrEqual(S.count)
  })
  it('despawns the skiffs that are more than `despawn` m from the player', () => {
    const c = ctxFor(1), st = fillSkiffs(1, c)
    expect(st.skiffs.length).toBeGreaterThan(0)
    c.player.x += 5000; c.tick = 1
    stepSkiffs(st, c, FRAME)
    expect(st.skiffs.filter((s) => Math.hypot(s.x - c.player.x, s.z - c.player.z) > S.despawn)).toHaveLength(0)
    expect(st.skiffs.length).toBe(0) // (nothing within spawn range out there either: the first step spawns at tick % 60 === 0 only, and then there is nothing in range)
  })
  it('keeps trips on open water: every skiff stays on cells the open-water grid allows (never into the slope of an island: the limit less its 12 m margin), over 90 s on three seeds', () => {
    for (const seed of SEEDS) {
      const w = getWorld(seed)
      setPads(w.pads)
      try {
        const c = ctxFor(seed), st = fillSkiffs(seed, c)
        let worst = 0
        run(st, c, 90, (i) => {
          if (i % 30 !== 0) return
          for (const s of st.skiffs) {
            if (s.behaviour === 'moored' || s.behaviour === 'alongside') continue
            if (!isOpen(seed, s.x, s.z, s.va, s.vb, -12)) worst++
          }
        })
        expect(worst).toBe(0)
      } finally { setPads([]) }
    }
  })
  it('the pier spots clear every village collider (pier tiles, posts, barrels) by their hull circle, and each other', () => {
    for (const seed of SEEDS) {
      const w = getWorld(seed)
      for (const wv of w.villages) {
        const r = HULLS.sail.circles[0]!.r, spots = PIER_SPOTS.map((_, j) => pierSpot(wv.village, j))
        for (const sp of spots) for (const c of wv.village.colliders) expect(Math.hypot(sp.x - c.x, sp.z - c.z), `${seed}/${wv.index} ${c.kind}`).toBeGreaterThanOrEqual(r + c.r)
        expect(Math.hypot(spots[0]!.x - spots[1]!.x, spots[0]!.z - spots[1]!.z)).toBeGreaterThanOrEqual(2 * r)
      }
    }
  })
  it('no skiff overlaps a village collider while moored or sailing near a village (hulls within 0.3 m), player parked off each village', () => {
    for (const seed of [1, 2]) {
      const w = getWorld(seed)
      setPads(w.pads)
      try {
        for (let v = 0; v < Math.min(3, w.villages.length); v++) {
          const c = ctxFor(seed, v, 120), st = fillSkiffs(seed, c)
          let worst = Infinity
          run(st, c, 60, (i) => {
            if (i % 20 !== 0) return
            for (const s of st.skiffs)
              for (const h of hullColliders(s, s.hull))
                for (const k of w.colliders) if (!buried(k, (x, z) => heightAt(seed, x, z), k.x, k.z)) worst = Math.min(worst, Math.hypot(h.x - k.x, h.z - k.z) - h.r - k.r)
          })
          expect(worst).toBeGreaterThan(-0.3)
        }
      } finally { setPads([]) }
    }
  })
  it('lies alongside the starboard side of a big ship at its offset, moving with it, and leaves after its time', () => {
    const seed = 1, c = ctxFor(seed), w = getWorld(seed)
    setPads(w.pads)
    try {
      const big = c.bigShips.find((b) => b.hull === 'liner' || b.hull === 'linerSmall') ?? c.bigShips[0]!
      c.bigShips = [big]
      c.islands = []
      c.villages = c.villages.slice() // (piers stay: a trip may end there)
      c.player = { x: big.x + 200, z: big.z, vx: 0, vz: 0 } // watching from 200 m
      const st = fillSkiffs(seed, c)
      const mine = st.skiffs.find((s) => s.target.kind === 'ship')
      if (!mine) return // (no skiff chose the ship on this seed: the offset rule is then covered by the unit checks below)
      expect(mine.behaviour).toBe('alongside')
      const [px, pz] = alongsidePoint(big), [rx, rz] = right(big.heading), off = alongsideOffset(big)
      run(st, c, 2)
      expect(Math.hypot(mine.x - px, mine.z - pz)).toBeLessThan(0.1)
      expect((mine.x - big.x) * rx + (mine.z - big.z) * rz).toBeCloseTo(off, 1)
      // never overlaps the ship's hull circles
      for (const h of hullColliders(mine, mine.hull)) for (const k of hullColliders(big, big.hull)) expect(Math.hypot(h.x - k.x, h.z - k.z)).toBeGreaterThan(h.r + k.r)
      run(st, c, S.alongside[1] + 5)
      expect(st.skiffs.some((s) => s === mine && s.behaviour === 'alongside')).toBe(false) // (left, or despawned)
    } finally { setPads([]) }
  })
  it('a skiff sent to a big ship arrives, ends alongside at the side offset and does not touch the hull on the way', () => {
    const seed = 1, w = getWorld(seed)
    setPads(w.pads)
    try {
      const c = ctxFor(seed), st = fillSkiffs(seed, c)
      const big = c.bigShips.find((b) => b.hull === 'liner')
      if (!big) return
      c.bigShips = [big]; c.islands = []
      c.player = { x: big.x, z: big.z + 150, vx: 0, vz: 0 }
      st.skiffs.length = 0
      const hull = 'row' as const
      // A skiff 70 m out to sea from the liner's starboard side, sent to it.
      const [rx, rz] = right(big.heading), [fx, fz] = forward(big.heading), off = alongsideOffset(big)
      const x = big.x + rx * (off + 70), z = big.z + rz * (off + 70)
      if (!isOpen(seed, x, z, -1, -1, -8)) return
      const [px, pz] = alongsidePoint(big)
      st.skiffs.push({ id: 900, hull, x, z, heading: Math.atan2(-(px - x), -(pz - z)), vx: 0, vz: 0, behaviour: 'travelling', target: { kind: 'ship', ship: big.id, x: px, z: pz }, speed: 0, yawRate: 0, timer: 0, stuckT: 0, stuckD: 70, recoverTries: 0, va: -1, vb: -1, trips: 1, turnK: 0, chosen: 0, hitT: Infinity, near: [] })
      st.serial = 901
      const me = st.skiffs[0]!
      let closest = Infinity, arrived = false
      run(st, c, 60, () => {
        for (const h of hullColliders(me, me.hull)) for (const k of hullColliders(big, big.hull)) closest = Math.min(closest, Math.hypot(h.x - k.x, h.z - k.z) - h.r - k.r)
        if (me.behaviour === 'alongside') arrived = true
      })
      expect(arrived).toBe(true)
      expect(closest).toBeGreaterThan(-0.05)
      void fx; void fz
    } finally { setPads([]) }
  })
  it('exports colliders only near the player and placements for every skiff', () => {
    const c = ctxFor(1), st = fillSkiffs(1, c)
    expect(skiffPlacements(st, 1)).toHaveLength(st.skiffs.length)
    expect(skiffColliders(st, 1e6, 1e6)).toHaveLength(0)
    const s = st.skiffs[0]
    if (s) { const cols = skiffColliders(st, s.x, s.z); expect(cols.length).toBeGreaterThanOrEqual(HULLS[s.hull].circles.length); expect(cols.every((k) => k.kind === 'ship')).toBe(true) }
  })
  it('frozen time: the skiffs\' colliders carry no velocity (a static object), moving time carries it', () => {
    const seed = 1, c = ctxFor(seed), st = fillSkiffs(seed, c)
    const moving = st.skiffs.find((s) => s.behaviour === 'travelling')
    expect(moving, 'a travelling skiff').toBeDefined()
    const cols = skiffColliders(st, moving!.x, moving!.z), still = skiffColliders(st, moving!.x, moving!.z, false)
    expect(cols.some((k) => k.vx !== 0 || k.vz !== 0)).toBe(true)
    expect(still.every((k) => k.vx === 0 && k.vz === 0)).toBe(true)
    expect(still.length).toBe(cols.length)
  })
  it('a spawn that would start mid-trip inside a solid object stays where it starts (rocks everywhere: no skiff is sent off)', () => {
    const seed = 1, c = ctxFor(seed)
    expect(fillSkiffs(seed, { ...c, hash: undefined }).skiffs.some((s) => s.behaviour === 'travelling')).toBe(true)
    const rocks: Collider[] = []
    for (let x = -1200; x <= 1200; x += 60) for (let z = -1200; z <= 1200; z += 60) rocks.push({ x, z, r: 60, kind: 'rock' }) // no top: never buried
    const full = fillSkiffs(seed, { ...c, hash: buildHash(rocks) })
    expect(full.skiffs.length).toBeGreaterThan(0)
    expect(full.skiffs.some((s) => s.behaviour === 'travelling')).toBe(false)
  })
})


describe('Q729: a skiff backing out (recovering) looks astern first', () => {
  /** One skiff at the parked player's open-water spot, backing out, with a stopped trade ship astern of it whose nearest hull circles are `gap` m apart (or none when gap is undefined). Returns the smallest hull gap seen over 1 s and whether the skiff was still backing at the end. */
  function back(gap: number | undefined): { minGap: number; moved: number; still: boolean } {
    const c = ctxFor(1), st = fillSkiffs(1, c), k = st.skiffs[0]!
    st.skiffs = [k]
    k.x = c.player.x; k.z = c.player.z; k.heading = 0.4; k.behaviour = 'recovering'; k.timer = 3; k.speed = 0; k.vx = k.vz = 0
    c.player = { x: k.x + 400, z: k.z, vx: 0, vz: 0 } // (out of the way, still within the despawn range)
    const [fx, fz] = forward(k.heading), hull = spawnTraffic(1, getWorld(1).routes).ships[0]!.hull
    const gapOf = (ship: BigShip): number => Math.min(...hullColliders(k, k.hull).flatMap((a) => hullColliders(ship, ship.hull).map((b) => Math.hypot(a.x - b.x, a.z - b.z) - a.r - b.r)))
    const ships: BigShip[] = []
    if (gap !== undefined) {
      const ship: BigShip = { id: 999, hull, x: k.x - fx * 40, z: k.z - fz * 40, heading: k.heading, vx: 0, vz: 0 }
      const g0 = gapOf(ship); ship.x += fx * (g0 - gap); ship.z += fz * (g0 - gap)
      ships.push(ship)
    }
    c.bigShips = ships
    const x0 = k.x, z0 = k.z
    let minGap = Infinity
    run(st, c, 1, () => { if (ships[0]) minGap = Math.min(minGap, gapOf(ships[0])) })
    return { minGap, moved: Math.hypot(k.x - x0, k.z - z0), still: k.behaviour === 'recovering' }
  }
  it('with a stopped ship 1 m astern it never backs to within 0.5 m of it and leaves recovering at once', () => {
    const r = back(1)
    expect(r.minGap).toBeGreaterThanOrEqual(0.5)
    expect(r.still).toBe(false)
  })
  it('with nothing astern it backs as before (about 1.5 m in a second, still recovering)', () => {
    const r = back(undefined)
    expect(r.still).toBe(true)
    expect(r.moved).toBeGreaterThan(1.2)
  })
})

describe('Q534: skiffs keep to their line and moor clear of solids', () => {
  it('Q534: a skiff lies alongside on the side of a berthed ship that is clear of piers and rocks (starboard first, else port, else the ship is not offered)', () => {
    const reach = Math.max(...(['row', 'fishing', 'sail', 'speed', 'canoe'] as const).map((h) => HULLS[h].circles.reduce((m, c) => Math.max(m, Math.abs(c.off) + c.r), 0)))
    let port = 0, ships = 0
    for (let seed = 1; seed <= 10; seed++) {
      const w = getWorld(seed)
      setPads(w.pads)
      try {
        const c = ctxFor(seed); c.hash = chained(w.hash, makeTrainCtx(w).tileHash) // (as main.ts: the static colliders with the rocks and props)
        const solidAt = (x: number, z: number): boolean => nearby(c.hash!, x, z, reach + 2).some((o) => o.kind !== 'ship' && !buried(o, (gx, gz) => heightAt(seed, gx, gz), o.x, o.z) && Math.hypot(o.x - x, o.z - z) < o.r + reach + 0.3) // (the margin alongsideSide uses)
        for (const b of c.bigShips) {
          ships++
          const sd = alongsideSide(c, b), [sx, sz] = alongsidePoint(b, 1)
          if (sd === 1) { expect(solidAt(sx, sz)).toBe(false); continue }
          expect(solidAt(sx, sz), `seed ${seed} ship ${b.id}: starboard refused only when blocked`).toBe(true)
          if (sd === -1) { port++; const [px, pz] = alongsidePoint(b, -1); expect(solidAt(px, pz)).toBe(false) }
          const st = fillSkiffs(seed, c)
          for (const q of st.skiffs) if (q.target.kind === 'ship' && q.target.ship === b.id) expect(q.target.side ?? 1, `seed ${seed} ship ${b.id}`).toBe(sd)
        }
      } finally { setPads([]) }
    }
    expect(ships).toBeGreaterThan(10)
    expect(port).toBe(0) // (the ships berthed at the start all have a clear starboard side; the soak's grazes came from ships berthed later beside a pier: the case below)
    { // a ship lying with its starboard alongside point ON a pier (as the soak found on seeds 2, 4, 6, 7, 8): the skiff goes to the port side
      const seed = 2, w = getWorld(seed)
      setPads(w.pads)
      try {
        const c = ctxFor(seed), v = w.villages[0]!.village
        let b: BigShip | undefined
        for (const dock of nearby(c.hash!, v.cx, v.cz, 80).filter((o) => o.kind === 'dock')) { // a ship turned so that its starboard point lies ON a pier end and its port side is open water
          for (let k = 0; k < 16 && !b; k++) {
            const heading = (k / 16) * 2 * Math.PI, [rx, rz] = right(heading), proto: BigShip = { id: 77, hull: 'cargoA', x: 0, z: 0, heading, vx: 0, vz: 0 }, off = alongsideOffset(proto)
            const q: BigShip = { ...proto, x: dock.x - rx * off, z: dock.z - rz * off }
            const sd = alongsideSide(c, q)
            expect(sd, 'starboard point on a pier').not.toBe(1)
            if (sd === -1) b = q
          }
          if (b) break
        }
        if (!b) throw new Error('no ship pose with a pier to starboard and open water to port')
        const [px, pz] = alongsidePoint(b, -1)
        expect(nearby(c.hash!, px, pz, 8).some((o) => o.kind !== 'ship' && Math.hypot(o.x - px, o.z - pz) < o.r + reach)).toBe(false)
        // a skiff sent there holds the PORT point (stepOne follows the target's side) and never lies in the hull
        c.bigShips = [b]; c.islands = []; c.player = { x: b.x + 150, z: b.z, vx: 0, vz: 0 }
        const st = fillSkiffs(seed, c); st.skiffs.length = 0; st.serial = 950
        st.skiffs.push({ id: 950, hull: 'row', x: px, z: pz, heading: b.heading, vx: 0, vz: 0, behaviour: 'alongside', target: { kind: 'ship', ship: b.id, x: px, z: pz, side: -1 }, speed: 0, yawRate: 0, timer: 10, stuckT: 0, stuckD: Infinity, recoverTries: 0, va: -1, vb: -1, trips: 1, turnK: 0, chosen: b.heading, hitT: Infinity, near: [] })
        const me = st.skiffs[0]!
        run(st, c, 3, () => { for (const h of hullColliders(me, me.hull)) for (const k of hullColliders(b, b.hull)) expect(Math.hypot(h.x - k.x, h.z - k.z)).toBeGreaterThan(h.r + k.r) })
        expect(me.behaviour).toBe('alongside'); expect(Math.hypot(me.x - px, me.z - pz)).toBeLessThan(0.1)
      } finally { setPads([]) }
    }
  })
  it('Q534: a skiff whose way to its target is clear sails straight at it, also after a dodge (it used to keep the dodge\'s 16 degree step to starboard for good)', () => {
    const seed = 1, w = getWorld(seed)
    setPads(w.pads)
    try {
      const c = ctxFor(seed); c.bigShips = []; c.islands = []
      let tested = 0
      for (let k = 0; k < 40 && tested < 3; k++) { // open sand, 120 m of clear line
        const a = (k * 2.4) % (2 * Math.PI), x0 = c.player.x + Math.cos(a) * 80, z0 = c.player.z + Math.sin(a) * 80, x1 = x0 + Math.cos(a + 1) * 120, z1 = z0 + Math.sin(a + 1) * 120
        let open = true
        for (let f = 0; f <= 1 && open; f += 0.05) if (!isOpen(seed, x0 + (x1 - x0) * f, z0 + (z1 - z0) * f, -1, -1, -8) || nearby(c.hash!, x0 + (x1 - x0) * f, z0 + (z1 - z0) * f, 25).length) open = false
        if (!open) continue
        tested++
        const st = fillSkiffs(seed, c); st.skiffs.length = 0; st.serial = 900
        const h0 = Math.atan2(-(x1 - x0), -(z1 - z0))
        st.skiffs.push({ id: 900, hull: 'row', x: x0, z: z0, heading: h0, vx: 0, vz: 0, behaviour: 'travelling', target: { kind: 'sea', x: x1, z: z1 }, speed: 0, yawRate: 0, timer: 0, stuckT: 0, stuckD: 120, recoverTries: 0, va: -1, vb: -1, trips: 1, turnK: -1, chosen: h0, hitT: Infinity, near: [] }) // (turnK -1: it has just steered round something to starboard; the old scoring then held that step for good)
        const me = st.skiffs[0]!, nx = -(z1 - z0) / 120, nz = (x1 - x0) / 120
        let off = 0
        run(st, c, 20, () => { if (me.behaviour === 'travelling') off = Math.max(off, Math.abs((me.x - x0) * nx + (me.z - z0) * nz)) })
        expect(off, `line ${k}`).toBeLessThan(0.5)
      }
      expect(tested).toBeGreaterThan(0)
    } finally { setPads([]) }
  })
})
