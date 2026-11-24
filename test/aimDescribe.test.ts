// Q497 (Pavel 2026-11-20): each action in the targeting panel says what it will do, with the numbers of the moment (src/sim/aimDescribe.ts).
import { describe, expect, it } from 'vitest'
import { describeEntry } from '../src/sim/aimDescribe.ts'
import { coolOf, newDuel, shipOf, type Poses } from '../src/sim/fight.ts'
import type { AimCtx, AimUi } from '../src/sim/aimUi.ts'
import type { StripId } from '../src/sim/aimUi.ts'
import { newHoldList } from '../src/sim/holdList.ts'
import { TUNING } from '../src/sim/tuning.ts'

const poses: Poses = { 'you:0': { x: 0, z: 0, heading: 0 }, 'pir:0': { x: 30, z: 0, heading: 0 } }
const name = (p: string): string => p.toUpperCase()
/** `entry` = a strip row, or one of the four actions (Q637: 'brace' / 'patch' are Defence's choices, 'hail' / 'yield' Interact's). */
const ui = (entry: StripId | 'brace' | 'patch' | 'hail' | 'yield', part: 'hull' | 'sails' | 'gun' | 'crew' = 'hull', ammo: 'round' | 'chain' = 'round'): AimUi =>
  ({ actor: 'you:0', target: { ship: 'pir:0', part }, entry: entry === 'brace' || entry === 'patch' ? 'defence' : entry === 'hail' || entry === 'yield' ? 'interact' : entry, defence: entry === 'patch' ? 'patch' : 'brace', interact: entry === 'yield' ? 'yield' : 'hail', ammo, confirm: false, ask: newHoldList(), hold: 0, latch: false, out: newHoldList() })
const at = (f = newDuel(1, 'pirateMedium')): AimCtx => ({ f, poses, grid: [] })

describe('the action descriptions', () => {
  it('Back to the helm says the panel is left and the fight runs on (before the first shot: nothing has happened)', () => {
    expect(describeEntry(at(), ui('leave'), name)).toMatch(/fight runs on/)
    expect(describeEntry({ ...at(), fightOn: false }, ui('leave'), name)).toMatch(/nothing has happened yet/)
  })
  it('Patch says how much hull it mends, from what to what, and its cooldown; nothing to mend at a whole hull', () => {
    const c = at(), me = shipOf(c.f, 'you:0')!
    expect(describeEntry(c, ui('patch'), name)).toMatch(/nothing to mend/)
    me.stats.hull = me.stats.hullMax - 5
    const t = describeEntry(c, ui('patch'), name)
    expect(t).toContain(`Mends ${TUNING.battle.patchHull} hull (${me.stats.hull} to ${me.stats.hull + TUNING.battle.patchHull})`)
    expect(t).toContain(`${Math.round(coolOf(me, 'patch'))} s`)
    me.stats.hull = me.stats.hullMax - 1
    expect(describeEntry(c, ui('patch'), name)).toContain(`Mends 1 hull (${me.stats.hullMax - 1} to ${me.stats.hullMax})`)
  })
  it('Brace says how long it lasts and how much it cuts, with the pirate\'s present chance at the hull', () => {
    const t = describeEntry(at(), ui('brace'), name)
    expect(t).toContain(`For ${TUNING.battle.braceFor} s`); expect(t).toContain(`${TUNING.battle.braceCut} points`); expect(t).toMatch(/\d+ % becomes \d+ %/)
  })
  it('Cannons says the hit chance at the chosen part and what a hit does, per part and ammunition', () => {
    const c = at(), pir = shipOf(c.f, 'pir:0')!
    const hull = describeEntry(c, ui('cannons', 'hull'), name)
    expect(hull).toMatch(/^\d+ % chance to hit their hull\./); expect(hull).toContain(`(${pir.stats.hull} to ${pir.stats.hull - TUNING.battle.hullDamage})`); expect(hull).toContain('lucky hit')
    expect(describeEntry(c, ui('cannons', 'hull', 'chain'), name)).not.toContain('lucky hit')
    expect(describeEntry(c, ui('cannons', 'sails'), name)).toContain('A lost sail slows them')
    expect(describeEntry(c, ui('cannons', 'crew'), name)).toContain(`(${pir.stats.crew} to ${pir.stats.crew - 1})`)
    expect(describeEntry(c, ui('cannons', 'gun'), name)).toContain('silences one of their guns')
    const far: AimCtx = { ...c, poses: { ...poses, 'pir:0': { x: 500, z: 0, heading: 0 } } }
    expect(describeEntry(far, ui('cannons', 'hull'), name)).toMatch(/^Aim at their hull\./)
  })
  it('Hail gives the surrender chance; Yield says what giving up costs; no acting ship = nothing', () => {
    expect(describeEntry(at(), ui('hail'), name)).toMatch(/\d+ % chance they lower their flag/)
    expect(describeEntry(at(), ui('yield'), name)).toMatch(/take your lumber, your supplies/)
    expect(describeEntry({ ...at(), coins: 41 }, ui('yield'), name)).toContain('50 % of your coins (20)')
    expect(describeEntry(at(), { ...ui('patch'), actor: 'nobody' }, name)).toBe('')
  })
})
