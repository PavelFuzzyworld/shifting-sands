// Where the touch help (the "?" button, TUNING / settings showControls) writes its labels, in canvas pixels: next to each widget and gesture area, from TOUCH_CONTROLS / TOUCH_GESTURES (src/input/bindings.ts).
// Pure: src/ui/touchOverlay.ts draws the result, a test checks every target has a label and every label is on screen.
import { TOUCH_CONTROLS, TOUCH_GESTURES, type TouchTarget } from './bindings.ts'
import type { TouchLayout } from './touch.ts'

export interface Callout { text: string; x: number; y: number; align: 'left' | 'center' | 'right'; target: TouchTarget; size: number }

export function touchCallouts(l: TouchLayout, minimapOn = true): Callout[] {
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
  if (l.rows === 1) for (const t of ['pause', 'map', 'quests', 'resetCamera', 'lanterns', 'help'] as const) {
    const r = l.buttons[t]
    out.push({ text: shorts(t)[0]!, x: r.x + r.w / 2, y: r.y + r.h + 10 * k, align: 'center', target: t, size: 11 * k })
  }
  // The ABOARD button: its label to the left, level with it (the help shows it even while nobody is in reach, so the button is known before it appears).
  out.push({ text: shorts('interact')[0]!, x: l.aim.x - 8 * k, y: l.interact.y + l.interact.h / 2, align: 'right', target: 'interact', size: 13 * k }) // (the AIM button, Q497, sits left of it: the label goes left of both)
  out.push({ text: shorts('aim')[0]!, x: l.aim.x + l.aim.w / 2, y: l.aim.y + l.aim.h + 10 * k, align: 'center', target: 'aim', size: 11 * k })
  if (minimapOn) { // right of the disc (under it sit the clock and the waypoint line, Q328); when the top row reaches the disc (six buttons, 2026-11-18) it goes on the disc's lower edge instead
    const text = shorts('minimap')[0]!, size = 11 * k, x = l.minimap.x + l.minimap.w + 8 * k, need = text.length * size * 0.58
    const blocked = Object.values(l.buttons).some((b) => b.x < x + need && b.x + b.w > x && b.y < l.minimap.y + l.minimap.h / 2 + size && b.y + b.h + 22 * k > l.minimap.y + l.minimap.h / 2 - size)
    out.push(blocked ? { text, x: l.minimap.x + l.minimap.w / 2, y: l.minimap.y + l.minimap.h - 8 * k, align: 'center', target: 'minimap', size } : { text, x, y: l.minimap.y + l.minimap.h / 2, align: 'left', target: 'minimap', size })
  }
  return out
}
