// Q678 (Pavel 2026-11-24): photos are taken ONLY through the spyglass (src/sim/spyglass.ts); the Q660 S1b photo panel (labels, rows, parchment) is gone. What is left here is PURE (no engine, no DOM): the shutter's flash and the
// decision of what a shot is: the thing centred under the crosshair when it is a known subject within the photo range (a SUBJECT photo: the old one of it is replaced, a Photographer's job for it is credited), else a FREE photo of the roll (never replaced).
import { PHOTO_SHORT, photoText } from '../content/photos.ts'

export const PHOTO_FLASH = 0.35
/** The white flash after a shot: its alpha `t` seconds after the shutter (1 at once, gone after `PHOTO_FLASH` s). */
export const flashAlpha = (t: number): number => Math.max(0, 1 - t / PHOTO_FLASH)

/** What a shot is: a photo of the subject `key`, or a FREE photo (the roll). */
export type PhotoShot = { kind: 'subject'; key: string } | { kind: 'free' }
/** The shot of what is centred (`pick`: its key and its distance in metres, or nothing): a subject within `range` (the Photographer's range perk counts) is a SUBJECT photo; nothing centred, a subject beyond the range and a pirate ship (never a job: it is not a lasting subject) are FREE photos. */
export function decidePhoto(pick: { key: string; dist: number } | undefined, range: number): PhotoShot {
  if (!pick || pick.key.startsWith('pirate:') || pick.dist > range) return { kind: 'free' }
  return { kind: 'subject', key: pick.key }
}

/** Whether Square / F / the PHOTO button does anything in the open spyglass: a camera aboard (the Photographer working a Mate spot), the glass open, and the last shutter's flash over. */
export const shutterReady = (camera: boolean, glassOn: boolean, flashing: boolean): boolean => camera && glassOn && !flashing
const capFirst = (t: string): string => t.charAt(0).toUpperCase() + t.slice(1)
/** The stored name of a photo and its short form (a half-width row on a phone): of the centred thing `c` (its key and mid-sentence name) with `village` = the village nearest IT ('' for none), or, with nothing centred (`c` undefined), 'A view near <village>' with `village` = the village nearest where the crosshair meets the ground. A village is named by itself. */
export function photoNames(c: { key: string; name: string } | undefined, village: string): { name: string; short?: string } {
  if (!c) return village ? { name: photoText('view', { village }), short: photoText('shortView', { village }) } : { name: photoText('viewNone') }
  const near = c.key.startsWith('v:') ? '' : village
  return near ? { name: photoText('near', { what: capFirst(c.name), village: near }), short: photoText('shortNear', { what: PHOTO_SHORT[c.key.split(':')[0]!] ?? capFirst(c.name), village: near }) } : { name: capFirst(c.name) }
}
