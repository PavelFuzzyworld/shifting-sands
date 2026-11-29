// THE WORDS ARE IN src/content/text/en/trains.yaml (Q776). Every player-facing word of the train lock-on (Q312): the trains' names, the hints and the reasons, the captions, the menu's rows and status lines.
// `{train}`, `{n}` and `{m}` are filled by `fillTrain` / `trainText`; the ids are chosen by the pure code (src/sim/dockHint.ts trainHint, src/sim/trainMenu.ts).
import EN from './text/en.gen.ts'
export type TrainTextId =
  | 'nameExpress' | 'nameFreight' | 'catchWord'
  | 'hold' | 'match' | 'side' | 'busy' | 'noRoom' | 'tapReminder'
  | 'captionApproach' | 'captionUndock' | 'aborted'
  // Q639: catching up with a busy train (the hold hint, the tap reminder, the chase's caption, the give-up)
  | 'catchHold' | 'catchTap' | 'captionCatch' | 'catchGiveUp'
  // Q597: riding a train (the Ride row, the coupling / leaving captions, the hold to leave, the ride ended by the train)
  | 'rowRide' | 'descRide' | 'captionCouple' | 'captionUncouple' | 'holdLeave' | 'rideEnded'
  // Q630: look around while riding (the hold hint, the views' names, the hint line in the bottom bar)
  | 'holdLook' | 'viewBoat' | 'viewTug' | 'viewTrackside' | 'lookView' | 'lookBack' | 'lookTurn' | 'lookGlass' | 'lookReset'
  | 'rowTrade' | 'rowTalk' | 'rowPassengers' | 'rowCargo' | 'rowRepair' | 'rowSmuggle' | 'rowUndock' | 'noteSoon'
  | 'statusAboard'
  | 'descTrade' | 'descTalk' | 'descPassengers' | 'descCargo' | 'descRepair' | 'descSmuggle' | 'descUndock'

export const TRAIN_TEXT: Record<TrainTextId, string> = EN.trains

/** `template` with `{train}`, `{n}` and `{m}` filled. */
export function fillTrain(template: string, v: { train?: string; n?: number; m?: number } = {}): string {
  return template.replaceAll('{train}', v.train ?? 'the train').replaceAll('{n}', String(v.n ?? 0)).replaceAll('{m}', String(v.m ?? 0))
}

/** The text of `id` with its variables filled. */
export const trainText = (id: TrainTextId, v: { train?: string; n?: number; m?: number } = {}): string => fillTrain(TRAIN_TEXT[id], v)

/** The train's name: 'The Dusty Express' / 'The Ridge Runner'. */
export const trainName = (kind: 'passenger' | 'cargo'): string => TRAIN_TEXT[kind === 'passenger' ? 'nameExpress' : 'nameFreight']

/** Q630: the name of a look-around view (shown for a few seconds after a cut). */
export const lookViewName = (view: 'boat' | 'tug' | 'trackside'): string => TRAIN_TEXT[view === 'boat' ? 'viewBoat' : view === 'tug' ? 'viewTug' : 'viewTrackside']
