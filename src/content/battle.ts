// PLACEHOLDER TEXT (Q304, Q376, Q497): the words of a fight (the real-time sea fight, src/sim/fight.ts, and its targeting panel src/ui/aim.ts): the parts, the weapons and ammunition, the reasons an entry is greyed, the positions ("Stern rake"), the outcomes. Pavel rewrites ALL of this before launch;
// keep the ids, change the words. `{n}` `{part}` `{pct}` `{who}` `{rating}` `{action}` are filled by `battleText`. The logic only ever picks ids.
export type BattleTextId =
 
  | 'partHull' | 'partSails' | 'partGun' | 'partCrew'
  | 'fire' | 'brace' | 'patch' | 'hail' | 'yield' | 'confirmYield' | 'confirmYes' | 'confirmNo'
  | 'chance' | 'again' | 'partGone' | 'you' | 'them' | 'morale'
  | 'reasonNoGun' | 'reasonNoTarget' | 'reasonFull' | 'reasonOver'
  | 'hit' | 'miss' | 'crit' | 'sailLost' | 'sailTorn' | 'gunSilenced' | 'crewOverboard' | 'hullSunk' | 'braced' | 'patched' | 'hailFailed' | 'hailWon'
  | 'wonSunk' | 'wonYielded' | 'lostSunk' | 'lostYielded' | 'drawn'
  | 'sideYou' | 'sideThem'
  | 'continue' | 'takeCargo' | 'letGo' | 'pirateShip'
  | 'odds' | 'oddsEasy' | 'oddsGood' | 'oddsEven' | 'oddsHard' | 'oddsDeadly'
  | 'cannons' | 'ammoRound' | 'ammoChain' | 'positionStern' | 'positionBow' | 'positionBeam'
  | 'reasonReloading'  | 'reasonOutOfRange' | 'reasonTooAhead' | 'reasonTooAstern' | 'reasonCooling' | 'reasonNoFight' | 'reasonNotIn'
  | 'distance' | 'aimHint' | 'escaped' | 'close' | 'chanceNone' | 'onFire' | 'fireOut' | 'burnLeft' | 'doHold' | 'aimTitle' | 'actingShip' | 'makesHostile' | 'sailsCount' | 'speedDown' | 'sailsTorn' | 'shipSunk' | 'struck'
  | 'repairRow' | 'repairNote' | 'repaired' | 'hullWhole' | 'hullNote' | 'cargoTaken' | 'cargoFull' | 'letGoToast' | 'salvageHint' | 'salvaged' | 'wreckEmpty' | 'wakeLost' | 'wakeBare'

export const BATTLE_TEXT: Record<BattleTextId, string> = {
  partHull: 'HULL',
  partSails: 'SAILS',
  partGun: 'GUNS',
  partCrew: 'CREW',
  fire: 'Fire',
  brace: 'Brace',
  patch: 'Patch',
  hail: 'Hail',
  yield: 'Yield',
  confirmYield: 'Give up the fight? You lose your lumber and cargo.',
  confirmYes: 'Yield',
  confirmNo: 'Fight on',
  chance: '{part} {pct}%',
  again: 'Again',
  partGone: '{part} gone',
  you: 'You',
  them: 'Pirates',
  morale: 'Morale',
  odds: 'Odds: {rating}  ({pct}% to win)',
  oddsEasy: 'Easy',
  oddsGood: 'Good',
  oddsEven: 'Even',
  oddsHard: 'Hard',
  oddsDeadly: 'Deadly',
  reasonNoGun: 'No gun ready',
  reasonNoTarget: 'Nothing left to aim at',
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
  continue: 'Continue',
  takeCargo: 'Take their cargo',
  letGo: 'Let them go',
  pirateShip: 'the pirate ship',
  cannons: 'Cannons',
  ammoRound: 'Round shot',
  ammoChain: 'Chain shot',
  positionStern: 'Stern rake',
  positionBow: 'Bow rake',
  positionBeam: 'Broadside',
  reasonReloading: 'Reloading {n} s',
  reasonOutOfRange: 'Too far: {n} / {max} m',
  reasonTooAhead: 'Too far ahead to aim',
  reasonTooAstern: 'Too far astern to aim',
  reasonCooling: 'Ready in {n} s',
  reasonNoFight: 'No fight yet',
  reasonNotIn: 'This ship is out of the fight',
  distance: '{n} m',
  aimHint: 'Aim at the pirate',
  escaped: 'You got away',
  close: 'Close',
  chanceNone: '{part} --',
  onFire: '{who}: on fire!',
  fireOut: '{who}: the fire is out',
  burnLeft: 'Burning: {n} s',
  doHold: 'Hold to do it',
  aimTitle: '{who} - {n} m',
  actingShip: 'Acting: {who}',
  makesHostile: 'Makes them hostile',
  sailsCount: 'Sails {n} / {max}',
  speedDown: 'Speed -{n} %',
  sailsTorn: 'Sails torn',
  shipSunk: '{who}: gone beneath the sand',
  struck: '{who}: strike their colours',
  repairRow: 'Repair the hull',
  repairNote: '{n}/{max}',
  repaired: 'The hull is mended',
  hullWhole: 'The hull is whole',
  hullNote: '{n} of {max}',
  cargoTaken: 'You take their cargo: {n} lumber',
  cargoFull: 'Your hold is full: you leave their cargo',
  letGoToast: 'You let them go',
  salvageHint: 'Salvage the wreck',
  salvaged: 'You salvage the wreck: {n} lumber',
  wreckEmpty: 'The wreck is picked clean',
  wakeLost: 'You wake at {village}. The pirates took your lumber; your ship is mended',
  wakeBare: 'You wake at {village}. Your ship is mended',
}

export const battleText = (id: BattleTextId, v: { n?: number; max?: number; part?: string; pct?: number; who?: string; village?: string; rating?: string; action?: string } = {}): string =>
  BATTLE_TEXT[id].replace('{n}', String(v.n ?? '')).replace('{max}', String(v.max ?? '')).replace('{part}', v.part ?? '').replace('{pct}', String(v.pct ?? '')).replace('{who}', v.who ?? '').replace('{village}', v.village ?? 'a village').replace('{rating}', v.rating ?? '').replace('{action}', v.action ?? '')
