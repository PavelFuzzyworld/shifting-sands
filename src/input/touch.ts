// Touch controls (Q251 stage 1): the layout of the on-screen widgets and the finger bookkeeping. PURE: no DOM, no engine (src/input/touchDom.ts feeds it
// pointer events, src/ui/touchOverlay.ts draws it, src/main.ts merges `consumeTouch` into the controls without changing `decide`).
// All coordinates are canvas pixels; `scale` = canvas pixels per CSS pixel (the sizes below are CSS pixels, so a finger target is the same size on every phone).
//
//   steer    : floating stick: a finger landing in the left 40 % of the screen (below the top 25 %) sets the centre; x only, radius 60, dead zone 0.08.
//   throttle : a vertical lever on the right edge. Above the notch = throttle 0..1 and STICKY (stays where you left it); below the notch = brake 0..1, springs back to 0.
//   camera   : a finger on any free area drags the camera; two free fingers pinch-zoom (fingers owned by the stick or lever do not count).
//   buttons  : Pause (top left), Map (top right; on the map screen the same place is the X that closes it, with the WP waypoint button left of it and the LEGEND button left of that).
//   map tap  : a single finger that lands and lifts on the map without moving (tapSlop) is a TAP (TouchOut.mapTap): the game moves the map cursor there (a second tap on the cursor sets the waypoint).
//   aim      : the AIM button (Q497), one button size left of the interact button; only while a pirate is in reach (TouchState.aimOn). A tap = Ctl 'aim'.
//   interact : the ABOARD / DOCK / HOME / TRAIN button (TouchState.interactLabel), one button size directly above the lever, right-aligned with it; only while someone or a dock is in reach (TouchState.interactOn). A tap = Ctl 'interact'; while a finger is DOWN on it the frame also holds Ctl 'interactHold' (hold to dock, Q302; hold to come alongside a train, Q312).
//   glass    : the GLASS button (Q677), one button size left of the AIM button, in play while the spyglass may open (TouchState.glassOn); a tap = Ctl 'glass'. In glass mode Pause, Back (glassBack, bottom right) and, with a camera (photoOn), PHOTO (glassPhoto, above Back; Ctl 'aim', Q678) keep their buttons; a free finger drags the view (lookDx / lookDy) and two fingers pinch-zoom it (src/main.ts).
//   look     : looking around while the boat rides a train (Q630; TouchState.viewOn shows the VIEW button where AIM sits, tap = Ctl 'lookToggle'): in look mode the VIEW button (now 'Back') stays, `<` (viewPrev) left of it and `>` (viewNext, where ABOARD / LEAVE sat) step the views, Pause / Map / Quests keep their buttons, in the boat and tug views GLASS (Q703, glassOn) sits bottom right where the spyglass's Back then is, a free finger drags the view (lookDx / lookDy), pinch does nothing there (src/main.ts).
//   cinematic: while the ship docks or leaves (Q302) only Pause and SKIP (where Map is) take fingers; everything else is ignored.
//   dock     : while the ship lies at a dock: Pause, Map, Quests and Help keep their buttons, any other finger is a tap on a list menu (TouchOut.menuTap: the sail logo screen) or a PRESS AND HOLD on the village list or the train menu (TouchOut.menuHold, Q471 / Q583 / Q584: the game finds the row under the finger, focuses it and counts 0.6 s while its ring fills).
//   battle   : the targeting panel (Q497): Pause keeps its button, any other finger is a tap on the panel's labels and entries (TouchOut.menuTap) or a PRESS AND HOLD on one of its entries (TouchOut.menuHold; src/sim/aimLayout.ts).
//   talk     : a conversation (Q469): Pause, Skip (shows the rest of the talk's text at once) and Help keep their buttons, any other finger is a tap = the next line / the reply (TouchOut.menuTap); with 2..4 replies (Q591 slice 8) a PRESS AND HOLD on one chooses it (TouchOut.menuHold).
//   quests   : the Quests menu (Q346): Pause and QUEST (closes it) keep their buttons, any other finger is a tap on its rows (TouchOut.menuTap).
//   minimap  : a round disc beside Pause at the top left (below it on a narrow screen); a finger that lands on it is a TAP (cycles the range), never a steer or a camera drag. Only while the minimap is on (TouchState.minimapOn).
// Every finger gets ONE role at pointerdown (hit-test order: button, lever, steer zone, look) until it lifts or is cancelled.
import type { Ctl } from './controlMode.ts'
import { TOUCH_TOP_BAND } from '../sim/villageMenu.ts'
import { hudLayout } from '../sim/hudLayout.ts'

