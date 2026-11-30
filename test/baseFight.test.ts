// Q772 S2: the pirate base as a ship of the fight (src/sim/fight.ts baseShip, namedIds.ts BASE_SHIP_ID): walls and guns only, all-round fire, never strikes, no Hail / Patch / Brace, sunk at once at 0, unbreakable while a named ship sails, its save, and the odds against it.
import { describe, expect, it } from 'vitest'
import { act, aimChance, baseShip, canDo, decodeFightState, encodeFight, newFight, playerShip, reasonText, shipOf, sideChoice, stepFight, strikeNow, type Fight, type Poses } from '../src/sim/fight.ts'
import { fightOdds } from '../src/sim/fightOdds.ts'
import { targetsOf } from '../src/sim/fightRules.ts'
import { BASE_SHIP_ID, isBaseShipId, neverStrikes } from '../src/sim/namedIds.ts'
import { TUNING } from '../src/sim/tuning.ts'
import type { Vessel } from '../src/sim/vessel.ts'

const duel = (vessel: Vessel, seed = 1, base = baseShip()): Fight => newFight(seed, [playerShip(vessel), base])
// the player 60 m west of the base, heading north (the base lies abeam: the base's own heading does not matter)
const at = (dx: number, heading = 0): Poses => ({ 'you:0': { x: 0, z: 0, heading }, [BASE_SHIP_ID]: { x: dx, z: 0, heading: 2.3 } })
const FIRE = { ship: 'you:0', kind: 'fire', weapon: 'cannons', ammo: 'round', target: BASE_SHIP_ID, part: 'hull' } as const

