// The touch widgets (Q251 stage 1), drawn in LittleJS screen space over the game: Pause, Map (or the X on the map screen), the steer stick while a finger
// is on it, and the throttle / brake lever. Geometry from src/input/touch.ts (the same rects the finger hit-tests use). Drawn only while the last input was a touch.
import { Color, drawCircle, drawLine, drawRect, drawTextScreen, vec2 } from 'littlejsengine'
import type { ButtonId, Rect, TouchLayout, TouchMode, TouchView } from '../input/touch.ts'
import { TOUCH } from '../input/touch.ts'
import { touchCallouts } from '../input/touchCallouts.ts'
import type { LanternMode } from '../sim/shipLanterns.ts'

const BLACK = new Color(0, 0, 0)
const ctr = (r: Rect): [number, number] => [r.x + r.w / 2, r.y + r.h / 2]

/** What the button faces show (the lantern mode). */
export interface TouchState2 { lanterns: LanternMode; /** Music on (the speaker button's face; optional, default on). */ musicOn?: boolean; tilt: boolean; minimapOn: boolean; /** Someone is in reach: draw the ABOARD button (TouchState.interactOn). Optional, default false. */ interactOn?: boolean; /** What the interact button says (default ABOARD): DOCK = hold to dock, HOME = bring a traveller home, TRAIN = hold to come alongside a train (Q312). */ interactLabel?: string; /** 0..1: the dock hold's progress: a ring round the button. Optional, default 0. */ holdProgress?: number }

function button(r: Rect, id: ButtonId, down: boolean, scale: number, st: TouchState2): void {
  const [cx, cy] = ctr(r)
  const on = id === 'lanterns' ? st.lanterns !== 'off' : true // (the speaker stays bright when muted: its red cross is the state, and it must be easy to find)
  drawCircle(vec2(cx, cy), r.w, new Color(0.04, 0.05, 0.09, down ? 0.75 : 0.5), 3 * scale, new Color(1, 1, 1, down ? 0.95 : on ? 0.6 : 0.3), false, true)
  const ink = new Color(1, 1, 1, down ? 1 : on ? 0.85 : 0.45)
  const label = (t: string, size: number, dy = 0): void => drawTextScreen(t, vec2(cx, cy + dy), size * r.w, ink, 3 * scale, BLACK, 'center')
  if (id === 'pause') {
    for (const dx of [-0.11, 0.11]) drawRect(vec2(cx + dx * r.w, cy), vec2(0.1 * r.w, 0.34 * r.h), ink, 0, false, true)
  } else if (id === 'map') label('Map', 0.26)
  else if (id === 'mapClose') label('X', 0.46)
  else if (id === 'waypoint') label('WP', 0.34)
  else if (id === 'legend') label('Legend', 0.2)
  else if (id === 'quests') label('Quest', 0.2)
  else if (id === 'resetCamera') label('Cam', 0.26)
  else if (id === 'lanterns') { label('Lamp', 0.24, -0.1 * r.h); label(st.lanterns[0]!.toUpperCase() + st.lanterns.slice(1), 0.2, 0.2 * r.h) }
  else if (id === 'help') label('?', 0.5)
  else if (id === 'interact') label(st.interactLabel ?? 'Aboard', 0.2)
  else if (id === 'skip') label('Skip', 0.26)
  else if (id === 'music') drawSpeaker(cx, cy, r.w * 0.62, st.musicOn ?? true, ink)
}

/** A speaker icon (the music button, touch and desktop): a box and a cone, with two sound waves when the music is on or a red cross when it is off. `size` = the icon's width in px. */
export function drawSpeaker(cx: number, cy: number, size: number, on: boolean, ink: Color): void {
  const u = size / 10, x0 = cx - 4 * u
  drawRect(vec2(x0 + 0.9 * u, cy), vec2(1.8 * u, 3 * u), ink, 0, false, true) // the box
  for (let i = 0; i < 4; i++) drawRect(vec2(x0 + 2.1 * u + i * 0.6 * u, cy), vec2(0.62 * u, (3.2 + i * 1.3) * u), ink, 0, false, true) // the cone, widening to the right
  const lw = Math.max(1.5, 0.55 * u)
  if (on) {
    for (const R of [2.4, 4]) { // two arcs right of the cone
      const pts: ReturnType<typeof vec2>[] = []
      for (let i = 0; i <= 8; i++) { const a = -0.9 + (i / 8) * 1.8; pts.push(vec2(x0 + 4.2 * u + Math.cos(a) * R * u, cy + Math.sin(a) * R * u)) }
      for (let i = 1; i < pts.length; i++) drawLine(pts[i - 1]!, pts[i]!, lw, ink, vec2(), 0, false, true)
    }
  } else {
    const red = new Color(1, 0.35, 0.3, ink.a), c = vec2(x0 + 7.4 * u, cy), d = 1.6 * u
    drawLine(c.add(vec2(-d, -d)), c.add(vec2(d, d)), lw * 1.3, red, vec2(), 0, false, true)
    drawLine(c.add(vec2(-d, d)), c.add(vec2(d, -d)), lw * 1.3, red, vec2(), 0, false, true)
  }
}