export interface Rect { x: number; y: number; w: number; h: number }
export interface Insets { top: number; right: number; bottom: number; left: number }
export type TouchMode = 'play' | 'map' | 'menu' | 'cinematic' | 'dock' | 'quests' | 'battle' | 'talk' | 'look' | 'glass'
export type ButtonId = 'pause' | 'map' | 'mapClose' | 'waypoint' | 'legend' | 'quests' | 'help' | 'minimap' | 'interact' | 'aim' | 'skip' | 'view' | 'viewPrev' | 'viewNext' | 'glass' | 'glassBack' | 'photo'
/** The buttons of the top-right row (`TouchLayout.buttons`): all but the ones with a rect of their own. */
export type RowButton = Exclude<ButtonId, 'mapClose' | 'waypoint' | 'legend' | 'minimap' | 'interact' | 'aim' | 'skip' | 'view' | 'viewPrev' | 'viewNext' | 'glass' | 'glassBack' | 'photo'>
/** The top-right buttons, rightmost first: Pause in the corner (2026-11-21), then Map, Book, ? (Q626: the village screen's round Back button had a fifth slot here until Q591 slice 3 stopped showing it; no slot is reserved for a hidden button). */
export const TOP_ROW: readonly ButtonId[] = ['pause', 'map', 'quests', 'help']

/** Sizes in CSS pixels. */
export const TOUCH = { tapSlop: 14, button: 56, margin: 12, leverW: 70, leverH: 220, notch: 0.78, steerRadius: 60, steerDead: 0.08, steerZone: 0.4, steerTop: 0.25, minTarget: 44, minimap: 140 } as const

export interface TouchLayout {
  w: number
  h: number
  scale: number
  safe: Rect
  steerZone: Rect
  lever: Rect
  /** y of the notch on the lever: above it throttle, below it brake. */
  notchY: number
  pause: Rect
  map: Rect
  mapClose: Rect
  /** The map screen's WP button (Ctl 'waypoint'): left of the X. Not in `buttons`. */
  waypoint: Rect
  /** The map screen's LEGEND button (Ctl 'legend'): left of WP. Not in `buttons`. */
  legend: Rect
  /** The minimap's square (the disc is inscribed); a tap on it is a button press while the minimap is on. Not in `buttons` (it can be switched off). */
  minimap: Rect
  /** The ABOARD button (Ctl 'interact'): directly above the lever, right-aligned, outside it. Not in `buttons` (it only exists while someone is in reach). */
  interact: Rect
  /** The AIM button (Ctl 'aim', Q497): one button size left of the ABOARD button; only while a pirate is in reach (TouchState.aimOn). Not in `buttons`. */
  aim: Rect
  /** The VIEW button (Ctl 'lookToggle', Q630): where the AIM button sits; shown while the boat rides a train (TouchState.viewOn) and in look mode (then it says Back). Not in `buttons`. */
  view: Rect
  /** The GLASS button (Ctl 'glass', Q677): one button size left of the AIM button; in play while the spyglass may open (TouchState.glassOn), and in glass mode (then it says Back). Not in `buttons`. */
  glass: Rect
  /** The spyglass's Back button (Ctl 'glass'): in glass mode, at the bottom of the lever's column (the lever is not used there), clear of the glass circle on every phone. Not in `buttons`. */
  glassBack: Rect
  /** The spyglass's PHOTO button (Ctl 'aim', Q678): in glass mode, above Back, only with a camera (TouchState.photoOn). Not in `buttons`. */
  glassPhoto: Rect
  /** Look mode: the `<` button (previous view), one button size left of VIEW. Not in `buttons`. */
  viewPrev: Rect
  /** Look mode: the `>` button (next view), where the ABOARD / LEAVE button sits. Not in `buttons`. */
  viewNext: Rect
  /** Pause, and the top-right row (pause in the corner, map, quests, help; mapClose = pause's place on the map screen). */
  buttons: Record<RowButton, Rect>
  /** Rows the top-right buttons needed (1 on a wide screen; more on a narrow one) and their size in CSS px. */
  rows: number
  buttonSize: number
}

