// Q497: the saved fight and the settlement of a finished fight (src/sim/fightSave.ts).
import { describe, expect, it } from 'vitest'
import { act, newDuel, newFight, pirateShip, playerShip, shipOf, stepFight, type Fight, type Poses } from '../src/sim/fight.ts'
import { decodeSaved, encodeSaved, endingOfFight, fightKey, hullsAfter, LOSS_PENDING, lossKey, lossPendingOf, lossReplays, settleAll, type SavedFight } from '../src/sim/fightSave.ts'
import { TUNING } from '../src/sim/tuning.ts'

const P: Poses = { 'you:0': { x: 0, z: 0, heading: 0 }, 'pir:0': { x: 30, z: 0, heading: 0 }, 'pir:1': { x: -30, z: 0, heading: 0 } }
const saved = (f: Fight): SavedFight => ({ ships: f.ships.map((s, i) => ({ id: s.id, x: 100 + i * 7.123456, z: -50, heading: 1.2345678, vx: 3, vz: -4, yawRate: 0.1 })), fight: f })
const over = (f: Fight, winner: string | null, how: 'sunk' | 'yielded' | 'drawn' | 'escaped', ...status: ('in' | 'sunk' | 'struck' | 'escaped')[]): Fight => { f.ships.forEach((s, i) => { if (status[i]) s.status = status[i]! }); f.over = { winner, how, fates: Object.fromEntries(f.ships.map((s) => [s.id, s.status])) }; return f }

describe('the save', () => {
  it('the key is battle:v2:seed<N>', () => { expect(fightKey(7)).toBe('shifting-sands:battle:v2:seed7') })
  it('Q518: the pending-loss marker (a loss with no fight behind it, so a reload during the black scene meets it again) has its own key per seed and reads only its own value', () => {
    expect(lossKey(7)).toBe('shifting-sands:loss:v1:seed7'); expect(lossKey(7)).not.toBe(lossKey(8))
    expect(lossPendingOf(LOSS_PENDING)).toBe(true)
    for (const v of [null, undefined, '', '0', 'true']) expect(lossPendingOf(v)).toBe(false)
  })
  it('review: a saved loss marker replays only in free sailing with no saved fight; anything else is stale', () => {
    expect(lossReplays(true, false, false)).toBe(true)
    expect(lossReplays(true, true, false)).toBe(false) // (a test scene)
    expect(lossReplays(true, false, true)).toBe(false) // (a saved fight is resumed, and its own loss follows)
    expect(lossReplays(false, false, false)).toBe(false)
  })
  it('round-trips the fight with every ship\'s pose, speed and yaw rate (to 0.01)', () => {
    const f = newDuel(3, 'pirateMedium'); act(f, { ship: 'you:0', kind: 'fire', weapon: 'cannons', ammo: 'chain', target: 'pir:0', part: 'sails' }, P)
    const text = encodeSaved(saved(f)), back = decodeSaved(text, 1000)!
    expect(back.fight.flying).toHaveLength(1); expect(back.ships[1]).toEqual({ id: 'pir:0', x: 107.12, z: -50, heading: 1.23, vx: 3, vz: -4, yawRate: 0.1 })
    expect(encodeSaved(back)).toBe(text)
  })
  it('rejects a v1 save, garbage, a pose outside the world, a ship without a pose, a duplicate pose, an unreadable fight', () => {
    const f = newDuel(3, 'pirateMedium'), ok = JSON.parse(encodeSaved(saved(f))) as unknown[]
    const v1 = JSON.stringify([1, 0, 0, 0, 0, 30, 0, 0, '{"v":1}'])
    expect(decodeSaved(v1, 1000)).toBeUndefined()
    for (const junk of ['', 'nope', '{}', '[]', '[2]', null, undefined]) expect(decodeSaved(junk as string, 1000)).toBeUndefined()
    expect(decodeSaved(JSON.stringify(ok), 99)).toBeUndefined() // (x = 100 > limit)
    expect(decodeSaved(JSON.stringify([2, [(ok[1] as unknown[])[0]], ok[2]]), 1000)).toBeUndefined()
    expect(decodeSaved(JSON.stringify([2, [(ok[1] as unknown[])[0], (ok[1] as unknown[])[0]], ok[2]]), 1000)).toBeUndefined()
    expect(decodeSaved(JSON.stringify([2, ok[1], '{"v":2}']), 1000)).toBeUndefined()
    expect(decodeSaved(JSON.stringify([2, [['you:0', 'x', 0, 0, 0, 0, 0], ...(ok[1] as unknown[]).slice(1)], ok[2]]), 1000)).toBeUndefined()
  })
})