export function drawTouchOverlay(l: TouchLayout, v: TouchView, mode: TouchMode, throttle: number, brake: number, st: TouchState2, help: boolean): void {
  const k = l.scale
  if (mode === 'menu') return // the pause menu is tapped directly
  if (mode === 'cinematic') { button(l.buttons.pause, 'pause', v.down.has('pause'), k, st); button(l.buttons.map, 'skip', v.down.has('skip'), k, st); return } // docking / leaving: Pause and Skip only
  if (mode === 'battle') { button(l.buttons.pause, 'pause', v.down.has('pause'), k, st); return } // a Standoff: Pause only; the labels and buttons are tapped directly (Q376)
  if (mode === 'quests') { for (const id of ['pause', 'quests'] as const) button(l.buttons[id], id, v.down.has(id), k, st); return } // the Quests menu is tapped directly (Q346)
  if (mode === 'dock') { for (const id of ['pause', 'map', 'quests', 'help'] as const) button(l.buttons[id], id, v.down.has(id), k, st); return } // the village menu is tapped directly
  if (mode === 'map') { button(l.mapClose, 'mapClose', v.down.has('mapClose'), k, st); button(l.waypoint, 'waypoint', v.down.has('waypoint'), k, st); button(l.legend, 'legend', v.down.has('legend'), k, st); return }
  for (const id of ['pause', 'map', 'quests', 'resetCamera', 'lanterns', 'help', 'music'] as const) button(l.buttons[id], id, v.down.has(id), k, st)
  if (st.interactOn) {
    button(l.interact, 'interact', v.down.has('interact'), k, st)
    const hp = st.holdProgress ?? 0
    if (hp > 0) { // the dock hold's ring (a polygon line, like the HUD's ring: src/ui/cinematic.ts)
      const [cx, cy] = ctr(l.interact), R = l.interact.w * 0.62, n = 32, pts: ReturnType<typeof vec2>[] = []
      for (let i = 0; i <= Math.round(n * Math.min(1, hp)); i++) { const a = -Math.PI / 2 + (i / n) * 2 * Math.PI; pts.push(vec2(cx + Math.cos(a) * R, cy + Math.sin(a) * R)) }
      for (let i = 1; i < pts.length; i++) drawLine(pts[i - 1]!, pts[i]!, 5 * k, new Color(1, 0.85, 0.25, 0.95), vec2(), 0, false, true)
    }
  }
  // Lever: a track, the notch (throttle above, brake below), the thumb where the level is.
  const L = l.lever, notch = l.notchY
  drawRect(vec2(L.x + L.w / 2, L.y + L.h / 2), vec2(L.w, L.h), new Color(0.04, 0.05, 0.09, v.leverActive ? 0.55 : 0.38), 0, false, true)
  drawRect(vec2(L.x + L.w / 2, (L.y + notch) / 2), vec2(L.w * 0.2, notch - L.y), new Color(1, 1, 1, 0.18), 0, false, true)
  drawRect(vec2(L.x + L.w / 2, notch), vec2(L.w, 3 * k), new Color(1, 1, 1, 0.7), 0, false, true)
  drawRect(vec2(L.x + L.w / 2, (notch + L.y + L.h) / 2), vec2(L.w * 0.2, L.y + L.h - notch), new Color(1, 0.4, 0.3, 0.22), 0, false, true)
  drawTextScreen('Go', vec2(L.x + L.w / 2, L.y + 14 * k), 15 * k, new Color(1, 1, 1, 0.7), 2 * k, BLACK, 'center')
  drawTextScreen('Brake', vec2(L.x + L.w / 2, L.y + L.h - 12 * k), 12 * k, new Color(1, 1, 1, 0.7), 2 * k, BLACK, 'center')
  const ty = brake > 0 ? notch + brake * (L.y + L.h - notch) : notch - throttle * (notch - L.y)
  const thumb = brake > 0 ? new Color(1, 0.45, 0.35, 0.95) : new Color(1, 0.85, 0.3, 0.95)
  drawRect(vec2(L.x + L.w / 2, ty), vec2(L.w * 0.92, 16 * k), thumb, 0, false, true)
  // Steer stick: only while a finger is on it (floating: it appears where the finger landed).
  if (v.steerOrigin && v.steerKnob) {
    const R = TOUCH.steerRadius * k
    drawCircle(vec2(v.steerOrigin.x, v.steerOrigin.y), R * 2, new Color(0.04, 0.05, 0.09, 0.3), 3 * k, new Color(1, 1, 1, 0.5), false, true)
    const dx = Math.max(-R, Math.min(R, v.steerKnob.x - v.steerOrigin.x))
    drawCircle(vec2(v.steerOrigin.x + dx, v.steerOrigin.y), R * 0.8, new Color(1, 1, 1, 0.55), 0, BLACK, false, true)
  }
  if (st.tilt) drawTextScreen('Tilt', vec2(l.steerZone.x + 30 * k, l.safe.y + l.safe.h - 14 * k), 12 * k, new Color(1, 0.85, 0.3, 0.8), 2 * k, BLACK, 'left') // reminder that the phone steers too
  if (help) { // the "?" help: the steer area outlined, a label next to every widget and gesture
    const z = l.steerZone
    drawRect(vec2(z.x + z.w / 2, z.y + z.h / 2), vec2(z.w, z.h), new Color(1, 1, 1, 0.06), 0, false, true)
    for (const c of touchCallouts(l, st.minimapOn)) drawTextScreen(c.text, vec2(c.x, c.y), c.size, new Color(1, 1, 1, 0.95), 3 * k, BLACK, c.align)
  }
}
