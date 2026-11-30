// The words of a fight (Q304, Q376, Q497; the real-time sea fight, src/sim/fight.ts, and its targeting panel src/ui/aim.ts): the parts, the weapons and ammunition, the reasons an entry is greyed, the positions ("Stern rake"), the outcomes.
// THE WORDS ARE IN src/content/text/en/battle.yaml (Q776); this file holds the ids, their types and the fill helpers. `{n}` `{part}` `{pct}` `{who}` `{rating}` `{action}` are filled by `battleText`. The logic only ever picks ids.
import { withCoin } from './money.ts'
import EN from './text/en.gen.ts'
export type BattleTextId =
 
  | 'partHull' | 'partWalls' | 'baseFires' | 'baseTitle' | 'partSails' | 'partGun' | 'partCrew'
  | 'fire' | 'defence' | 'interact' | 'brace' | 'patch' | 'hail' | 'yield' | 'confirmYield' | 'confirmYes' | 'confirmNo'
  | 'chance' | 'again' | 'partGone' | 'you' | 'them' | 'morale'
  | 'reasonUnbreakable' | 'reasonNoGun' | 'reasonNoTarget' | 'reasonFull' | 'reasonNoCrew' | 'reasonOver'
  | 'hit' | 'miss' | 'crit' | 'sailLost' | 'sailTorn' | 'gunSilenced' | 'crewOverboard' | 'hullSunk' | 'braced' | 'patched' | 'hailFailed' | 'hailWon'
  | 'wonSunk' | 'wonYielded' | 'lostSunk' | 'lostYielded' | 'drawn'
  | 'sideYou' | 'sideThem'
  | 'continue' | 'takeCargo' | 'letGo' | 'pirateShip' | 'leave'
  | 'odds' | 'oddsEasy' | 'oddsGood' | 'oddsEven' | 'oddsHard' | 'oddsDeadly'
  | 'cannons' | 'ammoRound' | 'ammoChain' | 'positionStern' | 'positionBow' | 'positionBeam'
  | 'reasonReloading'  | 'reasonOutOfRange' | 'reasonTooAhead' | 'reasonTooAstern' | 'reasonCooling' | 'reasonNoFight' | 'reasonNotIn'
  | 'distance' | 'aimHint' | 'escaped' | 'lineFires' | 'namedFires' | 'close' | 'chanceNone' | 'onFire' | 'fireOut' | 'burnLeft' | 'aimTitle' | 'actingShip' | 'makesHostile' | 'speedDown' | 'sailsTorn' | 'shipSunk' | 'struck'
  | 'repairRow' | 'repairNote' | 'repaired' | 'hullWhole' | 'hullNote' | 'cargoTaken' | 'cargoFull' | 'letGoToast' | 'salvageHint' | 'salvaged' | 'salvageMend' | 'wreckEmpty' | 'wakeLost' | 'wakeBare'

export const BATTLE_TEXT: Record<BattleTextId, string> = EN.battle.battle

/** Pavel 2026-11-20: repairing costs coins (the words: repair in battle.yaml). `{coin}` is the coin icon, `{n}` the hull now, `{max}` the whole hull, `{cost}` the coins, `{pts}` the points mended, `{gap}` the points missing, `{per}` the price of one point (src/sim/encounter.ts `repairOffer`, src/main.ts `repairHull`). */
export const REPAIR_TEXT: Record<'price' | 'poor' | 'mended' | 'partlyMended' | 'free' | 'freeMended', string> = EN.battle.repair
export const repairText = (id: keyof typeof REPAIR_TEXT, v: { n?: number; max?: number; cost?: number; pts?: number; gap?: number; per?: number } = {}): string =>
  withCoin(REPAIR_TEXT[id]).replaceAll('{n}', String(v.n ?? '')).replaceAll('{max}', String(v.max ?? '')).replaceAll('{cost}', String(v.cost ?? '')).replaceAll('{pts}', String(v.pts ?? '')).replaceAll('{gap}', String(v.gap ?? '')).replaceAll('{per}', String(v.per ?? ''))

