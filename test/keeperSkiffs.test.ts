// Q799 (Pavel 2026-11-29: "after walter stays at the lighthouse, please have skiffs arrive there from his village once in a while. same for otto's lighthouse"): supply skiffs to the lighthouses whose keeper
// stays (src/sim/skiffs.ts `SkiffCtx.keepers`, `keeperMoor`, the errand from the keeper's village pier and the arrival on the line from it).
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { builderOf, operatorOf } from '../src/sim/characters.ts'
import { nightWatchSpot, repairSpot } from '../src/sim/lighthouseRepair.ts'
import { getLighthouses } from '../src/sim/lighthouses.ts'
import { keeperMoor, newSkiffs, pierSpot, stepSkiffs, type Skiff, type SkiffCtx, type SkiffKeeper, type Skiffs } from '../src/sim/skiffs.ts'
import { TUNING } from '../src/sim/tuning.ts'
import { getWorld } from '../src/sim/world.ts'

const FRAME = 1 / 60
/** The seeds the long simulations use (where both towers have a fit way: measured; the rest of 1-12 are covered by the mooring test and docs/traffic.md). */
const SIM_SEEDS = [1, 6, 9]
const K = TUNING.skiffs as unknown as { keeperChance: number; keeperArrive: number }

/** Both keepers of a world as the game lists them: Otto at the rebuilt lighthouse, Walter at the Night Watch (work spots as main.ts finds them). */
function keepersOf(seed: number): { name: string; k: SkiffKeeper }[] {
  const w = getWorld(seed), out: { name: string; k: SkiffKeeper }[] = []
  for (const [name, p, broken] of [['otto', builderOf(w), true], ['walter', operatorOf(w), false]] as const) {
    const l = getLighthouses(seed).find((q) => q.broken === broken)
    if (!p || !l) continue
    const sp = broken ? repairSpot(seed, l) : nightWatchSpot(seed, l)
    out.push({ name, k: { tower: l.id, village: p.vi, x: sp.x, z: sp.z, tx: l.x, tz: l.z } })
  }
  return out
}
function ctxAt(seed: number, keepers: SkiffKeeper[] | undefined, player: { x: number; z: number }): SkiffCtx {
  const w = getWorld(seed)
  return { seed, villages: w.villages.map((q) => q.village), islands: w.islands, bigShips: [], player: { ...player, vx: 0, vz: 0 }, hash: w.hash, tick: 0, ...(keepers ? { keepers } : {}) }
}
function pierSkiff(id: number, seed: number, vi: number, spot: number): Skiff {
  const p = pierSpot(getWorld(seed).villages[vi]!.village, spot)
  return { id, hull: 'row', x: p.x, z: p.z, heading: p.heading, vx: 0, vz: 0, behaviour: 'moored', target: { kind: 'pier', village: vi, spot, ...p }, speed: 0, yawRate: 0, timer: 0.1, stuckT: 0, stuckD: Infinity, recoverTries: 0, va: vi, vb: vi, trips: 0, turnK: 0, chosen: p.heading, hitT: Infinity, near: [] }
}
function run(st: Skiffs, ctx: SkiffCtx, seconds: number, each: (t: number) => boolean | void): void {
  for (let i = 0; i < Math.round(seconds / FRAME); i++) { ctx.tick = i; stepSkiffs(st, ctx, FRAME); if (each(i / 60) === true) return }
}

describe('the keeper mooring', () => {
  it('seeds 1-12, both keepers: a clear spot beside (not on) the work spot, nose toward the tower', () => {
    let n = 0
    for (let seed = 1; seed <= 12; seed++) for (const { name, k } of keepersOf(seed)) {
      const w = getWorld(seed), m = keeperMoor({ seed, hash: w.hash }, k)
      expect(m, `seed ${seed} ${name}`).toBeDefined()
      const d = Math.hypot(m!.x - k.x, m!.z - k.z)
      expect(d, `seed ${seed} ${name}: beside the spot`).toBeGreaterThanOrEqual(TUNING.skiffs.keeperSide - 1e-6)
      expect(d).toBeLessThanOrEqual(TUNING.skiffs.keeperSide + 8 + 1e-6)
      const [fx, fz] = [-Math.sin(m!.heading), -Math.cos(m!.heading)], tx = k.tx - m!.x, tz = k.tz - m!.z
      expect((fx * tx + fz * tz) / Math.hypot(tx, tz), 'nose toward the tower').toBeGreaterThan(0.99)
      const pm = keeperMoor({ seed, hash: w.hash, player: { x: k.x, z: k.z, vx: 0, vz: 0 } }, k)
      expect(pm, `seed ${seed} ${name}: with the ship at the spot`).toBeDefined(); expect(Math.hypot(pm!.x - k.x, pm!.z - k.z), 'clear of the parked ship').toBeGreaterThanOrEqual(16)
      n++
    }
    expect(n).toBeGreaterThanOrEqual(20)
  })
})

