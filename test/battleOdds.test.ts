// Q388: the Standoff's odds (src/sim/battleOdds.ts): a played-out estimate of how the fight looks for the player, from Easy to Deadly; the real fight's dice are untouched.
import { describe, expect, it } from 'vitest'
import { encodeBattle, newBattle } from '../src/sim/battle.ts'
import { battleOdds, oddsNow, ratingOf } from '../src/sim/battleOdds.ts'

describe('the Standoff odds', () => {
  it('the rating words follow the win share', () => {
    expect([0.95, 0.8, 0.7, 0.5, 0.3, 0.1].map(ratingOf)).toEqual(['easy', 'easy', 'good', 'even', 'hard', 'deadly'])
  })
  it('a fresh fight against the small pirate looks at least as good as one against the medium one', () => {
    const small = battleOdds(newBattle(3, 'pirateSmall')).win, big = battleOdds(newBattle(3, 'pirateMedium')).win
    expect(small).toBeGreaterThanOrEqual(big)
  })
  it('a nearly sunk player looks bad, a nearly sunk pirate looks good', () => {
    const a = newBattle(5, 'pirateMedium'); a.ships.player.hull = 1; a.ships.player.morale = 3
    const b = newBattle(5, 'pirateMedium'); b.ships.enemy.hull = 1; b.ships.enemy.morale = 3
    expect(battleOdds(a).win).toBeLessThan(0.35); expect(battleOdds(b).win).toBeGreaterThan(0.65)
  })
  it('does not touch the real fight (its dice, its state) and is cached until it changes', () => {
    const s = newBattle(7, 'pirateMedium'), before = encodeBattle(s)
    const o = oddsNow(s); expect(encodeBattle(s)).toBe(before)
    expect(oddsNow(s)).toBe(o)
    s.ships.enemy.hull -= 3; expect(oddsNow(s)).not.toBe(o)
  })
  it('a finished fight is certain', () => {
    const s = newBattle(1, 'pirateSmall'); s.over = { winner: 'player', how: 'sunk' }
    expect(battleOdds(s)).toEqual({ win: 1, rating: 'easy' })
  })
})
