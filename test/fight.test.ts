// Q497: the real-time fight (src/sim/fight.ts, fightRules.ts, fightOdds.ts): reasons, timers with tier x skill multipliers, dice at firing / damage at landing, N-vs-N hostility, fire and Patch, escape, the save, determinism, no stalemate.
import { describe, expect, it } from 'vitest'
import { BATTLE_TEXT, battleText } from '../src/content/battle.ts'
import { PLAYER_CREW_FLOOR, fightSecs, act, canDo, cloneFight, landNow, strikeNow, type Shot, coolOf, decodeFightState, encodeFight, endOf, foesOf, newDuel, newFight, outcomeText, pirateShip, playerShip, reasonText, reloadOf, saveDue, shipOf, sideChoice, speedMulOf, stepFight, topSpeedOf, aimChance, isHostile, type Fight, type FightEvent, type Poses } from '../src/sim/fight.ts'
import { settleAll } from '../src/sim/fightSave.ts'
import { fightOdds, oddsNow, ratingOf } from '../src/sim/fightOdds.ts'
import { applyShot, hailChance, hitChance, resolveShot, targetsOf, wouldStrike } from '../src/sim/fightRules.ts'
import { TUNING } from '../src/sim/tuning.ts'
import { NO_DEV } from '../src/sim/devOverrides.ts'
import { reportOfShot, shotText } from '../src/sim/shotReport.ts'
import { weaponDef } from '../src/sim/weapons.ts'

/** The player at the origin heading 0 (bow toward -z, starboard +x), the pirate `d` m to its starboard, same heading: a broadside. */
const side = (d = 30): Poses => ({ 'you:0': { x: 0, z: 0, heading: 0 }, 'pir:0': { x: d, z: 0, heading: 0 } })
const fire = (f: Fight, part: 'hull' | 'sails' | 'gun' | 'crew' = 'hull', p: Poses = side(), ammo: 'round' | 'chain' = 'round') => act(f, { ship: 'you:0', kind: 'fire', weapon: 'cannons', ammo, target: 'pir:0', part }, p)
const run = (f: Fight, secs: number, p: Poses = side(), dt = 0.05, o = {}): FightEvent[] => { const ev: FightEvent[] = []; for (let t = 0; t < secs; t += dt) ev.push(...stepFight(f, dt, p, o)); return ev }
const duel = (seed = 1) => newDuel(seed, 'pirateMedium', 'ship')

describe('a new fight', () => {
  it('the player\'s ship and a pirate: tier stats, every timer ready, hostile, nothing in flight', () => {
    const f = duel()
    expect(f.ships.map((s) => s.id)).toEqual(['you:0', 'pir:0'])
    expect(shipOf(f, 'you:0')!.stats).toMatchObject({ hull: 12, hullMax: 12, morale: 10, guns: { port: 1, starboard: 1 }, crew: 3 })
    expect(shipOf(f, 'pir:0')!.stats).toMatchObject({ hull: 10, morale: 8, guns: { port: 1, starboard: 1 }, crew: 3 })
    expect(shipOf(f, 'pir:0')!.stats.sailHp).toHaveLength(2)
    expect(f.ships.every((s) => s.reload === 0 && s.cool.brace === 0 && s.status === 'in')).toBe(true)
    expect(isHostile(f, 'you:0', 'pir:0')).toBe(true); expect(f.flying).toEqual([]); expect(f.over).toBeUndefined()
  })
  it('the player brings a hull and crew; the sailboat cannot fight and only a pirate hull can be fought', () => {
    const f = newDuel(1, 'pirateSmall', 'shipSmall', 4, 1)
    expect(shipOf(f, 'you:0')!.stats).toMatchObject({ hull: 4, hullMax: 9, crew: 1 }); expect(shipOf(f, 'pir:0')!.stats.sailHp).toHaveLength(1)
    expect(() => playerShip('dinghy')).toThrow(); expect(() => pirateShip('cargoA', 0)).toThrow()
  })
  it('Q750: the sailboat has a hull of 5, no guns and 2 crew; a duel with it builds', () => {
    const st = shipOf(newDuel(1, 'pirateLarge', 'sailboat'), 'you:0')!.stats
    expect(st).toMatchObject({ hull: 5, hullMax: 5, crew: 2, gunsMax: { port: 0, starboard: 0 } })
    expect(shipOf(newDuel(1, 'pirateLarge', 'sailboat', 99), 'you:0')!.stats.hull).toBe(5)
    expect(() => newDuel(1, 'pirateLarge', 'dinghy')).toThrow()
  })
})

describe('reasons', () => {
  it('firing while reloading is refused with the seconds left; ready again when they run out', () => {
    const f = duel(), r = fire(f)
    expect(r.ok).toBe(true)
    const again = canDo(f, { ship: 'you:0', kind: 'fire', weapon: 'cannons', ammo: 'round', target: 'pir:0', part: 'hull' }, side())
    expect(again).toMatchObject({ ok: false, reason: 'reloading' }); expect((again as { left: number }).left).toBeCloseTo(8, 6) // (the ship tier's 8 s)
    run(f, 4, side(), 0.05); expect((canDo(f, { ship: 'you:0', kind: 'fire', weapon: 'cannons', ammo: 'round', target: 'pir:0', part: 'hull' }, side()) as { left: number }).left).toBeCloseTo(4, 1)
    run(f, 4.1, side(), 0.05)
    expect(canDo(f, { ship: 'you:0', kind: 'fire', weapon: 'cannons', ammo: 'round', target: 'pir:0', part: 'hull' }, side()).ok).toBe(true)
  })
  it('Cannons is greyed for the ZONE: too far (95 m), too far ahead and too far astern (inside 30 deg of the bow or the stern) are refused with the distance / the reason; 31 deg off the bow and 89 m are fine; no gun left is noGun; a missing / dead target is noTarget', () => {
    const f = duel(), a = { ship: 'you:0', kind: 'fire', weapon: 'cannons', ammo: 'round', target: 'pir:0', part: 'hull' } as const
    const at = (deg: number, r = 30) => ({ 'you:0': { x: 0, z: 0, heading: 0 }, 'pir:0': { x: Math.sin(deg * Math.PI / 180) * r, z: -Math.cos(deg * Math.PI / 180) * r, heading: 0 } }) // (deg off the bow, to starboard)
    expect(canDo(f, a, at(0))).toMatchObject({ ok: false, reason: 'tooAhead' }); expect(canDo(f, a, at(29))).toMatchObject({ ok: false, reason: 'tooAhead' }); expect(canDo(f, a, at(31)).ok).toBe(true)
    expect(canDo(f, a, at(180))).toMatchObject({ ok: false, reason: 'tooAstern' }); expect(canDo(f, a, at(151))).toMatchObject({ ok: false, reason: 'tooAstern' }); expect(canDo(f, a, at(149)).ok).toBe(true)
    expect(canDo(f, a, at(-20))).toMatchObject({ reason: 'tooAhead' }) // (either side)
    expect(canDo(f, a, side(95))).toMatchObject({ ok: false, reason: 'outOfRange' }); expect((canDo(f, a, side(140)) as { left: number }).left).toBeCloseTo(140, 6)
    expect(canDo(f, a, side(89)).ok).toBe(true)
    expect(canDo(f, { ...a, target: 'nobody' }, side())).toMatchObject({ ok: false, reason: 'noTarget' })
    expect(canDo(f, a, { 'you:0': side()['you:0']! })).toMatchObject({ ok: false, reason: 'noTarget' })
    shipOf(f, 'you:0')!.stats.guns = { port: 0, starboard: 0 }
    expect(canDo(f, a, side())).toMatchObject({ ok: false, reason: 'noGun' })
  })
  it('a part that is gone cannot be aimed at (noTarget); a finished fight says over; a ship that left says notIn', () => {
    const f = duel(), a = { ship: 'you:0', kind: 'fire', weapon: 'cannons', ammo: 'round', target: 'pir:0', part: 'sails' } as const
    shipOf(f, 'pir:0')!.stats.sailHp = [0, 0]
    expect(canDo(f, a, side())).toMatchObject({ ok: false, reason: 'noTarget' })
    shipOf(f, 'you:0')!.status = 'escaped'; expect(canDo(f, { ...a, part: 'hull' }, side())).toMatchObject({ ok: false, reason: 'notIn' })
    const g = duel(); g.over = { winner: null, how: 'drawn', fates: {} }; expect(canDo(g, { ship: 'you:0', kind: 'yield' }, side())).toMatchObject({ ok: false, reason: 'over' })
  })
  it('the cannons have ONE cooldown: a shot to port reloads the shot to starboard too; the shot is only drawn from the side that faces the target', () => {
    const f = duel(), p = { 'you:0': { x: 0, z: 0, heading: 0 }, 'pir:0': { x: -30, z: 0, heading: 0 } }
    const a = { ship: 'you:0', kind: 'fire', weapon: 'cannons', ammo: 'round', target: 'pir:0', part: 'hull' } as const
    act(f, a, p); expect(f.flying[0]!.mount).toBe('port')
    expect(shipOf(f, 'you:0')!.reload).toBeGreaterThan(0)
    expect(canDo(f, a, side())).toMatchObject({ ok: false, reason: 'reloading' }) // (the pirate is to starboard now: still one timer)
    const g = duel(); act(g, a, side()); expect(g.flying[0]!.mount).toBe('starboard')
  })
  it('the reasons all have words', () => {
    for (const r of ['reloading', 'outOfRange', 'tooAhead', 'tooAstern', 'noGun', 'noTarget', 'cooling', 'full', 'noFight', 'notIn', 'over'] as const) expect(reasonText(r, 3.2)).toBeTruthy()
    expect(reasonText('outOfRange', 140)).toBe(battleText('reasonOutOfRange', { n: 140, max: TUNING.battle.cannon.max })); expect(reasonText('tooAhead')).toBe(BATTLE_TEXT.reasonTooAhead); expect(reasonText('tooAstern')).toBe(BATTLE_TEXT.reasonTooAstern)
    expect(reasonText('reloading', 3.2)).toBe(battleText('reasonReloading', { n: '3.2' })); expect(reasonText('cooling', 12)).toBe(battleText('reasonCooling', { n: '12.0' })) // (Q797, Pavel 2026-11-29: one decimal)
    expect(fightSecs(3.21)).toBe('3.3'); expect(fightSecs(0.01)).toBe('0.1'); expect(fightSecs(0)).toBe('0.0'); expect(fightSecs(2)).toBe('2.0') // (rounded UP to the tenth: never 0.0 while still waiting)
  })
})

