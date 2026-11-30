// Q818 (Pavel 2026-11-30: "when a camera moves to show the player something, that something can be far away, and won't have the same kind of rendering as if it was close by ...
// change it so the rendering isn't tied to the player vessel, but rather to the camera"): where the world streams in. The stream anchors are the SHIP (solid: its colliders, its area is
// never released while the camera is away, so there is no hitch coming back) and, when the camera looks at something far, a FAR anchor (view-only). Pure: no engine, no DOM.
// The gameplay stays on the ship (pirates, encounters, quests, colliders, audio); only what is DRAWN follows the far anchor. The ONE exception is S4: a far village (or rock, houseboat, forest folk) the camera shows is woken, its people placed and caught up as if the ship had arrived (cosmetic: nothing reads them for a rule).
import { TUNING } from './tuning.ts'
import { groundHit, viewDir, type GlassState } from './spyglass.ts'
import type { EyePose } from './lookAround.ts'

export interface Pt { x: number; z: number }
export interface StreamAnchor extends Pt { solid: boolean }
/** Where a point wanted by a scene comes from: `stream` = a scene that sets the stream's focus itself (the ending's flight), `sight` = a sight scene's target, `glass` = where the zoomed spyglass looks on the ground (S3), `look` = where the camera looks now. */
export type FocusSource = 'stream' | 'sight' | 'glass' | 'look'
export interface Want extends Pt { src: FocusSource }
export interface FocusState {
  far: Pt | undefined
  /** Real seconds since the far anchor was last wanted (it lingers `TUNING.viewFocus.linger`). */
  idle: number
}
export const newFocusState = (): FocusState => ({ far: undefined, idle: 0 })

/**
 * The point the camera shows that the stream should load, by priority: (a) a scene's own stream focus (the ending), (b) the sight scene's target, (c) the zoomed spyglass's ground point (S3),
 * (d) where the camera looks now. With the ship's place given, a source within `minGap` of the ship does not count (it needs no far anchor) and does not block the ones below it:
 * a sight 31 m away while the camera looks 568 m off gives the look-at (found in the S2 shots: a liner's first sight near the ship hid a far look-at). Without the ship, the first present source wins.
 */
export function wantFocus(i: { stream?: Pt; sight?: Pt; glass?: Pt; look?: Pt }, ship?: Pt, minGap = TUNING.viewFocus.minGap): Want | undefined {
  const far = (p: Pt | undefined): p is Pt => !!p && (!ship || Math.hypot(p.x - ship.x, p.z - ship.z) > minGap)
  if (far(i.stream)) return { x: i.stream.x, z: i.stream.z, src: 'stream' }
  if (far(i.sight)) return { x: i.sight.x, z: i.sight.z, src: 'sight' }
  if (far(i.glass)) return { x: i.glass.x, z: i.glass.z, src: 'glass' }
  if (far(i.look)) return { x: i.look.x, z: i.look.z, src: 'look' }
  return undefined
}

/**
 * One step of the far anchor. It is wanted only farther than `minGap` from the ship; it moves only when the wanted point is farther than `regrab` from where it is (the ending's flight, which
 * sets the stream focus itself, is followed exactly, as before); with nothing wanted it stays `linger` real seconds, then goes. Returns a new state.
 */
export function stepFocus(st: FocusState, want: Want | undefined, ship: Pt, dtReal: number, cfg = TUNING.viewFocus): FocusState {
  const wanted = want && Math.hypot(want.x - ship.x, want.z - ship.z) > cfg.minGap ? want : undefined
  if (wanted) {
    const regrab = wanted.src === 'stream' ? 0 : cfg.regrab
    if (!st.far || Math.hypot(wanted.x - st.far.x, wanted.z - st.far.z) > regrab) return { far: { x: wanted.x, z: wanted.z }, idle: 0 }
    return { far: st.far, idle: 0 }
  }
  if (!st.far) return st
  const idle = st.idle + dtReal
  return idle >= cfg.linger ? { far: undefined, idle: 0 } : { far: st.far, idle }
}

/** The anchors the world streams round: the ship (solid) first, then the far one (view-only) if there is one. */
export function streamAnchors(ship: Pt, far: Pt | undefined): StreamAnchor[] {
  const out: StreamAnchor[] = [{ x: ship.x, z: ship.z, solid: true }]
  if (far) out.push({ x: far.x, z: far.z, solid: false })
  return out
}

/** Metres from (x, z) to the nearest anchor (Infinity for none). */
export function minDist(anchors: readonly Pt[], x: number, z: number): number {
  let d = Infinity
  for (const a of anchors) d = Math.min(d, Math.hypot(a.x - x, a.z - z))
  return d
}

/**
 * S3 (Pavel 2026-11-30: a spyglass zoomed on a far place loads it at full detail, up to 900 m): the ground point the glass looks at, or undefined when the glass is off, zoomed less than
 * `glassZoom`, or its view meets no ground within `glassReach` (looking over the horizon: the camera's look-at takes over). It feeds the stream (wantFocus's glass slot) and the render centre.
 */
export function glassFocusPoint(glass: Pick<GlassState, 'on' | 'yaw' | 'pitch' | 'zoom'>, eye: EyePose, ground: (x: number, z: number) => number, cfg = TUNING.viewFocus): Pt | undefined {
  if (!glass.on || glass.zoom < cfg.glassZoom) return undefined
  return groundHit(eye, viewDir(eye, glass.yaw, glass.pitch), ground, cfg.glassReach)
}

export interface AgentPlace extends Pt { key: string; /** How far from an anchor the place is stepped (the sim range, plus the place's own reach). */ range: number }
/**
 * S4 (Pavel 2026-11-30: a far village shown in a scene or through the glass wakes up as if the ship had arrived): the places the FAR anchor alone covers (not the ship's own range) that may be stepped
 * this frame. A place already awake (stepped by the far anchor last frame and still covered) goes on; of the places newly inside the far disc only `max` (TUNING.viewFocus.wakesPerFrame), nearest the
 * far anchor first, wake per frame, so a glass pan that crosses several villages does not catch them all up (each up to catchUpMax s of ticks) in one frame. `awake` is updated in place. With no far
 * anchor it is emptied and nothing is returned: the ship's places are the caller's own test and are never budgeted, so a run with no far anchor is exactly the old ship-only one.
 */
export function farWakes(ship: Pt, far: Pt | undefined, places: readonly AgentPlace[], awake: Set<string>, max = TUNING.viewFocus.wakesPerFrame): ReadonlySet<string> {
  if (!far) { awake.clear(); return awake }
  const covered: { key: string; d: number }[] = []
  for (const q of places) {
    if (Math.hypot(q.x - ship.x, q.z - ship.z) <= q.range) continue // (the ship's own range: the caller steps it, unbudgeted)
    const d = Math.hypot(q.x - far.x, q.z - far.z)
    if (d <= q.range) covered.push({ key: q.key, d })
  }
  const keep = new Set<string>()
  for (const c of covered) if (awake.has(c.key)) keep.add(c.key)
  let left = max
  for (const c of covered.filter((q) => !keep.has(q.key)).sort((a, b) => a.d - b.d)) { if (left-- <= 0) break; keep.add(c.key) }
  awake.clear(); for (const k of keep) awake.add(k)
  return awake
}
