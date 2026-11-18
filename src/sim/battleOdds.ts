// Q388 (Pavel, 2026-11-17: "some sort of value to indicate if this will be an easy fight for us or not"): the ODDS of a Standoff, from where it stands now. Pure: plays the rest of the fight out
// `runs` times with the pirates' own plan on both sides (src/sim/battle.ts enemyPlan, the player's side included: a fair, plain captain), each run with its own dice (a seed of its own; the real fight's
// dice are untouched), and counts the share the player wins (a draw counts half). The rating words are src/content/battle.ts oddsEasy..oddsDeadly.
import { aiTurn, encodeBattle, type BattleState } from './battle.ts'
import { hashString } from './rng.ts'

export type OddsRating = 'easy' | 'good' | 'even' | 'hard' | 'deadly'
export interface Odds { /** 0..1: the share of the played-out fights the player won (draws half). */ win: number; rating: OddsRating }

/** The rating of a win share: >= 80 % easy, >= 60 % good, >= 40 % even, >= 20 % hard, else deadly. */
export const ratingOf = (win: number): OddsRating => (win >= 0.8 ? 'easy' : win >= 0.6 ? 'good' : win >= 0.4 ? 'even' : win >= 0.2 ? 'hard' : 'deadly')

const clone = (s: BattleState): BattleState => ({ ...s, ships: { player: { ...s.ships.player, sailHp: [...s.ships.player.sailHp] }, enemy: { ...s.ships.enemy, sailHp: [...s.ships.enemy.sailHp] } }, over: s.over ? { ...s.over } : undefined })

/** The odds of `s` for the player (a finished fight: 1, 0 or 0.5). */
export function battleOdds(s: BattleState, runs = 64): Odds {
  if (s.over) { const win = s.over.winner === 'player' ? 1 : s.over.winner === null ? 0.5 : 0; return { win, rating: ratingOf(win) } }
  let score = 0
  for (let i = 0; i < runs; i++) {
    const c = clone(s)
    c.seed = hashString(`odds:${s.seed}:${s.rolls}:${i}`); c.rolls = 0
    for (let guard = 0; !c.over && guard < 400; guard++) aiTurn(c)
    score += !c.over ? 0.5 : c.over.winner === 'player' ? 1 : c.over.winner === null ? 0.5 : 0
  }
  const win = score / runs
  return { win, rating: ratingOf(win) }
}

/** `battleOdds`, worked out again only when the fight changed (one entry: the screen asks every frame). */
let last: { key: string; odds: Odds } | undefined
export function oddsNow(s: BattleState): Odds {
  const key = encodeBattle(s)
  if (last?.key !== key) last = { key, odds: battleOdds(s) }
  return last.odds
}