/** Places the top-right row right to left: one row right of the left column (Pause, minimap) if it fits (button 56, else 50, else 44 CSS px), otherwise it wraps below, full width. */
function placeRow(safe: Rect, k: number, M: number): { rects: Rect[]; rows: number; size: number } {
  const clockRight = safe.x + 0.3 * safe.w + 8 * k, right = safe.x + safe.w - M // (Q328: the top middle is free now, the clock moved to the left column: the row may reach in to the centre rectangle's edge)
  let best: { rects: Rect[]; rows: number; size: number } | undefined
  for (const size of [56, 50, 44]) {
    const B = size * k, gap = (size === 56 ? 8 : 6) * k, rects: Rect[] = []
    let x = right, row = 0
    for (let i = 0; i < TOP_ROW.length; i++) {
      const limit = row === 0 ? clockRight : safe.x + M
      if (x - B < limit) { row++; x = right }
      rects.push({ x: x - B, y: safe.y + M + row * (B + gap), w: B, h: B })
      x -= B + gap
    }
    const res = { rects, rows: row + 1, size }
    best ??= res // the first (largest) size is the fallback when nothing fits on one row
    if (row === 0) return res
  }
  return best!
}

export function touchLayout(w: number, h: number, insets: Insets, scale = 1): TouchLayout {
  const M = TOUCH.margin * scale
  const safe: Rect = { x: insets.left, y: insets.top, w: w - insets.left - insets.right, h: h - insets.top - insets.bottom }
  const right = safe.x + safe.w, bottom = safe.y + safe.h
  const { rects, rows, size } = placeRow(safe, scale, M)
  const B = size * scale
  const lowest = Math.max(safe.y + M + B, ...rects.map((r) => r.y + r.h))
  const leverH = Math.min(TOUCH.leverH * scale, bottom - M - (lowest + 20 * scale) - (B + 6 * scale)) // the ABOARD button sits above the lever, so the lever leaves it room (20 below the top row for its labels, 6 above the lever)
  const lever: Rect = { x: right - M * 0.67 - TOUCH.leverW * scale, y: bottom - M - leverH, w: TOUCH.leverW * scale, h: leverH }
  const interact: Rect = { x: lever.x + lever.w - B, y: lever.y - 6 * scale - B, w: B, h: B }
  const aim: Rect = { x: interact.x - B - 6 * scale, y: interact.y, w: B, h: B }
  const glass: Rect = { x: aim.x - B - 6 * scale, y: aim.y, w: B, h: B }
  const glassBack: Rect = { x: lever.x + lever.w - B, y: lever.y + lever.h - B, w: B, h: B }
  const glassPhoto: Rect = { x: glassBack.x, y: glassBack.y - B - 6 * scale, w: B, h: B }
  const btn = {} as TouchLayout['buttons']
  TOP_ROW.forEach((id, i) => { btn[id as RowButton] = rects[i]! })
  // The minimap (Q328: top left; since 2026-11-21 the corner is its alone): left of the centre of the screen (x 0.3 of the safe width; side 140, at most 36 % of the safe height).
  const colRight = safe.x + 0.3 * safe.w
  const mx = safe.x + M, my = safe.y + M, D = Math.max(60 * scale, Math.min(TOUCH.minimap * scale, 0.36 * safe.h, colRight - M - mx)) // (2026-11-21: Pause moved to the top right, the minimap has the top left corner to itself)
  return {
    w, h, scale, safe,
    steerZone: { x: safe.x, y: safe.y + TOUCH.steerTop * safe.h, w: TOUCH.steerZone * safe.w, h: (1 - TOUCH.steerTop) * safe.h },
    lever, notchY: lever.y + lever.h * TOUCH.notch,
    pause: btn.pause, map: btn.map, mapClose: btn.pause, waypoint: { x: btn.pause.x - B - 8 * scale, y: btn.pause.y, w: B, h: B }, legend: { x: btn.pause.x - 2 * (B + 8 * scale), y: btn.pause.y, w: B, h: B }, minimap: { x: mx, y: my, w: D, h: D }, interact, aim, glass, glassBack, glassPhoto, view: aim, viewPrev: { x: aim.x - B - 6 * scale, y: aim.y, w: B, h: B }, viewNext: interact, buttons: btn, rows, buttonSize: size,
  }
}