export const battleText = (id: BattleTextId, v: { n?: number | string; max?: number; part?: string; pct?: number; who?: string; village?: string; rating?: string; action?: string; d?: number; a?: number; b?: number } = {}): string =>
  BATTLE_TEXT[id].replaceAll('{n}', String(v.n ?? '')).replaceAll('{max}', String(v.max ?? '')).replaceAll('{part}', v.part ?? '').replaceAll('{pct}', String(v.pct ?? '')).replaceAll('{who}', v.who ?? '').replaceAll('{village}', v.village ?? 'a village').replaceAll('{rating}', v.rating ?? '').replaceAll('{action}', v.action ?? '').replaceAll('{d}', String(v.d ?? '')).replaceAll('{a}', String(v.a ?? '')).replaceAll('{b}', String(v.b ?? ''))

/** Q497 (Pavel 2026-11-20): what the chosen action will do, at the top of the view (touch) or under the strip (desktop); there is no DO button (the focused row has its own ring), with the numbers of the moment (src/sim/aimDescribe.ts picks the ids and fills them).
 * `{name}` is filled wherever it appears (every `{key}` given), so a line may use a value twice. */
export type DescribeTextId = 'shotChance' | 'shotNoChance' | 'shotHull' | 'shotHullCrit' | 'shotWalls' | 'shotWallsCrit' | 'shotSails' | 'shotGun' | 'shotCrew' | 'shotReload' | 'brace' | 'braceNow' | 'patch' | 'patchFull' | 'hail' | 'yield' | 'leave' | 'leaveBefore' | 'fightOn' | 'takeCargo' | 'letGo' | 'continue' | 'again'
export const DESCRIBE_TEXT: Record<DescribeTextId, string> = EN.battle.describe
export const describeText = (id: DescribeTextId, v: Record<string, string | number> = {}): string =>
  Object.entries(v).reduce((t, [k, x]) => t.split(`{${k}}`).join(String(x)), DESCRIBE_TEXT[id] as string)

/** Pavel 2026-11-20: what a shot did, told when it lands (src/sim/shotReport.ts; a volley that lands together is one line). The words: shot in battle.yaml. `{lead}` the opening ("Hit", "Heavy hit"), `{part}` the part, `{d}` the points lost, `{a}` before, `{b}` after, `{h}` balls that hit, `{n}` balls fired, `{m}` morale lost.
 * `you*`: the player fired; `them*`: a pirate did. Parts are lower case. Keep a line under about 40 characters: the touch toast at 800x330 wraps (and shrinks) beyond that. */
export type ShotTextId = 'groupWalls' | 'partWalls' | 'youMiss' | 'youMissMany' | 'themMiss' | 'themMissMany' | 'youHit' | 'youHitMany' | 'themHit' | 'themHitMany' | 'youNoEffect' | 'themNoEffect' | 'themCaptain' | 'leadYou' | 'leadYouCrit' | 'leadThem' | 'leadThemCrit' | 'hardTail' | 'sailGone' | 'moraleLost' | 'fire' | 'youPatch' | 'youStrip' | 'themPatch' | 'youBrace' | 'themBrace' | 'hailRefused' | 'hailWon' | 'fightGroup' | 'fightOngoing' | 'out0' | 'out1' | 'out2' | 'out3' | 'out4' | 'out5' | 'groupBalls' | 'groupHulls' | 'partHull' | 'partSails' | 'partGun' | 'partCrew'
export const SHOT_TEXT: Record<ShotTextId, string> = EN.battle.shot
export const shotWords = (id: ShotTextId, v: Record<string, string | number | undefined> = {}): string =>
  Object.entries(v).reduce((s, [k, x]) => s.replaceAll(`{${k}}`, String(x ?? '')), SHOT_TEXT[id] as string)
