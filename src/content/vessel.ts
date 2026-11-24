// PLACEHOLDER TEXT (Q304): the player's vessel (Q374 / Q403): the sailboat every game sails (the mayor gives it in the intro, src/content/talk.ts) and the dinghy's one note. Pavel rewrites ALL of this before launch; keep the ids, change the words.
export type VesselTextId = 'tooSmallBoard' | 'pickUp' | 'noRoom' | 'noRoomLumber' | 'noRoomGoods' | 'noRoomFull' | 'rescued' | 'rescuedHold' | 'allAboard' | 'tookAboard' | 'tookAboardMany' | 'ownWayHome' | 'passedThrough'
  | 'shipsRow' | 'shipsTitle' | 'shipsDeal' | 'shipsYours' | 'shipsAboard' | 'shipsRule' | 'shipsNote' | 'shipsNoteGuns' | 'shipsHold' | 'shipsCurrent' | 'shipsDesc' | 'shipsDescGuns' | 'letGo' | 'letGoMany'

export const VESSEL_TEXT: Record<VesselTextId, string> = {
  tooSmallBoard: 'Your dinghy is too small to take anyone aboard',
  // Q403: travellers step off at the next dock that is not their home; the village menu's row takes them aboard again. Q608: they take a free seat first, the hold only when every seat is taken
  pickUp: 'Take travellers aboard ({n})',
  noRoom: 'no room aboard',
  noRoomLumber: 'No free seat, and lumber fills the hold: toss lumber in the Logbook', // Q607 / Q608: a traveller in reach and no room aboard: the real reason
  noRoomGoods: 'No free seat, and supplies fill the hold: toss supplies in the Logbook',
  noRoomFull: 'No room aboard: every seat and the hold are taken',
  rescued: 'Traveller rescued: {n} aboard', // Q608 (was hard-coded in main.ts, 'crew of n')
  rescuedHold: 'Traveller rescued: riding in the hold', // Q608: no seat was free
  allAboard: 'Every stranded traveller is aboard',
  tookAboard: '{name} is aboard again',
  tookAboardMany: '{n} travellers are aboard again',
  passedThrough: '{name} is here, still on the way home to {village}', // Q621: docking where a rescued traveller waits on the way home (placeholder)
  ownWayHome: '{name} made it home to {village}', // Q550: a traveller finished their own way home on the traders
  // Q505: the Harbour master's ship switch, free at every dock for now (real prices come with Q498, dock limits with Q506)
  shipsRow: 'Ships',
  shipsTitle: 'Limited time only, 100% off',
  shipsDeal: 'Every ship is free: try them all',
  shipsYours: 'You sail: {name}',
  shipsAboard: 'Aboard: {n} travellers, hold {used} / {cap}',
  shipsRule: 'Switch up or down at any dock',
  shipsNote: '{speed} m/s, hold {cap}',
  shipsNoteGuns: '{speed} m/s, hold {cap}, guns',
  shipsHold: 'Hold too full: {used} / {cap}',
  shipsCurrent: 'Sailing it now', // Q591 slice 4: the note of the current tier's (hidden) row, seen only in the dev view
  // Q584: the description box of a Ships row (the hold list)
  shipsDesc: 'Swap your ship for the {name}: {seats} seats. Free today.',
  shipsDescGuns: 'Swap your ship for the {name}: {seats} seats, cannons. Free today.',
  letGo: 'Your hand heads home to {village}',
  letGoMany: '{n} hands head home',
}

/** Q505: the ship names on the Ships screen, T1 first. */
export const TIER_NAMES: Record<'sailboat' | 'shipSmall' | 'ship' | 'shipLarge', string> = { sailboat: 'Sailboat', shipSmall: 'Small ship', ship: 'Medium ship', shipLarge: 'Large ship' }

/** The text of `id` with `{n}`, `{name}` and `{village}` filled. */
export const vesselText = (id: VesselTextId, v: { n?: number; name?: string; village?: string; used?: number; cap?: number; speed?: number; seats?: number } = {}): string =>
  VESSEL_TEXT[id].replace('{n}', String(v.n ?? 0)).replace('{name}', v.name ?? 'A traveller').replace('{village}', v.village ?? 'a village').replace('{used}', String(v.used ?? 0)).replace('{cap}', String(v.cap ?? 0)).replace('{speed}', String(v.speed ?? 0)).replace('{seats}', String(v.seats ?? 0))