/** The buttons that stay up over a touch menu (village, train, Quests): all of them. */
export const menuButtons = (l: Pick<TouchLayout, 'buttons'>): Rect[] => Object.values(l.buttons)

/** The rectangle the touch menus (village, train, Quests) lay out in (src/sim/villageMenu.ts villageMenuLayout `safe`): the safe area, with its top moved down when the top-right
 *  buttons wrapped to more rows than the menus' one-row top band (TOUCH_TOP_BAND) leaves room for (Q346: the buttons wrap on a narrow screen with notch insets; four since Q626). One row = the safe area itself. */
export function menuSafe(l: TouchLayout): Rect {
  const lowest = Math.max(...menuButtons(l).map((r) => r.y + r.h)), y = Math.max(l.safe.y, lowest + 8 * l.scale - TOUCH_TOP_BAND * l.scale)
  return { x: l.safe.x, y, w: l.safe.w, h: l.safe.y + l.safe.h - y }
}

/** Where the clock (top left, under the minimap; Q328) and the speed readout (left of the lever) go in touch mode, so they never sit on a widget: a thin wrapper over src/sim/hudLayout.ts (a test checks 800x330 and the phone sizes). */
export function touchHud(l: TouchLayout): { clock: Rect; speed: Rect; speedCx: number; speedY: number } {
  const h = hudLayout(l.w, l.h, { touch: l })
  return { clock: h.clock, speed: h.speed, speedCx: h.speed.x + h.speed.w / 2, speedY: h.speed.y + h.speed.h / 2 }
}

export const inside = (r: Rect, x: number, y: number): boolean => x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.h

type Role = 'steer' | 'lever' | 'look' | 'button' | 'menu' | 'spent'
interface Finger { role: Role; x: number; y: number; ox: number; oy: number; button?: ButtonId; /** A second free finger was down at some point (a pinch: never a tap). */ multi?: boolean; /** Q655: the finger moved past the tap slop (a pan, not a hold). */ slip?: boolean }

export interface TouchState {
  mode: TouchMode
  fingers: Map<number, Finger>
  steer: number
  throttle: number
  brake: number
  lookDx: number
  lookDy: number
  zoom: number
  mapPanDx: number
  mapPanDy: number
  mapZoom: number
  /** Midpoint of the pinch (canvas px) at its last move. */
  mapZoomX: number
  mapZoomY: number
  pressed: Ctl[]
  menuTap: { x: number; y: number } | null
  /** Map screen: a tap since the last read (canvas pixels). */
  mapTap: { x: number; y: number } | null
  /** The minimap is shown (the game sets it every frame): only then does it take taps. */
  minimapOn: boolean
  /** Someone is in reach to take aboard (the game sets it every frame): only then is the ABOARD button drawn and does it take taps. */
  interactOn: boolean
  /** The boat rides a train and look-around can start (the game sets it every frame): only then is the VIEW button drawn and does it take taps (Q630). In look mode the VIEW (Back), < and > buttons are there whatever this says. */
  viewOn: boolean
  /** The spyglass may open (the game sets it every frame): only then is the GLASS button drawn and does it take taps (Q677). */
  glassOn: boolean
  /** Q674: the spyglass shows the retake choice (the game sets it every frame): in glass mode a finger then taps / holds the panel's rows (a menu finger) instead of aiming, and the PHOTO button is gone. */
  glassChoice: boolean
  /** Q678: a camera is aboard (the game sets it every frame): in glass mode only then is the PHOTO button drawn and does it take taps. */
  photoOn: boolean
  /** A pirate is in reach of Square (the game sets it every frame): only then is the AIM button drawn and does it take taps (Q497). */
  aimOn: boolean
  /** A conversation's SKIP (show all) button is there to tap (Q488: only while show all is offered; otherwise a tap on its corner is a plain tap = confirm, like anywhere else); in a cinematic the SKIP button is there (Q737: not while waiting in line). The game sets it every frame. */
  skipOn: boolean
  /** What the interact button says (the game sets it every frame): ABOARD (take a traveller), DOCK (hold to dock) or HOME (bring one home). */
  interactLabel: string
  /** 0..1: how far the dock hold has come (the game sets it every frame); the overlay draws a ring round the button. */
  holdProgress: number
}