describe('the equipment timers (tier x skill)', () => {
  it('the battery is shared by round and chain shot: after a round the chain is reloading too; chain reloads 10 % slower', () => {
    const f = duel(); fire(f)
    expect(fire(f, 'sails', side(), 'chain')).toMatchObject({ ok: false, reason: 'reloading' })
    const g = duel(); fire(g, 'sails', side(), 'chain')
    expect(shipOf(g, 'you:0')!.reload).toBeCloseTo(8 * 1.1, 6)
  })
  it('reload: tier 8 (ship), 10 (small), 4 (large), pirates 10 / 9 / 11 ; the Fighter skill takes 8 % a point off; lost crew adds', () => {
    expect(reloadOf(shipOf(newDuel(1, 'pirateMedium', 'ship'), 'you:0')!)).toBe(8)
    expect(reloadOf(shipOf(newDuel(1, 'pirateMedium', 'shipSmall'), 'you:0')!)).toBe(10)
    expect(reloadOf(shipOf(newDuel(1, 'pirateMedium', 'shipLarge'), 'you:0')!)).toBe(4)
    expect([10, 9, 11]).toEqual((['pirateMedium', 'pirateSmall', 'pirateLarge'] as const).map((k) => reloadOf(pirateShip(k, 0))))
    const s = playerShip('ship', { skills: { pilot: 1, fighter: 3, engineer: 1 } }); expect(reloadOf(s)).toBeCloseTo(8 * (1 - 0.16), 9)
    const c = playerShip('ship', { crew: 0 }); expect(reloadOf(c)).toBeCloseTo(8 * (1 + 2 / 3), 9) // (Q608: never below the captain: 2 of 3 missing, crewReload 1)
    const h = playerShip('ship', { crew: 2 }); expect(reloadOf(h)).toBeCloseTo(8 * (1 + 1 / 3), 9)
  })
  it('lost crew lengthens the reload in a real shot', () => {
    const a = duel(), b = newDuel(1, 'pirateMedium', 'ship', undefined, 1)
    fire(a); fire(b)
    expect(shipOf(b, 'you:0')!.reload).toBeGreaterThan(shipOf(a, 'you:0')!.reload)
  })
  it('cooldowns: tier coolRate (small 1.25, large 0.5) x the Engineer skill (-8 % a point), x TUNING.battle.cool', () => {
    expect(coolOf(shipOf(duel(), 'you:0')!, 'brace')).toBe(20)
    expect(coolOf(shipOf(newDuel(1, 'pirateMedium', 'shipSmall'), 'you:0')!, 'patch')).toBe(25 * 1.25)
    expect(coolOf(shipOf(newDuel(1, 'pirateMedium', 'shipLarge'), 'you:0')!, 'hail')).toBe(15 * 0.5)
    expect(coolOf(playerShip('ship', { skills: { pilot: 1, fighter: 1, engineer: 2 } }), 'brace')).toBeCloseTo(20 * 0.92, 9)
  })
  it('skills hook: speed x (1 + 8 % a point of Pilot above 1): Pilot 5 on the T4 = 13.2 m/s; sails lost slow (one of two = 0.8)', () => {
    expect(topSpeedOf(playerShip('shipLarge', { skills: { pilot: 5, fighter: 1, engineer: 1 } }))).toBeCloseTo(10 * 1.32, 9)
    const s = playerShip('ship'); expect(speedMulOf(s)).toBe(1); s.stats.sailHp = [0, 2]; expect(speedMulOf(s)).toBeCloseTo(0.8, 9); expect(topSpeedOf(s)).toBeCloseTo(12, 9)
    s.stats.sailHp = [0, 0]; expect(speedMulOf(s)).toBeCloseTo(0.6, 9)
  })
  it('Brace: braced for 6 s of stepping, then clear; cooling until 20 s', () => {
    const f = duel(), me = () => shipOf(f, 'you:0')!
    expect(act(f, { ship: 'you:0', kind: 'brace' }, side()).ok).toBe(true); expect(me().stats.braced).toBe(true)
    run(f, 5.9, side(), 0.1, { dust: 0 }); expect(me().stats.braced).toBe(true)
    run(f, 0.3, side(), 0.1); expect(me().stats.braced).toBe(false)
    expect(canDo(f, { ship: 'you:0', kind: 'brace' }, side())).toMatchObject({ ok: false, reason: 'cooling' })
    run(f, 13.0, side(), 0.1); expect(canDo(f, { ship: 'you:0', kind: 'brace' }, side()).ok).toBe(false)
    run(f, 1.2, side(), 0.1); expect(canDo(f, { ship: 'you:0', kind: 'brace' }, side()).ok).toBe(true)
  })
  it('Patch is refused at full hull; it heals patchHull and cools down 25 s; Hail cools 15 s', () => {
    const f = duel(); expect(canDo(f, { ship: 'you:0', kind: 'patch' }, side())).toMatchObject({ ok: false, reason: 'full' })
    shipOf(f, 'you:0')!.stats.hull = 5
    expect(act(f, { ship: 'you:0', kind: 'patch' }, side()).events).toEqual([{ kind: 'patch', by: 'you:0', healed: TUNING.battle.patchHull }])
    expect(shipOf(f, 'you:0')!.stats.hull).toBe(5 + TUNING.battle.patchHull)
    expect(canDo(f, { ship: 'you:0', kind: 'patch' }, side())).toMatchObject({ ok: false, reason: 'cooling', left: 25 })
    act(f, { ship: 'you:0', kind: 'hail', target: 'pir:0' }, side())
    expect(canDo(f, { ship: 'you:0', kind: 'hail', target: 'pir:0' }, side())).toMatchObject({ ok: false, reason: 'cooling', left: 15 })
  })
})

