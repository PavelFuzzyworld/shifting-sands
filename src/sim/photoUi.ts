// Q660 slice S1b (Pavel 2026-11-24; plan: characters), the PHOTO PANEL, PURE (no engine, no DOM; src/ui/photo.ts draws it, src/main.ts runs it). Square with a camera aboard (the Photographer working a Mate spot) and a subject in sight opens it
// (a pirate in aim range always wins the button); the world stands still. Every subject in range and on screen gets a LABEL (a chip with a leader line to the subject, put in a free spot by the targeting panel's grid helpers, src/sim/aimGrid.ts);
// the pad's left stick / W A S D and the D-pad's left / right move between labels by screen position (`nearestInDir`); two HELD rows (Take photo, Back to the helm: the only way out, Circle does nothing) choose.
// A subject is PHOTOGRAPHED when it is within the range, its point is inside the stage (the screen without the panel) and nothing blocks the line from the camera (terrain; a lighthouse's lamp also colliders).
import { characterText } from '../content/characters.ts'
import { clampInto, freeSpot, nearestInDir, slotRects, type Dir, type Pt } from './aimGrid.ts'
import type { SubjectKey } from './characters.ts'
import type { MenuSpec } from './menuList.ts'
import type { MenuRow, Rect } from './uiKit.ts'

/** One thing in sight: its key and name, where it is in the world, how far (m) and where it is on the screen (undefined: off screen or behind the camera). `blocked` = something is in the way (terrain / colliders, worked out by the game). */
export interface PhotoSubject { key: SubjectKey; name: string; x: number; y: number; z: number; dist: number; scr?: Pt; blocked: boolean }
export type Refusal = 'tooFar' | 'offStage' | 'hidden'
const inRect = (r: Rect, p: Pt): boolean => p.x >= r.x && p.x <= r.x + r.w && p.y >= r.y && p.y <= r.y + r.h

/** Why `s` cannot be photographed now, or undefined when it can: too far, not inside the stage (or behind the panel: `avoid`), or hidden behind something. */
export function refusalOf(s: PhotoSubject, range: number, stage: Rect, avoid: readonly Rect[] = []): Refusal | undefined {
  if (s.dist > range) return 'tooFar'
  if (!s.scr || !inRect(stage, s.scr) || avoid.some((a) => inRect(a, s.scr!))) return 'offStage'
  return s.blocked ? 'hidden' : undefined
}
/** The subjects the panel lists: within `range`, on the stage, nearest first. */
export const subjectsInSight = (all: readonly PhotoSubject[], range: number, stage: Rect, avoid: readonly Rect[] = []): PhotoSubject[] =>
  all.filter((s) => s.dist <= range && !!s.scr && inRect(stage, s.scr) && !avoid.some((a) => inRect(a, s.scr!))).sort((a, b) => a.dist - b.dist || (a.key < b.key ? -1 : 1))

