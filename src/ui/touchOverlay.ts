// The touch widgets (Q251 stage 1), drawn in LittleJS screen space over the game: Pause, Map (or the X on the map screen), the steer stick while a finger
// is on it, and the throttle / brake lever. Geometry from src/input/touch.ts (the same rects the finger hit-tests use). Drawn only while the last input was a touch.
import { drawBorderFill } from './holdList.ts'
import { Color, drawRect, drawTextScreen, vec2 } from 'littlejsengine'
import { HOLD_MARK } from '../content/menu.ts'
import type { ButtonId, Rect, TouchLayout, TouchMode, TouchView } from '../input/touch.ts'
import { TOUCH } from '../input/touch.ts'
import { touchCallouts } from '../input/touchCallouts.ts'
import { drawIcon } from './icons.ts'
import { TOUCH_LABEL } from '../content/dock.ts'
import { glassText } from '../content/spyglass.ts'
import { CONTROLS_TEXT } from '../content/controls.ts'

const BLACK = new Color(0, 0, 0)
const ctr = (r: Rect): [number, number] => [r.x + r.w / 2, r.y + r.h / 2]

/** What the button faces show (the lantern mode). */
export interface TouchState2 { tilt: boolean; /** Q737: the cinematic's SKIP button is drawn (not while waiting in line: nothing to skip there). Optional, default true. */ skipOn?: boolean; /** Q677: the spyglass may open: draw the GLASS button. Optional, default false. */ glassOn?: boolean; minimapOn: boolean; /** Someone is in reach: draw the ABOARD button (TouchState.interactOn). Optional, default false. */ interactOn?: boolean; /** A pirate is in reach: draw the AIM button (TouchState.aimOn, Q497). Optional, default false. */ aimOn?: boolean; /** Q678: a camera is aboard: draw the PHOTO button in glass mode. Optional, default false. */ photoOn?: boolean; /** The boat rides a train: draw the VIEW button where AIM sits (TouchState.viewOn, Q630). Optional, default false. */ viewOn?: boolean; /** What the interact button says (default ABOARD): DOCK = hold to dock, HOME = bring a traveller home, TRAIN = hold to come alongside a train (Q312). */ interactLabel?: string; /** 0..1: the dock hold's progress: a ring round the button. Optional, default 0. */ holdProgress?: number; /** A conversation: draw its SKIP (show all) button. Optional, default true; false while show all would change nothing (Q488). */ talkSkip?: boolean; /** Look-around is on (Q630): the VIEW button says Back. Optional, default false. */ lookOn?: boolean; /** The fight HUD's block (Q529): the help's gesture labels keep clear of it. Optional. */ avoid?: Rect }


function button(r: Rect, id: ButtonId, down: boolean, scale: number, st: TouchState2): void {
  const [cx, cy] = ctr(r)
  drawIcon('touchButton', cx, cy, r.w, undefined, { alpha: down ? 0.95 : 0.72 }) // (Q709: the Kenney Mobile Controls button, Style A; pressed: its gold highlight ring round it)
  if (down) drawIcon('touchButtonDown', cx, cy, r.w * 1.12, undefined)
  const ink = new Color(1, 1, 1, down ? 1 : 0.85)
  const label = (t: string, size: number, dy = 0): void => drawTextScreen(t, vec2(cx, cy + dy), size * r.w, ink, 3 * scale, BLACK, 'center')
  if (id === 'pause') {
    drawIcon('pause', cx, cy, 0.42 * r.w, ink) // (Q433: the Kenney pause icon)
  } else if (id === 'map') label(CONTROLS_TEXT.touchButtons.map, 0.26)
  else if (id === 'mapClose') label('X', 0.46)
  else if (id === 'waypoint') label(CONTROLS_TEXT.touchButtons.waypoint, 0.34)
  else if (id === 'legend') label(CONTROLS_TEXT.touchButtons.legend, 0.2)
  else if (id === 'quests') label(CONTROLS_TEXT.touchButtons.book, 0.24) // (Q548: short; the caption under it says Logbook)
  else if (id === 'help') label('?', 0.5)
  else if (id === 'interact') { label(st.interactLabel ?? CONTROLS_TEXT.touchButtons.aboard, 0.2, -0.08 * r.w); label(HOLD_MARK, 0.16, 0.15 * r.w) } // (Q680: every Interact action is a hold; the finger covers the button, so it says so)
  else if (id === 'aim') label(CONTROLS_TEXT.touchButtons.aim, 0.26)
  else if (id === 'photo') label(glassText('touchPhoto'), 0.22) // (Q678: in the spyglass)
  else if (id === 'skip') label(CONTROLS_TEXT.touchButtons.skip, 0.26)
  else if (id === 'view') label(st.lookOn ? TOUCH_LABEL.lookBack : TOUCH_LABEL.view, 0.24) // (Q630: look-around)
  else if (id === 'glass') label(glassText('touchGlass'), 0.22) // (Q677: the spyglass)
  else if (id === 'glassBack') label(glassText('touchBack'), 0.24) // (Q677: closes it)
  else if (id === 'viewPrev') label('<', 0.5)
  else if (id === 'viewNext') label('>', 0.5)
}