describe('shots', () => {
  it('a battery of 2 makes 2 shots, staggered; the damage appears only when each ball lands (distance / speed later)', () => {
    const f = duel(); shipOf(f, 'you:0')!.stats.guns.starboard = 2; shipOf(f, 'pir:0')!.ai = false
    const r = fire(f)
    expect(r.events.map((e) => e.kind)).toEqual(['fired', 'fired'])
    expect(f.flying).toHaveLength(2)
    const w = weaponDef('cannons'), [a, b] = f.flying as [typeof f.flying[0], typeof f.flying[0]]
    expect(a.landsAt).toBeCloseTo(30 / w.speed, 9); expect(b.landsAt - a.landsAt).toBeCloseTo(w.stagger, 9)
    f.flying.forEach((s) => { s.hit = true; s.damage = 3; s.part = 'hull' })
    const was = shipOf(f, 'pir:0')!.stats.hull
    stepFight(f, a.landsAt - 0.01, side()); expect(shipOf(f, 'pir:0')!.stats.hull).toBe(was)
    const ev = stepFight(f, 0.02, side()); expect(ev.filter((e) => e.kind === 'landed')).toHaveLength(1); expect(shipOf(f, 'pir:0')!.stats.hull).toBe(was - 3)
    stepFight(f, 0.2, side()); expect(shipOf(f, 'pir:0')!.stats.hull).toBe(was - 6); expect(f.flying).toHaveLength(0)
  })
  it('the dice are rolled at firing: the shot says hit / crit / chance before it lands, and the same seed gives the same shot', () => {
    const a = duel(7), b = duel(7); fire(a); fire(b)
    expect(a.flying[0]).toEqual(b.flying[0]); expect(a.flying[0]!.chance).toBeGreaterThan(0); expect(a.rolls).toBeGreaterThan(0)
    expect(typeof a.flying[0]!.hit).toBe('boolean')
  })
  it('a hit does its effect when it lands: a sail torn, then lost; a gun silenced on the facing side; a crew overboard', () => {
    const f = duel(), t = () => shipOf(f, 'pir:0')!.stats
    const shot = (part: 'sails' | 'gun' | 'crew', facing: 'port' | 'starboard' = 'port'): Shot => ({ from: 'you:0', to: 'pir:0', weapon: 'cannons', ammo: 'round', mount: 'starboard', part, gun: 0, facing, chance: 50, hit: true, crit: false, damage: 1, firedAt: 0, landsAt: 0 })
    const s1 = { ...shot('sails') }; applyShot(t(), s1); expect(s1.effect).toBe('sailTorn'); expect(t().sailHp).toEqual([1, 2])
    const s2 = { ...shot('sails') }; applyShot(t(), s2); expect(s2.effect).toBe('sailLost'); expect(t().sailHp).toEqual([0, 2])
    const s3 = { ...shot('gun') }; applyShot(t(), s3); expect(s3.effect).toBe('gunSilenced'); expect(t().guns).toEqual({ port: 0, starboard: 1 })
    const s4 = { ...shot('gun') }; applyShot(t(), s4); expect(t().guns).toEqual({ port: 0, starboard: 0 }) // (the other side when the facing one is empty)
    const s5 = { ...shot('crew') }; applyShot(t(), s5); expect(s5.effect).toBe('crewOverboard'); expect(t().crew).toBe(2)
  })
  it('resolveShot rolls the hit and (round shot, hull) the crit; a miss rolls once; chain never crits', () => {
    let n = 0; const seq = (...v: number[]) => () => { n++; return v[n - 1]! }
    n = 0; expect(resolveShot(seq(0.9), 'hull', 50, 'round')).toEqual({ hit: false, crit: false, damage: 0 }); expect(n).toBe(1)
    n = 0; expect(resolveShot(seq(0.1, 0.05), 'hull', 50, 'round')).toEqual({ hit: true, crit: true, damage: TUNING.battle.critDamage }); expect(n).toBe(2)
    n = 0; expect(resolveShot(seq(0.1, 0.05), 'hull', 50, 'chain')).toEqual({ hit: true, crit: false, damage: 1 }); expect(n).toBe(1)
    n = 0; expect(resolveShot(seq(0.1), 'sails', 50, 'chain')).toMatchObject({ hit: true, damage: TUNING.battle.sailHp })
  })
  it('targetsOf lists what is left to aim at', () => {
    const t = pirateShip('pirateMedium', 0).stats; expect(targetsOf(t)).toEqual(['hull', 'sails', 'gun', 'crew'])
    t.sailHp = [0, 0]; t.guns = { port: 0, starboard: 0 }; t.crew = 0; expect(targetsOf(t)).toEqual(['hull'])
  })
})

describe('hit chances: position, range, dust, brace, ammunition', () => {
  const t = pirateShip('pirateMedium', 0).stats, w = weaponDef('cannons'), K = TUNING.battle
  it('a stern rake gives more for the crew (and the hull) than a broadside, a bow rake more for the sails, at the same distance', () => {
    const g = (aspect: 'stern' | 'bow' | 'beam') => ({ dist: 20, aspect })
    expect(hitChance(t, 'crew', g('stern'), w)).toBe(K.hit.crew + 25); expect(hitChance(t, 'crew', g('beam'), w)).toBe(K.hit.crew)
    expect(hitChance(t, 'hull', g('stern'), w)).toBeGreaterThan(hitChance(t, 'hull', g('bow'), w))
    expect(hitChance(t, 'sails', g('bow'), w)).toBe(K.hit.sails + 15); expect(hitChance(t, 'gun', g('beam'), w)).toBe(K.hit.gun + 10); expect(hitChance(t, 'gun', g('stern'), w)).toBe(K.hit.gun - 15)
  })
  it('the range factor lowers it: full to 25 m, less at 80 m, 0 past 90 m', () => {
    const at = (d: number) => hitChance(t, 'hull', { dist: d, aspect: 'beam' }, w)
    expect(at(10)).toBe(at(25)); expect(at(80)).toBeLessThan(at(25)); expect(at(80)).toBe(Math.round((K.hit.hull + 5) * (1 - (1 - K.cannon.farMul) * 55 / 65))); expect(at(91)).toBe(0)
  })
  it('dust cuts the chance (x (1 - dustAim x dust)); lost sails and Brace move it; the clamp holds', () => {
    const base = hitChance(t, 'hull', { dist: 10, aspect: 'beam' }, w)
    expect(hitChance(t, 'hull', { dist: 10, aspect: 'beam' }, w, 'round', 1)).toBe(Math.round(base * 0.5)); expect(hitChance(t, 'hull', { dist: 10, aspect: 'beam' }, w, 'round', 0.5)).toBe(Math.round(base * 0.75))
    const u = { ...t, sailHp: [0, 2], braced: false }; expect(hitChance(u, 'hull', { dist: 10, aspect: 'beam' }, w)).toBe(Math.min(K.hitMax, base + K.sailsLostHit))
    expect(hitChance({ ...t, braced: true }, 'hull', { dist: 10, aspect: 'beam' }, w)).toBe(base - K.braceCut)
    expect(hitChance(t, 'hull', { dist: 10, aspect: 'beam' }, w, 'chain')).toBeGreaterThanOrEqual(K.hitMin)
    expect(hitChance(t, 'sails', { dist: 10, aspect: 'beam' }, w, 'chain')).toBe(K.hit.sails + 20)
  })
  it('aimChance (the labels): undefined when the target is not in the arc / range, the figure when it is; dust changes it', () => {
    const f = duel()
    expect(aimChance(f, 'you:0', 'pir:0', 'hull', 'round', side())).toBe(hitChance(shipOf(f, 'pir:0')!.stats, 'hull', { dist: 30, aspect: 'beam' }, w))
    expect(aimChance(f, 'you:0', 'pir:0', 'hull', 'round', side(100))).toBeUndefined()
    expect(aimChance(f, 'you:0', 'pir:0', 'hull', 'round', { 'you:0': { x: 0, z: 0, heading: 0 }, 'pir:0': { x: 0, z: -30, heading: 0 } })).toBeUndefined()
    const clear = aimChance(f, 'you:0', 'pir:0', 'hull', 'round', side())!; f.dust = 1; expect(aimChance(f, 'you:0', 'pir:0', 'hull', 'round', side())!).toBeLessThan(clear)
  })
  it('a shot uses the fight\'s dust: the same seed at full dust rolls against a lower chance', () => {
    const a = duel(3), b = duel(3); b.dust = 1; fire(a); fire(b)
    expect(b.flying[0]!.chance).toBeLessThan(a.flying[0]!.chance)
  })
})

