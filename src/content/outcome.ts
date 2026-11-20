// PLACEHOLDER TEXT (Q304, Q395): the words of the scene after a Standoff in the world (src/sim/outcomeScene.ts). Pavel rewrites ALL of this before launch; keep the ids, change the words.
// `{n}` `{m}` `{village}` `{villages}` are filled by `outcomeText`. The loss does NOT say the ship is gone for good: the rules still repair it at the village (Pavel, 2026-11-17: "Only the cinematic says so").
export type OutcomeTextId =
  | 'sunk' | 'sunkSub' | 'surrender' | 'robbedSub' | 'fullSub' | 'sparedSub' | 'noCargoSub' | 'drawn' | 'drawnSub'
  | 'lostOverrun' | 'lostTimber' | 'lostNoTimber' | 'lostScattered' | 'wake' | 'wakeSub'
  | 'foundSome' | 'foundNone' | 'lostSome' | 'lostNone' | 'nobodyAboard'
  | 'hintNext' | 'hintSkip' | 'hintKeys' | 'skip' | 'tapNext'

export const OUTCOME_TEXT: Record<OutcomeTextId, string> = {
  sunk: 'The pirate ship goes down',
  sunkSub: 'Its wreck is left on the sand',
  surrender: 'The pirates surrender',
  robbedSub: 'You took their cargo: {n} lumber',
  fullSub: 'Your hold is full, so their cargo stays with them',
  sparedSub: 'You let them go',
  noCargoSub: 'They have nothing left to take',
  drawn: 'Neither ship can go on',
  drawnSub: 'The pirates limp away',
  lostOverrun: 'Your ship is overrun',
  lostTimber: 'The pirates take your lumber',
  lostNoTimber: 'The pirates search the hold and find it empty',
  lostScattered: 'Your crew and passengers are scattered across the sands',
  wake: 'You wake in {village}',
  wakeSub: 'Your ship was dragged into port, battered',
  foundSome: '{n} of your people were picked up and are waiting at {villages}',
  foundNone: 'Nobody was picked up',
  lostSome: '{m} are lost in the desert',
  lostNone: 'Nobody is lost in the desert',
  nobodyAboard: 'You were alone aboard',
  hintNext: 'next',
  hintSkip: 'skip',
  hintKeys: 'Enter: next    Backspace: skip',
  skip: 'SKIP',
  tapNext: 'tap to go on',
}

export const outcomeText = (id: OutcomeTextId, v: { n?: number; m?: number; village?: string; villages?: string } = {}): string =>
  OUTCOME_TEXT[id].replace('{n}', String(v.n ?? 0)).replace('{m}', String(v.m ?? 0)).replace('{village}', v.village ?? 'the village').replace('{villages}', v.villages ?? 'a village')