export const newTouch = (): TouchState => ({ mode: 'play', fingers: new Map(), steer: 0, throttle: 0, brake: 0, lookDx: 0, lookDy: 0, zoom: 1, mapPanDx: 0, mapPanDy: 0, mapZoom: 1, mapZoomX: 0, mapZoomY: 0, pressed: [], menuTap: null, mapTap: null, minimapOn: true, interactOn: false, aimOn: false, glassOn: false, glassChoice: false, photoOn: false, viewOn: false, skipOn: true, interactLabel: 'ABOARD', holdProgress: 0 })

const clamp01 = (v: number): number => Math.max(0, Math.min(1, v))
const BUTTON_CTL: Record<ButtonId, Ctl> = { pause: 'pause', map: 'map', mapClose: 'mapClose', waypoint: 'waypoint', legend: 'legend', quests: 'quests', help: 'controls', minimap: 'minimap', interact: 'interact', aim: 'aim', skip: 'skip', view: 'lookToggle', viewPrev: 'lookPrev', viewNext: 'lookNext', glass: 'glass', glassBack: 'glass', photo: 'aim' }
const buttonsFor = (s: TouchState, l: TouchLayout): [ButtonId, Rect][] => {
  if (s.mode === 'cinematic') return s.skipOn ? [['pause', l.buttons.pause], ['skip', l.buttons.map]] : [['pause', l.buttons.pause]] // (Q737: no SKIP while waiting in line)
  if (s.mode === 'talk') return s.skipOn ? [['pause', l.buttons.pause], ['skip', l.buttons.map], ['help', l.buttons.help]] : [['pause', l.buttons.pause], ['help', l.buttons.help]]
  if (s.mode === 'dock') return [['pause', l.buttons.pause], ['map', l.buttons.map], ['quests', l.buttons.quests], ['help', l.buttons.help]]
  if (s.mode === 'quests') return [['pause', l.buttons.pause], ['quests', l.buttons.quests]]
  if (s.mode === 'battle') return [['pause', l.buttons.pause]]
  if (s.mode === 'glass') return [...(s.photoOn ? [['photo', l.glassPhoto] as [ButtonId, Rect]] : []), ['pause', l.buttons.pause], ['glassBack', l.glassBack]] // (Q677: Back sits low at the right, outside the circle; the rest of the screen is a drag that aims and a pinch that zooms)
  if (s.mode === 'map') return [['mapClose', l.mapClose], ['waypoint', l.waypoint], ['legend', l.legend]]
  if (s.mode === 'look') return [['pause', l.buttons.pause], ['map', l.buttons.map], ['quests', l.buttons.quests], ['view', l.view], ['viewPrev', l.viewPrev], ['viewNext', l.viewNext], ...(s.glassOn ? [['glass', l.glassBack] as [ButtonId, Rect]] : [])] // (Q630: the HUD is hidden: the menus' buttons stay, the views' three; Q703: GLASS in the boat and tug views (glassOn), where the spyglass's Back then sits, bottom right; the rest of the screen is a drag that turns the view)
  const out = TOP_ROW.map((id) => [id, l.buttons[id as RowButton]] as [ButtonId, Rect])
  if (s.minimapOn) out.push(['minimap', l.minimap])
  if (s.interactOn) out.push(['interact', l.interact])
  if (s.viewOn) out.push(['view', l.view])
  else if (s.aimOn) out.push(['aim', l.aim])
  if (s.glassOn && !s.viewOn) out.push(['glass', l.glass])
  return out
}

/** The game screen changed (play, map, pause menu): fingers are released, the sticky throttle stays. */
export function setTouchMode(s: TouchState, mode: TouchMode): void {
  if (s.mode === mode) return
  s.mode = mode
  s.fingers.clear()
  s.steer = 0
  s.brake = 0
}

/** Blur, hidden page, pad or keys taking over: every finger off and the lever back to 0. */
export function releaseAll(s: TouchState): void {
  s.fingers.clear()
  s.steer = 0
  s.throttle = 0
  s.brake = 0
}

function setLever(s: TouchState, l: TouchLayout, y: number): void {
  if (y <= l.notchY) { s.throttle = clamp01((l.notchY - y) / (l.notchY - l.lever.y)); s.brake = 0 }
  else { s.throttle = 0; s.brake = clamp01((y - l.notchY) / (l.lever.y + l.lever.h - l.notchY)) }
}

