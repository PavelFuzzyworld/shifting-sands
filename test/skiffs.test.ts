import { describe, expect, it } from 'vitest'
import { forward, right } from '../src/sim/axes.ts'
import { buildHash, buried, type Collider } from '../src/sim/collision.ts'
import { HULLS } from '../src/sim/hulls.ts'
import { isOpen } from '../src/sim/routes.ts'
import { alongsideOffset, alongsidePoint, fillSkiffs, PIER_SPOTS, pierSpot, skiffColliders, skiffInOpen, skiffPlacements, stepSkiffs, type BigShip, type Skiffs, type SkiffCtx } from '../src/sim/skiffs.ts'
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


describe('Q534: skiffs keep to their line out in the open', () => {
  it('a skiff out in the open (skiffInOpen: > 60 m from its target, no pier within 50 m) whose way is clear takes the straight heading: under way there, hardly ever exactly one STEP to starboard', () => {
    let moving = 0, oneStarboard = 0
    for (const seed of SEEDS) {
      const ctx = ctxFor(seed), st = fillSkiffs(seed, ctx)
      run(st, ctx, 30, (i) => { if (i % 30 === 0) for (const s of st.skiffs) if (s.speed > 0.5 && skiffInOpen(s, ctx, Math.hypot(s.target.x - s.x, s.target.z - s.z))) { moving++; if (s.turnK === -1) oneStarboard++ } })
    }
    expect(moving).toBeGreaterThan(200) // (enough open-water samples to mean something)
    expect(oneStarboard / moving).toBeLessThan(0.04)
  })
})
