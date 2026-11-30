// The saved trophies of a world seed (Q802): which of the world's trophies have been photographed (found) and which of those a Mayor has paid for (src/sim/trophies.ts TrophyBook). Pure: no engine, no DOM; src/mapStore.ts keeps the text under `trophiesKey`.
// Format: {v:1, f:[ids found], p:[ids paid]}. An id out of range or repeated is dropped; a paid id that is not found is dropped; anything unreadable or of another version is an empty book.
import { emptyTrophyBook, type TrophyBook } from './trophies.ts'

export const trophiesKey = (seed: number): string => `shifting-sands:trophies:v1:seed${seed}`
/** The highest trophy id kept (the world has `TUNING.trophies.count`; thirty leaves room to retune). */
const MAX_ID = 29

export const encodeTrophies = (b: TrophyBook): string => JSON.stringify({ v: 1, f: b.found, p: b.paid })

const ids = (l: unknown): number[] => (Array.isArray(l) ? [...new Set(l.filter((n): n is number => typeof n === 'number' && Number.isInteger(n) && n >= 0 && n <= MAX_ID))].sort((a, b) => a - b) : [])

/** A saved book; an empty one for anything missing, malformed or of another version. */
export function decodeTrophies(text: string | null | undefined): TrophyBook {
  if (!text) return emptyTrophyBook()
  try {
    const o = JSON.parse(text) as { v?: unknown; f?: unknown; p?: unknown }
    if (!o || o.v !== 1) return emptyTrophyBook()
    const found = ids(o.f)
    return { found, paid: ids(o.p).filter((n) => found.includes(n)) }
  } catch {
    return emptyTrophyBook()
  }
}