export function pointerDown(s: TouchState, id: number, x: number, y: number, l: TouchLayout): void {
  if (s.fingers.has(id)) return
  if (s.mode === 'menu') { s.fingers.set(id, { role: 'menu', x, y, ox: x, oy: y }); return } // a tap counts when the finger lifts, near where it landed
  const hit = buttonsFor(s, l).find(([, r]) => inside(r, x, y))
  if (hit) { s.fingers.set(id, { role: 'button', x, y, ox: x, oy: y, button: hit[0] }); return }
  if (s.mode === 'dock' || s.mode === 'quests' || s.mode === 'battle' || s.mode === 'talk' || (s.mode === 'glass' && s.glassChoice)) { s.fingers.set(id, { role: 'menu', x, y, ox: x, oy: y }); return } // the village menu or the Quests menu (Q346): a tap on a row
  if (s.mode === 'cinematic') return // controls are off: nothing else takes a finger
  const has = (role: Role): boolean => [...s.fingers.values()].some((f) => f.role === role)
  if (s.mode === 'play' && !has('lever') && inside(l.lever, x, y)) { s.fingers.set(id, { role: 'lever', x, y, ox: x, oy: y }); setLever(s, l, y); return }
  if (s.mode === 'play' && !has('steer') && inside(l.steerZone, x, y)) { s.fingers.set(id, { role: 'steer', x, y, ox: x, oy: y }); s.steer = 0; return } // only the first finger owns the stick; later ones in its zone turn the camera
  const f: Finger = { role: 'look', x, y, ox: x, oy: y }
  if (s.mode === 'map') for (const g of s.fingers.values()) if (g.role === 'look') { g.multi = true; f.multi = true }
  s.fingers.set(id, f)
}

export function pointerMove(s: TouchState, id: number, x: number, y: number, l: TouchLayout): void {
  const f = s.fingers.get(id)
  if (!f) return
  const dx = x - f.x, dy = y - f.y
  if (f.role === 'steer') {
    const n = Math.max(-1, Math.min(1, (x - f.ox) / (TOUCH.steerRadius * l.scale))), v = Math.abs(n)
    s.steer = v < TOUCH.steerDead ? 0 : Math.sign(n) * (v - TOUCH.steerDead) / (1 - TOUCH.steerDead)
  } else if (f.role === 'lever') setLever(s, l, y)
  else if (f.role === 'look') {
    const free = [...s.fingers.values()].filter((g) => g.role === 'look')
    if (free.length >= 2) { // pinch: the first two free fingers; the ratio of their distance before and after this move
      const [a, b] = free as [Finger, Finger]
      const d0 = Math.hypot(a.x - b.x, a.y - b.y)
      f.x = x; f.y = y
      const d1 = Math.hypot(a.x - b.x, a.y - b.y)
      if (d0 > 1 && (f === a || f === b)) { if (s.mode === 'map') { s.mapZoom *= d1 / d0; s.mapZoomX = (a.x + b.x) / 2; s.mapZoomY = (a.y + b.y) / 2 } else s.zoom *= d1 / d0 }
    } else if (s.mode === 'map') { s.mapPanDx -= dx; s.mapPanDy -= dy } // the map follows the finger (panView's positive dx moves the view east)
    else { s.lookDx += dx / l.scale; s.lookDy += dy / l.scale } // CSS pixels
  }
  f.x = x; f.y = y
  if (Math.hypot(x - f.ox, y - f.oy) > TOUCH.tapSlop * l.scale) f.slip = true
}

export function pointerUp(s: TouchState, id: number, x: number, y: number, l: TouchLayout): void {
  const f = s.fingers.get(id)
  if (!f) return
  s.fingers.delete(id)
  if (f.role === 'lever') s.brake = 0 // the throttle is sticky, the brake springs back
  if (f.role === 'steer') s.steer = 0
  if (f.role === 'menu' && Math.hypot(x - f.ox, y - f.oy) <= TOUCH.tapSlop * l.scale) s.menuTap = { x: f.ox, y: f.oy }
  if (f.role === 'look' && s.mode === 'map' && !f.multi && Math.hypot(x - f.ox, y - f.oy) <= TOUCH.tapSlop * l.scale) s.mapTap = { x: f.ox, y: f.oy }
  if (f.role === 'button' && f.button) {
    const r = buttonsFor(s, l).find(([b]) => b === f.button)?.[1]
    if (r && inside(r, x, y)) s.pressed.push(BUTTON_CTL[f.button])
  }
}

