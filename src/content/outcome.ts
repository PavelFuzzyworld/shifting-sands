// PLACEHOLDER TEXT (Q304, Q395): the words of the scene after a Standoff in the world (src/sim/outcomeScene.ts). Pavel rewrites ALL of this before launch; keep the ids, change the words.
// `{n}` `{m}` `{village}` `{villages}` are filled by `outcomeText`; `{coin}` is the coin icon (Q412). A loss DOES say the ship is lost (wakeSub; Pavel 2026-11-20: you wake in a sailboat, the ship destroyed; supersedes 2026-11-17's "Only the cinematic says so").
import { withCoin } from './money.ts'
export type OutcomeTextId =
  | 'sunk' | 'sunkSub' | 'surrender' | 'robbedSub' | 'robbedMendSub' | 'fullSub' | 'fullMendSub' | 'sparedSub' | 'noCargoSub' | 'drawn' | 'drawnSub' | 'yielded' | 'yieldedSub' | 'yieldedNone'
  | 'lostOverrun' | 'lostTimber' | 'lostGoods' | 'lostBoth' | 'lostCoins' | 'lostNoTimber' | 'lostScattered' | 'wake' | 'wakeSub'
  | 'foundSome' | 'foundNone' | 'lostSome' | 'lostNone' | 'nobodyAboard'
  | 'swallowed' | 'swallowedSub' | 'swallowWake' | 'swallowWakeRift' | 'swallowHurt'
  | 'hintNext' | 'hintSkip' | 'hintKeys' | 'skip' | 'tapNext'

export const OUTCOME_TEXT: Record<OutcomeTextId, string> = {
  sunk: 'The pirate ship goes down',
  sunkSub: 'Its wreck is left on the sand',
  surrender: 'The pirates surrender',
  robbedSub: 'You took their cargo: {n} lumber',
  robbedMendSub: 'You took their cargo: {n} lumber. Their stores patch your hull: +{d} ({a} → {b})',
  fullSub: 'Your hold is full: their lumber stays on the sand by their ship',
  fullMendSub: 'Your hold is full: their lumber stays on the sand by their ship. Their stores patch your hull: +{d} ({a} → {b})',
  sparedSub: 'You let them go',
  noCargoSub: 'They have nothing left to take',
  drawn: 'Neither ship can go on',
  drawnSub: 'The pirates limp away',
  yielded: 'You strike your colours',
  yieldedSub: 'The pirates take your cargo and {n} {coin}, and let you sail on',
  yieldedNone: 'The pirates take your cargo and let you sail on',
  lostOverrun: 'Your ship sinks', // (Pavel 2026-11-28: a loss is a sinking, "just that the boat sunk"; the id is older)
  lostTimber: 'Your lumber goes down with her',
  lostGoods: 'Your supplies go down with her', // Q662 slice 3
  lostBoth: 'Your lumber and supplies go down with her',
  lostCoins: 'It costs you {n} {coin}', // Q750: a ship sunk by the pirate line pays the price of a full repair
  lostNoTimber: 'Your hold was empty', // (shown only when coins are lost: an empty hold has no beat of its own)
  lostScattered: 'Your passengers are scattered across the sands', // (Q608: only travellers scatter; alone aboard, this line is left out)
  wake: 'You wake in {village}',
  wakeSub: 'Your ship is lost. A sailboat waits at the dock',
  foundSome: '{n} of your people were picked up and are waiting at {villages}',
  foundNone: 'Nobody was picked up',
  lostSome: '{m} are lost in the desert',
  lostNone: 'Nobody is lost in the desert',
  nobodyAboard: 'You were alone aboard',
  swallowed: 'The abyss swallowed you', // (Q758: a ship that goes into a rift fast; placeholders like the rest)
  swallowedSub: 'and spat you back',
  swallowWake: 'You wake in {village}',
  swallowWakeRift: 'You wake beside the rift', // (no village with a dock to wake at)
  swallowHurt: 'The hull took 1 damage',
  hintNext: 'next',
  hintSkip: 'skip',
  hintKeys: 'Enter: next    Backspace: skip',
  skip: 'SKIP',
  tapNext: 'tap to go on',
}

export const outcomeText = (id: OutcomeTextId, v: { n?: number; m?: number; village?: string; villages?: string; d?: number; a?: number; b?: number } = {}): string =>
  withCoin(OUTCOME_TEXT[id]).replace('{n}', String(v.n ?? 0)).replace('{m}', String(v.m ?? 0)).replace('{village}', v.village ?? 'the village').replace('{villages}', v.villages ?? 'a village').replace('{d}', String(v.d ?? 0)).replace('{a}', String(v.a ?? 0)).replace('{b}', String(v.b ?? 0))
