// PLACEHOLDER TEXT (Q304, Q376, Q497): the words of a fight (the real-time sea fight, src/sim/fight.ts, and its targeting panel src/ui/aim.ts): the parts, the weapons and ammunition, the reasons an entry is greyed, the positions ("Stern rake"), the outcomes. Pavel rewrites ALL of this before launch;
// keep the ids, change the words. `{n}` `{part}` `{pct}` `{who}` `{rating}` `{action}` are filled by `battleText`. The logic only ever picks ids.
import { withCoin } from './money.ts'
export type BattleTextId =
 
  | 'partHull' | 'partSails' | 'partGun' | 'partCrew'
  | 'fire' | 'defence' | 'interact' | 'brace' | 'patch' | 'hail' | 'yield' | 'confirmYield' | 'confirmYes' | 'confirmNo'
  | 'chance' | 'again' | 'partGone' | 'you' | 'them' | 'morale'
  | 'reasonNoGun' | 'reasonNoTarget' | 'reasonFull' | 'reasonOver'
  | 'hit' | 'miss' | 'crit' | 'sailLost' | 'sailTorn' | 'gunSilenced' | 'crewOverboard' | 'hullSunk' | 'braced' | 'patched' | 'hailFailed' | 'hailWon'
  | 'wonSunk' | 'wonYielded' | 'lostSunk' | 'lostYielded' | 'drawn'
  | 'sideYou' | 'sideThem'
  | 'continue' | 'takeCargo' | 'letGo' | 'pirateShip' | 'leave'
  | 'odds' | 'oddsEasy' | 'oddsGood' | 'oddsEven' | 'oddsHard' | 'oddsDeadly'
  | 'cannons' | 'ammoRound' | 'ammoChain' | 'positionStern' | 'positionBow' | 'positionBeam'
  | 'reasonReloading'  | 'reasonOutOfRange' | 'reasonTooAhead' | 'reasonTooAstern' | 'reasonCooling' | 'reasonNoFight' | 'reasonNotIn'
  | 'distance' | 'aimHint' | 'escaped' | 'lineFires' | 'close' | 'chanceNone' | 'onFire' | 'fireOut' | 'burnLeft' | 'aimTitle' | 'actingShip' | 'makesHostile' | 'speedDown' | 'sailsTorn' | 'shipSunk' | 'struck'
  | 'repairRow' | 'repairNote' | 'repaired' | 'hullWhole' | 'hullNote' | 'cargoTaken' | 'cargoFull' | 'letGoToast' | 'salvageHint' | 'salvaged' | 'salvageMend' | 'wreckEmpty' | 'wakeLost' | 'wakeBare'

export const BATTLE_TEXT: Record<BattleTextId, string> = {
  partHull: 'HULL',
  partSails: 'SAILS',
  partGun: 'GUNS',
  partCrew: 'CREW',
  fire: 'Fire',
  defence: 'Defence', // Q637 (PLACEHOLDER): the strip's rows that hold two actions each: Defence (Brace / Patch), Interact (Hail / Yield)
  interact: 'Interact',
  brace: 'Brace',
  patch: 'Patch',
  hail: 'Hail',
  yield: 'Yield',
  confirmYield: 'Give up the fight? The pirates take your lumber, your supplies and {pct} % of your coins. You keep your ship.',
  confirmYes: 'Yield',
  confirmNo: 'Fight on',
  chance: '{part} {pct}% hit',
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
  leave: 'Back to the helm', // PLACEHOLDER (Q585): the panel's last row: the only way out of it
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
  aimHint: 'Take action',
  escaped: 'You got away',
  lineFires: 'A pirate of the line opens fire: sail away!',
  close: 'Close',
  chanceNone: '{part} --',
  onFire: '{who}: on fire!',
  fireOut: '{who}: the fire is out',
  burnLeft: 'Burning: {n} s',
  aimTitle: '{who} - {n} m',
  actingShip: 'Acting: {who}',
  makesHostile: 'Makes them hostile',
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
  salvageMend: 'Hull +{d} ({a} → {b})',
  wreckEmpty: 'The wreck is picked clean',
  wakeLost: 'You wake at {village}. The pirates took your lumber and supplies; your ship is lost',
  wakeBare: 'You wake at {village}. Your ship is lost',
}