export function drawTouchOverlay(l: TouchLayout, v: TouchView, mode: TouchMode, throttle: number, brake: number, st: TouchState2, help: boolean): void {
  const k = l.scale
  if (mode === 'menu') return // the pause menu is tapped directly
  if (mode === 'cinematic') { button(l.buttons.pause, 'pause', v.down.has('pause'), k, st); if (st.skipOn !== false) button(l.buttons.map, 'skip', v.down.has('skip'), k, st); return } // docking / leaving: Pause and Skip only
  if (mode === 'look') { for (const id of ['pause', 'map', 'quests', 'view', 'viewPrev', 'viewNext'] as const) button(id === 'view' || id === 'viewPrev' || id === 'viewNext' ? l[id] : l.buttons[id], id, v.down.has(id), k, { ...st, lookOn: true }); if (st.glassOn) button(l.glassBack, 'glass', v.down.has('glass'), k, st); return } // Q703: GLASS bottom right (where the spyglass's Back then sits) in the boat and tug views; Q630: looking around: the menus' buttons and the views' three; a drag turns the view
  if (mode === 'glass') { button(l.buttons.pause, 'pause', v.down.has('pause'), k, st); button(l.glassBack, 'glassBack', v.down.has('glassBack'), k, st); if (st.photoOn) button(l.glassPhoto, 'photo', v.down.has('photo'), k, st); return } // Q677: the spyglass: Pause and Back; a drag aims, a pinch zooms
  if (mode === 'battle') { button(l.buttons.pause, 'pause', v.down.has('pause'), k, st); return } // the targeting panel (Q497): Pause only; the labels and the strip's rows are tapped directly (a hold on a row does its action)
  if (mode === 'quests') { for (const id of ['pause', 'quests'] as const) button(l.buttons[id], id, v.down.has(id), k, st); return } // the Quests menu is tapped directly (Q346)
  if (mode === 'talk') { button(l.buttons.pause, 'pause', v.down.has('pause'), k, st); if (st.talkSkip !== false) button(l.buttons.map, 'skip', v.down.has('skip'), k, st); button(l.buttons.help, 'help', v.down.has('help'), k, st); return } // a conversation: Pause, Skip (show all the text) and Help; the talk itself is tapped directly (Q469)
  if (mode === 'dock') { for (const id of ['pause', 'map', 'quests', 'help'] as const) button(l.buttons[id], id, v.down.has(id), k, st); return } // the village menu is tapped directly
  if (mode === 'map') { button(l.mapClose, 'mapClose', v.down.has('mapClose'), k, st); button(l.waypoint, 'waypoint', v.down.has('waypoint'), k, st); button(l.legend, 'legend', v.down.has('legend'), k, st); return }
  for (const id of ['pause', 'map', 'quests', 'help'] as const) button(l.buttons[id], id, v.down.has(id), k, st)
  if (st.viewOn) button(l.view, 'view', v.down.has('view'), k, st) // Q630: riding a train: VIEW goes into look-around (where AIM sits)
  else if (st.aimOn) button(l.aim, 'aim', v.down.has('aim'), k, st)
  if (st.glassOn && !st.viewOn) button(l.glass, 'glass', v.down.has('glass'), k, st) // Q677: left of AIM
  if (st.interactOn) {
    const hp = st.holdProgress ?? 0
    button(l.interact, 'interact', v.down.has('interact') && hp <= 0, k, st) // (Q709: no gold pressed ring under the hold ring: one signal at a time)
    if (hp > 0) drawBorderFill(l.interact, hp, k, true) // (Q680, Pavel 2026-11-24: the hold fills a ring round the WHOLE button, clockwise, white -> blue, the action at 360°)
  }
  // Lever: a track, the notch (throttle above, brake below), the thumb where the level is.
  const L = l.lever, notch = l.notchY
  drawRect(vec2(L.x + L.w / 2, L.y + L.h / 2), vec2(L.w, L.h), new Color(0.04, 0.05, 0.09, v.leverActive ? 0.55 : 0.38), 0, false, true)
  drawRect(vec2(L.x + L.w / 2, (L.y + notch) / 2), vec2(L.w * 0.2, notch - L.y), new Color(1, 1, 1, 0.18), 0, false, true)
  drawRect(vec2(L.x + L.w / 2, notch), vec2(L.w, 3 * k), new Color(1, 1, 1, 0.7), 0, false, true)
  drawRect(vec2(L.x + L.w / 2, (notch + L.y + L.h) / 2), vec2(L.w * 0.2, L.y + L.h - notch), new Color(1, 0.4, 0.3, 0.22), 0, false, true)
  drawTextScreen(CONTROLS_TEXT.touchButtons.go, vec2(L.x + L.w / 2, L.y + 14 * k), 15 * k, new Color(1, 1, 1, 0.7), 2 * k, BLACK, 'center')
  drawTextScreen(CONTROLS_TEXT.touchButtons.brake, vec2(L.x + L.w / 2, L.y + L.h - 12 * k), 12 * k, new Color(1, 1, 1, 0.7), 2 * k, BLACK, 'center')
  const ty = brake > 0 ? notch + brake * (L.y + L.h - notch) : notch - throttle * (notch - L.y)
  const thumb = brake > 0 ? new Color(1, 0.45, 0.35, 0.95) : new Color(1, 0.85, 0.3, 0.95)
  drawRect(vec2(L.x + L.w / 2, ty), vec2(L.w * 0.92, 16 * k), thumb, 0, false, true)
  // Steer stick: only while a finger is on it (floating: it appears where the finger landed).
  if (v.steerOrigin && v.steerKnob) {
    const R = TOUCH.steerRadius * k
    drawIcon('stickPad', v.steerOrigin.x, v.steerOrigin.y, R * 2.3, undefined, { alpha: 0.6 }) // (Q709: the Kenney Mobile Controls stick, Style A)
    const dx = Math.max(-R, Math.min(R, v.steerKnob.x - v.steerOrigin.x))
    drawIcon('stickNub', v.steerOrigin.x + dx, v.steerOrigin.y, R * 1.05, undefined, { alpha: 0.9 })
  }
  if (st.tilt) drawTextScreen(CONTROLS_TEXT.touchButtons.tilt, vec2(l.steerZone.x + 30 * k, l.safe.y + l.safe.h - 14 * k), 12 * k, new Color(1, 0.85, 0.3, 0.8), 2 * k, BLACK, 'left') // reminder that the phone steers too
  if (help) { // the "?" help: the steer area outlined, a label next to every widget and gesture
    const z = l.steerZone
    drawRect(vec2(z.x + z.w / 2, z.y + z.h / 2), vec2(z.w, z.h), new Color(1, 1, 1, 0.06), 0, false, true)
    for (const c of touchCallouts(l, st.minimapOn, st.avoid, !!st.aimOn, !!st.viewOn, !!st.glassOn)) drawTextScreen(c.text, vec2(c.x, c.y), c.size, new Color(1, 1, 1, 0.95), 3 * k, BLACK, c.align)
  }
}
