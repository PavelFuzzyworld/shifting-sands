// Q660 slice S1c (Pavel 2026-11-24: "real images NOW"), PURE: the shelf of the kept photos, the logic apart from the browser (src/photoStore.ts keeps them in IndexedDB, src/photoCapture.ts takes the picture). One photo per SUBJECT per world (a retake replaces it, Q674: after the player chose it), at most `TUNING.photo.max` of them
// (a safety net: subjects are a finite set), plus the FREE photos of the roll (`roll:<n>`) which have their own cap `TUNING.photo.rollMax` (Q676: a full roll refuses the next free photo, nothing is ever dropped to make room, and a free photo never pushes out a subject photo or the reverse), ordered by a counter (`order`: no wall-clock time anywhere in the game), shown newest first in the Logbook's Photos tab. `shelfRows` are that tab's rows (src/sim/book.ts shows nothing of its own: the game builds them like the Almanac's).
import { photoText } from '../content/photos.ts'
import { TUNING } from './tuning.ts'
import type { MenuRow } from './uiKit.ts'

/** What the shelf knows of a photo (the picture itself, a Blob, is the store's). */
export interface ShelfPhoto { key: string; name: string; order: number; /** A short label for a narrow row (touch): 'Lighthouse · Saltwick'. */ short?: string }

/** Newest first (the highest `order`); equal orders (a damaged store) by key, so the list is always the same. */
export const newestFirst = <T extends ShelfPhoto>(photos: readonly T[]): T[] => [...photos].sort((a, b) => b.order - a.order || (a.key < b.key ? -1 : a.key > b.key ? 1 : 0))

/** What storing a photo of `key` does to the shelf `have`: its `order` (one past the highest: a counter) and the keys to delete: an older photo of the same subject (a retake replaces it, and takes the newest place) and, past `max` SUBJECT photos, the oldest subject photos (never the new one: a safety net). Q676: free `roll:` photos are never dropped, and never count against `max`; a NEW roll photo with `rollMax` rolls on the shelf is `refused` (nothing is stored). */
export function planPut(have: readonly ShelfPhoto[], key: string, max: number = TUNING.photo.max, rollMax: number = TUNING.photo.rollMax): { order: number; drop: string[]; refused?: boolean } {
  const order = have.reduce((m, p) => Math.max(m, p.order), -1) + 1, roll = isRollKey(key), same = have.some((p) => p.key === key)
  if (roll && !same && rollCount(have) >= rollMax) return { order, drop: [], refused: true }
  const subjects = newestFirst(have.filter((p) => p.key !== key && !isRollKey(p.key))), room = Math.max(0, max - 1)
  return { order, drop: [...(same ? [key] : []), ...(roll ? [] : subjects.slice(room).map((p) => p.key))] }
}

/** Q676: the free photos (the roll) on the shelf, and whether the roll is full (the next free photo is refused). */
export const rollCount = (have: readonly { key: string }[]): number => have.filter((p) => isRollKey(p.key)).length
export const rollFull = (have: readonly { key: string }[], rollMax: number = TUNING.photo.rollMax): boolean => rollCount(have) >= rollMax
/** The shelf `have` after a photo of `key` was kept (the game's cached copy, so a refusal or a retake choice needs no wait): `key` ROLL_NEW is the next `roll:<n>`; an older photo of the same key goes. */
export function withPhoto(have: readonly ShelfPhoto[], key: string, name: string, short?: string): ShelfPhoto[] {
  const at = key === ROLL_NEW ? nextRollKey(have) : key, order = have.reduce((m, p) => Math.max(m, p.order), -1) + 1
  return [...have.filter((p) => p.key !== at), { key: at, name, order, ...(short ? { short } : {}) }]
}
export const withoutPhoto = (have: readonly ShelfPhoto[], key: string): ShelfPhoto[] => have.filter((p) => p.key !== key)
/** Q676: the row to focus in the Photos list after deleting `key` from the shelf `have`: the next photo (the one that follows it in the list, newest first), else the one before it, else the 'none' row. */
export function focusAfterDelete(have: readonly ShelfPhoto[], key: string): string {
  const list = newestFirst(have), i = list.findIndex((p) => p.key === key), rest = list.filter((p) => p.key !== key)
  if (!rest.length) return 'none'
  return shelfRowId(rest[Math.min(Math.max(i, 0), rest.length - 1)]!.key)
}

/** Q678: a FREE photo (nothing, or something out of range, centred; the roll) is stored under a key `roll:<n>` that is never replaced (Q676: and never dropped; with `TUNING.photo.rollMax` of them the shutter refuses): `ROLL_NEW` asks the store for the next one (its counter is one past the highest roll number on the shelf). */
export const ROLL_NEW = 'roll:'
export const isRollKey = (key: string): boolean => /^roll:\d+$/.test(key)
export function nextRollKey(have: readonly ShelfPhoto[]): string {
  const n = have.reduce((m, p) => (isRollKey(p.key) ? Math.max(m, Number(p.key.slice(5))) : m), 0)
  return `roll:${n + 1}`
}

/** A row of the Photos tab. */
export type ShelfRow = MenuRow & { kind: 'photo' | 'none'; /** A photo row's subject key. */ photo?: string }
export const shelfRowId = (key: string): string => `photo:${key}`
/** The Photos tab's rows: a row per photo, newest first (no Close row, Q696); `touch`: the short labels (a half-width row); with none a greyed row that says so (`loaded` false: while the shelf is being read nothing is said yet). */
export function shelfRows(photos: readonly ShelfPhoto[], loaded = true, touch = false): ShelfRow[] {
  const rows: ShelfRow[] = newestFirst(photos).map((p) => ({ id: shelfRowId(p.key), kind: 'photo', label: touch && p.short ? p.short : p.name, enabled: true, photo: p.key }))
  if (!rows.length) rows.push({ id: 'none', kind: 'none', label: photoText(loaded ? 'none' : 'loading'), enabled: false })
  return rows
}