/** Q471: the village list just took a pick from the finger that is still down: that finger is spent (its lift gives no tap, so it cannot land on the list screen the pick opened, e.g. the sail logo rows). */
export function spendMenuFingers(s: TouchState): void {
  for (const f of s.fingers.values()) if (f.role === 'menu') f.role = 'spent'
}

export function pointerCancel(s: TouchState, id: number): void {
  const f = s.fingers.get(id)
  if (!f) return
  s.fingers.delete(id)
  if (f.role === 'lever') s.brake = 0
  if (f.role === 'steer') s.steer = 0
}

export interface TouchOut {
  steer: number
  throttle: number
  brake: number
  /** Camera drag since the last read, CSS pixels (screen y down). */
  lookDx: number
  lookDy: number
  /** Pinch factor since the last read (> 1 = fingers apart). */
  zoom: number
  held: Ctl[]
  /** Buttons tapped since the last read (each once). */
  pressed: Ctl[]
  /** Map: pan in canvas pixels for panView (already signed for it) and a zoomView factor. */
  mapPanDx: number
  mapPanDy: number
  mapZoom: number
  /** Where the pinch is centred (canvas px): the map zooms about it. */
  mapZoomX: number
  mapZoomY: number
  /** Q655: the map: where the one finger that is down and has not moved is now (canvas px), else null (a hold on a village with a dock travels there). */
  mapHold: { x: number; y: number } | null
  /** Pause menu: a tap since the last read (canvas pixels). */
  menuTap: { x: number; y: number } | null
  /** Q471: where the first menu finger that is still DOWN is now (canvas px): the village list is chosen by press and hold. Null when no menu finger is down. */
  menuHold: { x: number; y: number } | null
  /** Map screen: a tap since the last read (canvas pixels). */
  mapTap: { x: number; y: number } | null
}

/** What the fingers did since the last call; clears the taps and the deltas (the continuous values stay). */
export function consumeTouch(s: TouchState): TouchOut {
  const menuFinger = [...s.fingers.values()].find((f) => f.role === 'menu')
  const fingers = [...s.fingers.values()]
  const held: Ctl[] = fingers.some((f) => f.role === 'button' && f.button === 'interact') ? ['interactHold'] : []
  if (s.mode === 'map' && fingers.some((f) => f.role === 'button' && f.button === 'waypoint')) held.push('waypointHold') // (Q655: the WP button is down: held on a village with a dock it travels)
  const mf = s.mode === 'map' ? fingers.find((f) => f.role === 'look' && !f.multi && !f.slip) : undefined // (Q655: one finger that has not moved: a hold on the map)
  const o: TouchOut = { steer: s.steer, throttle: s.throttle, brake: s.brake, lookDx: s.lookDx, lookDy: s.lookDy, zoom: s.zoom, held, pressed: s.pressed, mapPanDx: s.mapPanDx, mapPanDy: s.mapPanDy, mapZoom: s.mapZoom, mapZoomX: s.mapZoomX, mapZoomY: s.mapZoomY, mapHold: mf ? { x: mf.x, y: mf.y } : null, menuTap: s.menuTap, menuHold: menuFinger ? { x: menuFinger.x, y: menuFinger.y } : null, mapTap: s.mapTap }
  s.lookDx = s.lookDy = s.mapPanDx = s.mapPanDy = 0
  s.zoom = s.mapZoom = 1
  s.pressed = []
  s.menuTap = null
  s.mapTap = null
  return o
}

export interface TouchView {
  steerOrigin: { x: number; y: number } | null
  steerKnob: { x: number; y: number } | null
  leverActive: boolean
  down: Set<ButtonId>
}
/** What the overlay draws (read only). */
export function touchView(s: TouchState): TouchView {
  const v: TouchView = { steerOrigin: null, steerKnob: null, leverActive: false, down: new Set() }
  for (const f of s.fingers.values()) {
    if (f.role === 'steer') { v.steerOrigin = { x: f.ox, y: f.oy }; v.steerKnob = { x: f.x, y: f.y } }
    else if (f.role === 'lever') v.leverActive = true
    else if (f.role === 'button' && f.button) v.down.add(f.button)
  }
  return v
}
