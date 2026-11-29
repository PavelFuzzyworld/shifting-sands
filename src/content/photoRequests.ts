// The Mayors' photo requests (Q304, Q342): the Mayor's rows, the Quests rows and the notice.
// THE WORDS ARE IN src/content/text/en/photoRequests.yaml (Q776); this file holds the ids and the fill helpers.
// `{what}` = the subject as 'a lighthouse' / 'a lighthouse at night', `{pay}` the coins, `{village}` the Mayor's village, `{hint}` one line on where to find the subject, `{coin}` the coin icon. No dev wording, no toast that repeats what is on screen (Pavel).
import { withCoin } from './money.ts'
import EN from './text/en.gen.ts'

export type PhotoReqTextId = 'askRow' | 'askDesc' | 'askNote' | 'askAcceptedDesc' | 'showRow' | 'showDesc' | 'showNote' | 'questTake' | 'questTakeNote' | 'questShow' | 'questShowNote' | 'toastTaken'
const PHOTO_REQ_TEXT: Record<PhotoReqTextId, string> = EN.photoRequests.photoReq

/** The subject of each kind of request, as it reads after 'Photograph' (src/sim/photoRequests.ts PhotoKind). */
const WHAT: Record<string, string> = EN.photoRequests.what
/** One line on where to find each kind (the Quests row's note). */
const HINT: Record<string, string> = EN.photoRequests.hint
/** The subject as the rows say it: 'a lighthouse', or 'a lighthouse at night'. */
export const photoWhat = (kind: string, night: boolean): string => `${WHAT[kind] ?? kind}${night ? ' at night' : ''}`
export const photoHint = (kind: string): string => HINT[kind] ?? ''
export const photoReqText = (id: PhotoReqTextId, v: { what?: string; pay?: number; village?: string; hint?: string } = {}): string =>
  withCoin(PHOTO_REQ_TEXT[id]).replaceAll('{what}', v.what ?? '').replaceAll('{pay}', String(v.pay ?? 0)).replaceAll('{village}', v.village ?? 'a village').replaceAll('{hint}', v.hint ?? '')
