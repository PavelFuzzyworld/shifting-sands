// PLACEHOLDER TEXT (Q304): the player's vessel (Q374): the dinghy the game starts in and the sailboat the player takes at the home village (Q403). Pavel rewrites ALL of this
// (and the whole story of how the player gets the boat) before launch; keep the ids, change the words.
export type VesselTextId = 'takeShip' | 'tookShip' | 'tooSmallBoard' | 'tooSmallTimber' | 'pickUp' | 'noRoom' | 'tookAboard' | 'tookAboardMany' | 'steppedOff' | 'steppedOffMany'

export const VESSEL_TEXT: Record<VesselTextId, string> = {
  takeShip: 'Take the sailboat',
  tookShip: 'The sailboat is yours: sail on',
  tooSmallBoard: 'Your dinghy is too small to take anyone aboard',
  tooSmallTimber: 'too small',
  // Q403: travellers ride in the cargo and step off at the next dock that is not their home; the village menu's row takes them aboard again
  pickUp: 'Take travellers aboard ({n})',
  noRoom: 'no room aboard',
  tookAboard: '{name} is aboard again',
  tookAboardMany: '{n} travellers are aboard again',
  steppedOff: '{name} stepped off at {village}',
  steppedOffMany: '{n} travellers stepped off at {village}',
}

/** The text of `id` with `{n}`, `{name}` and `{village}` filled. */
export const vesselText = (id: VesselTextId, v: { n?: number; name?: string; village?: string } = {}): string =>
  VESSEL_TEXT[id].replace('{n}', String(v.n ?? 0)).replace('{name}', v.name ?? 'A traveller').replace('{village}', v.village ?? 'a village')
