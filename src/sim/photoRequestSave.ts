// The saved photo requests of a world seed (Q342): the requests the player has taken on at the Mayors (src/sim/photoRequests.ts PhotoBook). Pure: no engine, no DOM; src/mapStore.ts keeps the text under `photoRequestsKey`.
// Format: {v:1, q:[[giver, rung 0..9, kind, night 0|1, state index]]}. Bad rows are dropped one by one (an unknown kind, a repeated (giver, rung), a state or rung out of range); anything unreadable or of another version is an empty book.
import { emptyPhotoBook, KIND_ORDER, type PhotoBook, type PhotoState } from './photoRequests.ts'

export const photoRequestsKey = (seed: number): string => `shifting-sands:photoRequests:v1:seed${seed}`

const STATES: readonly PhotoState[] = ['accepted', 'taken', 'paid']
/** The most requests read back (a save of a bigger world is cut). */
const MAX_ROWS = 400
/** The highest rung number kept (a ladder has at most `TUNING.photoRequests.rungs` rungs; ten leaves room to retune). */
const MAX_RUNG = 9

export function encodePhotoRequests(b: PhotoBook): string {
  return JSON.stringify({ v: 1, q: b.requests.map((r) => [r.giver, r.rung, r.kind, r.night ? 1 : 0, STATES.indexOf(r.state)]) })
}

const int = (n: unknown, lo: number, hi: number): number | undefined => (typeof n === 'number' && Number.isInteger(n) && n >= lo && n <= hi ? n : undefined)

/** A saved book; an empty one for anything missing, malformed or of another version. */
export function decodePhotoRequests(text: string | null | undefined): PhotoBook {
  if (!text) return emptyPhotoBook()
  try {
    const o = JSON.parse(text) as { v?: unknown; q?: unknown }
    if (!o || o.v !== 1) return emptyPhotoBook()
    const book = emptyPhotoBook()
    if (Array.isArray(o.q)) for (const r of o.q.slice(0, MAX_ROWS)) {
      if (!Array.isArray(r) || r.length !== 5) continue
      const giver = typeof r[0] === 'string' && /^[a-z]{1,12}:[A-Za-z0-9_-]{1,24}$/.test(r[0]) ? r[0] : undefined, rung = int(r[1], 0, MAX_RUNG), kind = KIND_ORDER.find((k) => k === r[2]), night = int(r[3], 0, 1), st = int(r[4], 0, STATES.length - 1)
      if (!giver || rung === undefined || !kind || night === undefined || st === undefined) continue
      if (book.requests.some((x) => x.giver === giver && x.rung === rung)) continue
      book.requests.push({ giver, rung, kind, night: night === 1, state: STATES[st]! })
    }
    return book
  } catch {
    return emptyPhotoBook()
  }
}
