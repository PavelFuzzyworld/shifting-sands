// The train menu (Q312) drawn while the ship lies locked alongside a train: the village menu's panel (src/ui/villageMenu.ts drawHubMenu) with the train's name, its status lines and its rows, no speaker window in this phase.
// Layout, picking and hover are the village menu's (src/sim/villageMenu.ts villageMenuLayout / villageMenuPick / villageHover) with the speaker off.
import type { PadFamily } from '../input/padLayouts.ts'
import { trainStatus, trainTitle, type TrainInfo, type TrainRow } from '../sim/trainMenu.ts'
import type { Rect } from '../sim/uiKit.ts'
import { drawHubMenu } from './villageMenu.ts'

export interface TrainMenuView {
  info: TrainInfo
  rows: readonly TrainRow[]
  sel: number
  /** null = keyboard. */
  family: PadFamily | null
  w: number
  h: number
  touch: boolean
  scale?: number
  safe?: Rect
}

export const drawTrainMenu = (v: TrainMenuView): void => drawHubMenu({ ...v, title: trainTitle(v.info), lines: trainStatus(v.info) })
