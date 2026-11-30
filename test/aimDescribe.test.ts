// Q497 (Pavel 2026-11-20): each action in the targeting panel says what it will do, with the numbers of the moment (src/sim/aimDescribe.ts).
import { describe, expect, it } from 'vitest'
import { describeEntry } from '../src/sim/aimDescribe.ts'
import { aimChance, coolOf, newDuel, shipOf, type Poses } from '../src/sim/fight.ts'
import type { AimCtx, AimUi } from '../src/sim/aimUi.ts'
import type { StripId } from '../src/sim/aimUi.ts'
import { newHoldList } from '../src/sim/holdList.ts'
import { TUNING } from '../src/sim/tuning.ts'
import { describeText } from '../src/content/battle.ts'
import { ammoDef } from '../src/sim/weapons.ts'
import { gunsTotal, hailChance } from '../src/sim/fightRules.ts'
import { yieldCoins, yieldShareOf } from '../src/sim/purse.ts'

const poses: Poses = { 'you:0': { x: 0, z: 0, heading: 0 }, 'pir:0': { x: 30, z: 0, heading: 0 } }
const name = (p: string): string => p.toUpperCase()
/** `entry` = a strip row, or one of the four actions (Q637: 'brace' / 'patch' are Defence's choices, 'hail' / 'yield' Interact's). */
const ui = (entry: StripId | 'brace' | 'patch' | 'hail' | 'yield', part: 'hull' | 'sails' | 'gun' | 'crew' = 'hull', ammo: 'round' | 'chain' = 'round'): AimUi =>
  ({ actor: 'you:0', target: { ship: 'pir:0', part }, entry: entry === 'brace' || entry === 'patch' ? 'defence' : entry === 'hail' || entry === 'yield' ? 'interact' : entry, defence: entry === 'patch' ? 'patch' : 'brace', interact: entry === 'yield' ? 'yield' : 'hail', ammo, confirm: false, ask: newHoldList(), hold: 0, latch: false, out: newHoldList() })
/** Seconds as the panel shows them (src/sim/aimDescribe.ts: whole, or one decimal under 10). */
const secs = (s: number): string => (Math.ceil(s * 10 - 1e-9) / 10).toFixed(1) // (Q797: one decimal, rounded up like the countdowns)
const at = (f = newDuel(1, 'pirateMedium')): AimCtx => ({ f, poses, grid: [] })

describe('the action descriptions', () => {
  it('Back to the helm says the panel is left and the fight runs on (before the first shot: nothing has happened)', () => {
    expect(describeEntry(at(), ui('leave'), name)).toContain(describeText('leave'))
    expect(describeEntry({ ...at(), fightOn: false }, ui('leave'), name)).toContain(describeText('leaveBefore'))
  })
  it('Patch says how much hull it mends, from what to what, and its cooldown; nothing to mend at a whole hull', () => {
    const c = at(), me = shipOf(c.f, 'you:0')!
    expect(describeEntry(c, ui('patch'), name)).toContain(describeText('patchFull'))
    me.stats.hull = me.stats.hullMax - 5
    const t = describeEntry(c, ui('patch'), name)
    const h0 = me.stats.hull, n0 = TUNING.battle.patchHull
    expect(t).toContain(describeText('patch', { n: n0, from: h0, to: h0 + n0, cool: secs(coolOf(me, 'patch')) }))
    me.stats.hull = me.stats.hullMax - 1
    expect(describeEntry(c, ui('patch'), name)).toContain(describeText('patch', { n: 1, from: me.stats.hullMax - 1, to: me.stats.hullMax, cool: secs(coolOf(me, 'patch')) }))
  })
  it('Brace says how long it lasts and how much it cuts, with the pirate\'s present chance at the hull', () => {
    const c = at(), t = describeEntry(c, ui('brace'), name), me = shipOf(c.f, 'you:0')!
    const foe = shipOf(c.f, 'pir:0')!, now = aimChance(c.f, foe.id, me.id, 'hull', 'round', poses)!
    expect(t).toContain(describeText('braceNow', { s: secs(TUNING.battle.braceFor), cut: TUNING.battle.braceCut, cool: secs(coolOf(me, 'brace')), now, ex: Math.max(TUNING.battle.hitMin, now - TUNING.battle.braceCut) }))
  })
  it('Cannons says the hit chance at the chosen part and what a hit does, per part and ammunition', () => {
    const c = at(), pir = shipOf(c.f, 'pir:0')!
    const hull = describeEntry(c, ui('cannons', 'hull'), name)
    const pct = aimChance(c.f, 'you:0', 'pir:0', 'hull', 'round', poses)!
    expect(hull.startsWith(describeText('shotChance', { pct, part: 'hull' }))).toBe(true)
    expect(hull).toContain(describeText('shotHullCrit', { d: TUNING.battle.hullDamage, c: TUNING.battle.critDamage, from: pir.stats.hull, to: pir.stats.hull - TUNING.battle.hullDamage}))
    const chainD = ammoDef('chain').hullDamage // (no lucky hit: the plain line)
    expect(describeEntry(c, ui('cannons', 'hull', 'chain'), name)).toContain(describeText('shotHull', { d: chainD, from: pir.stats.hull, to: Math.max(0, pir.stats.hull - chainD) }))
    expect(describeEntry(c, ui('cannons', 'sails'), name)).toContain(describeText('shotSails', { d: 1, hp: TUNING.battle.sailHp }))
    expect(describeEntry(c, ui('cannons', 'crew'), name)).toContain(describeText('shotCrew', { from: pir.stats.crew, to: pir.stats.crew - 1, m: TUNING.battle.crewLostMorale }))
    expect(describeEntry(c, ui('cannons', 'gun'), name)).toContain(describeText('shotGun', { from: gunsTotal(pir.stats), to: gunsTotal(pir.stats) - 1 }))
    const far: AimCtx = { ...c, poses: { ...poses, 'pir:0': { x: 500, z: 0, heading: 0 } } }
    expect(describeEntry(far, ui('cannons', 'hull'), name).startsWith(describeText('shotNoChance', { part: 'hull' }))).toBe(true)
  })
  it('Hail gives the surrender chance; Yield says what giving up costs; no acting ship = nothing', () => {
    const c = at(), me = shipOf(c.f, 'you:0')!, pir = shipOf(c.f, 'pir:0')!
    expect(describeEntry(c, ui('hail'), name)).toContain(describeText('hail', { pct: hailChance(pir.stats, true, 0), cool: secs(coolOf(me, 'hail')) }))
    const share = Math.round(yieldShareOf(me.skills.fighter) * 100)
    expect(describeEntry(c, ui('yield'), name)).toContain(describeText('yield', { pct: share, n: 0 }))
    expect(describeEntry({ ...c, coins: 41 }, ui('yield'), name)).toContain(describeText('yield', { pct: share, n: yieldCoins(41, me.skills.fighter) }))
    expect(describeEntry(at(), { ...ui('patch'), actor: 'nobody' }, name)).toBe('')
  })
})
