// Q388 / Q497: the ODDS of a fight, from where it stands now (Pavel kept the odds chip). Pure: plays the rest of the fight out `runs` times with the pirates' own choice on every ship (src/sim/fight.ts `sideChoice`, the player's included: a fair, plain
// captain), each run on a copy with its own dice. The ships are frozen in their present geometry as a broadside at fighting range (`frozen`: arcs hold, nobody escapes), so the odds say how the guns, hulls and crews compare. A run past
// `TUNING.battle.odds.cap` s counts as a draw. The share is for the team `side` (draws and escapes half). The rating words are src/content/battle.ts oddsEasy..oddsDeadly.
import { cloneFight, encodeFight, stepFight, type Fight, type Poses, type Team } from './fight.ts'
import { NO_DEV, type DevOverrides } from './devOverrides.ts'
import { hashString } from './rng.ts'
import { TUNING } from './tuning.ts'

export type OddsRating = 'easy' | 'good' | 'even' | 'hard' | 'deadly'
export interface Odds { /** 0..1: the share of the played-out fights the team won (draws and escapes half). */ win: number; rating: OddsRating }
/** The rating of a win share: >= 80 % easy, >= 60 % good, >= 40 % even, >= 20 % hard, else deadly. */
export const ratingOf = (win: number): OddsRating => (win >= 0.8 ? 'easy' : win >= 0.6 ? 'good' : win >= 0.4 ? 'even' : win >= 0.2 ? 'hard' : 'deadly')
/** How a finished fight scores for `side`: 1 a win, 0 a loss, half for a draw or an escape. */
const scoreOf = (f: Fight, side: Team): number => (!f.over || f.over.winner === null || f.over.how === 'escaped' ? 0.5 : f.over.winner === side ? 1 : 0)

/** The odds of `f` for team `side` (a finished fight: 1, 0 or 0.5). */
export function fightOdds(f: Fight, poses: Poses, side: Team = 'player', runs = 32, dev?: DevOverrides): Odds {
  if (f.over) { const win = scoreOf(f, side); return { win, rating: ratingOf(win) } }
  const K = TUNING.battle.odds
  let score = 0
  for (let i = 0; i < runs; i++) {
    const c = cloneFight(f)
    c.seed = hashString(`odds:${f.seed}:${f.rolls}:${i}`); c.rolls = 0
    for (let t = 0; !c.over && t < K.cap; t += K.step) stepFight(c, K.step, poses, { frozen: true, auto: 'all', playerAtOnce: true, dev }) // (Q586: our volleys land at once, as in real play)
    score += c.over ? scoreOf(c, side) : 0.5
  }
  const win = score / runs
  return { win, rating: ratingOf(win) }
}

/** `fightOdds`, worked out again only when the fight changed (one entry: the screen asks every frame). */
let last: { key: string; odds: Odds } | undefined
export function oddsNow(f: Fight, poses: Poses, side: Team = 'player', dev?: DevOverrides): Odds { // (Pavel 2026-11-30: the debug attack mode counts in the odds too)
  const key = `${side}:${dev?.attack ? 'A' : ''}:${encodeFight(f)}`
  if (last?.key !== key) last = { key, odds: fightOdds(f, poses, side, 32, dev?.attack ? { ...NO_DEV, attack: true } : undefined) } // (only the attack mode counts: the cooldowns override would make the simulated player fire every step)
  return last.odds
}