/** Pavel 2026-11-20: repairing costs coins. PLACEHOLDER words; `{coin}` is the coin icon, `{n}` the hull now, `{max}` the whole hull, `{cost}` the coins, `{pts}` the points mended, `{gap}` the points missing, `{per}` the price of one point (src/sim/encounter.ts `repairOffer`, src/main.ts `repairHull`). */
export const REPAIR_TEXT = {
  price: '+{pts} {hull} / {cost} {coin}', // Q692 (Pavel 2026-11-24: "+3 Hull / 15 Coin", both as the screen's icons: the HUD's hull shield and the coin): one repair = a pack of points
  poor: 'Not enough: {cost} {coin}', // (short: the village list's row keeps room for the ring; the row is greyed, which says why)
  mended: 'The hull is mended: -{cost} {coin}',
  partlyMended: 'Hull mended +{pts} {hull}: -{cost} {coin}',
} as const
export const repairText = (id: keyof typeof REPAIR_TEXT, v: { n?: number; max?: number; cost?: number; pts?: number; gap?: number; per?: number } = {}): string =>
  withCoin(REPAIR_TEXT[id]).replaceAll('{n}', String(v.n ?? '')).replaceAll('{max}', String(v.max ?? '')).replaceAll('{cost}', String(v.cost ?? '')).replaceAll('{pts}', String(v.pts ?? '')).replaceAll('{gap}', String(v.gap ?? '')).replaceAll('{per}', String(v.per ?? ''))

export const battleText = (id: BattleTextId, v: { n?: number; max?: number; part?: string; pct?: number; who?: string; village?: string; rating?: string; action?: string; d?: number; a?: number; b?: number } = {}): string =>
  BATTLE_TEXT[id].replace('{n}', String(v.n ?? '')).replace('{max}', String(v.max ?? '')).replace('{part}', v.part ?? '').replace('{pct}', String(v.pct ?? '')).replace('{who}', v.who ?? '').replace('{village}', v.village ?? 'a village').replace('{rating}', v.rating ?? '').replace('{action}', v.action ?? '').replace('{d}', String(v.d ?? '')).replace('{a}', String(v.a ?? '')).replace('{b}', String(v.b ?? ''))

/** Q497 (Pavel 2026-11-20): what the chosen action will do, at the top of the view (touch) or under the strip (desktop); there is no DO button (the focused row has its own ring), with the numbers of the moment (src/sim/aimDescribe.ts picks the ids and fills them).
 * `{name}` is filled wherever it appears (every `{key}` given), so a line may use a value twice. PLACEHOLDER words like the rest of this file. */
export const DESCRIBE_TEXT = {
  shotChance: '{pct} % chance to hit their {part}.',
  shotNoChance: 'Aim at their {part}.',
  shotHull: 'A hit takes {d} hull ({from} to {to}).',
  shotHullCrit: 'A hit takes {d} hull ({from} to {to}), or {c} on a lucky hit. At 0 they catch fire.',
  shotSails: 'A hit takes {d} of a sail\'s {hp} points. A lost sail slows them and makes the rest easier to hit.',
  shotGun: 'A hit silences one of their guns ({from} to {to}). With none left they cannot fire.',
  shotCrew: 'A hit throws one of their crew overboard ({from} to {to}) and costs {m} morale. Fewer crew reload slower.',
  shotReload: 'Then {s} s to reload.',
  brace: 'For {s} s every shot at you has {cut} points less chance to hit. Then {cool} s to get ready again.',
  braceNow: 'For {s} s every shot at you has {cut} points less chance to hit (their shot at your hull: {now} % becomes {ex} %). Then {cool} s to get ready again.',
  patch: 'Mends {n} hull ({from} to {to}) and puts out a fire. Then {cool} s to get ready again.',
  patchFull: 'Your hull is whole: nothing to mend.',
  hail: 'Call on them to surrender: {pct} % chance they lower their flag. Lower morale, hull and crew make it likelier. Then {cool} s to try again.',
  yield: 'Give up the fight: the pirates take your lumber, your supplies and {pct} % of your coins ({n}), then let you sail on. You keep your ship as it is and everyone aboard.',
  // Q585 (PLACEHOLDER): the panel's last row, and the rows of the Yield question and the outcome panel (every choice in the fight is a row you hold)
  leave: 'Leave this screen: the fight runs on while you sail. Take action again when something is ready.',
  leaveBefore: 'Leave this screen: nothing has happened yet.',
  fightOn: 'Back to the actions: the fight goes on.',
  takeCargo: 'Take their lumber and their stores (your hull is patched).',
  letGo: 'Let them sail away with their cargo.',
  continue: 'Back to sailing.',
  again: 'Start this scene again.',
} as const
export type DescribeTextId = keyof typeof DESCRIBE_TEXT
export const describeText = (id: DescribeTextId, v: Record<string, string | number> = {}): string =>
  Object.entries(v).reduce((t, [k, x]) => t.split(`{${k}}`).join(String(x)), DESCRIBE_TEXT[id] as string)

