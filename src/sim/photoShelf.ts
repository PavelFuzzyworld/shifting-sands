// Q660 slice S1c (Pavel 2026-11-24: "real images NOW"), PURE: the shelf of the kept photos, the logic apart from the browser (src/photoStore.ts keeps them in IndexedDB, src/photoCapture.ts takes the picture). One photo per SUBJECT per world (a retake replaces it), at most `TUNING.photo.max`
// (the oldest is dropped past that), ordered by a counter (`order`: no wall-clock time anywhere in the game), shown newest first in the Logbook's Photos tab. `shelfRows` are that tab's rows (src/sim/book.ts shows nothing of its own: the game builds them like the Almanac's).
import { photoText } from '../content/photos.ts'
import { TUNING } from './tuning.ts'
import type { MenuRow } from './uiKit.ts'

/** What the shelf knows of a photo (the picture itself, a Blob, is the store's). */
export interface ShelfPhoto { key: string; name: string; order: number; /** A short label for a narrow row (touch): 'Lighthouse · Saltwick'. */ short?: string }

/** Newest first (the highest `order`); equal orders (a damaged store) by key, so the list is always the same. */
export const newestFirst = <T extends ShelfPhoto>(photos: readonly T[]): T[] => [...photos].sort((a, b) => b.order - a.order || (a.key < b.key ? -1 : a.key > b.key ? 1 : 0))

/** What storing a photo of `key` does to the shelf `have`: its `order` (one past the highest: a counter) and the keys to delete: an older photo of the same subject (a retake replaces it, and takes the newest place) and, past `max`, the oldest ones (never the new one). */
export function planPut(have: readonly ShelfPhoto[], key: string, max: number = TUNING.photo.max): { order: number; drop: string[] } {
  const order = have.reduce((m, p) => Math.max(m, p.order), -1) + 1
  const keep = newestFirst(have.filter((p) => p.key !== key)), room = Math.max(0, max - 1)
  return { order, drop: [...(have.some((p) => p.key === key) ? [key] : []), ...keep.slice(room).map((p) => p.key)] }
}

/** Q678: a FREE photo (nothing, or something out of range, centred; the roll) is stored under a key `roll:<n>` that is never replaced: `ROLL_NEW` asks the store for the next one (its counter is one past the highest roll number on the shelf). */
export const ROLL_NEW = 'roll:'
export const isRollKey = (key: string): boolean => /^roll:\d+$/.test(key)
export function nextRollKey(have: readonly ShelfPhoto[]): string {
  const n = have.reduce((m, p) => (isRollKey(p.key) ? Math.max(m, Number(p.key.slice(5))) : m), 0)
  return `roll:${n + 1}`
}

/** A row of the Photos tab. */
export type ShelfRow = MenuRow & { kind: 'photo' | 'close' | 'none'; /** A photo row's subject key. */ photo?: string }
export const shelfRowId = (key: string): string => `photo:${key}`
/** The Photos tab's rows: a row per photo, newest first, then Close; `touch`: the short labels (a half-width row); with none a greyed row that says so (`loaded` false: while the shelf is being read nothing is said yet). */
export function shelfRows(photos: readonly ShelfPhoto[], loaded = true, touch = false): ShelfRow[] {
  const rows: ShelfRow[] = newestFirst(photos).map((p) => ({ id: shelfRowId(p.key), kind: 'photo', label: touch && p.short ? p.short : p.name, enabled: true, photo: p.key }))
  if (!rows.length) rows.push({ id: 'none', kind: 'none', label: photoText(loaded ? 'none' : 'loading'), enabled: false })
  rows.push({ id: 'close', kind: 'close', label: photoText('close'), enabled: true })
  return rows
}
