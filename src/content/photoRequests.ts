// PLACEHOLDER TEXT (Q304, Q342): the Mayors' photo requests: the Mayor's rows, the Quests rows and the notice. Pavel rewrites ALL of this before launch; keep the ids, change the words.
// `{what}` = the subject as 'a lighthouse' / 'a lighthouse at night', `{pay}` the coins, `{village}` the Mayor's village, `{hint}` one line on where to find the subject, `{coin}` the coin icon. No dev wording, no toast that repeats what is on screen (Pavel).
import { withCoin } from './money.ts'

export type PhotoReqTextId = 'askRow' | 'askDesc' | 'askNote' | 'askAcceptedDesc' | 'showRow' | 'showDesc' | 'showNote' | 'questTake' | 'questTakeNote' | 'questShow' | 'questShowNote' | 'toastTaken'
const PHOTO_REQ_TEXT: Record<PhotoReqTextId, string> = {
  askRow: 'Photo request: {what}',
  askDesc: 'The Mayor would like a photograph of {what}. Accept first, then take it through your spyglass: a photo taken before you accept does not count.',
  askNote: 'Pays {pay} {coin}',
  askAcceptedDesc: 'You have taken this request. Photograph {what} through your spyglass, then come back and show the Mayor.',
  showRow: 'Show the photo of {what}',
  showDesc: 'Show the Mayor your photo of {what}.',
  showNote: 'Pays {pay} {coin}',
  questTake: 'Photograph {what}',
  questTakeNote: 'For the Mayor of {village}: {hint}',
  questShow: 'Show the photo of {what}',
  questShowNote: 'The Mayor of {village} pays when you show it',
  toastTaken: 'A photo for the Mayor of {village}',
}

/** The subject of each kind of request, as it reads after 'Photograph' (src/sim/photoRequests.ts PhotoKind). */
const WHAT: Record<string, string> = { lh: 'a lighthouse', ship: 'a trade ship', train: 'a train', herd: 'a herd', pet: 'a house cat', bigcat: 'big cats', sandfish: 'sand fish', pirate: 'a pirate ship', ghost: 'the ghost ship' }
/** One line on where to find each kind (the Quests row's note). */
const HINT: Record<string, string> = {
  lh: 'lighthouses stand on the coasts and islands',
  ship: 'trade ships call at the docks and sail the trade lanes',
  train: 'the trains run along the Ridge Line',
  herd: 'herds graze on the green pastures',
  pet: 'house cats lounge in the villages',
  bigcat: 'lions and tigers roam the dunes',
  sandfish: 'sand fish follow a fast ship over the dunes',
  pirate: 'pirate ships patrol the trade lanes',
  ghost: 'the ghost ship drifts over open water at night',
}
/** The subject as the rows say it: 'a lighthouse', or 'a lighthouse at night'. */
export const photoWhat = (kind: string, night: boolean): string => `${WHAT[kind] ?? kind}${night ? ' at night' : ''}`
export const photoHint = (kind: string): string => HINT[kind] ?? ''
export const photoReqText = (id: PhotoReqTextId, v: { what?: string; pay?: number; village?: string; hint?: string } = {}): string =>
  withCoin(PHOTO_REQ_TEXT[id]).replaceAll('{what}', v.what ?? '').replaceAll('{pay}', String(v.pay ?? 0)).replaceAll('{village}', v.village ?? 'a village').replaceAll('{hint}', v.hint ?? '')