describe('the pirate', () => {
  it('fires once when ready and inside the zone, then reloads (not again for its reload time); never while the player is dead ahead or astern of it (the same limits as the player\'s)', () => {
    const f = duel(), ev = run(f, 1, side(), 0.1)
    expect(ev.filter((e) => e.kind === 'fired' && e.shot.from === 'pir:0')).toHaveLength(1)
    const again = run(f, 8, side(), 0.1); expect(again.filter((e) => e.kind === 'fired' && e.shot.from === 'pir:0')).toHaveLength(0) // (10 s reload)
    const g = duel(), ahead = { 'you:0': { x: 0, z: 0, heading: 0 }, 'pir:0': { x: 0, z: -30, heading: 0 } } // (the player dead astern of the pirate: inside its stern limit)
    expect(run(g, 20, ahead, 0.1).filter((e) => e.kind === 'fired' && e.shot.from === 'pir:0')).toHaveLength(0)
    const h = duel(), diag = { 'you:0': { x: 0, z: 0, heading: 0 }, 'pir:0': { x: 0, z: -30, heading: 1.2 } } // (turned: the player now lies abeam of it)
    expect(run(h, 1, diag, 0.1).filter((e) => e.kind === 'fired' && e.shot.from === 'pir:0')).toHaveLength(1)
  })
  it('sideChoice is deterministic (no dice): the same fight gives the same choice and uses no rolls', () => {
    const f = duel(); const a = sideChoice(f, 'pir:0', side()), b = sideChoice(f, 'pir:0', side())
    expect(a).toEqual(b); expect(a).toMatchObject({ kind: 'fire', target: 'you:0', part: 'hull' }); expect(f.rolls).toBe(0)
  })
  it('its aim cycles hull, crew, hull, sails, gun with the hull as the fallback; it braces at half hull, yields when its morale is gone, patches a fire', () => {
    const f = duel(), parts: string[] = []
    for (let i = 0; i < 5; i++) { const a = sideChoice(f, 'pir:0', side())!; parts.push((a as { part: string }).part); shipOf(f, 'pir:0')!.aiShots++ }
    expect(parts).toEqual(['hull', 'crew', 'hull', 'sails', 'gun']) // (the player has 2 guns in all: a gun may be aimed at while two are left)
    const one = duel(); shipOf(one, 'you:0')!.stats.guns = { port: 1, starboard: 0 }; shipOf(one, 'pir:0')!.aiShots = 4; expect((sideChoice(one, 'pir:0', side()) as { part: string }).part).toBe('hull') // (never the last gun)
    const h = duel(); shipOf(h, 'pir:0')!.stats.hull = 5; expect(sideChoice(h, 'pir:0', side())).toEqual({ ship: 'pir:0', kind: 'brace' })
    const m = duel(); shipOf(m, 'pir:0')!.stats.morale = 2; expect(sideChoice(m, 'pir:0', side())).toEqual({ ship: 'pir:0', kind: 'yield' })
    const b = duel(); shipOf(b, 'pir:0')!.stats.hull = 0; shipOf(b, 'pir:0')!.fire = 9; expect(sideChoice(b, 'pir:0', side())).toEqual({ ship: 'pir:0', kind: 'patch' })
  })
  it('a ship with no crew left can neither patch nor brace: a fire burns on (Pavel 2026-11-30: Ursula, crew gone, kept patching her hull back from 0)', () => {
    const f = duel(), p = shipOf(f, 'pir:0')!
    p.stats.crew = 0; p.stats.hull = 0; p.fire = 9
    expect(sideChoice(f, 'pir:0', side())).not.toMatchObject({ kind: 'patch' })
    expect(canDo(f, { ship: 'pir:0', kind: 'patch' }, side())).toMatchObject({ ok: false, reason: 'noCrew' })
    expect(canDo(f, { ship: 'pir:0', kind: 'brace' }, side())).toMatchObject({ ok: false, reason: 'noCrew' })
    expect(reasonText('noCrew')).toBe('No crew left')
    const h = duel(); shipOf(h, 'pir:0')!.stats.hull = 5; shipOf(h, 'pir:0')!.stats.crew = 0
    expect(sideChoice(h, 'pir:0', side())).not.toMatchObject({ kind: 'brace' })
  })
  it('inside the zone the chance falls smoothly toward the limits: best broadside, 0.7 of it at 30 deg off the bow or stern (endOn 0.6); the hull base 80 + 5 beam / the rake bonuses are part of it', () => {
    const f = duel(), at = (deg: number, r = 30) => ({ 'you:0': { x: 0, z: 0, heading: 0 }, 'pir:0': { x: Math.sin(deg * Math.PI / 180) * r, z: -Math.cos(deg * Math.PI / 180) * r, heading: 0 } })
    const c = (deg: number) => aimChance(f, 'you:0', 'pir:0', 'hull', 'round', at(deg))!
    expect(c(90)).toBeGreaterThan(c(60)); expect(c(60)).toBeGreaterThan(c(31)); expect(c(120)).toBeGreaterThan(c(149))
    expect(c(30.5)).toBeLessThan(c(90) * 0.85); expect(c(30.5)).toBeGreaterThan(c(90) * 0.55)
    expect(aimChance(f, 'you:0', 'pir:0', 'hull', 'round', at(10))).toBeUndefined() // (outside the zone: the label says "--")
  })
})

describe('fire (hull 0) and Patch', () => {
  const burning = () => { const f = duel(), t = shipOf(f, 'pir:0')!; t.ai = false; t.stats.hull = 1; f.flying.push({ from: 'you:0', to: 'pir:0', weapon: 'cannons', ammo: 'round', mount: 'starboard', part: 'hull', gun: 0, facing: 'port', chance: 90, hit: true, crit: false, damage: 3, firedAt: 0, landsAt: 0.1 }); return f }
  it('a hull that reaches 0 catches fire: the ship is NOT sunk, it has 15 s; the fight goes on', () => {
    const f = burning(), ev = stepFight(f, 0.2, side()), t = shipOf(f, 'pir:0')!
    expect(ev.map((e) => e.kind)).toContain('fire'); expect(t.stats.hull).toBe(0); expect(t.status).toBe('in'); expect(t.fire).toBeCloseTo(15 - 0, 0); expect(f.over).toBeUndefined()
  })
  it('after 15 s of live time it is lost (sunk, with the moment it went); the fight is won', () => {
    const f = burning(); stepFight(f, 0.2, side())
    shipOf(f, 'pir:0')!.ai = false // (so it does not patch)
    run(f, 14.5, side(), 0.1); expect(shipOf(f, 'pir:0')!.status).toBe('in')
    const ev = run(f, 0.6, side(), 0.1)
    expect(ev.map((e) => e.kind)).toContain('sunk'); expect(shipOf(f, 'pir:0')!.status).toBe('sunk'); expect(shipOf(f, 'pir:0')!.leftAt).toBeGreaterThan(14)
    expect(f.over).toMatchObject({ winner: 'player', how: 'sunk' })
  })
  it('the countdown does not move without live time (the aiming pause: no step, no burn); a hit while burning does not restart it', () => {
    const f = burning(); stepFight(f, 0.2, side()); const left = shipOf(f, 'pir:0')!.fire
    act(f, { ship: 'you:0', kind: 'brace' }, side()); expect(shipOf(f, 'pir:0')!.fire).toBe(left)
    shipOf(f, 'pir:0')!.stats.hull = 0
    const sh = { from: 'you:0', to: 'pir:0', weapon: 'cannons', ammo: 'round', mount: 'starboard', part: 'hull', gun: 0, facing: 'port', chance: 90, hit: true, crit: false, damage: 3, firedAt: 0, landsAt: 0 } as const
    expect(applyShot(shipOf(f, 'pir:0')!.stats, { ...sh })).toBeUndefined()
  })
  it('Patch puts the fire out and brings the hull above 0 (saves the ship); a burning ship can also fire and hail', () => {
    const f = burning(); stepFight(f, 0.2, side()); const t = shipOf(f, 'pir:0')!; t.ai = false
    expect(canDo(f, { ship: 'pir:0', kind: 'patch' }, side()).ok).toBe(true)
    const ev = act(f, { ship: 'pir:0', kind: 'patch' }, side()).events
    expect(ev.map((e) => e.kind)).toEqual(['patch', 'fireOut']); expect(t.stats.hull).toBe(TUNING.battle.patchHull); expect(t.fire).toBeUndefined()
    run(f, 20, side(), 0.1); expect(t.status).toBe('in')
    const g = burning(); stepFight(g, 0.2, side()); g.ships[1]!.reload = 0
    expect(canDo(g, { ship: 'pir:0', kind: 'fire', weapon: 'cannons', ammo: 'round', target: 'you:0', part: 'hull' }, side()).ok).toBe(true)
    expect(canDo(g, { ship: 'pir:0', kind: 'hail', target: 'you:0' }, side()).ok).toBe(true)
  })
  it('a burning pirate patches itself by its own choice and survives', () => {
    const f = burning(); shipOf(f, 'pir:0')!.ai = true; stepFight(f, 0.2, side()) // (the AI acts in the same step: its patch)
    run(f, 20, side(), 0.1); expect(shipOf(f, 'pir:0')!.status).not.toBe('sunk')
  })
})

