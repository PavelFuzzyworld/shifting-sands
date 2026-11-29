// The train menu (Q312, Q329): what a train offers while the ship lies locked alongside it, as plain data. Pure: no engine, no DOM. A train is ONE entity (Q329, Pavel 2026-11-15): one menu per
// train, whichever car the ship physically lies at (that car is the lock-on's business, never shown). The Express: Talk / Passengers / Trade / Repair / Smuggle; the Freight: Trade / Cargo / Talk /
// Repair / Smuggle; every row says 'soon' (Q296 phases 2 and 4 bring the real talk and trade) except Undock. src/ui/trainMenu.ts draws it with the village menu's panel. Q584 (Pavel 2026-11-21: expensive choices are HELD; Q679: a PRESS list now, only Repair and (Q702) Ride along are held): a list like the village's (src/sim/holdList.ts, run by src/main.ts): the D-pad focuses, Cross chooses; the last row Undock is the only way off.
import { battleText } from '../content/battle.ts'
import { TRAIN_TEXT, trainName, trainText, type TrainTextId } from '../content/trains.ts'
import { repairMention, type SkillSay } from '../content/skills.ts'
import { TUNING } from './tuning.ts'
import { repairOffer } from './encounter.ts'
import type { MenuSpec } from './menuList.ts'
import type { MenuRow } from './uiKit.ts'
import type { TrainKind } from './trains.ts'

export type TrainRowId = 'ride' | 'trade' | 'talk' | 'passengers' | 'cargo' | 'repair' | 'smuggle' | 'undock'
/** A train menu row: a hold-list row (Q584: chosen by HOLDING Cross, src/sim/holdList.ts) with its description. */
export type TrainRow = MenuRow<TrainRowId> & { desc: string; /** Q679: how the row is chosen (set by `trainSpec`). */ choose?: 'hold' | 'press' }
export interface TrainInfo {
  kind: TrainKind
  /** People aboard the train now. */
  aboard: number
}
/** Q376 slice 2: with the ship's hull (points now and when whole) the Repair row works while the hull is damaged: it costs coins (`coins` = the purse; src/sim/encounter.ts `repairOffer`). */
export interface TrainHull { now: number; max: number; coins: number; /** Q657 S2: the price of a point with the crew's Engineer. */ per?: number; /** Q747 slice 4: the crew's Engineer and who gives it. */ say?: SkillSay }

const DESC: Record<TrainRowId, TrainTextId> = { ride: 'descRide', trade: 'descTrade', talk: 'descTalk', passengers: 'descPassengers', cargo: 'descCargo', repair: 'descRepair', smuggle: 'descSmuggle', undock: 'descUndock' }
const desc = (id: TrainRowId): string => TRAIN_TEXT[DESC[id]]
const soon = (id: TrainRowId, label: string): TrainRow => ({ id, label, enabled: false, note: TRAIN_TEXT.noteSoon, desc: desc(id) })

/** Q584: the row places of the train menu's hold list (five rows of the train's own and Undock). */
export const TRAIN_LIST_ROWS = 6

/** The menu's rows, top to bottom. */
export function trainRows(i: Pick<TrainInfo, 'kind'> & { hull?: TrainHull }): TrainRow[] {
  const T = TRAIN_TEXT
  const own = i.kind === 'passenger' ? [soon('talk', T.rowTalk), soon('passengers', T.rowPassengers), soon('trade', T.rowTrade)] : [soon('trade', T.rowTrade), soon('cargo', T.rowCargo), soon('talk', T.rowTalk)]
  const repair: TrainRow = !i.hull ? soon('repair', T.rowRepair) : i.hull.now < i.hull.max ? { id: 'repair', label: T.rowRepair, ...repairOffer(i.hull.now, i.hull.max, i.hull.coins, i.hull.per), desc: desc('repair') + repairMention(i.hull.per, TUNING.money.repairPoint, i.hull.say) } : { id: 'repair', label: T.rowRepair, enabled: false, note: battleText('hullWhole'), desc: desc('repair') }
  const ride: TrainRow = { id: 'ride', label: T.rowRide, enabled: true, desc: desc('ride') } // (Q597: couple the boat to the end and ride along; held like every row)
  const rows = [ride, ...own, repair] // (Q597: six rows at most (Pavel's answer 1): Ride along took the place of the 'soon' Smuggle row, which comes back when smuggling is built)
  return [...rows, { id: 'undock', label: T.rowUndock, enabled: true, desc: desc('undock') }] // (Undock is the last row and the ONLY way off the train, Q584: Circle does nothing, like the village's Set sail)
}

/** Q591: how the train menu chooses; Circle does nothing (Undock is the last row and the only way off). Q679 (Pavel 2026-11-24: only commitments stay held): a PRESS list, Repair (it costs coins) HELD. */
export const TRAIN_CHOOSE = { choose: 'press', circle: 'none' } as const satisfies Pick<MenuSpec, 'choose' | 'circle'>
/** Q591: the train menu as a menu (src/sim/menuList.ts). */
export const trainSpec = (rows: readonly TrainRow[]): MenuSpec & { rows: readonly TrainRow[] } => ({ id: 'train', ...TRAIN_CHOOSE, limit: TRAIN_LIST_ROWS, pin: true, rows: rows.map((r) => ({ ...r, choose: r.id === 'repair' || r.id === 'ride' ? ('hold' as const) : ('press' as const) /* (Q702, Pavel 2026-11-24: coupling to the train is held too) */ })) })

/** The panel's title. */
export const trainTitle = (i: Pick<TrainInfo, 'kind'>): string => trainName(i.kind)

/** The status lines: the people aboard (no car numbers: the train is one entity, Q329). */
export function trainStatus(i: TrainInfo): string[] {
  return [trainText('statusAboard', { n: i.aboard })]
}

/** The first enabled row (the one focused when the menu opens, as the menu core does): Ride along (Q597). */
/** (Q626: the game's hold list (main.ts trainList) opens via the shared focusOnOpen; this stays as the tests' statement that Ride along is the first enabled row.) */
export const trainFirstEnabled = (rows: readonly TrainRow[]): number => Math.max(0, rows.findIndex((r) => r.enabled))
