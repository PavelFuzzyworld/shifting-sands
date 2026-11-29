// The world map's cursor (Pavel 2026-11-14): a crosshair the left stick (W A S D) moves over the map, a mouse click or a touch tap puts it somewhere, and a readout says what is under it
// (world coordinates, distance and direction from the ship, the nearest found village when one is close). The waypoint is set at the cursor (src/sim/waypoint.ts). Pure: the drawing is src/ui/map.ts.
import { mapToWorld, panView, scaleOf, worldToMap, type MapView } from './mapView.ts'
import { compass8, formatDistance, type Waypoint } from './waypoint.ts'
import { TUNING } from './tuning.ts'
import { placeText } from './minimapView.ts'
import { readoutText } from '../content/mapScreen.ts'

export interface MapCursor { x: number; z: number }
/** Cursor speed at full stick, screen px per second. */
export const CURSOR_SPEED = 420
/** A click or tap this close to the cursor (screen px) counts as ON the cursor. */
export const CURSOR_TAP_R = 28
/** The view follows the cursor when it gets this close (px) to a screen edge. */
export const CURSOR_EDGE = 90
/** The readout names a found village this close (m). */
export const CURSOR_VILLAGE_R = 160

export const clampCursor = (c: MapCursor): MapCursor => {
  const h = TUNING.world.size / 2
  c.x = Math.max(-h, Math.min(h, c.x))
  c.z = Math.max(-h, Math.min(h, c.z))
  return c
}

/** Pans the view just enough that the cursor is at least `edge` px inside the screen (clamped by the view's own limits). */
export function followCursor(view: MapView, w: number, h: number, c: MapCursor, edge = CURSOR_EDGE): MapView {
  const [sx, sy] = worldToMap(view, w, h, c.x, c.z)
  const e = Math.min(edge, w / 2, h / 2)
  const dx = sx < e ? sx - e : sx > w - e ? sx - (w - e) : 0, dy = sy < e ? sy - e : sy > h - e ? sy - (h - e) : 0
  return dx === 0 && dy === 0 ? view : panView(view, w, h, dx, dy)
}

/** One frame of the stick (x right, up up: both -1..1, already dead-zoned) at `dt` s: moves the cursor in screen space (so it feels the same at any zoom), keeps it in the world and the view on it. */
export function moveCursor(c: MapCursor, view: MapView, w: number, h: number, x: number, up: number, dt: number): MapCursor {
  if (x === 0 && up === 0) return c
  const s = scaleOf(view, w, h), k = CURSOR_SPEED * dt / s
  c.x += x * k
  c.z -= up * k
  clampCursor(c)
  followCursor(view, w, h, c)
  return c
}

/** A click or tap at screen (sx, sy): where on the map it lands (clamped to the world). */
export function cursorAt(view: MapView, w: number, h: number, sx: number, sy: number): MapCursor {
  const [x, z] = mapToWorld(view, w, h, sx, sy)
  return clampCursor({ x, z })
}

/** Is the screen point on the cursor (within CURSOR_TAP_R px)? */
export function onCursor(c: MapCursor, view: MapView, w: number, h: number, sx: number, sy: number, r = CURSOR_TAP_R): boolean {
  const [cx, cy] = worldToMap(view, w, h, c.x, c.z)
  return Math.hypot(cx - sx, cy - sy) <= r
}

export interface CursorReadout {
  /** `x -194  z 164` (whole metres, x east and z south as the ship's position readout). */
  coord: string
  /** `412 m NE of the ship`. */
  fromShip: string
  /** `near Saltwick, 80 m` (a found village within CURSOR_VILLAGE_R), else ''. */
  village: string
  /** `waypoint 90 m SW of the cursor` (when one is set), else ''. */
  waypoint: string
  /** Q655: fast travel: 'Hold: travel to <village>' while the cursor (or a hold) is on a village with a dock, and how far the hold has got (0..1: the ring at the cursor). */
  travel?: { text: string; share: number }
}
export function cursorReadout(c: MapCursor, ship: { x: number; z: number }, villages: readonly { name: string; cx: number; cz: number; known: boolean }[], wp: Waypoint | null): CursorReadout {
  const d = Math.hypot(c.x - ship.x, c.z - ship.z)
  let best: { name: string; d: number } | undefined
  for (const v of villages) {
    if (!v.known) continue
    const dv = Math.hypot(c.x - v.cx, c.z - v.cz)
    if (dv <= CURSOR_VILLAGE_R && (!best || dv < best.d)) best = { name: v.name, d: dv }
  }
  return {
    coord: placeText(c.x, c.z),
    fromShip: d < 5 ? readoutText('atShip') : readoutText('fromShip', { distance: formatDistance(d), direction: compass8(c.x - ship.x, c.z - ship.z) }),
    village: best ? readoutText('nearVillage', { village: best.name, distance: formatDistance(best.d) }) : '',
    waypoint: wp ? readoutText('waypoint', { distance: formatDistance(Math.hypot(wp.x - c.x, wp.z - c.z)), direction: compass8(wp.x - c.x, wp.z - c.z) }) : '',
  }
}

/** The view after the map opens: the cursor starts on the ship. */
export const cursorOnShip = (x: number, z: number): MapCursor => clampCursor({ x, z })
