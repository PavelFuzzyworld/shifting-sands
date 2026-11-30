// The words of the scene after a Standoff in the world (Q395, src/sim/outcomeScene.ts). THE WORDS ARE IN src/content/text/en/outcome.yaml (Q776); this file holds the ids and the fill helper.
// `{n}` `{m}` `{name}` `{village}` `{villages}` are filled by `outcomeText`; `{coin}` is the coin icon (Q412). A loss DOES say the ship is lost (wakeSub; Pavel 2026-11-20: you wake in a sailboat, the ship destroyed; supersedes 2026-11-17's "Only the cinematic says so").
import { withCoin } from './money.ts'
import EN from './text/en.gen.ts'
export type OutcomeTextId =
  | 'sunk' | 'sunkSub' | 'surrender' | 'robbedSub' | 'robbedMendSub' | 'fullSub' | 'fullMendSub' | 'sparedSub' | 'noCargoSub' | 'drawn' | 'drawnSub' | 'yielded' | 'yieldedSub' | 'yieldedNone'
  | 'lostOverrun' | 'lostTimber' | 'lostGoods' | 'lostBoth' | 'lostCoins' | 'lostNoTimber' | 'lostScattered' | 'wake' | 'wakeSub'
  | 'foundSome' | 'foundNone' | 'lostSome' | 'lostNone' | 'nobodyAboard' | 'builderHome'
  | 'swallowed' | 'swallowedSub' | 'swallowWake' | 'swallowWakeRift' | 'swallowHurt'
  | 'villagesTwo' | 'villagesMany'
  | 'hintNext' | 'hintSkip' | 'hintKeys' | 'skip' | 'tapNext'

export const OUTCOME_TEXT: Record<OutcomeTextId, string> = EN.outcome

export const outcomeText = (id: OutcomeTextId, v: { n?: number; m?: number; name?: string; village?: string; villages?: string; d?: number; a?: number; b?: number } = {}): string =>
  withCoin(OUTCOME_TEXT[id]).replaceAll('{n}', String(v.n ?? 0)).replaceAll('{m}', String(v.m ?? 0)).replaceAll('{name}', v.name ?? '').replaceAll('{village}', v.village ?? 'the village').replaceAll('{villages}', v.villages ?? 'a village').replaceAll('{d}', String(v.d ?? 0)).replaceAll('{a}', String(v.a ?? 0)).replaceAll('{b}', String(v.b ?? 0))

/** The loss summary's list of the villages people wait at (`at`: one name, two ("A and B") or more (the first two, then "and elsewhere")). */
export const joinVillages = (at: readonly string[]): string =>
  at.length > 2 ? OUTCOME_TEXT.villagesMany.replaceAll('{first}', at[0]!).replaceAll('{second}', at[1]!) : at.length === 2 ? OUTCOME_TEXT.villagesTwo.replaceAll('{first}', at[0]!).replaceAll('{second}', at[1]!) : at.join('')
