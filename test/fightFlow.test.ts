// Q497: the small decisions main.ts makes around a fight (src/sim/fightFlow.ts), from the review of 94d8699.
import { describe, expect, it } from 'vitest'
import { aimChance, act, cannonShare, cannonTotal, decodeFightState, encodeFight, newDuel, reloadOf, shipOf, type FightAction, type Poses } from '../src/sim/fight.ts'
import { aimTakesInput, beginResolve, hullKept, mayDo, otherPiratesMayHunt } from '../src/sim/fightFlow.ts'
import { settleAll } from '../src/sim/fightSave.ts'

const near: Poses = { 'you:0': { x: 0, z: 0, heading: 0 }, 'pir:0': { x: 30, z: 0, heading: 0 } }
const fire: FightAction = { ship: 'you:0', kind: 'fire', weapon: 'cannons', ammo: 'round', target: 'pir:0', part: 'hull' }

describe('a fight is settled once (the loss scene must not restart on a Cross press)', () => {
  it('beginResolve is true the first time and false after; the panel stops reading input meanwhile', () => {
    const F = { resolving: false }
    expect(aimTakesInput(F)).toBe(true)
    expect(beginResolve(F)).toBe(true)
    expect(aimTakesInput(F)).toBe(false)
    expect(beginResolve(F)).toBe(false); expect(beginResolve(F)).toBe(false); expect(F.resolving).toBe(true)
  })
})

describe('the hull the player keeps', () => {
  it('an escape keeps the hull the fight left, a Patch counts, a loss is whole again', () => {
    const f = newDuel(1, 'pirateMedium'), me = shipOf(f, 'you:0')!
    me.stats.hull = Math.floor(me.stats.hullMax / 2)
    const hurt = hullKept(f, 99)
    expect(hurt).toBe(me.stats.hull) // (not the 99 the caller had)
    me.stats.hull += 3; expect(hullKept(f, 99)).toBe(hurt + 3)
    f.over = { winner: null, how: 'escaped', fates: { 'you:0': 'escaped', 'pir:0': 'in' } }; me.status = 'escaped'
    expect(settleAll(f).escaped).toBe(true); expect(hullKept(f, 99)).toBe(hurt + 3)
    f.over = { winner: 'enemy', how: 'sunk', fates: { 'you:0': 'sunk', 'pir:0': 'in' } }
    expect(hullKept(f, 1)).toBe(me.stats.hullMax)
  })
  it('falls back to the current hull when the player is not in the fight', () => {
    const f = newDuel(1, 'pirateMedium'); f.ships = f.ships.filter((s) => s.id !== 'you:0')
    expect(hullKept(f, 7)).toBe(7)
  })
})

describe('an action begins a fight only when it can be done', () => {
  it('a refused first shot (reloading, too far, too far ahead) does not begin it; a good one does', () => {
    const f = newDuel(1, 'pirateMedium')
    expect(mayDo(false, f, fire, near)).toBe(true)
    expect(mayDo(false, f, fire, { ...near, 'pir:0': { x: 200, z: 0, heading: 0 } })).toBe(false) // out of range
    expect(mayDo(false, f, fire, { ...near, 'pir:0': { x: 0, z: -30, heading: 0 } })).toBe(false) // dead ahead
    shipOf(f, 'you:0')!.reload = 5
    expect(mayDo(false, f, fire, near)).toBe(false) // reloading
    expect(mayDo(false, f, fire, near, { fightCooldowns: true })).toBe(true) // (Q586 seam: the dev override)
  })
  it('Brace, Patch and Yield need a fight that is already on', () => {
    const f = newDuel(1, 'pirateMedium'), brace: FightAction = { ship: 'you:0', kind: 'brace' }
    expect(mayDo(false, f, brace, near)).toBe(false); expect(mayDo(true, f, brace, near)).toBe(true)
    expect(mayDo(false, f, { ship: 'you:0', kind: 'yield' }, near)).toBe(false)
  })
})

describe('other pirates', () => {
  it('do not hunt while a fight is on, and hunt as before without one', () => {
    expect(otherPiratesMayHunt(true, false, true)).toBe(false)
    expect(otherPiratesMayHunt(true, false, false)).toBe(true)
    expect(otherPiratesMayHunt(false, false, false)).toBe(false)
    expect(otherPiratesMayHunt(true, true, false)).toBe(false)
  })
})

describe('the dust of a reloaded fight', () => {
  it('a decoded fight has dust 0 (the caller sets it); the first shot then uses the dust it is given', () => {
    const f = decodeFightState(encodeFight(newDuel(1, 'pirateMedium')))!
    expect(f.dust).toBe(0)
    const clear = aimChance(f, 'you:0', 'pir:0', 'hull', 'round', near)!
    f.dust = 1
    expect(aimChance(f, 'you:0', 'pir:0', 'hull', 'round', near)!).toBeLessThan(clear)
    expect(act(f, fire, near).ok).toBe(true)
  })
})

describe('the Cannons bar fills from empty to full for either ammunition', () => {
  it('right after a chain shot the bar is empty, not below zero, and it fills to 1 as the reload runs out', () => {
    const f = newDuel(1, 'pirateMedium'), me = shipOf(f, 'you:0')!
    expect(cannonShare(me)).toBe(1)
    for (const ammo of ['round', 'chain'] as const) {
      me.reload = 0
      expect(act(f, { ...fire, ammo }, near).ok).toBe(true)
      expect(cannonShare(me)).toBeCloseTo(0, 5)
      me.reload *= 0.5; expect(cannonShare(me)).toBeCloseTo(0.5, 5)
      me.reload = 0; expect(cannonShare(me)).toBe(1)
    }
    expect(cannonTotal(me)).toBeGreaterThanOrEqual(0)
  })
  it('a resumed fight (no stored total) never goes below 0 or above 1', () => {
    const me = shipOf(newDuel(1, 'pirateMedium'), 'you:0')!
    me.reload = reloadOf(me, 'chain') // (longer than the round's: the old bar went negative)
    expect(cannonShare(me)).toBeGreaterThanOrEqual(0); expect(cannonShare(me)).toBeLessThanOrEqual(1)
  })
})

describe('yielding is not being sunk (Pavel 2026-11-20)', () => {
  it('a player who strikes their colours loses without the wake and keeps the hull the fight left; a sunk player wakes', () => {
    const f = newDuel(1, 'pirateMedium'), me = shipOf(f, 'you:0')!
    me.stats.hull = 4; me.status = 'struck'
    f.over = { winner: 'enemy', how: 'yielded', fates: { 'you:0': 'struck', 'pir:0': 'in' } }
    const y = settleAll(f)
    expect(y.lose).toBe(true); expect(y.yielded).toBe(true); expect(y.wake).toBe(false); expect(hullKept(f, 99)).toBe(4)
    me.status = 'sunk'; f.over = { winner: 'enemy', how: 'sunk', fates: { 'you:0': 'sunk', 'pir:0': 'in' } }
    const s = settleAll(f)
    expect(s.yielded).toBe(false); expect(s.wake).toBe(true)
  })
})