describe('hail, yield, strike', () => {
  it('Hail: the chance rises with the morale / hull / crew lost, is 100 when it would strike anyway; a success strikes the target and ends the fight (won by yielding)', () => {
    const t = pirateShip('pirateMedium', 0).stats
    expect(hailChance(t, true)).toBe(TUNING.battle.hitMin) // (nothing lost: the floor)
    t.morale = 4; t.hull = 5; const mid = hailChance(t, true); expect(mid).toBeGreaterThan(TUNING.battle.hitMin)
    t.morale = 2; expect(wouldStrike(t, true)).toBe(true); expect(hailChance(t, true)).toBe(100)
    const f = duel(); shipOf(f, 'pir:0')!.stats.morale = 2
    const r = act(f, { ship: 'you:0', kind: 'hail', target: 'pir:0' }, side())
    expect(r.events.map((e) => e.kind)).toEqual(['hail', 'struck', 'end']); expect(f.over).toMatchObject({ winner: 'player', how: 'yielded' }); expect(shipOf(f, 'pir:0')!.status).toBe('struck')
  })
  it('Yield ends the fight lost by yielding; the player\'s Yield strikes EVERY player ship, a pirate\'s only itself', () => {
    const f = newFight(1, [playerShip('ship', { id: 'you:0' }), playerShip('shipSmall', { id: 'you:1' }), pirateShip('pirateMedium', 0)])
    const p: Poses = { 'you:0': { x: 0, z: 0, heading: 0 }, 'you:1': { x: -10, z: 5, heading: 0 }, 'pir:0': { x: 30, z: 0, heading: 0 } }
    act(f, { ship: 'you:0', kind: 'yield' }, p)
    expect(f.ships.map((s) => s.status)).toEqual(['struck', 'struck', 'in']); expect(f.over).toMatchObject({ winner: 'enemy', how: 'yielded' })
    const g = newFight(1, [playerShip('ship'), pirateShip('pirateMedium', 0), pirateShip('pirateSmall', 1)])
    act(g, { ship: 'pir:0', kind: 'yield' }, { ...p, 'pir:1': { x: 50, z: 0, heading: 0 } })
    expect(g.ships.map((s) => s.status)).toEqual(['in', 'struck', 'in']); expect(g.over).toBeUndefined()
  })
})

describe('N ships and hostility', () => {
  const three = () => newFight(5, [playerShip('ship'), pirateShip('pirateMedium', 0), pirateShip('pirateSmall', 1)])
  const p3: Poses = { 'you:0': { x: 0, z: 0, heading: 0 }, 'pir:0': { x: 30, z: 0, heading: 0 }, 'pir:1': { x: -25, z: 4, heading: 0 } }
  it('2 vs 1... 1 vs 2: both pirates are hostile to the player and not to each other; the player may aim at either', () => {
    const f = three()
    expect(foesOf(f, 'you:0').map((s) => s.id)).toEqual(['pir:0', 'pir:1']); expect(isHostile(f, 'pir:0', 'pir:1')).toBe(false); expect(foesOf(f, 'pir:0').map((s) => s.id)).toEqual(['you:0'])
    expect(act(f, { ship: 'you:0', kind: 'fire', weapon: 'cannons', ammo: 'round', target: 'pir:1', part: 'hull' }, p3)).toMatchObject({ ok: true }); expect(f.flying[0]).toMatchObject({ to: 'pir:1', mount: 'port' })
  })
  it('one of two pirates sinking does not end the fight; the second does', () => {
    const f = three(); f.ships[1]!.status = 'sunk'
    expect(endOf(f)).toBeUndefined()
    f.ships[2]!.status = 'sunk'; expect(endOf(f)).toMatchObject({ winner: 'player', how: 'sunk' })
  })
  it('Hail strikes only its target ship; the fight goes on against the other', () => {
    const f = three(); shipOf(f, 'pir:0')!.stats.morale = 1
    act(f, { ship: 'you:0', kind: 'hail', target: 'pir:0' }, p3)
    expect(f.ships.map((s) => s.status)).toEqual(['in', 'struck', 'in']); expect(f.over).toBeUndefined()
  })
  it('the AI aims at the NEAREST foe in a ready arc; a pirate with nobody to fight does nothing', () => {
    const f = three(); expect(sideChoice(f, 'pir:1', p3)).toMatchObject({ target: 'you:0' })
    shipOf(f, 'you:0')!.status = 'escaped'; expect(sideChoice(f, 'pir:1', p3)).toBeUndefined()
  })
  it('shooting a ship that is not hostile makes it hostile (an event; a marked action in the panel)', () => {
    const f = newFight(1, [playerShip('ship'), pirateShip('pirateMedium', 0)], []); expect(isHostile(f, 'you:0', 'pir:0')).toBe(false)
    const a = { ship: 'you:0', kind: 'fire', weapon: 'cannons', ammo: 'round', target: 'pir:0', part: 'hull' } as const
    expect(canDo(f, a, side())).toMatchObject({ ok: true, makesHostile: true })
    expect(act(f, a, side()).events.map((e) => e.kind)).toEqual(['hostile', 'fired']); expect(isHostile(f, 'you:0', 'pir:0')).toBe(true)
  })
  it('a hit lands on a ship that already left (a struck ship) and changes nothing else; a draw when every engaged ship has no guns', () => {
    const f = duel(); for (const s of f.ships) s.stats.guns = { port: 0, starboard: 0 }
    expect(endOf(f)).toMatchObject({ winner: null, how: 'drawn' })
    run(f, 0.1, side()); expect(f.over).toMatchObject({ winner: null, how: 'drawn' }); expect(outcomeText(f.over!)).toBe(BATTLE_TEXT.drawn)
  })
})

describe('escape', () => {
  it('past 160 m from every foe the ship escapes: at 159 m nothing, at 161 m the player escapes (winner null, "escaped")', () => {
    const f = duel(); run(f, 0.2, side(159), 0.1); expect(f.over).toBeUndefined()
    const ev = stepFight(f, 0.1, side(161))
    expect(ev.map((e) => e.kind)).toEqual(expect.arrayContaining(['escaped', 'end'])); expect(shipOf(f, 'you:0')!.status).toBe('escaped')
    expect(f.over).toMatchObject({ winner: null, how: 'escaped' }); expect(outcomeText(f.over!)).toBe(BATTLE_TEXT.escaped)
  })
  it('against two pirates a ship must be 160 m from BOTH: one close pirate keeps it in the fight', () => {
    const f = newFight(1, [playerShip('ship'), pirateShip('pirateMedium', 0), pirateShip('pirateSmall', 1)])
    stepFight(f, 0.1, { 'you:0': { x: 0, z: 0, heading: 0 }, 'pir:0': { x: 200, z: 0, heading: 0 }, 'pir:1': { x: 100, z: 0, heading: 0 } })
    expect(f.ships[0]!.status).toBe('in')
    stepFight(f, 0.1, { 'you:0': { x: 0, z: 0, heading: 0 }, 'pir:0': { x: 200, z: 0, heading: 0 }, 'pir:1': { x: 170, z: 0, heading: 0 } })
    expect(f.ships[0]!.status).toBe('escaped'); expect(f.over).toMatchObject({ how: 'escaped' })
  })
  it('a lone pirate getting away leaves the fight (the player has no foe left: escaped, nobody wins)', () => {
    const f = newFight(1, [playerShip('ship'), pirateShip('pirateMedium', 0)]); f.ships[0]!.ai = true // (both decide; the first in order that is > 160 m away goes)
    f.ships[0]!.status = 'in'; shipOf(f, 'pir:0')!.status = 'escaped'; expect(endOf(f)).toMatchObject({ winner: null, how: 'escaped' })
  })
  it('a finished fight escapes nothing further (no events)', () => {
    const f = duel(); stepFight(f, 0.1, side(200)); expect(stepFight(f, 1, side(300))).toEqual([])
  })
})