describe('settling a finished fight', () => {
  it('a sunk pirate stays a wreck; a surrender is robbed (take: timber gain) or spared (let go); both nothing lost', () => {
    const a = settleAll(over(newDuel(1, 'pirateMedium'), 'player', 'sunk', 'in', 'sunk'))
    expect(a).toMatchObject({ ships: { 'pir:0': { pirate: 'sunk', gain: 0 } }, gain: 0, lose: false, wake: false, escaped: false })
    const y = over(newDuel(1, 'pirateMedium'), 'player', 'yielded', 'in', 'struck')
    expect(settleAll(y, { 'pir:0': 'take' })).toMatchObject({ ships: { 'pir:0': { pirate: 'robbed', gain: TUNING.pirates.cargo } }, gain: TUNING.pirates.cargo })
    expect(settleAll(y, { 'pir:0': 'letgo' }).ships['pir:0']).toEqual({ pirate: 'spared', gain: 0 }); expect(settleAll(y).ships['pir:0']!.pirate).toBe('spared')
  })
  it('a loss: the pirate won, the player wakes at a village; their hulls are whole again', () => {
    const f = over(newDuel(1, 'pirateMedium'), 'enemy', 'sunk', 'sunk', 'in'); shipOf(f, 'you:0')!.stats.hull = 0
    expect(settleAll(f)).toMatchObject({ ships: { 'pir:0': { pirate: 'won' } }, lose: true, wake: true })
    expect(hullsAfter(f)).toEqual({ 'you:0': 12 })
    const g = over(newDuel(1, 'pirateMedium'), 'enemy', 'yielded', 'struck', 'in'); expect(settleAll(g).lose).toBe(true)
  })
  it('a draw or an escape: nothing lost; an escape says so and the pirates just fall back', () => {
    expect(settleAll(over(newDuel(1, 'pirateMedium'), null, 'drawn', 'in', 'in'))).toMatchObject({ ships: { 'pir:0': { pirate: 'drawn' } }, lose: false, escaped: false })
    expect(settleAll(over(newDuel(1, 'pirateMedium'), null, 'escaped', 'escaped', 'in'))).toMatchObject({ ships: { 'pir:0': { pirate: 'escaped' } }, lose: false, wake: false, escaped: true })
  })
  it('several ships: a result for each pirate (one sunk, one robbed); the gains add up', () => {
    const f = newFight(1, [playerShip('ship'), pirateShip('pirateMedium', 0), pirateShip('pirateSmall', 1)]); over(f, 'player', 'yielded', 'in', 'sunk', 'struck')
    const s = settleAll(f, { 'pir:1': 'take' })
    expect(s.ships).toEqual({ 'pir:0': { pirate: 'sunk', gain: 0 }, 'pir:1': { pirate: 'robbed', gain: TUNING.pirates.cargo } }); expect(s.gain).toBe(TUNING.pirates.cargo)
  })
  it('the player\'s hull after a win keeps the damage and the patching, at least 1', () => {
    const f = over(newDuel(1, 'pirateMedium'), 'player', 'sunk', 'in', 'sunk'); shipOf(f, 'you:0')!.stats.hull = 7; expect(hullsAfter(f)).toEqual({ 'you:0': 7 })
    shipOf(f, 'you:0')!.stats.hull = 0; expect(hullsAfter(f)).toEqual({ 'you:0': 1 })
  })
  it('the ending: a surrender with cargo asks (Take / Let go); everything else is one button', () => {
    const y = over(newDuel(1, 'pirateMedium'), 'player', 'yielded', 'in', 'struck')
    expect(endingOfFight(y, () => true)).toBe('loot'); expect(endingOfFight(y, () => false)).toBe('continue')
    expect(endingOfFight(over(newDuel(1, 'pirateMedium'), 'player', 'sunk', 'in', 'sunk'), () => true)).toBe('continue')
    expect(endingOfFight(over(newDuel(1, 'pirateMedium'), 'enemy', 'yielded', 'struck', 'in'), () => true)).toBe('continue')
  })
  it('end to end: a fight played to its end settles', () => {
    const f = newDuel(11, 'pirateSmall', 'shipLarge')
    for (let t = 0; !f.over && t < 600; t += 0.25) stepFight(f, 0.25, P, { frozen: true, auto: 'all' })
    expect(f.over).toBeDefined(); const s = settleAll(f); expect(typeof s.lose).toBe('boolean')
  })
})