/** Pavel 2026-11-20: what a shot did, told when it lands (src/sim/shotReport.ts; a volley that lands together is one line). PLACEHOLDER words. `{lead}` the opening ("Hit", "Heavy hit"), `{part}` the part, `{d}` the points lost, `{a}` before, `{b}` after, `{h}` balls that hit, `{n}` balls fired, `{m}` morale lost.
 * `you*`: the player fired; `them*`: a pirate did. Parts are lower case. Keep a line under about 40 characters: the touch toast at 800x330 wraps (and shrinks) beyond that. */
export const SHOT_TEXT = {
  youMiss: 'Missed their {part}',
  youMissMany: 'All {n} shots missed their {part}',
  themMiss: 'They missed your {part}',
  themMissMany: 'All {n} of their shots missed',
  youHit: '{lead}! Their {part} -{d} ({a} → {b})',
  youHitMany: '{lead} {h} of {n}! Their {part} -{d} ({a} → {b})',
  themHit: '{lead} your {part}{hard} -{d} ({a} → {b})',
  themHitMany: '{lead} {h} of {n}{hard}: your {part} -{d} ({a} → {b})',
  youNoEffect: 'Hit their {part}, nothing left to damage',
  themNoEffect: 'They hit your {part}, nothing left to damage',
  themCaptain: 'They hit your deck: the captain stands firm, morale -{m}', // Q608 (Pavel 2026-11-22): the captain stays aboard; a crew hit with only the captain left costs morale
  leadYou: 'Hit', leadYouCrit: 'Heavy hit', leadThem: 'They hit', leadThemCrit: 'They hit', hardTail: ' hard',
  sailGone: ' A sail is gone.',
  moraleLost: ', morale -{m}',
  fire: ' Fire!',
  youPatch: 'Hull +{d} ({a} → {b})',
  youStrip: 'You take their stores: hull +{d} ({a} → {b})',
  themPatch: 'Pirates patch the hull (+{d})',
  youBrace: 'You brace for the shots',
  themBrace: 'Pirates brace for the shots',
  hailRefused: 'They refuse ({pct} %)',
  hailWon: 'They lower their flag ({pct} %)',
  /** The fight's one News entry (collapsed): `{village}` where, `{outcome}` how it ended; opened, its lines are indented. */
  fightGroup: 'Fight near {village}: {outcome}',
  fightOngoing: 'in progress',
  out0: 'you won', out1: 'they yielded', out2: 'you lost', out3: 'you yielded', out4: 'drawn', out5: 'you escaped',
  groupBalls: 'You hit {yh} of {yn}, they hit {th} of {tn}',
  groupHulls: 'Their hull {ta} → {tb}, yours {ya} → {yb}',
  partHull: 'hull', partSails: 'sails', partGun: 'guns', partCrew: 'crew',
} as const
export type ShotTextId = keyof typeof SHOT_TEXT
export const shotWords = (id: ShotTextId, v: Record<string, string | number | undefined> = {}): string =>
  Object.entries(v).reduce((s, [k, x]) => s.replaceAll(`{${k}}`, String(x ?? '')), SHOT_TEXT[id] as string)
