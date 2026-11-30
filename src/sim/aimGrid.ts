// Q497, the targeting labels' GRID, PURE (no engine, no DOM; src/ui/aim.ts draws it): each enemy ship gets eight compass slots (n ne e se s sw w nw) round its screen box; a label per part (hull, sails, guns, crew) stands in the slot nearest
// the direction of the part from the box's middle, with a leader line to the part. The pad / keys move between labels by SCREEN position (`neighbour`: the nearest label strictly further in the pressed direction), so left / right / up / down always
// go where they say. The grid is worked out from every frame's picture while aiming (the camera is cut, so it only moves with a ship or a resized screen).
import { PARTS, type Part } from './battle.ts'
import type { Rect } from './uiKit.ts'

export type SlotId = 'n' | 'ne' | 'e' | 'se' | 's' | 'sw' | 'w' | 'nw'
/** Clockwise from north. */
export const SLOTS: readonly SlotId[] = ['n', 'ne', 'e', 'se', 's', 'sw', 'w', 'nw']
export type Dir = 'up' | 'down' | 'left' | 'right'
export interface Pt { x: number; y: number }
/** Screen direction of each slot (y down). */
const SLOT_DIR: Record<SlotId, Pt> = { n: { x: 0, y: -1 }, ne: { x: 1, y: -1 }, e: { x: 1, y: 0 }, se: { x: 1, y: 1 }, s: { x: 0, y: 1 }, sw: { x: -1, y: 1 }, w: { x: -1, y: 0 }, nw: { x: -1, y: -1 } }
const DIR_VEC: Record<Dir, Pt> = { up: { x: 0, y: -1 }, down: { x: 0, y: 1 }, left: { x: -1, y: 0 }, right: { x: 1, y: 0 } }
export interface SlotRect { id: SlotId; rect: Rect; /** Inside the stage and clear of the other ships' boxes. */ ok: boolean }

/** The screen box of a ship from its projected points (bow, stern, waterline, mast top), grown by `pad`. */
export function shipBoxOf(pts: readonly Pt[], pad = 0): Rect {
  const xs = pts.map((p) => p.x), ys = pts.map((p) => p.y), x0 = Math.min(...xs) - pad, y0 = Math.min(...ys) - pad
  return { x: x0, y: y0, w: Math.max(...xs) + pad - x0, h: Math.max(...ys) + pad - y0 }
}
const overlap = (a: Rect, b: Rect): boolean => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h
const inside = (r: Rect, s: Rect): boolean => r.x >= s.x - 1e-6 && r.y >= s.y - 1e-6 && r.x + r.w <= s.x + s.w + 1e-6 && r.y + r.h <= s.y + s.h + 1e-6
/** `r` moved (not resized) to lie inside `s` (as far as it fits). */
export const clampInto = (r: Rect, s: Rect): Rect => ({ ...r, x: Math.max(s.x, Math.min(s.x + s.w - r.w, r.x)), y: Math.max(s.y, Math.min(s.y + s.h - r.h, r.y)) })

/** The eight slot rectangles (`w` x `h`) round `box`, `gap` px off it; a slot is `ok` when it lies inside `stage` (off-stage ones, e.g. under the parchment, are not) and overlaps none of `avoid` (the other ships' boxes). */
export function slotRects(box: Rect, w: number, h: number, gap: number, stage: Rect, avoid: readonly Rect[] = []): SlotRect[] {
  const cx = box.x + box.w / 2, cy = box.y + box.h / 2, L = box.x - gap - w, R = box.x + box.w + gap, T = box.y - gap - h, Bm = box.y + box.h + gap
  const at: Record<SlotId, Pt> = { n: { x: cx - w / 2, y: T }, ne: { x: R, y: T }, e: { x: R, y: cy - h / 2 }, se: { x: R, y: Bm }, s: { x: cx - w / 2, y: Bm }, sw: { x: L, y: Bm }, w: { x: L, y: cy - h / 2 }, nw: { x: L, y: T } }
  return SLOTS.map((id) => { const rect = { x: at[id].x, y: at[id].y, w, h }; return { id, rect, ok: inside(rect, stage) && !avoid.some((a) => overlap(rect, a)) } })
}

const angleOf = (p: Pt): number => Math.atan2(p.y, p.x)
const angDist = (a: number, b: number): number => Math.abs(Math.atan2(Math.sin(a - b), Math.cos(a - b)))
/** Which slot each part's label takes: in PARTS order, the free slot (an `ok` one first) nearest to the direction of the part's anchor from the box's middle; a later part takes the nearest free one. Every part with an anchor gets a slot. */
export function assignSlots(box: Rect, anchors: Partial<Record<Part, Pt>>, rects: readonly SlotRect[]): Partial<Record<Part, SlotId>> {
  const c = { x: box.x + box.w / 2, y: box.y + box.h / 2 }, used = new Set<SlotId>(), out: Partial<Record<Part, SlotId>> = {}
  for (const part of PARTS) {
    const a = anchors[part]
    if (!a) continue
    const want = angleOf({ x: a.x - c.x, y: a.y - c.y })
    const free = rects.filter((r) => !used.has(r.id)).sort((p, q) => Number(q.ok) - Number(p.ok) || angDist(angleOf(SLOT_DIR[p.id]), want) - angDist(angleOf(SLOT_DIR[q.id]), want) || SLOTS.indexOf(p.id) - SLOTS.indexOf(q.id))
    const pick = free[0]
    if (pick) { out[part] = pick.id; used.add(pick.id) }
  }
  return out
}

