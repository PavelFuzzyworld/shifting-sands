// Q678 (Pavel 2026-11-24): photos are taken ONLY through the spyglass (src/sim/spyglass.ts); the Q660 S1b photo panel (labels, rows, parchment) is gone. What is left here is PURE (no engine, no DOM): the shutter's flash and the
// decision of what a shot is: the thing centred under the crosshair when it is a known subject within the photo range (a SUBJECT photo: Harold's quests for Chubs and Edith and the Mayors' photo requests, Q342, are credited; a subject already on the shelf asks which picture to keep, Q674 `decideShutter`), else a FREE photo of the roll (never replaced). Q342 (Pavel 2026-11-27: pirate ships are new subjects): a pirate ship within range is a GENERIC subject by its size (Pavel 2026-11-27: "two types of pirate ships ... generic entries to photograph. there might also be named pirates, and these would have their own entries"; then THREE entries, small / medium / large, one each per world): the glass's key `pirate:<size>:<id>` becomes `pirate:<size>` (`subjectKeyOf`).
import { PHOTO_SHORT, photoText } from '../content/photos.ts'
import { rollFull } from './photoShelf.ts'
import { characterText } from '../content/characters.ts'

export const PHOTO_FLASH = 0.35
/** The white flash after a shot: its alpha `t` seconds after the shutter (1 at once, gone after `PHOTO_FLASH` s). */
export const flashAlpha = (t: number): number => Math.max(0, 1 - t / PHOTO_FLASH)

/** What a shot is: a photo of the subject `key`, or a FREE photo (the roll). */
export type PhotoShot = { kind: 'subject'; key: string } | { kind: 'free' }
/** Q342: the SUBJECT a glass candidate's key stands for: a pirate ship (`pirate:<size>:<id>`, the id changes as the lines are renewed) is the generic subject of its size, `pirate:small` / `pirate:medium` / `pirate:large` (Pavel 2026-11-27); any other key is its own subject. The glass keeps the candidate's own key (its sight and title caches are per ship). */
export const subjectKeyOf = (candKey: string): string => (candKey.startsWith('pirate:') ? candKey.split(':').slice(0, 2).join(':') : candKey)
/** The shot of what is centred (`pick`: its key and its distance in metres, or nothing): a subject within `range` is a SUBJECT photo (a pirate ship as the subject of its size, `pirate:<size>`, Q342; it was a free photo under Q678); nothing centred and a subject beyond the range are FREE photos. */
export function decidePhoto(pick: { key: string; dist: number } | undefined, range: number): PhotoShot {
  if (!pick || pick.dist > range) return { kind: 'free' }
  return { kind: 'subject', key: subjectKeyOf(pick.key) }
}

/** Whether Square / F / the PHOTO button does anything in the open spyglass: Harold's camera, the glass open, the last shutter's flash over, and (Q674) no retake choice pending. */
export const shutterReady = (camera: boolean, glassOn: boolean, flashing: boolean, choosing = false): boolean => camera && glassOn && !flashing && !choosing

/** What the shutter does with `shot` given the shelf `have` (the game's cached copy of it): Q676 'refuse' = a FREE photo with a full roll (no photo, no flash, a short notice); Q674 'choose' = a SUBJECT photo of a subject that already has one on the shelf (the old and the new side by side, the player keeps one); else 'take'. `kept` false (a test scene, Utopia, no store): nothing is kept, so nothing is refused or asked. */
export function decideShutter(shot: PhotoShot, have: readonly { key: string }[], kept = true): 'take' | 'refuse' | 'choose' {
  if (!kept) return 'take'
  if (shot.kind === 'free') return rollFull(have) ? 'refuse' : 'take'
  return have.some((p) => p.key === shot.key) ? 'choose' : 'take'
}
const capFirst = (t: string): string => t.charAt(0).toUpperCase() + t.slice(1)
/** Is the subject called by its own name (no 'near <village>')? A village or a houseboat village, Chubs, and Edith once Harold has named her (before that she is 'a statue': Q715). */
export const ownNamed = (c: { key: string; name: string }): boolean => c.key.startsWith('v:') || c.key.startsWith('marina:') || c.key.startsWith('named:') || c.key === 'chubs' || (c.key === 'edith' && c.name === characterText('subjEdith'))
/** The stored name of a photo and its short form (a half-width row on a phone): of the centred thing `c` (its key and mid-sentence name) with `village` = the village nearest IT ('' for none), or, with nothing centred (`c` undefined), 'A view near <village>' with `village` = the village nearest where the crosshair meets the ground. A village is named by itself, and so are Chubs and Edith (`ownNamed`). */
export function photoNames(c: { key: string; name: string } | undefined, village: string): { name: string; short?: string } {
  if (!c) return village ? { name: photoText('view', { village }), short: photoText('shortView', { village }) } : { name: photoText('viewNone') }
  const near = ownNamed(c) ? '' : village
  return near ? { name: photoText('near', { what: capFirst(c.name), village: near }), short: photoText('shortNear', { what: PHOTO_SHORT[subjectKeyOf(c.key)] ?? PHOTO_SHORT[c.key.split(':')[0]!] ?? capFirst(c.name), village: near }) } : { name: capFirst(c.name) }
}