describe('supply skiffs', () => {
  it('no keepers listed (omitted or empty): the skiffs are exactly what they were', () => {
    for (const seed of [1, 2]) {
      const w = getWorld(seed), vil = w.villages[0]!.village, p = { x: vil.cx + vil.harbor[0] * 150, z: vil.cz + vil.harbor[1] * 150 }, outs: number[][][] = []
      for (const keepers of [undefined, []] as const) {
        const ctx = ctxAt(seed, keepers as SkiffKeeper[] | undefined, p), st = newSkiffs()
        st.skiffs.push(pierSkiff(900, seed, 0, 0), pierSkiff(901, seed, 0, 1)); st.serial = 902
        run(st, ctx, 90, () => {})
        outs.push(st.skiffs.map((s) => [s.id, s.x, s.z, s.heading, s.speed, s.timer]))
      }
      expect(outs[1]).toEqual(outs[0])
    }
  })
  it('a skiff at a pier of the keeper\'s village takes the errand, moors by the tower, waits and goes home to that village; never two at the tower (chance forced to 1; seeds 1, 6, 9, both keepers)', () => {
    const was = K.keeperChance, wasArrive = K.keeperArrive
    K.keeperChance = 1; K.keeperArrive = 0
    let tried = 0, arrived = 0
    try {
      for (const seed of SIM_SEEDS) for (const { name, k } of keepersOf(seed)) {
        const w = getWorld(seed), moor = keeperMoor({ seed, hash: w.hash }, k)!, v = w.villages[k.village]!.village, p0 = pierSpot(v, 0)
        const far = Math.hypot(p0.x - moor.x, p0.z - moor.z)
        if (far < 40 || far > TUNING.skiffs.keeperTrip) continue
        tried++
        const ctx = ctxAt(seed, [k], { x: k.x, z: k.z }), st = newSkiffs()
        st.skiffs.push(pierSkiff(900, seed, k.village, 0), pierSkiff(901, seed, k.village, 1)); st.serial = 902
        let at = -1, left = -1, home = -1, maxAt = 0, closest = Infinity
        run(st, ctx, 260, (t) => {
          const here = st.skiffs.filter((s) => s.target.kind === 'keeper')
          maxAt = Math.max(maxAt, here.length)
          const me = here.find((s) => s.behaviour === 'moored')
          if (me) { if (at < 0) at = t; closest = Math.min(closest, Math.hypot(me.x - moor.x, me.z - moor.z)) }
          if (at >= 0 && left < 0 && !st.skiffs.some((s) => s.target.kind === 'keeper')) left = t
          if (left >= 0 && home < 0 && st.skiffs.some((s) => s.target.kind === 'pier' && s.target.village === k.village && s.behaviour === 'travelling')) home = t
          return home > 0
        })
        expect(maxAt, `seed ${seed} ${name}: one at a time`).toBeLessThanOrEqual(1)
        expect(at, `seed ${seed} ${name}: takes the errand`).toBeGreaterThan(0)
        arrived++
        expect(closest, `seed ${seed} ${name}: lies on its mooring`).toBeLessThan(2.5)
        expect(left - at, `seed ${seed} ${name}: waited`).toBeGreaterThanOrEqual(TUNING.skiffs.keeperWait[0] - 1)
        expect(home, `seed ${seed} ${name}: heads for a pier of the village`).toBeGreaterThan(0)
      }
    } finally { K.keeperChance = was; K.keeperArrive = wasArrive }
    expect(tried).toBeGreaterThanOrEqual(5)
    expect(arrived, `of ${tried}`).toBe(tried)
  })
  it('a player waiting at a tower sees a supply skiff arrive on the line from the keeper\'s village (the arrival roll forced to 1)', () => {
    const was = K.keeperChance, wasArrive = K.keeperArrive
    K.keeperChance = 0; K.keeperArrive = 1
    let tried = 0, arrived = 0
    try {
      for (const seed of SIM_SEEDS) for (const { name, k } of keepersOf(seed)) {
        tried++
        const ctx = ctxAt(seed, [k], { x: k.x, z: k.z }), st = newSkiffs(), moor = keeperMoor(ctx, k)!
        let at = -1, maxAt = 0
        run(st, ctx, 120, (t) => {
          const here = st.skiffs.filter((s) => s.target.kind === 'keeper')
          maxAt = Math.max(maxAt, here.length)
          if (at < 0 && here.some((s) => s.behaviour === 'moored' && Math.hypot(s.x - moor.x, s.z - moor.z) < 2.5)) at = t
          return at >= 0
        })
        expect(maxAt, `seed ${seed} ${name}`).toBeLessThanOrEqual(1)
        if (at >= 0) arrived++
      }
    } finally { K.keeperChance = was; K.keeperArrive = wasArrive }
    expect(arrived, `of ${tried}`).toBeGreaterThanOrEqual(tried - 1)
  })
})

describe('the keepers stay at their towers (Q800) and the skiffs know them (Q799): the wiring in main.ts', () => {
  const src = readFileSync('src/main.ts', 'utf8')
  it('at stage 3 neither keeper is a villager of his village (not in agentPeople), the village settles afresh when it happens, and each is drawn at the tower', () => {
    expect(src).toMatch(/function refreshAgentPeople\(\): void \{ const gone = new Set\(\[\.\.\.purse\.hires\.map\(hireKey\), \.\.\.keeperKeys\(\)\]\)/)
    expect(src).toMatch(/function keeperKeys\(\): string\[\] \{\n[^\n]*builderStage\(charStates\) === 3[^\n]*operatorStage\(charStates\) === 3/)
    expect(src).toContain('keepersChanged([b.vi])'); expect(src).toContain('keepersChanged([o.vi])')
    expect(src).toMatch(/for \(const k of keepersNow\(\)\) \{ \/\/ Q800/)
  })
  it('the skiffs get the keepers (work spot and tower) only while a keeper stays', () => {
    expect(src).toContain('const keeperList = keepersNow().map(')
    expect(src).toContain('...(keeperList.length ? { keepers: keeperList } : {})')
  })
})
