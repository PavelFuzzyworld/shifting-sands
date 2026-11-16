// The train menu (Q312): what a train offers while the ship lies locked alongside it, as plain data. Pure: no engine, no DOM. The Express: Talk / Passengers / Trade; the Freight: Trade / Cargo / Talk;
// every row says 'soon' (Q296 phases 2 and 4 bring the real talk and trade) except Undock. src/ui/trainMenu.ts draws it with the village menu's panel; src/sim/trainDock.ts drives the selection.
import { TRAIN_TEXT, trainName, trainText } from '../content/trains.ts'
import type { MenuRow } from './uiKit.ts'
import type { TrainKind } from './trains.ts'

export type TrainRowId = 'trade' | 'talk' | 'passengers' | 'cargo' | 'undock'
export type TrainRow = MenuRow<TrainRowId>
export interface TrainInfo {
  kind: TrainKind
  /** The car the ship lies at (0-based) and how many cars the train has. */
  car: number
  cars: number
  /** People aboard the train now. */
  aboard: number
}

const soon = (id: TrainRowId, label: string): TrainRow => ({ id, label, enabled: false, note: TRAIN_TEXT.noteSoon })

/** The menu's rows, top to bottom. */
export function trainRows(i: Pick<TrainInfo, 'kind'>): TrainRow[] {
  const T = TRAIN_TEXT
  const rows = i.kind === 'passenger' ? [soon('talk', T.rowTalk), soon('passengers', T.rowPassengers), soon('trade', T.rowTrade)] : [soon('trade', T.rowTrade), soon('cargo', T.rowCargo), soon('talk', T.rowTalk)]
  return [...rows, { id: 'undock', label: T.rowUndock, enabled: true }]
}

/** The panel's title. */
export const trainTitle = (i: Pick<TrainInfo, 'kind'>): string => trainName(i.kind)

/** The status lines: the car and the people aboard. */
export function trainStatus(i: TrainInfo): string[] {
  return [trainText('statusCar', { n: i.car + 1, m: i.cars }), trainText('statusAboard', { n: i.aboard })]
}

/** The first enabled row (the one selected when the menu opens): Undock, the only one that works for now. */
export const trainFirstEnabled = (rows: readonly TrainRow[]): number => Math.max(0, rows.findIndex((r) => r.enabled))