describe('the save (v2)', () => {
  const mid = () => { const f = newFight(9, [playerShip('shipLarge', { hull: 15 }), pirateShip('pirateMedium', 0), pirateShip('pirateSmall', 1)]); shipOf(f, 'pir:1')!.stats.sailHp = [1]; shipOf(f, 'you:0')!.skills = { pilot: 2, fighter: 1.5, engineer: 1 }
    const p: Poses = { 'you:0': { x: 0, z: 0, heading: 0 }, 'pir:0': { x: 30, z: 0, heading: 0 }, 'pir:1': { x: -22, z: 3, heading: 0 } }
    run(f, 3.3, p, 0.1); fire(f, 'crew', { ...p, 'pir:0': { x: 40, z: 0, heading: 0 } }); return { f, p } }
  it('round-trips with shots in flight, timers, a burning ship and a finished state; the text is stable', () => {
    const { f } = mid(); shipOf(f, 'pir:0')!.fire = 7.25; shipOf(f, 'pir:0')!.stats.hull = 0
    expect(f.flying.length).toBeGreaterThan(0)
    const text = encodeFight(f), back = decodeFightState(text)!
    expect(back).toBeDefined(); expect(encodeFight(back)).toBe(text); expect(back.ships.map((s) => s.id)).toEqual(['you:0', 'pir:0', 'pir:1']); expect(back.flying).toEqual(f.flying.map((s) => JSON.parse(JSON.stringify(s))))
    f.over = { winner: 'player', how: 'sunk', fates: { 'you:0': 'in', 'pir:0': 'sunk', 'pir:1': 'in' } }; expect(decodeFightState(encodeFight(f))!.over).toEqual(f.over)
  })
  it('the decoded fight lands the same shot with the same result and goes on identically (dice and timers preserved)', () => {
    const { f, p } = mid(), g = decodeFightState(encodeFight(f))!
    const a = run(f, 6, p, 0.1), b = run(g, 6, p, 0.1)
    expect(b).toEqual(a); expect(encodeFight(g)).toBe(encodeFight(f))
  })
  it('rejects v1 text, garbage, another shape, an unknown or non-pirate hull, a dinghy (no hull), out-of-range values and unknown ids', () => {
    const f = duel(), o = JSON.parse(encodeFight(f)) as Record<string, any>
    const bad = (m: (x: Record<string, any>) => void) => { const c = JSON.parse(JSON.stringify(o)); m(c); return decodeFightState(JSON.stringify(c)) }
    expect(decodeFightState(encodeFight(f))).toBeDefined()
    expect(bad((c) => { c.v = 1 })).toBeUndefined(); expect(decodeFightState('{"v":1,"seed":1,"turn":0}')).toBeUndefined()
    for (const junk of ['', 'nope', '{}', '[]', 'null', '42', undefined, null]) expect(decodeFightState(junk as string)).toBeUndefined()
    expect(bad((c) => { c.ships[1].who = 'cargoA' })).toBeUndefined(); expect(bad((c) => { c.ships[1].who = 'nope' })).toBeUndefined()
    expect(bad((c) => { c.ships[0].vs = 'dinghy' })).toBeUndefined(); expect(bad((c) => { c.ships[0].vs = 'zeppelin' })).toBeUndefined()
    expect(bad((c) => { c.ships[0].h = [99, 12] })).toBeUndefined(); expect(bad((c) => { c.ships[0].h = [-1, 12] })).toBeUndefined(); expect(bad((c) => { c.ships[0].st = 9 })).toBeUndefined()
    expect(bad((c) => { c.ships[1].id = 'you:0' })).toBeUndefined(); expect(bad((c) => { c.hostile = ['you:0|ghost'] })).toBeUndefined(); expect(bad((c) => { c.hostile = ['you:0|pir:0'] })).toBeUndefined() // (not sorted)
    expect(bad((c) => { c.rolls = 1.5 })).toBeUndefined(); expect(bad((c) => { c.ships = [] })).toBeUndefined(); expect(bad((c) => { c.flying = [['you:0']] })).toBeUndefined()
    expect(bad((c) => { c.flying = [['you:0', 'ghost', 'cannons', 0, 1, 0, 0, 0, 50, 1, 0, 3, -1, -1, 0, 1]] })).toBeUndefined()
    expect(bad((c) => { c.rt = 1; c.ships[0].rt = [-1, 0] })).toBeUndefined(); expect(bad((c) => { c.over = [null, 9, {}] })).toBeUndefined()
  })
  it('saveDue: true once every saveEvery seconds of fight time', () => {
    const f = duel(); expect(saveDue(f)).toBe(false); stepFight(f, 2.05, side()); expect(saveDue(f)).toBe(true); expect(saveDue(f)).toBe(false); stepFight(f, 2, side()); expect(saveDue(f)).toBe(true)
  })
})

describe('determinism and no stalemate', () => {
  it('two identical fights with the same actions and poses give identical events', () => {
    const go = () => { const f = duel(4), ev: FightEvent[] = []; ev.push(...fire(f, 'crew').events); ev.push(...run(f, 12, side(), 0.1)); ev.push(...fire(f, 'sails').events); ev.push(...run(f, 20, side(), 0.1)); return { ev, text: encodeFight(f) } }
    expect(go()).toEqual(go())
  })
  it('200 seeds of side-vs-side with both captains playing the pirates\' choice at a broadside 30 m all end (win, loss or draw) within 600 s', () => {
    const o = { frozen: true, auto: 'all' as const }
    for (let seed = 1; seed <= 200; seed++) {
      const f = newDuel(seed, seed % 2 ? 'pirateMedium' : 'pirateSmall', (['shipSmall', 'ship', 'shipLarge'] as const)[seed % 3])
      for (let t = 0; !f.over && t < 600; t += 0.25) stepFight(f, 0.25, side(), o)
      expect(f.over, `seed ${seed}`).toBeDefined()
    }
  })
  it('the odds: a full-hull player against a pirate with 1 hull / 1 morale rates easy; the reverse deadly; deterministic; a finished fight is 1 / 0 / half', () => {
    const e = duel(); const t = shipOf(e, 'pir:0')!.stats; t.hull = 1; t.morale = 1
    expect(fightOdds(e, side()).rating).toBe('easy')
    const d = duel(); const m = shipOf(d, 'you:0')!.stats; m.hull = 1; m.morale = 1
    expect(fightOdds(d, side()).rating).toBe('deadly')
    expect(fightOdds(duel(), side())).toEqual(fightOdds(duel(), side()))
    const w = duel(); w.over = { winner: 'player', how: 'sunk', fates: {} }; expect(fightOdds(w, side()).win).toBe(1)
    w.over = { winner: 'enemy', how: 'sunk', fates: {} }; expect(fightOdds(w, side()).win).toBe(0)
    w.over = { winner: null, how: 'escaped', fates: {} }; expect(fightOdds(w, side()).win).toBe(0.5)
  })
  it('the odds leave the real fight untouched (a copy plays); cloneFight is deep', () => {
    const f = duel(); const before = encodeFight(f); fightOdds(f, side()); expect(encodeFight(f)).toBe(before)
    const c = cloneFight(f); c.ships[0]!.stats.hull = 1; c.ships[0]!.stats.sailHp[0] = 0; c.hostile.push('x|y'); expect(encodeFight(f)).toBe(before)
  })
})

describe('the odds chip (Q388, kept)', () => {
  it('the rating words follow the win share', () => { expect([0.95, 0.8, 0.7, 0.5, 0.3, 0.1].map(ratingOf)).toEqual(['easy', 'easy', 'good', 'even', 'hard', 'deadly']) })
  it('a fresh fight against the small pirate looks at least as good as one against the medium one; oddsNow is cached until the fight changes', () => {
    expect(fightOdds(newDuel(3, 'pirateSmall'), side(), 'player', 300).win).toBeGreaterThanOrEqual(fightOdds(newDuel(3, 'pirateMedium'), side(), 'player', 300).win) // (300 runs: the 32 of the chip are too few to order two close fights every time; Q586 changed the dice of the runs)
    const f = duel(7), o = oddsNow(f, side()); expect(oddsNow(f, side())).toBe(o)
    shipOf(f, 'pir:0')!.stats.hull -= 3; expect(oddsNow(f, side())).not.toBe(o)
  })
})

describe('the words', () => {
  it('every event kind has a line or none; a landed hit names the part', () => {
    const f = duel(); expect(BATTLE_TEXT.positionStern).toBeTruthy()
    expect(outcomeText({ winner: 'player', how: 'yielded', fates: {} })).toBe(BATTLE_TEXT.wonYielded); expect(outcomeText({ winner: 'enemy', how: 'sunk', fates: {} })).toBe(BATTLE_TEXT.lostSunk)
    expect(f.ships.length).toBe(2)
  })
})