/** A label on the panel: the subject's chip (`rect`, moved clear of the others and into the stage), the area a tap counts in (`hit`, at least the minimum touch target) and the point its leader line ends at. */
export interface PhotoLabel { key: SubjectKey; rect: Rect; hit: Rect; anchor: Pt; why?: Refusal }
/** The labels of `subjects` (those with a screen point): the first free of the eight slots round the point (north first), then moved into the stage clear of the other labels and of `avoid` (the panel). */
export function photoLabels(subjects: readonly (PhotoSubject & { why?: Refusal })[], stage: Rect, chip: { w: number; h: number }, gap: number, k = 1, minTarget = 0, avoid: readonly Rect[] = []): PhotoLabel[] {
  const out: PhotoLabel[] = []
  for (const s of subjects) {
    if (!s.scr) continue
    const box = { x: s.scr.x - 7 * k, y: s.scr.y - 7 * k, w: 14 * k, h: 14 * k }
    const slots = slotRects(box, chip.w, chip.h, gap, stage, [...avoid, ...out.map((o) => o.rect)])
    const pick = slots.find((r) => r.ok) ?? slots[0]!
    const rect = freeSpot(clampInto(pick.rect, stage), [...avoid, ...out.map((o) => o.rect)], stage, gap), cx = rect.x + rect.w / 2, cy = rect.y + rect.h / 2, hw = Math.max(rect.w, minTarget), hh = Math.max(rect.h, minTarget)
    out.push({ key: s.key, rect, hit: { x: cx - hw / 2, y: cy - hh / 2, w: hw, h: hh }, anchor: s.scr, ...(s.why ? { why: s.why } : {}) })
  }
  return out
}
/** The label the pad lands on pressing `dir` from `from` (the nearest strictly further that way; `from` when none). */
export function stepLabel(labels: readonly PhotoLabel[], from: SubjectKey | undefined, dir: Dir): SubjectKey | undefined {
  const here = labels.find((l) => l.key === from)
  if (!here) return labels[0]?.key
  return nearestInDir(labels, here, dir).key
}
/** The label a tap / click at (x, y) lands on. */
export const labelAt = (labels: readonly PhotoLabel[], x: number, y: number): SubjectKey | undefined => labels.find((l) => inRect(l.hit, { x, y }))?.key

/** The rows: Take photo (greyed with the reason when the focused subject is hidden, or nothing is in sight) and Back to the helm, both HELD. The description of Take photo says what the label does not: the job asked (who wants it, the pay) or that nobody did, or why not. */
export type PhotoRowId = 'take' | 'leave'
export type PhotoRow = MenuRow<PhotoRowId> & { desc: string }
export function photoRows(focus: { why?: Refusal; wantedBy?: string; pay?: number; /** The photo will be kept (the browser has a store; default yes). */ kept?: boolean } | undefined): PhotoRow[] {
  const take: PhotoRow = !focus ? { id: 'take', label: characterText('rowTake'), enabled: false, note: characterText('noSubjects'), desc: characterText('noSubjects') }
    : focus.why ? { id: 'take', label: characterText('rowTake'), enabled: false, note: characterText('hidden'), desc: characterText('hidden') } // (only a hidden subject is listed and refused: the others are not in the list)
    : { id: 'take', label: characterText('rowTake'), enabled: true, desc: focus.wantedBy ? characterText('descWanted', { name: focus.wantedBy, n: focus.pay ?? 0 }) : characterText(focus.kept === false ? 'descPlainLost' : 'descPlain') }
  return [take, { id: 'leave', label: characterText('rowLeave'), enabled: true, desc: characterText('descLeave') }]
}
/** The panel's menu: two held rows; Circle does nothing (Back to the helm is the only way out). */
export const PHOTO_CHOOSE = { choose: 'hold', circle: 'none' } as const satisfies Pick<MenuSpec, 'choose' | 'circle'>
export const photoSpec = (rows: readonly PhotoRow[]): MenuSpec & { rows: readonly PhotoRow[] } => ({ id: 'photo', ...PHOTO_CHOOSE, limit: 2, pin: true, rows })
/** The white flash after a shot: its alpha `t` seconds after the shutter (1 at once, gone after `PHOTO_FLASH` s). */
export const PHOTO_FLASH = 0.35
export const flashAlpha = (t: number): number => Math.max(0, 1 - t / PHOTO_FLASH)

