// The train menu (Q312, Q329): what a train offers while the ship lies locked alongside it, as plain data. Pure: no engine, no DOM. A train is ONE entity (Q329, Pavel 2026-11-15): one menu per
// train, whichever car the ship physically lies at (that car is the lock-on's business, never shown). The Express: Talk / Passengers / Trade / Repair / Smuggle; the Freight: Trade / Cargo / Talk /
// Repair / Smuggle; every row says 'soon' (Q296 phases 2 and 4 bring the real talk and trade) except Undock. src/ui/trainMenu.ts draws it with the village menu's panel; src/sim/trainDock.ts drives the selection.
import { battleText } from '../content/battle.ts'
import { TRAIN_TEXT, trainName, trainText } from '../content/trains.ts'
import { repairOffer } from './encounter.ts'
import type { MenuRow } from './uiKit.ts'
import type { TrainKind } from './trains.ts'

export type TrainRowId = 'trade' | 'talk' | 'passengers' | 'cargo' | 'repair' | 'smuggle' | 'undock'
export type TrainRow = MenuRow<TrainRowId>
export interface TrainInfo {
  kind: TrainKind
  /** People aboard the train now. */
  aboard: number
}
/** Q376 slice 2: with the ship's hull (points now and when whole) the Repair row works while the hull is damaged: it costs coins (`coins` = the purse; src/sim/encounter.ts `repairOffer`). */
export interface TrainHull { now: number; max: number; coins: number }

const soon = (id: TrainRowId, label: string): TrainRow => ({ id, label, enabled: false, note: TRAIN_TEXT.noteSoon })

/** The menu's rows, top to bottom. */
export function trainRows(i: Pick<TrainInfo, 'kind'> & { hull?: TrainHull }): TrainRow[] {
  const T = TRAIN_TEXT
  const own = i.kind === 'passenger' ? [soon('talk', T.rowTalk), soon('passengers', T.rowPassengers), soon('trade', T.rowTrade)] : [soon('trade', T.rowTrade), soon('cargo', T.rowCargo), soon('talk', T.rowTalk)]
  const repair: TrainRow = !i.hull ? soon('repair', T.rowRepair) : i.hull.now < i.hull.max ? { id: 'repair', label: T.rowRepair, ...repairOffer(i.hull.now, i.hull.max, i.hull.coins) } : { id: 'repair', label: T.rowRepair, enabled: false, note: battleText('hullWhole') }
  const rows = [...own, repair, soon('smuggle', T.rowSmuggle)]
  return [...rows, { id: 'undock', label: T.rowUndock, enabled: true }]
}

/** The panel's title. */
export const trainTitle = (i: Pick<TrainInfo, 'kind'>): string => trainName(i.kind)

/** The status lines: the people aboard (no car numbers: the train is one entity, Q329). */
export function trainStatus(i: TrainInfo): string[] {
  return [trainText('statusAboard', { n: i.aboard })]
}

/** The first enabled row (the one selected when the menu opens): Undock, the only one that works for now. */
export const trainFirstEnabled = (rows: readonly TrainRow[]): number => Math.max(0, rows.findIndex((r) => r.enabled))
