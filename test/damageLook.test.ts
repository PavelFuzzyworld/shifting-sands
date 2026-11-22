// Q586 (Pavel 2026-11-22): a ship's damage look from its per-part HP (src/sim/damageLook.ts): scorch marks grow with the hull's damage, sails whole / torn / lost with rips, the marks' places fixed by seed and id, and the look survives a save.
import { describe, expect, it } from 'vitest'
import { damageLook, lookKey, lookOf, ripSpots, scorchSpots } from '../src/sim/damageLook.ts'
import { decodeFightState, encodeFight, newDuel, shipOf } from '../src/sim/fight.ts'
import { MODEL_FOOTPRINTS } from '../src/sim/modelFootprints.ts'
import { TUNING } from '../src/sim/tuning.ts'
import { SHIP_SAILS, sailFoot } from '../src/render/decals.ts'

const L = TUNING.battle.look, MAX = TUNING.battle.sailHp
const hullOnly = (hull: number, hullMax = 12) => ({ hull, hullMax, sailHp: [] as number[] })

describe('the look', () => {
  it('no scorch on a whole hull; more marks as the hull empties (never fewer); all of them and the burnt ones at 0', () => {
    expect(damageLook(hullOnly(12), false)).toEqual({ scorch: 0, burnt: false, sails: [], rips: [] })
    let last = 0
    for (let h = 11; h >= 0; h--) { const n = damageLook(hullOnly(h), false).scorch; expect(n).toBeGreaterThanOrEqual(last); expect(n).toBeGreaterThan(0); last = n }
    expect(damageLook(hullOnly(0), false)).toMatchObject({ scorch: L.scorchMax, burnt: true })
    expect(damageLook(hullOnly(6), true).burnt).toBe(true); expect(damageLook(hullOnly(6), false).burnt).toBe(false)
  })
  it('sails: whole at full points, torn with rips (more as it loses points), lost at 0', () => {
    const l = damageLook({ hull: 5, hullMax: 5, sailHp: [MAX, MAX - 1, 0] }, false)
    expect(l.sails).toEqual(['whole', 'torn', 'lost']); expect(l.rips[0]).toBe(0); expect(l.rips[1]).toBeGreaterThan(0); expect(l.rips[1]).toBeLessThanOrEqual(L.rips); expect(l.rips[2]).toBe(0)
  })
  it('lookKey changes exactly when the look changes', () => {
    const a = damageLook(hullOnly(6), false)
    expect(lookKey(damageLook(hullOnly(6), false))).toBe(lookKey(a)); expect(lookKey(damageLook(hullOnly(5), false))).not.toBe(lookKey(a)); expect(lookKey(damageLook(hullOnly(6), true))).not.toBe(lookKey(a))
  })
  it('the look of a saved and reloaded fight is the same (it is made from the saved points)', () => {
    const f = newDuel(3, 'pirateMedium'), p = shipOf(f, 'pir:0')!
    p.stats.hull = 4; p.stats.sailHp[0] = 1; p.fire = 5
    const g = decodeFightState(encodeFight(f))!, q = shipOf(g, 'pir:0')!
    expect(damageLook(q.stats, q.fire !== undefined)).toEqual(damageLook(p.stats, p.fire !== undefined))
    const snap = lookOf(p); p.stats.hull = 1; expect(snap.stats.hull).toBe(4) // (lookOf is a copy: the show keeps the old look)
  })
})

describe('where the marks are', () => {
  it('scorch spots: n per side, the same for the same seed and id, others for another id; inside the hull\'s length and up its side; the first ones stay when n grows', () => {
    const fp = MODEL_FOOTPRINTS['ship-medium']!, a = scorchSpots(1, 'you', 'ship-medium', 4)
    expect(a).toHaveLength(8); expect(a.filter((s) => s.side === 1)).toHaveLength(4)
    expect(scorchSpots(1, 'you', 'ship-medium', 4)).toEqual(a); expect(scorchSpots(1, 'pir:0', 'ship-medium', 4)).not.toEqual(a)
    for (const s of a) { expect(s.z).toBeGreaterThan(fp.min[2]); expect(s.z).toBeLessThan(fp.max[2]); expect(s.y).toBeGreaterThanOrEqual(0.8); expect(s.y).toBeLessThanOrEqual(2); expect(s.size).toBeGreaterThanOrEqual(L.scorchSize[0]); expect(s.size).toBeLessThanOrEqual(L.scorchSize[1]) }
    const b = scorchSpots(1, 'you', 'ship-medium', 6)
    expect(b.filter((s) => s.side === 1).slice(0, 4)).toEqual(a.filter((s) => s.side === 1))
  })
  it('rip spots: on the sail\'s face, fixed by seed, id and sail', () => {
    const r = ripSpots(2, 'pir:0', 1, 3)
    expect(r).toHaveLength(3); expect(ripSpots(2, 'pir:0', 1, 3)).toEqual(r); expect(ripSpots(2, 'pir:0', 0, 3)).not.toEqual(r)
    for (const s of r) { expect(s.u).toBeGreaterThanOrEqual(0.2); expect(s.u).toBeLessThanOrEqual(0.8); expect(s.v).toBeGreaterThanOrEqual(0.2); expect(s.v).toBeLessThanOrEqual(0.8) }
  })
})

describe('a lost sail comes down toward the deck (sailFoot)', () => {
  it('the foot is the lowest edge of either face, above the node height; undefined for an unknown part', () => {
    for (const name of ['sail-a', 'sail-b']) {
      const sh = SHIP_SAILS[name]!, low = Math.min(...sh.aft.map((p) => p[0]), ...sh.fore.map((p) => p[0]))
      expect(sailFoot(name, 3)).toBeCloseTo(3 + low, 9); expect(sailFoot(name, 0)!).toBeLessThan(sh.y)
    }
    expect(sailFoot('sail-a', 0)).toBeCloseTo(0.33, 9); expect(sailFoot('sail-b', 0)).toBeCloseTo(0.37, 9)
    expect(sailFoot('flag-a', 1)).toBeUndefined()
  })
})
