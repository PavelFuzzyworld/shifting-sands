// PLACEHOLDER TEXT (Q304, Q376): the words of a Standoff (the turn-based sea fight, src/sim/battle.ts). Pavel rewrites ALL of this before launch (the names Standoff, Sighting and Orders too);
// keep the ids, change the words. `{n}` `{part}` `{pct}` `{who}` are filled by `battleText`. The logic only ever picks ids.
export type BattleTextId =
  | 'title' | 'sighting' | 'orders' | 'yourTurn' | 'theirTurn'
  | 'partHull' | 'partSails' | 'partGun' | 'partCrew'
  | 'fire' | 'brace' | 'patch' | 'hail' | 'yield' | 'endTurn' | 'skip' | 'confirmYield' | 'confirmYes' | 'confirmNo'
  | 'hint' | 'engage' | 'ordersLeft' | 'chance' | 'again' | 'partGone' | 'you' | 'them' | 'morale'
  | 'reasonNotYourTurn' | 'reasonNoOrders' | 'reasonNoGun' | 'reasonNoTarget' | 'reasonPatched' | 'reasonFull' | 'reasonOver'
  | 'hit' | 'miss' | 'crit' | 'sailLost' | 'sailTorn' | 'gunSilenced' | 'crewOverboard' | 'hullSunk' | 'braced' | 'patched' | 'hailFailed' | 'hailWon'
  | 'wonSunk' | 'wonYielded' | 'lostSunk' | 'lostYielded' | 'drawn'
  | 'sideYou' | 'sideThem'

export const BATTLE_TEXT: Record<BattleTextId, string> = {
  title: 'Standoff',
  sighting: 'Sighting',
  orders: 'Orders',
  yourTurn: 'Your turn',
  theirTurn: 'They answer...',
  partHull: 'HULL',
  partSails: 'SAILS',
  partGun: 'GUNS',
  partCrew: 'CREW',
  fire: 'Fire',
  brace: 'Brace',
  patch: 'Patch',
  hail: 'Hail',
  yield: 'Yield',
  endTurn: 'End turn',
  skip: 'Skip',
  confirmYield: 'Give up the fight? You lose your timber and cargo.',
  confirmYes: 'Yield',
  confirmNo: 'Fight on',
  hint: 'Pick a part, then an action',
  engage: 'Hold to engage',
  ordersLeft: 'Orders {n}',
  chance: '{part} {pct}%',
  again: 'Again',
  partGone: '{part} gone',
  you: 'You',
  them: 'Pirates',
  morale: 'Morale',
  reasonNotYourTurn: 'Not your turn',
  reasonNoOrders: 'Not enough orders',
  reasonNoGun: 'No gun ready',
  reasonNoTarget: 'Nothing left to aim at',
  reasonPatched: 'Already patched this turn',
  reasonFull: 'The hull is whole',
  reasonOver: 'The fight is over',
  hit: '{who}: hit, {part}',
  miss: '{who}: missed',
  crit: '{who}: a heavy hit on the {part}',
  sailLost: '{who}: a sail is gone',
  sailTorn: '{who}: a sail is torn',
  gunSilenced: '{who}: a gun is silenced',
  crewOverboard: '{who}: a sailor goes overboard',
  hullSunk: '{who}: sinking!',
  braced: '{who} brace for the shots',
  patched: '{who} patch the hull',
  hailFailed: 'They refuse to give up',
  hailWon: 'They lower their flag',
  wonSunk: 'The pirate ship goes down',
  wonYielded: 'The pirates surrender',
  lostSunk: 'Your ship goes down',
  lostYielded: 'You yield',
  drawn: 'Both ships are silent: the fight breaks off',
  sideYou: 'You',
  sideThem: 'Pirates',
}

export const battleText = (id: BattleTextId, v: { n?: number; part?: string; pct?: number; who?: string } = {}): string =>
  BATTLE_TEXT[id].replace('{n}', String(v.n ?? '')).replace('{part}', v.part ?? '').replace('{pct}', String(v.pct ?? '')).replace('{who}', v.who ?? '')
