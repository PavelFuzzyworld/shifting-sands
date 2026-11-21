// Q497: the weapon table (src/sim/weapons.ts): numbers from TUNING, guns per side of every ship, the strip's entries, the ammunition.
import { describe, expect, it } from 'vitest'
import { BATTLE_TEXT } from '../src/content/battle.ts'
import { HULLS } from '../src/sim/hulls.ts'
import { TUNING } from '../src/sim/tuning.ts'
import { AMMOS, ENTRIES, ammoDef, gunsOn, isWeapon, needsTarget, weaponDef, weaponsOf } from '../src/sim/weapons.ts'

describe('the cannons', () => {
  it('every number is positive and sane, and comes from TUNING.battle.cannon (a getter: a change shows)', () => {
    const w = weaponDef('cannons')
    expect(w.reload).toBeGreaterThan(0); expect(w.max).toBeGreaterThan(w.min); expect(w.speed).toBeGreaterThan(0)
    expect(w).toMatchObject({ near: 25, max: 90, farMul: 0.35, parts: ['hull', 'sails', 'gun', 'crew'] }); expect('arc' in w).toBe(false); expect('mounts' in w).toBe(false) // (Pavel 2026-11-20: no firing sides; the zone is src/sim/fightGeometry.ts cannonZone)
    expect(TUNING.battle.endOn).toBe(0.6)
    const was = TUNING.battle.cannon.max; TUNING.battle.cannon.max = 120
    try { expect(weaponDef('cannons').max).toBe(120) } finally { TUNING.battle.cannon.max = was }
  })
  it('the words exist', () => { const w = weaponDef('cannons'); expect(BATTLE_TEXT[w.name]).toBeTruthy(); for (const a of AMMOS) expect(BATTLE_TEXT[ammoDef(a).name]).toBeTruthy() })
})

describe('the ammunition', () => {
  it('round shot is the plain table (crits allowed); chain shot: sails up, hull / guns / crew down, a whole sail, 1 hull, slower reload, no crit', () => {
    const r = ammoDef('round'), c = ammoDef('chain')
    expect(r.chance).toEqual({ hull: 0, sails: 0, gun: 0, crew: 0 }); expect(r.crits).toBe(true); expect(r.reloadMul).toBe(1)
    expect(c.chance).toEqual({ hull: -30, sails: 20, gun: -10, crew: -10 }); expect(c.sailDamage).toBe(TUNING.battle.sailHp); expect(c.hullDamage).toBe(1); expect(c.reloadMul).toBe(1.1); expect(c.crits).toBe(false)
  })
})

describe('guns per side', () => {
  it('every armed ship has one gun a side (Q497: one gun spot per side); the unarmed have none', () => {
    for (const v of ['shipSmall', 'ship', 'shipLarge'] as const) { expect(gunsOn('player', 'port', v)).toBe(1); expect(gunsOn('player', 'starboard', v)).toBe(1) }
    expect(gunsOn('player', 'port', 'sailboat')).toBe(0)
    for (const k of ['pirateSmall', 'pirateMedium', 'pirateLarge'] as const) { expect(gunsOn(k, 'port')).toBe((HULLS[k].guns ?? []).length / 2); expect(gunsOn(k, 'starboard')).toBe(gunsOn(k, 'port')) }
  })
  it('weaponsOf: the cannons when a ship has a gun on some side; nothing for the sailboat', () => {
    expect(weaponsOf('player', 'ship')).toEqual(['cannons']); expect(weaponsOf('pirateMedium')).toEqual(['cannons']); expect(weaponsOf('player', 'sailboat')).toEqual([])
  })
})

describe('the strip', () => {
  it('one entry per weapon, then Brace, Patch, Hail, Yield; only weapons take a target', () => {
    expect(ENTRIES).toEqual(['cannons', 'brace', 'patch', 'hail', 'yield'])
    expect(ENTRIES.filter(needsTarget)).toEqual(['cannons']); expect(ENTRIES.filter(isWeapon)).toEqual(['cannons'])
  })
})
