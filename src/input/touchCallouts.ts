// Where the touch help (the "?" button, TUNING / settings touchHelp) writes its labels, in canvas pixels: next to each widget and gesture area, from TOUCH_CONTROLS / TOUCH_GESTURES (src/input/bindings.ts).
// Pure: src/ui/touchOverlay.ts draws the result, a test checks every target has a label and every label is on screen.
import { TOUCH_CONTROLS, TOUCH_GESTURES, type TouchTarget } from './bindings.ts'
import { touchHud, type Rect, type TouchLayout } from './touch.ts'

export interface Callout { text: string; x: number; y: number; align: 'left' | 'center' | 'right'; target: TouchTarget; size: number }

/** `avoid`: a block the gesture labels must keep clear of (the fight HUD, Q529: at 800x330 it covered 'Drag here to steer' and 'Drag anywhere else: camera', the old wording before Q744); they move up above it, in the same order. `aimOn`: the AIM button shows (a pirate in reach); its label shows only then (Pavel 2026-11-21: a label under an empty spot confuses). `glassOn` (Q677): the GLASS button shows (it sits left of AIM, so the ABOARD label goes left of it). */
export function touchCallouts(l: TouchLayout, minimapOn = true, avoid?: Rect, aimOn = true, viewOn = false, glassOn = false): Callout[] {
  const k = l.scale, out: Callout[] = []
  const shorts = (t: TouchTarget): string[] => [...TOUCH_CONTROLS, ...TOUCH_GESTURES].filter((c) => 'target' in c && c.target === t && c.short).map((c) => c.short)
  const z = l.steerZone
  // Gesture areas: the steer zone (its label low down: the top left column holds the minimap, clock and waypoint line, Q328), then the free area between it and the lever. The free area's labels start at the steer zone's edge, low down, clear of the lever's labels (right of centre, higher up) and of the speed readout (Q255: 'Brake' and 'Drag anywhere else: camera' overlapped at 800x330).
  out.push({ text: shorts('steer')[0]!, x: z.x + z.w / 2, y: z.y + z.h * 0.68, align: 'center', target: 'steer', size: 14 * k })
  out.push({ text: shorts('look')[0]!, x: z.x + z.w + 14 * k, y: z.y + z.h * 0.7, align: 'left', target: 'look', size: 13 * k })
  out.push({ text: shorts('pinch')[0]!, x: z.x + z.w + 14 * k, y: z.y + z.h * 0.7 + 20 * k, align: 'left', target: 'pinch', size: 13 * k })
  // The lever: throttle and brake, to its left (above the speed readout).
  shorts('lever').forEach((t, i) => out.push({ text: t, x: l.lever.x - 8 * k, y: l.lever.y + l.lever.h * 0.28 + i * 18 * k, align: 'right', target: 'lever', size: 13 * k }))
  // Buttons: under each one (only when the row is a single line: a wrapped row has no room).
  if (l.rows === 1) for (const t of ['pause', 'map', 'quests', 'help'] as const) {
    const r = l.buttons[t]
    out.push({ text: shorts(t)[0]!, x: r.x + r.w / 2, y: r.y + r.h + 10 * k, align: 'center', target: t, size: 11 * k })
  }
  // The ABOARD button: its label to the left, level with it (the help shows it even while nobody is in reach, so the button is known before it appears).
  out.push({ text: shorts('interact')[0]!, x: (glassOn ? l.glass.x : l.aim.x) - 8 * k, y: l.interact.y + l.interact.h / 2, align: 'right', target: 'interact', size: 13 * k }) // (the AIM button, Q497, sits left of it, the GLASS button, Q677, left of that: the label goes left of all)
  if (aimOn) out.push({ text: shorts('aim')[0]!, x: l.aim.x + l.aim.w / 2, y: l.aim.y + l.aim.h + 10 * k, align: 'center', target: 'aim', size: 11 * k })
  if (glassOn) out.push({ text: shorts('glass')[0]!, x: l.glass.x + l.glass.w / 2, y: l.glass.y + l.glass.h + 10 * k, align: 'center', target: 'glass', size: 11 * k })
  if (viewOn) out.push({ text: shorts('view')[0]!, x: l.view.x + l.view.w / 2, y: l.view.y + l.view.h + 10 * k, align: 'center', target: 'view', size: 11 * k }) // (Q630: riding a train: VIEW sits where AIM does)
  if (minimapOn) { // right of the disc (under it sit the clock and the waypoint line, Q328); when the top row reaches the disc (six buttons, 2026-11-18) it goes on the disc's lower edge instead
    const text = shorts('minimap')[0]!, size = 11 * k, x = l.minimap.x + l.minimap.w + 8 * k, need = text.length * size * 0.58
    const blocked = Object.values(l.buttons).some((b) => b.x < x + need && b.x + b.w > x && b.y < l.minimap.y + l.minimap.h / 2 + size && b.y + b.h + 22 * k > l.minimap.y + l.minimap.h / 2 - size)
    out.push(blocked ? { text, x: l.minimap.x + l.minimap.w / 2, y: l.minimap.y + l.minimap.h - 8 * k, align: 'center', target: 'minimap', size } : { text, x, y: l.minimap.y + l.minimap.h / 2, align: 'left', target: 'minimap', size })
  }
  liftClear(out.filter((c) => c.target === 'look' || c.target === 'pinch'), out, touchHud(l).speed, 6 * k, l.safe.x, l.interact.y + l.interact.h) // (Q745: on the smallest phones, 568x320, 'Two fingers: zoom' met the speed readout: the free area's labels move up clear of it)
  if (avoid) liftClear(out.filter((c) => c.target === 'steer' || c.target === 'look' || c.target === 'pinch'), out, avoid, 6 * k, l.safe.x, l.interact.y + l.interact.h) // (last: the lifted labels must keep clear of all the others)
  return out
}