describe('the base ship', () => {
  it('has the id base:0, is on the enemy side, and never strikes (like a named ship)', () => {
    expect(isBaseShipId(BASE_SHIP_ID)).toBe(true); expect(isBaseShipId('pir:0')).toBe(false)
    expect(neverStrikes(BASE_SHIP_ID)).toBe(true); expect(neverStrikes('pir:1100')).toBe(true); expect(neverStrikes('pir:3')).toBe(false)
    const b = baseShip()
    expect(b.id).toBe('base:0'); expect(b.side).toBe('enemy'); expect(b.who).toBe('base'); expect(b.ai).toBe(true)
  })
  it('walls and guns only: the tuning hull and 2 guns a side, no sails, no crew, speed 0, its own reload', () => {
    const b = baseShip()
    expect(b.stats.hull).toBe(TUNING.base.hull); expect(b.stats.hullMax).toBe(24)
    expect(b.stats.guns).toEqual({ port: 2, starboard: 2 }); expect(b.stats.sailHp).toEqual([]); expect(b.stats.crewMax).toBe(0)
    expect(b.baseSpeed).toBe(0); expect(b.baseReload).toBe(TUNING.base.reload)
    expect(targetsOf(b.stats)).toEqual(['hull', 'gun'])
    expect(baseShip({ hull: 10, guns: { port: 1, starboard: 0 } }).stats).toMatchObject({ hull: 10, guns: { port: 1, starboard: 0 }, gunsMax: { port: 2, starboard: 2 } })
  })
  it('fires all round: any bearing is in the zone, only the range limits it', () => {
    for (const heading of [0, Math.PI / 2, Math.PI, -Math.PI / 2]) { // the base is dead ahead / astern of the player here; for the BASE the player lies anywhere
      const f = duel('ship'), P: Poses = { 'you:0': { x: 0, z: 0, heading }, [BASE_SHIP_ID]: { x: 50, z: 0, heading } }
      expect(canDo(f, { ship: BASE_SHIP_ID, kind: 'fire', weapon: 'cannons', ammo: 'round', target: 'you:0', part: 'hull' }, P)).toEqual({ ok: true, makesHostile: false })
    }
    const f = duel('ship')
    expect(canDo(f, { ship: BASE_SHIP_ID, kind: 'fire', weapon: 'cannons', ammo: 'round', target: 'you:0', part: 'hull' }, at(TUNING.battle.cannon.max + 5))).toMatchObject({ ok: false, reason: 'outOfRange' })
  })
  it('an ordinary ship still has its bow and stern limits', () => {
    const f = duel('ship')
    expect(canDo(f, FIRE, at(50, 0))).toMatchObject({ ok: true }) // (the base abeam: east of a ship heading north)
    expect(canDo(f, FIRE, { 'you:0': { x: 0, z: 0, heading: Math.PI / 2 }, [BASE_SHIP_ID]: { x: -50, z: 0, heading: 0 } })).toMatchObject({ ok: false, reason: 'tooAhead' })
  })
  it('always shows the beam: the aim never gets a bow or stern rake, whatever way it is drawn', () => {
    const f = duel('ship')
    const chance = (h: number): number | undefined => aimChance(f, 'you:0', BASE_SHIP_ID, 'hull', 'round', { 'you:0': { x: 0, z: 0, heading: 0 }, [BASE_SHIP_ID]: { x: 50, z: 0, heading: h } })
    expect(chance(0)).toBeDefined(); expect(new Set([0, 1, 2, 3, Math.PI].map(chance)).size).toBe(1)
  })
  it('no Patch, no Brace, no Hail against it; no Hail or Yield choice of its own (it fights on at any morale)', () => {
    const f = duel('ship'), b = shipOf(f, BASE_SHIP_ID)!
    expect(canDo(f, { ship: BASE_SHIP_ID, kind: 'brace' }, at(50)).ok).toBe(false); expect(canDo(f, { ship: BASE_SHIP_ID, kind: 'patch' }, at(50)).ok).toBe(false)
    expect(canDo(f, { ship: 'you:0', kind: 'hail', target: BASE_SHIP_ID }, at(50))).toMatchObject({ ok: false })
    b.stats.hull = 1; b.stats.morale = 0 // (nearly gone and no morale: a pirate would strike or Brace)
    expect(sideChoice(f, BASE_SHIP_ID, at(50))).toMatchObject({ kind: 'fire' })
    expect(strikeNow(f)).toEqual([])
    expect(b.status).toBe('in')
  })
  it('unbreakable while a named ship sails: no shot can be aimed, the reason is the YAML line, a ball already flying does nothing', () => {
    const f = duel('ship', 1, baseShip({ immune: true })), P = at(50)
    const can = canDo(f, FIRE, P)
    expect(can).toEqual({ ok: false, reason: 'unbreakable' })
    expect(reasonText('unbreakable')).toBe('Its walls hold while its ships sail') // (the YAML's asterisks mark Claude's words and are stripped at load)
    expect(act(f, FIRE, P).ok).toBe(false)
    const g = duel('ship'); expect(act(g, FIRE, P).ok).toBe(true) // (the same shot at a breakable base)
    const ball = g.flying[0]!; ball.hit = true; ball.damage = 5; ball.part = 'hull'
    shipOf(g, BASE_SHIP_ID)!.immune = true // (the last named ship still sails again, e.g. a reload with a book that says so)
    stepFight(g, 10, P)
    expect(shipOf(g, BASE_SHIP_ID)!.stats.hull).toBe(TUNING.base.hull)
  })
  it('hull 0 = sunk at once: no fire, no burn countdown, and the fight is won', () => {
    const f = duel('ship'), P = at(50), b = shipOf(f, BASE_SHIP_ID)!
    b.stats.hull = 2
    act(f, FIRE, P); const ball = f.flying.find((s) => s.from === 'you:0')!; ball.hit = true; ball.damage = 3; ball.crit = false
    const ev = stepFight(f, 10, { ...P })
    expect(b.stats.hull).toBe(0); expect(b.status).toBe('sunk'); expect(b.fire).toBeUndefined()
    expect(ev.some((e) => e.kind === 'fire')).toBe(false); expect(ev.some((e) => e.kind === 'sunk' && e.ship === BASE_SHIP_ID)).toBe(true)
    expect(f.over).toMatchObject({ winner: 'player', how: 'sunk' })
  })
  it('the guns can be silenced (a side at a time) and the base falls silent at 0 guns (no gun ready, the fight goes on)', () => {
    const f = duel('ship'), b = shipOf(f, BASE_SHIP_ID)!
    b.stats.guns = { port: 0, starboard: 0 }
    expect(canDo(f, { ship: BASE_SHIP_ID, kind: 'fire', weapon: 'cannons', ammo: 'round', target: 'you:0', part: 'hull' }, at(50))).toMatchObject({ ok: false, reason: 'noGun' })
    expect(f.over).toBeUndefined()
  })
  it('saves and reads back (v2): who base only with the id base:0; immune is not saved', () => {
    const f = duel('shipLarge', 5, baseShip({ hull: 17, guns: { port: 2, starboard: 1 }, immune: true })); act(f, { ...FIRE, ship: 'you:0' } as never, at(50))
    const text = encodeFight(f), back = decodeFightState(text)!
    expect(back).toBeDefined(); const b = shipOf(back, BASE_SHIP_ID)!
    expect(b.who).toBe('base'); expect(b.stats.hull).toBe(17); expect(b.stats.guns).toEqual({ port: 2, starboard: 1 }); expect(b.immune).toBeUndefined()
    expect(encodeFight(back)).toBe(text)
    const o = JSON.parse(text) as { ships: { id: string; who: string }[] }
    const swap = (fn: (s: { id: string; who: string }) => void): string | undefined => { const c = JSON.parse(text) as typeof o; fn(c.ships[1]!); return JSON.stringify(c) }
    expect(decodeFightState(swap((s) => { s.id = 'pir:0' }))).toBeUndefined() // (who base with another id)
    expect(decodeFightState(swap((s) => { s.who = 'pirateSmall' }))).toBeUndefined() // (the base id with another who)
  })
})

describe('the odds against the base (frozen at a broadside, 20 seeds x 30 runs per tier)', () => {
  const win = (v: Vessel): number => { let sum = 0; for (let seed = 1; seed <= 20; seed++) sum += fightOdds(duel(v, seed), at(60), 'player', 30).win; return sum / 20 }
  // Measured with hull 24, 2 guns a side, reload 16 (Pavel 2026-11-30): T2 about 3 %, T3 about 17 %, T4 about 78 % (reload 11 gave 0 / 3 / 58 %).
  it('the large ship (T4) beats the base most of the time, the medium one (T3) now and then, the small one (T2) hardly ever', () => {
    const t2 = win('shipSmall'), t3 = win('ship'), t4 = win('shipLarge')
    expect(t4).toBeGreaterThan(0.65); expect(t4).toBeLessThan(0.9); expect(t3).toBeGreaterThan(0.08); expect(t3).toBeLessThan(0.3)
    expect(t3).toBeLessThan(t4); expect(t2).toBeLessThanOrEqual(t3)
  })
})
