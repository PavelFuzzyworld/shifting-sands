// PLACEHOLDER TEXT (Q304): the player's vessel (Q374 / Q403): the sailboat every game sails (the mayor gives it in the intro, src/content/talk.ts) and the dinghy's one note. Pavel rewrites ALL of this before launch; keep the ids, change the words.
export type VesselTextId = 'tooSmallBoard' | 'pickUp' | 'noRoom' | 'holdFull' | 'tookAboard' | 'tookAboardMany' | 'steppedOff' | 'steppedOffMany'

export const VESSEL_TEXT: Record<VesselTextId, string> = {
  tooSmallBoard: 'Your dinghy is too small to take anyone aboard',
  // Q403: travellers ride in the cargo and step off at the next dock that is not their home; the village menu's row takes them aboard again
  pickUp: 'Take travellers aboard ({n})',
  noRoom: 'no room aboard',
  holdFull: 'Hold full: toss timber in the ship\'s book',
  tookAboard: '{name} is aboard again',
  tookAboardMany: '{n} travellers are aboard again',
  steppedOff: '{name} stepped off at {village}',
  steppedOffMany: '{n} travellers stepped off at {village}',
}

/** The text of `id` with `{n}`, `{name}` and `{village}` filled. */
export const vesselText = (id: VesselTextId, v: { n?: number; name?: string; village?: string } = {}): string =>
  VESSEL_TEXT[id].replace('{n}', String(v.n ?? 0)).replace('{name}', v.name ?? 'A traveller').replace('{village}', v.village ?? 'a village')
