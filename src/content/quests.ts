// PLACEHOLDER TEXT (Q304): the words of the Quests menu (Q346). Pavel rewrites ALL of this before launch; keep the ids, change the words.
// `{village}`, `{n}`, `{home}`, `{lost}` and `{cap}` are filled by `questText`.
export type QuestTextId =
  | 'title' | 'close' | 'none' | 'noneNote'
  | 'timberBring' | 'timberCut' | 'timberCutAt' | 'timberNoForest'
  | 'crewFind' | 'crewFindNote' | 'crewFindUnseen' | 'crewPick' | 'crewPickNote' | 'travellerPickNote'
  | 'rescueBring' | 'rescueNoDock' | 'rescueFind' | 'rescueCount' | 'rescueUnseen'
  | 'waypointOn' | 'more' | 'statusTimber' | 'statusTimberFull' | 'statusAboard' | 'statusNone'
  | 'toastSet' | 'toastActive' | 'toastRemoved' | 'toastDone' | 'toastDoneTail' | 'toastMoved' | 'toastMovedTail'

export const QUEST_TEXT: Record<QuestTextId, string> = {
  title: 'Quests',
  close: 'Close',
  none: 'No quests yet',
  noneNote: 'shout to a village with no dock',
  timberBring: 'Bring lumber to {village}',
  timberCut: 'Cut lumber for {village}',
  timberCutAt: 'felled trees give lumber: sail through them fast',
  timberNoForest: 'no forest or log known',
  crewFind: 'Find your crew',
  crewFindNote: '{n} missing in the desert',
  crewFindUnseen: 'none seen yet',
  crewPick: 'Pick up {name} at {village}',
  crewPickNote: 'dock there to take them aboard',
  travellerPickNote: 'dock there: Take travellers aboard',
  rescueBring: 'Bring {n} home to {village}',
  rescueNoDock: 'they need a dock there',
  rescueFind: "Find {village}'s lost",
  rescueCount: '{home}/{lost} home',
  rescueUnseen: 'none seen yet',
  waypointOn: 'waypoint set',
  more: '{n} more not shown',
  statusTimber: 'Lumber aboard: {n}', // (Q494, Pavel 2026-11-20: no "n of cap": it read like a fixed maximum)
  statusTimberFull: 'Lumber aboard: {n} (hold full)',
  statusAboard: 'Travellers aboard: {n}',
  statusNone: 'Choose a quest to set a waypoint there',
  toastSet: 'Waypoint: {village}',
  /** Q381: a quest just taken that has a destination: it becomes the active quest (its waypoint is set). {button} = the Quests button on this device. */
  toastActive: 'New quest: {village} is marked on your map. Press {button} for the Logbook',
  toastRemoved: 'Waypoint removed',
  toastDone: 'Quest step done: waypoint cleared',
  toastDoneTail: ' (waypoint cleared)',
  toastMoved: 'Waypoint moved on: {village}',
  toastMovedTail: ' (waypoint: {village})',
}

export const questText = (id: QuestTextId, v: { button?: string; village?: string; name?: string; n?: number; home?: number; lost?: number; cap?: number } = {}): string =>
  QUEST_TEXT[id].replace('{button}', v.button ?? 'Logbook').replace('{village}', v.village ?? 'the village').replace('{name}', v.name ?? 'someone').replace('{n}', String(v.n ?? 0)).replace('{home}', String(v.home ?? 0)).replace('{lost}', String(v.lost ?? 0)).replace('{cap}', String(v.cap ?? 0))