export interface GridShip {
  ship: string
  box: Rect
  /** The screen point of each part (where its leader line ends). */
  anchors: Partial<Record<Part, Pt>>
  /** Parts that are gone: they keep their slot (dimmed) but are skipped by the pad. A part with no anchor has no label at all (the pirate base: Walls and Guns only, Q772 S3b). */
  gone: Partial<Record<Part, boolean>>
}
export interface GridSlot { ship: string; part: Part; id: SlotId; rect: Rect; /** The area a tap counts in (padded to the minimum touch target). */ hit: Rect; anchor: Pt; gone: boolean }

/** Pavel 2026-11-20: labels never overlap. `r` if it keeps `gap` px clear of every `placed` label, else the nearest position (steps of half a label's width + gap across, a label's height + gap up / down) inside `stage` that does; `r` itself when nothing is free. */
export function freeSpot(r: Rect, placed: readonly Rect[], stage: Rect, gap: number): Rect {
  const grown = (q: Rect): Rect => ({ x: q.x - gap, y: q.y - gap, w: q.w + 2 * gap, h: q.h + 2 * gap })
  const clear = (q: Rect): boolean => !placed.some((p) => overlap(q, grown(p)))
  if (clear(r)) return r
  const sx = (r.w + gap) / 2, sy = r.h + gap, tries: { q: Rect; d: number }[] = []
  for (let i = -6; i <= 6; i++) for (let j = -6; j <= 6; j++) { const q = { ...r, x: r.x + i * sx, y: r.y + j * sy }; if (inside(q, stage) && clear(q)) tries.push({ q, d: Math.hypot(i * sx, j * sy) }) }
  tries.sort((a, b) => a.d - b.d)
  return tries[0]?.q ?? r
}

/** The grid for all enemy ships: for each, slots round its box (the stage's edges and the other ships' boxes and the labels already placed keep slots off), a slot per part; a label that has no clear slot is moved into the stage, and one that would touch a label already placed moves to the nearest free spot (`freeSpot`). `chip` = a label's size, `minTarget` = the touch hit size (0 = none). */
export function buildGrid(ships: readonly GridShip[], stage: Rect, chip: { w: number; h: number }, gap: number, minTarget = 0): GridSlot[] {
  const out: GridSlot[] = []
  for (const s of ships) {
    const rects = slotRects(s.box, chip.w, chip.h, gap, stage, [...ships.filter((o) => o !== s).map((o) => o.box), ...out.map((o) => o.rect)]) // (the labels already placed are in the way too)
    const slot = assignSlots(s.box, s.anchors, rects)
    for (const part of PARTS) {
      const id = slot[part]
      if (!id) continue
      const rect = freeSpot(clampInto(rects.find((r) => r.id === id)!.rect, stage), out.map((o) => o.rect), stage, gap), cx = rect.x + rect.w / 2, cy = rect.y + rect.h / 2, hw = Math.max(rect.w, minTarget), hh = Math.max(rect.h, minTarget)
      out.push({ ship: s.ship, part, id, rect, hit: { x: cx - hw / 2, y: cy - hh / 2, w: hw, h: hh }, anchor: s.anchors[part]!, gone: !!s.gone[part] })
    }
  }
  return out
}

const centre = (s: { rect: Rect }): Pt => ({ x: s.rect.x + s.rect.w / 2, y: s.rect.y + s.rect.h / 2 })
/**
 * The item the pad lands on when it presses `dir` from `here`, GENERIC over what is on screen (Q660's photo panel's subject labels used it too; the panel is gone, Q678): of `items` (not `skip`ped) strictly further in that direction on screen, the one with the smallest
 * `along + 2 x |across|`; a tie goes to the one `tie(candidate, best)` prefers. Nothing further: `here` (no wrap).
 */
export function nearestInDir<T extends { rect: Rect }>(items: readonly T[], here: T, dir: Dir, skip: (s: T) => boolean = () => false, tie: (cand: T, best: T) => boolean = () => false): T {
  const c = centre(here), v = DIR_VEC[dir]
  let best: { s: T; score: number } | undefined
  for (const s of items) {
    if (s === here || skip(s)) continue
    const q = centre(s), dx = q.x - c.x, dy = q.y - c.y, along = dx * v.x + dy * v.y, across = Math.abs(dx * v.y - dy * v.x)
    if (along <= 0.5) continue
    const score = along + 2 * across
    if (!best || score < best.score - 1e-9 || (Math.abs(score - best.score) <= 1e-9 && tie(s, best.s))) best = { s, score }
  }
  return best ? best.s : here
}
/**
 * The label the pad lands on when it presses `dir` from `from`: of the labels (not `skip`ped) strictly further in that direction on screen, the one with the smallest `along + 2 x |across|`; ties go to the same ship, then to PARTS order. Nothing
 * further: stay where you are (no wrap).
 */
export function neighbour(slots: readonly GridSlot[], from: { ship: string; part: Part }, dir: Dir, skip: (s: GridSlot) => boolean = () => false): { ship: string; part: Part } {
  const here = slots.find((s) => s.ship === from.ship && s.part === from.part)
  if (!here) return from
  const best = nearestInDir(slots, here, dir, skip, (s, b) => ((s.ship === from.ship) !== (b.ship === from.ship) ? s.ship === from.ship : PARTS.indexOf(s.part) < PARTS.indexOf(b.part)))
  return best === here ? from : { ship: best.ship, part: best.part }
}