/** Where the panel's furniture goes (like the targeting panel's, src/sim/aimLayout.ts): a parchment at one side of the frozen view (title, the two rows, the description under them; a desktop footer). `view` = where a subject's point may lie (beside the parchment); `stage` = where the labels stand (the view below the top buttons `keep`). `k` = the UI scale. */
export interface PhotoLayout { k: number; touch: boolean; parch: Rect; title: Rect; rows: Rect[]; desc: Rect; footer: { cx: number; cy: number; maxW: number }; view: Rect; stage: Rect; chip: { w: number; h: number } }
/** What the screen leaves free: `safe` = the rectangle inside the insets (the notch, the rounded corners; default the whole screen) and `keep` = rectangles the panel keeps clear of (touch: the Pause button, top right). */
export interface PhotoRoom { safe?: Rect; keep?: readonly Rect[] }
export function photoLayout(W: number, H: number, k: number, touch: boolean, side: 'left' | 'right' = 'left', room: PhotoRoom = {}): PhotoLayout {
  const S = room.safe ?? { x: 0, y: 0, w: W, h: H }, keep = room.keep ?? [], M = (touch ? 6 : 12) * k, P = (touch ? 6 : 22) * k, g = 4 * k
  const pw = touch ? Math.min(0.4 * S.w, 300 * k) : Math.min(0.36 * S.w, 420 * k), px = S.x + M
  const titleH = touch ? 30 * k : 44 * k, rowH = (touch ? 44 : 48) * k, descH = touch ? 66 * k : 3 * 19 * k, footH = touch ? 0 : 56 * k
  const build = (top: number): PhotoLayout => {
    const ix = px + P, iw = pw - 2 * P
    const title: Rect = { x: ix, y: top + (touch ? P : P * 0.6), w: iw, h: titleH - (touch ? P : P * 0.6) }
    const rows: Rect[] = [0, 1].map((i) => ({ x: ix, y: top + titleH + g * 2 + i * (rowH + g), w: iw, h: rowH }))
    const desc: Rect = { x: ix, y: rows[1]!.y + rowH + g * 2, w: iw, h: descH }
    const footTop = desc.y + desc.h + (touch ? 0 : 10 * k)
    const parch: Rect = { x: px, y: top, w: pw, h: Math.max(0, Math.min(footTop + footH + P * 0.8 - top, S.y + S.h - top - M)) }
    const sx = px + pw + M, sw = Math.max(0, S.x + S.w - sx)
    const below = Math.max(S.y + M, ...keep.map((r) => r.y + r.h + g)) // (labels stand under the top buttons)
    return { k, touch, parch, title, rows, desc, footer: { cx: parch.x + parch.w / 2, cy: footTop + footH / 2, maxW: iw }, view: { x: sx, y: S.y + M, w: sw, h: Math.max(0, S.h - 2 * M) }, stage: { x: sx, y: below, w: sw, h: Math.max(0, S.y + S.h - M - below) }, chip: { w: Math.min(touch ? 130 * k : 160 * k, Math.max(80 * k, sw / 4)), h: (touch ? 26 : 30) * k } }
  }
  const mir = (r: Rect): Rect => ({ ...r, x: 2 * S.x + S.w - r.x - r.w }) // (the panel at the right: the same layout mirrored inside the safe area)
  const at = (top: number): PhotoLayout => { const l = build(top); return side === 'left' ? l : { ...l, parch: mir(l.parch), title: mir(l.title), rows: l.rows.map(mir), desc: mir(l.desc), footer: { ...l.footer, cx: 2 * S.x + S.w - l.footer.cx }, view: mir(l.view), stage: mir(l.stage) } }
  let l = at(S.y + M)
  const hit = keep.filter((r) => r.x < l.parch.x + l.parch.w && l.parch.x < r.x + r.w && r.y < l.parch.y + l.parch.h && l.parch.y < r.y + r.h)
  if (hit.length) l = at(Math.max(...hit.map((r) => r.y + r.h)) + g) // (under the Pause button)
  return l
}
/** Which side the parchment goes: the one that hides fewer of the subjects' screen points (the left when equal). */
export function photoSide(subjects: readonly PhotoSubject[], W: number, H: number, k: number, touch: boolean, room: PhotoRoom = {}): 'left' | 'right' {
  const hidden = (side: 'left' | 'right'): number => { const p = photoLayout(W, H, k, touch, side, room).parch; return subjects.filter((s) => s.scr && inRect(p, s.scr)).length }
  return hidden('right') < hidden('left') ? 'right' : 'left'
}
