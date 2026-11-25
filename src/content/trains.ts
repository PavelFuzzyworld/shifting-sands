// PLACEHOLDER (Q304): Pavel rewrites all text before launch. Every player-facing word of the train lock-on (Q312): the trains' names, the hints and the reasons, the captions, the menu's rows and status lines. Keep the ids; change the words freely.
// `{train}`, `{n}` and `{m}` are filled by `fillTrain` / `trainText`; the ids are chosen by the pure code (src/sim/dockHint.ts trainHint, src/sim/trainMenu.ts).
export type TrainTextId =
  | 'nameExpress' | 'nameFreight'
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

export const TRAIN_TEXT: Record<TrainTextId, string> = {
  nameExpress: 'The Silver Express',
  nameFreight: 'The Ridge Freight',
  hold: 'Hold to come alongside {train}',
  match: "Match the train's speed and heading",
  side: 'Draw up alongside the train',
  busy: 'The train is busy: wait for it to pass',
  noRoom: 'No room to come alongside here',
  tapReminder: 'Hold to come alongside',
  captionApproach: 'Coming alongside {train}',
  captionUndock: 'Leaving {train}',
  aborted: 'The train pulled away',
  catchHold: 'The train is busy: hold to catch up',
  catchTap: 'Hold to catch up',
  captionCatch: 'Catching up with {train}',
  catchGiveUp: 'The train is still busy: try again later',
  rowRide: 'Ride along',
  descRide: 'Couple your boat to the end of the train and ride along.',
  captionCouple: 'Coupling to {train}',
  captionUncouple: 'Leaving {train}',
  holdLeave: 'Hold to leave {train}',
  rideEnded: 'The train sank into the sand',
  holdLook: 'Hold to look around',
  viewBoat: 'From your boat',
  viewTug: 'From the tug',
  viewTrackside: 'Trackside',
  lookView: 'view',
  lookBack: 'hold: back',
  lookTurn: 'look', // Q701 (Pavel 2026-11-24: show every control of the view): the right stick / a mouse drag
  lookGlass: 'spyglass', // R3 / Y in the boat and tug views (Q697)
  lookReset: 'turn back', // R3 / R in the trackside view
  rowTrade: 'Trade',
  rowTalk: 'Talk',
  rowPassengers: 'Passengers',
  rowCargo: 'Cargo',
  rowRepair: 'Repair',
  rowSmuggle: 'Smuggle',
  rowUndock: 'Undock',
  noteSoon: 'soon',
  statusAboard: '{n} aboard',
  // Q584: the description box of the train menu's hold list (what the focused row does)
  descTrade: 'Buy and sell goods with the train. Coming soon.',
  descTalk: 'Talk with the people aboard. Coming soon.',
  descPassengers: 'Take on or drop off passengers. Coming soon.',
  descCargo: 'Load or unload freight. Coming soon.',
  descRepair: 'The train crew mend 3 points of your hull, for coins.', // (Q692: one repair = a pack of 3)
  descSmuggle: 'Strike a quiet deal with the crew. Coming soon.',
  descUndock: 'Pull away from the train and sail on.',
}

/** `template` with `{train}`, `{n}` and `{m}` filled. */
export function fillTrain(template: string, v: { train?: string; n?: number; m?: number } = {}): string {
  return template.replace('{train}', v.train ?? 'the train').replace('{n}', String(v.n ?? 0)).replace('{m}', String(v.m ?? 0))
}

/** The text of `id` with its variables filled. */
export const trainText = (id: TrainTextId, v: { train?: string; n?: number; m?: number } = {}): string => fillTrain(TRAIN_TEXT[id], v)

/** The train's name: 'The Silver Express' / 'The Ridge Freight'. */
export const trainName = (kind: 'passenger' | 'cargo'): string => TRAIN_TEXT[kind === 'passenger' ? 'nameExpress' : 'nameFreight']

/** Q630: the name of a look-around view (shown for a few seconds after a cut). */
export const lookViewName = (view: 'boat' | 'tug' | 'trackside'): string => TRAIN_TEXT[view === 'boat' ? 'viewBoat' : view === 'tug' ? 'viewTug' : 'viewTrackside']
