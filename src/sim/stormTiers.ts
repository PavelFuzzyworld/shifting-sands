// Q558 S5 / Q452 (Pavel, 2026-11-27): the four storm tiers. Pure: no engine, no DOM. The numbers live in TUNING.storms.tiers; this file only rolls and names them.
// Squall 45 %, Dust storm 35 % (the S1 storm), Haboob 15 %, Fury 5 % of the storms born; a Fury never among the first `furyAfter` storms of a world and at most one in `furyGapDays` game days.
import { TUNING } from './tuning.ts'

export type StormTier = 'squall' | 'dust' | 'haboob' | 'fury'
/** The saved order of the tiers (an index in the save: APPEND only). */
export const TIER_ORDER: readonly StormTier[] = ['squall', 'dust', 'haboob', 'fury']
export const tierIndex = (t: StormTier): number => TIER_ORDER.indexOf(t)
export const tierSpec = (t: StormTier): (typeof TUNING.storms.tiers)[StormTier] => TUNING.storms.tiers[t]

/** What the spacing rule needs of a world's storm history: storms born so far, the play-time clock (s) and the clock at the last Fury (-1 = none yet). */
export interface TierHistory { born: number; clock: number; furyAt: number }

/** May the next storm born be a Fury? Not among the first TUNING.storms.furyAfter, and `furyGapDays` game days (TUNING.day.length s each) after the last one. */
export function furyAllowed(h: TierHistory): boolean {
  const K = TUNING.storms
  return h.born >= K.furyAfter && (h.furyAt < 0 || h.clock - h.furyAt >= K.furyGapDays * TUNING.day.length)
}

/** The tier for a draw `u` in [0, 1): by the shares; when a Fury is not allowed its share goes to the others (their odds stay as 45 : 35 : 15). */
export function rollTier(u: number, allowFury: boolean): StormTier {
  const T = TUNING.storms.tiers
  const w = TIER_ORDER.map((t) => (t === 'fury' && !allowFury ? 0 : T[t].share))
  const total = w.reduce((a, b) => a + b, 0)
  let x = Math.max(0, Math.min(0.999999999, u)) * total
  for (let i = 0; i < w.length; i++) { if (x < w[i]!) return TIER_ORDER[i]!; x -= w[i]! }
  return 'dust'
}