/** A label's box (the text is drawn centred on y; width estimated at 0.58 of the size a character, as for the minimap label). */
function box(c: Callout): Rect {
  const w = c.text.length * c.size * 0.58, x = c.align === 'left' ? c.x : c.align === 'right' ? c.x - w : c.x - w / 2
  return { x, y: c.y - c.size * 0.6, w, h: c.size * 1.2 }
}
const hits = (a: Rect, b: Rect): boolean => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h
/**
 * Every movable label that touches `r` moves up so the lowest one sits `gap` above it; the labels sharing its column keep their spacing (look above pinch).
 * If the lifted column then lands on another label (the lever's, Q529 review), it first tries sitting closer to `r`, then slides left clear of it; failing that it climbs above it, but never above `ceiling`
 * (it would reach the Aboard line and the toasts); failing both it stays just above `r`.
 */
function liftClear(movable: Callout[], cs: Callout[], r: Rect, gap: number, safeX: number, ceiling: number): void {
  const done = new Set<Callout>()
  for (const c of movable.filter((o) => hits(box(o), r))) {
    if (done.has(c)) continue
    const column = movable.filter((o) => o.x === c.x && o.align === c.align), others = cs.filter((o) => !column.includes(o))
    column.forEach((o) => done.add(o))
    const lift = (y: number): void => { const dy = Math.max(...column.map((o) => o.y + o.size * 0.6)) - (y - gap); if (dy > 0) for (const o of column) o.y -= dy }
    const blockers = (): Rect[] => others.map(box).filter((b) => column.some((o) => hits(box(o), b)))
    const fits = (top = -Infinity): boolean => column.every((o) => { const b = box(o); return b.x >= safeX && b.y >= top && !hits(b, r) }) && blockers().length === 0
    const save = (): number[][] => column.map((o) => [o.x, o.y]), restore = (v: number[][]): void => column.forEach((o, j) => { o.x = v[j]![0]!; o.y = v[j]![1]! })
    lift(r.y)
    if (fits()) continue
    const dy = gap * 0.75; for (const o of column) o.y += dy // (closer to the block: often enough)
    if (fits()) continue
    for (const o of column) o.y -= dy
    const lifted = save(), right = Math.max(...column.map((o) => { const b = box(o); return b.x + b.w })), left = Math.min(...blockers().map((b) => b.x))
    for (const o of column) o.x -= right - (left - gap)
    if (fits()) continue
    restore(lifted)
    for (let n = 0; n < 6 && blockers().length; n++) lift(Math.min(...blockers().map((b) => b.y)))
    if (!fits(ceiling)) restore(lifted)
  }
}