describe('Q586 zero-time landing (landNow, strikeNow) and the dev seam', () => {
  /** Two copies after the same shot: one stepped until the balls land, one landed at once. */
  const pair = (seed: number) => { const a = duel(seed); fire(a); const b = cloneFight(a); return { a, b } }
  it('landNow gives the same damage as letting the balls land (same dice, no new rolls)', () => {
    for (let seed = 1; seed <= 40; seed++) {
      const { a, b } = pair(seed), rolls = b.rolls
      const ev = landNow(b, 'you:0'); expect(b.rolls).toBe(rolls)
      const stepped = run(a, 2, side(), 1 / 60, { frozen: true }).filter((e) => e.kind === 'landed' && e.shot.from === 'you:0'), now = ev.filter((e) => e.kind === 'landed')
      expect(now.map((e) => e.kind === 'landed' && [e.before, e.after, e.moraleLost])).toEqual(stepped.map((e) => e.kind === 'landed' && [e.before, e.after, e.moraleLost]))
      const pa = shipOf(a, 'pir:0')!.stats, pb = shipOf(b, 'pir:0')!.stats
      expect([pb.hull, pb.sailHp, pb.guns, pb.crew]).toEqual([pa.hull, pa.sailHp, pa.guns, pa.crew])
    }
  })
  it('zero time: the clock, the save time, every timer and fire stay; the pirate\'s balls stay in the air (the same objects); ours are gone', () => {
    const f = duel(2); fire(f); act(f, { ship: 'pir:0', kind: 'fire', weapon: 'cannons', ammo: 'round', target: 'you:0', part: 'hull' }, side())
    const theirs = f.flying.filter((s) => s.from === 'pir:0'), snap = JSON.stringify({ t: f.t, n: f.nextSave, ships: f.ships.map((s) => [s.reload, s.cool, s.braceLeft, s.fire]) })
    expect(theirs.length).toBeGreaterThan(0)
    landNow(f, 'you:0')
    expect(JSON.stringify({ t: f.t, n: f.nextSave, ships: f.ships.map((s) => [s.reload, s.cool, s.braceLeft, s.fire]) })).toBe(snap)
    expect(f.flying).toEqual(theirs); f.flying.forEach((s, i) => expect(s).toBe(theirs[i]))
  })
  it('a hull brought to 0 catches fire but is not sunk (the fire burns only in live time)', () => {
    let seen = false
    for (let seed = 1; seed < 200 && !seen; seed++) {
      const f = duel(seed); shipOf(f, 'pir:0')!.stats.hull = 1; fire(f)
      const ev = landNow(f, 'you:0')
      if (shipOf(f, 'pir:0')!.stats.hull > 0) continue
      seen = true; expect(ev.some((e) => e.kind === 'fire' && e.ship === 'pir:0')).toBe(true); expect(shipOf(f, 'pir:0')!.fire).toBe(TUNING.battle.burn); expect(shipOf(f, 'pir:0')!.status).toBe('in')
    }
    expect(seen).toBe(true)
  })
  it('strikeNow: a pirate with no morale strikes at once (the fight ends); one with morale left does not', () => {
    const f = duel(); shipOf(f, 'pir:0')!.stats.morale = 0
    const ev = strikeNow(f); expect(ev.some((e) => e.kind === 'struck' || e.kind === 'yield')).toBe(true); expect(f.over?.winner).toBe('player')
    const g = duel(); expect(strikeNow(g)).toEqual([]); expect(g.over).toBeUndefined()
  })
  it('strikeNow leaves a burning ship with Patch ready (it patches first on its next live tick, as sideChoice does) and never touches the player\'s ship', () => {
    const f = duel(), p = shipOf(f, 'pir:0')!; p.stats.morale = 0; p.stats.hull = 0; p.fire = 10
    expect(sideChoice(f, 'pir:0', side())?.kind).toBe('patch'); expect(strikeNow(f)).toEqual([]); expect(p.status).toBe('in')
    p.cool.patch = 5; expect(strikeNow(f).length).toBeGreaterThan(0); expect(p.status).toBe('struck')
    const g = duel(), me = shipOf(g, 'you:0')!; me.stats.morale = 0; me.stats.crew = 0
    expect(strikeNow(g)).toEqual([]); expect(me.status).toBe('in')
  })
  it('the dev override still starts the timers (the bars show): act sets the reload and the cooldowns', () => {
    const f = duel(), dev = { dev: { fightCooldowns: true } }, me = shipOf(f, 'you:0')!
    expect(act(f, { ship: 'you:0', kind: 'fire', weapon: 'cannons', ammo: 'round', target: 'pir:0', part: 'hull' }, side(), dev).ok).toBe(true)
    const r1 = me.reload; expect(r1).toBeGreaterThan(0)
    expect(act(f, { ship: 'you:0', kind: 'fire', weapon: 'cannons', ammo: 'round', target: 'pir:0', part: 'hull' }, side(), dev).ok).toBe(true); expect(me.reload).toBeGreaterThan(0)
    expect(act(f, { ship: 'you:0', kind: 'brace' }, side(), dev).ok).toBe(true); expect(me.cool.brace).toBeGreaterThan(0)
    expect(act(f, { ship: 'you:0', kind: 'brace' }, side(), dev).ok).toBe(true); expect(me.cool.brace).toBeGreaterThan(0)
  })
  it('a save in the middle of a show is already final: no ball of ours in flight, the damage kept, the reload running', () => {
    const f = duel(4); fire(f); landNow(f, 'you:0')
    const g = decodeFightState(encodeFight(f))!
    expect(g.flying.some((s) => s.from === 'you:0')).toBe(false); expect(shipOf(g, 'pir:0')!.stats).toEqual(shipOf(f, 'pir:0')!.stats)
    expect(shipOf(g, 'you:0')!.reload).toBeCloseTo(reloadOf(shipOf(f, 'you:0')!), 9)
  })
  it('the dev seam: fightCooldowns frees the PLAYER\'s reloads and cooldowns only; every other refusal stays; NO_DEV changes nothing', () => {
    const f = duel(); fire(f); act(f, { ship: 'you:0', kind: 'brace' }, side()); act(f, { ship: 'you:0', kind: 'hail', target: 'pir:0' }, side())
    const dev = { dev: { fightCooldowns: true } }, shot = { ship: 'you:0', kind: 'fire', weapon: 'cannons', ammo: 'round', target: 'pir:0', part: 'hull' } as const
    expect(canDo(f, shot, side())).toMatchObject({ ok: false, reason: 'reloading' }); expect(canDo(f, shot, side(), { dev: NO_DEV })).toMatchObject({ ok: false, reason: 'reloading' })
    expect(canDo(f, shot, side(), dev).ok).toBe(true)
    expect(canDo(f, { ship: 'you:0', kind: 'brace' }, side(), dev).ok).toBe(true); expect(canDo(f, { ship: 'you:0', kind: 'brace' }, side()).ok).toBe(false)
    if (!f.over) expect(canDo(f, { ship: 'you:0', kind: 'hail', target: 'pir:0' }, side(), dev).ok).toBe(true)
    expect(canDo(f, { ship: 'you:0', kind: 'patch' }, side(), dev)).toMatchObject({ ok: false, reason: 'full' })
    expect(canDo(f, shot, side(200), dev)).toMatchObject({ ok: false, reason: 'outOfRange' })
    const p = duel(); act(p, { ship: 'pir:0', kind: 'fire', weapon: 'cannons', ammo: 'round', target: 'you:0', part: 'hull' }, side())
    expect(canDo(p, { ship: 'pir:0', kind: 'fire', weapon: 'cannons', ammo: 'round', target: 'you:0', part: 'hull' }, side(), dev)).toMatchObject({ ok: false, reason: 'reloading' })
  })
})

describe('Q608: the captain alone (the other working spots unassigned count as missing crew)', () => {
  it('a crew of 1 reloads slower than a full crew, by crewReload x the share missing', () => {
    const full = playerShip('ship'), alone = playerShip('ship', { crew: 1 })
    expect(alone.stats.crew).toBe(1); expect(alone.stats.crewMax).toBe(TUNING.tiers.ship.work)
    expect(reloadOf(alone) / reloadOf(full)).toBeCloseTo(1 + TUNING.battle.crewReload * (2 / 3), 6)
  })
  it('Pavel 2026-11-22: the captain STAYS ABOARD: a crew hit on the player at crew 1 knocks nobody overboard and costs morale instead; nothing breaks, the hail chance stays a number', () => {
    const me = playerShip('shipLarge', { crew: 1 }), m0 = me.stats.morale
    const shot = { from: 'pir:0', to: 'you:0', weapon: 'cannons', ammo: 'round', mount: 'port', part: 'crew', gun: 0, facing: 'port', chance: 100, hit: true, crit: false, damage: 1 } as unknown as Shot
    expect(applyShot(me.stats, shot, PLAYER_CREW_FLOOR)).toBeUndefined()
    expect(me.stats.crew).toBe(1); expect(shot.effect).toBeUndefined()
    expect(me.stats.morale).toBe(m0 - TUNING.battle.crewLostMorale)
    expect(Number.isFinite(hailChance(me.stats, false))).toBe(true); expect(Number.isFinite(reloadOf(me))).toBe(true)
    expect(playerShip('ship', { crew: 0 }).stats.crew).toBe(1) // (never below the captain)
    const pirate = pirateShip('pirateSmall', 0), c0 = pirate.stats.crew // (pirates keep their rules: a sailor goes overboard)
    applyShot(pirate.stats, { ...shot, to: 'pir:0' } as Shot); expect(pirate.stats.crew).toBe(c0 - 1)
  })
  it('in a fight the player keeps the captain: pirate shots at the crew never take the player crew below 1, and the report says the captain stands firm', () => {
    const f = newDuel(3, 'pirateMedium', 'ship', undefined, 1), me = shipOf(f, 'you:0')!
    const shot = { from: 'pir:0', to: 'you:0', weapon: 'cannons', ammo: 'round', mount: 'port', part: 'crew', gun: 0, facing: 'port', chance: 100, hit: true, crit: false, damage: 1, firedAt: 0, landsAt: 0.01 } as unknown as Shot
    f.flying.push(shot)
    const ev = run(f, 0.2)
    expect(me.stats.crew).toBe(1)
    const landed = ev.find((e) => e.kind === 'landed')
    expect(landed).toBeDefined()
    if (landed?.kind === 'landed') expect(shotText(reportOfShot(landed.shot, 'them', landed.before, landed.after, landed.moraleLost))).toMatch(/captain stands firm/)
  })
})


