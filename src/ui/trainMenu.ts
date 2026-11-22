// The train menu (Q312) drawn while the ship lies locked alongside a train: the village menu's panel (src/ui/villageMenu.ts drawHubMenu) with the train's name, its status lines and, since Q584
// (Pavel 2026-11-21: expensive choices are HELD), a HOLD LIST like the village's (src/ui/holdList.ts): rows with a note, the Cross glyph and its ring on the focused row, a description box under the rows
// (touch: a card in the top band). No speaker window in this phase. Where things stand: src/sim/villageMenu.ts villageListRects with TRAIN_LIST_ROWS row places.
import { visitFooter } from '../input/bindings.ts'
import type { PadFamily } from '../input/padLayouts.ts'
import { villageText } from '../content/village.ts'
import { TRAIN_LIST_ROWS, trainStatus, trainTitle, type TrainInfo, type TrainRow } from '../sim/trainMenu.ts'
import type { Rect } from '../sim/uiKit.ts'
import type { drawPadFooter } from './kit.ts'
import { drawHubMenu } from './villageMenu.ts'

export interface TrainMenuView {
  info: TrainInfo
  rows: readonly TrainRow[]
  /** The hold list's focused row and how far its ring has filled (0..1). */
  focus: number
  progress: number
  /** Touch: a toast is up in the top band: the description card waits. */
  hideCard?: boolean
  /** Touch: the top band's buttons (the description card stands clear of them). */
  avoid?: readonly Rect[]
  /** null = keyboard. */
  family: PadFamily | null
  w: number
  h: number
  touch: boolean
  scale?: number
  safe?: Rect
}

export const drawTrainMenu = (v: TrainMenuView): void => drawHubMenu({
  ...v, sel: v.focus, title: trainTitle(v.info), lines: trainStatus(v.info),
  list: { rows: v.rows, focus: v.focus, progress: v.progress, slots: TRAIN_LIST_ROWS, ...(v.hideCard ? { hideCard: true } : {}) },
  footer: { pad: [['dpad', villageText('footSelect')], ['south', villageText('footHold')], ['options', villageText('footPause')]] as unknown as Parameters<typeof drawPadFooter>[0], keys: visitFooter(true) }, // (no Back: Undock is a row, the only way off)
})