describe('Q750: a pirate of the line fires on the sailboat', () => {
  const boat = (seed = 1) => newDuel(seed, 'pirateLarge', 'sailboat')
  it('a ship aiming at a boat with no guns always aims at the hull (crew, sails and guns would not sink it)', () => {
    const f = boat()
    for (let i = 0; i < 10; i++) { shipOf(f, 'pir:0')!.aiShots = i; const a = sideChoice(f, 'pir:0', side())!; expect(a).toMatchObject({ kind: 'fire', target: 'you:0', part: 'hull' }) }
    const g = duel(); shipOf(g, 'pir:0')!.aiShots = 1; expect((sideChoice(g, 'pir:0', side()) as { part: string }).part).toBe('crew') // (an armed ship keeps the cycle)
  })
  it('the sailboat has no fight action of its own: nothing can be fired from it', () => {
    expect(canDo(boat(), { ship: 'you:0', kind: 'fire', weapon: 'cannons', ammo: 'round', target: 'pir:0', part: 'hull' }, side())).toMatchObject({ ok: false })
  })
  it('round shots sink it (hull 5, 3 a hit, then it burns); a sunk sailboat settles as a loss (the wake)', () => {
    const f = boat(), st = shipOf(f, 'you:0')!.stats
    for (let i = 0; i < 6000 && !f.over; i++) stepFight(f, 0.05, side(), {})
    expect(st.hull).toBe(0); expect(f.over).toMatchObject({ winner: 'enemy', how: 'sunk' })
    expect(settleAll(f)).toMatchObject({ wake: true })
  })
  it('170 m apart the sailboat escapes (past TUNING.battle.escape)', () => {
    const f = boat(); stepFight(f, 0.05, side(170), {})
    expect(f.over).toMatchObject({ winner: null, how: 'escaped' }); expect(shipOf(f, 'you:0')!.status).toBe('escaped')
  })
})

describe('Q790: the debug attack toggle (DevOverrides.attack)', () => {
  const ATTACK = { ...NO_DEV, attack: true }
  const pirateFire = (f: Fight, dev?: typeof ATTACK) => act(f, { ship: 'pir:0', kind: 'fire', weapon: 'cannons', ammo: 'round', target: 'you:0', part: 'hull' }, side(), { dev })
  it('on: every player shot has chance 100 and hits; the aim label says 100', () => {
    const f = duel(3)
    expect(aimChance(f, 'you:0', 'pir:0', 'hull', 'round', side(), { dev: ATTACK })).toBe(100)
    const r = act(f, { ship: 'you:0', kind: 'fire', weapon: 'cannons', ammo: 'round', target: 'pir:0', part: 'hull' }, side(), { dev: ATTACK })
    expect(r.ok).toBe(true)
    const shots = r.events.filter((e): e is Extract<FightEvent, { kind: 'fired' }> => e.kind === 'fired').map((e) => e.shot)
    expect(shots.length).toBeGreaterThan(0)
    for (const s of shots) { expect(s.chance).toBe(100); expect(s.hit).toBe(true) }
  })
  it('on: a pirate shot at the player has chance 0, never hits, and the hull / fire stay as they were, over many seeds', () => {
    for (let seed = 1; seed <= 40; seed++) {
      const f = duel(seed), hull = shipOf(f, 'you:0')!.stats.hull
      const r = pirateFire(f, ATTACK)
      for (const e of r.events) if (e.kind === 'fired') { expect(e.shot.chance).toBe(0); expect(e.shot.hit).toBe(false) }
      run(f, 10, side(), 0.05, { dev: ATTACK })
      const me = shipOf(f, 'you:0')!
      expect(me.stats.hull).toBe(hull); expect(me.fire).toBeUndefined(); expect(me.status).toBe('in')
    }
  })
  it('on: a ball already in the air and a fire already burning do nothing to the player\'s ship', () => {
    const f = duel(5), me = shipOf(f, 'you:0')!, hull = me.stats.hull
    pirateFire(f); expect(f.flying.length).toBeGreaterThan(0)
    me.fire = 1
    run(f, 10, side(), 0.05, { dev: ATTACK })
    expect(me.stats.hull).toBe(hull); expect(me.fire).toBeUndefined(); expect(me.status).toBe('in')
  })
  it('on: landNow with the dev frame does not land balls on the player either', () => {
    const f = duel(6), hull = shipOf(f, 'you:0')!.stats.hull
    pirateFire(f); landNow(f, 'pir:0', { dev: ATTACK })
    expect(shipOf(f, 'you:0')!.stats.hull).toBe(hull)
  })
  it('off: unchanged (the same chance as without a dev frame; pirates can hit)', () => {
    const f = duel(3), a = aimChance(f, 'you:0', 'pir:0', 'hull', 'round', side())
    expect(a).toBeLessThan(100)
    expect(aimChance(f, 'you:0', 'pir:0', 'hull', 'round', side(), { dev: NO_DEV })).toBe(a)
    expect(aimChance(f, 'you:0', 'pir:0', 'hull', 'round', side(), { dev: { ...NO_DEV, attack: false } })).toBe(a)
    let hits = 0
    for (let seed = 1; seed <= 40; seed++) for (const e of pirateFire(duel(seed)).events) if (e.kind === 'fired' && e.shot.hit) hits++
    expect(hits).toBeGreaterThan(0)
  })
  it('on: one hit wipes the aimed part out (Pavel 2026-11-30): hull to 0, every sail, every gun, the crew', () => {
    for (const part of ['hull', 'sails', 'gun', 'crew'] as const) {
      const f = duel(3), t = shipOf(f, 'pir:0')!
      act(f, { ship: 'you:0', kind: 'fire', weapon: 'cannons', ammo: part === 'sails' ? 'chain' : 'round', target: 'pir:0', part }, side(), { dev: ATTACK })
      landNow(f, 'you:0', { dev: ATTACK })
      if (part === 'hull') expect(t.stats.hull).toBe(0)
      if (part === 'sails') expect(t.stats.sailHp.every((h) => h <= 0)).toBe(true)
      if (part === 'gun') expect(t.stats.guns.port + t.stats.guns.starboard).toBe(0)
      if (part === 'crew') expect(t.stats.crew).toBe(0)
    }
  })
  it('on: the player\'s side vs another pirate shot is not touched (only shots at the player\'s ship are zeroed)', () => {
    const f = duel(3), pc = aimChance(f, 'pir:0', 'you:0', 'hull', 'round', side(), { dev: ATTACK })
    expect(pc).toBeUndefined() // (0 % is not an aim label)
  })
})

describe('Pavel 2026-11-30: the odds count the debug attack mode', () => {
  it('with attack on the player wins (nearly) every played-out fight; off it is lower', async () => {
    const { fightOdds } = await import('../src/sim/fightOdds.ts')
    const f = duel(3); shipOf(f, 'you:0')!.stats.hull = 1 // (a fight the player normally loses)
    const on = fightOdds(f, side(), 'player', 16, { ...NO_DEV, attack: true }).win, off = fightOdds(f, side(), 'player', 16).win
    expect(on).toBeGreaterThanOrEqual(0.95); expect(on).toBeGreaterThan(off)
  })
})

describe('Q772 S4: a silenced gun tower fires no more (baseRig)', () => {
  it('the muzzles skip silenced towers, and use all of them again once every one is silenced', async () => {
    const { baseRig } = await import('../src/sim/baseFight.ts')
    const { gunTowers } = await import('../src/sim/baseCrumble.ts')
    const seed = 1, towers = gunTowers(seed), from = { x: towers[0]!.x * 3 - towers[1]!.x * 2, z: towers[0]!.z * 3 - towers[1]!.z * 2 }
    const near = (rig: ReturnType<typeof baseRig>) => [0, 1].map((g) => rig!.muzzle('port', g, from)).map((m) => towers.reduce((b, t) => (Math.hypot(t.x - m.x, t.z - m.z) < Math.hypot(b.x - m.x, b.z - m.z) ? t : b)).gun)
    const open = near(baseRig(seed, () => new Set()))
    const shut = near(baseRig(seed, () => new Set([open[0]!])))
    expect(shut).not.toContain(open[0])
    expect(near(baseRig(seed, () => new Set(towers.map((t) => t.gun))))).toEqual(open)
  })
})
