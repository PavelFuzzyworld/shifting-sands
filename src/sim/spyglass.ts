// Q677 THE SPYGLASS (Pavel 2026-11-24, docs/gameplay.md): a first person view from the masthead through a round glass (Q678: the own boat is hidden; Square takes a photo), with the world standing still (it reuses the fights' freeze.battle). PURE: no engine, no DOM, no input (src/main.ts feeds it the stick, the keys, a drag
// or a pinch and places the camera; src/ui/spyglass.ts draws the glass). The view is the boat's: `yaw` is the turn from the boat's heading (sim convention, forward = (-sin, -cos)), `pitch` up positive (rad); the orbit camera (cam.yaw / pitch / distance) is never touched.
// S2: what is in the middle of the glass (`centredSubject`): the things the photo list knows plus the pirates in sight, each a point with a size; the one nearest the axis within the picking circle is named (src/main.ts glassCandidates).
import { TUNING } from './tuning.ts'
import { wrapAngle, type EyePose } from './lookAround.ts'
import type { Vessel } from './vessel.ts'
import type { Rect } from './uiKit.ts'

export interface GlassState { on: boolean; yaw: number; pitch: number; zoom: number; /** The low-passed field of view (deg); undefined = take the next one at once. */ fov?: number }
export const newGlass = (): GlassState => ({ on: false, yaw: 0, pitch: 0, zoom: TUNING.spyglass.zoomStart })
/** Opens the glass looking `yaw` from the boat's heading (wrapped), level, at the opening zoom. */
export function startGlass(s: GlassState, yaw: number): void { s.on = true; s.yaw = wrapAngle(yaw); s.pitch = 0; s.zoom = TUNING.spyglass.zoomStart; s.fov = undefined }
export function endGlass(s: GlassState): void { s.on = false; s.fov = undefined }

/** The field of view (deg) of a magnification: the picture's width at `zoom` x is that of fovBase / zoom. */
export const glassFov = (zoom: number): number => 2 * Math.atan(Math.tan(TUNING.spyglass.fovBase * Math.PI / 360) / zoom) * 180 / Math.PI
/** The low-pass of the field of view toward the zoom's (tau zoomSmooth s); the first call snaps. Returns it (and keeps it in `s.fov`). */
export function easeFov(s: GlassState, dt: number): number {
  const t = glassFov(s.zoom)
  s.fov = s.fov === undefined ? t : s.fov + (t - s.fov) * (1 - Math.exp(-dt / TUNING.spyglass.zoomSmooth))
  return s.fov
}
/** D-pad / - = : the next step of TUNING.spyglass.zooms strictly above (dir > 0) or below (dir < 0) the zoom now; at the end it stays. */
export function stepZoom(s: GlassState, dir: number): void {
  const z = TUNING.spyglass.zooms, e = 1e-6
  if (dir > 0) s.zoom = z.find((v) => v > s.zoom + e) ?? s.zoom
  else if (dir < 0) s.zoom = [...z].reverse().find((v) => v < s.zoom - e) ?? s.zoom
}
/** A pinch or the wheel: the zoom times `factor` (> 1 = in), clamped to the first and last step. */
export function pinchZoom(s: GlassState, factor: number): void {
  const z = TUNING.spyglass.zooms
  s.zoom = Math.max(z[0]!, Math.min(z[z.length - 1]!, s.zoom * factor))
}
/** How fast the view turns at `zoom` (rad/s of a full stick): the narrower the picture, the slower. */
export const glassTurn = (zoom: number): number => TUNING.spyglass.turn / zoom
/** The stick / drag turns the view: `dx` right positive, `dy` up positive (rad, already times the speed and the time); the same signs as turnLook (src/sim/lookAround.ts): yaw wraps, pitch is clamped, `invertY` = up looks down. */
export function turnGlass(s: GlassState, dx: number, dy: number, invertY: boolean): void {
  const K = TUNING.spyglass
  s.yaw = wrapAngle(s.yaw - dx)
  s.pitch = Math.max(K.pitchMin, Math.min(K.pitchMax, s.pitch - (invertY ? 1 : -1) * dy))
}
/** The eye: `p` (the boat's pose: x, z, the pivot's y, heading) moved `bow` m FORWARD along the heading and `up` m up (the vessel's row of TUNING.spyglass.eye: the masthead, Q678), at least eyeFloor over the ground under itself. */
export function glassEye(p: { x: number; y: number; z: number; heading: number }, vessel: Vessel, ground?: (x: number, z: number) => number): EyePose {
  const e = TUNING.spyglass.eye[vessel], x = p.x - Math.sin(p.heading) * e.bow, z = p.z - Math.cos(p.heading) * e.bow
  const y = ground ? Math.max(p.y + e.up, ground(x, z) + TUNING.lookAround.eyeFloor) : p.y + e.up
  return { x, y, z, yaw: p.heading, pitch: 0 }
}
/** Where the ray from `eye` along `dir` first meets the ground (stepped every `step` m up to `maxDist`), or undefined when it never does (looking above the horizon, or the ground is lower than that far). The crosshair's ground point: a free photo is named by the village nearest it. */
export function groundHit(eye: { x: number; y: number; z: number }, dir: { x: number; y: number; z: number }, ground: (x: number, z: number) => number, maxDist = 600, step = 8): { x: number; z: number } | undefined {
  for (let t = step; t <= maxDist; t += step) { const x = eye.x + dir.x * t, y = eye.y + dir.y * t, z = eye.z + dir.z * t; if (y <= ground(x, z)) return { x, z } }
  return undefined
}
/** The unit vector the view looks along (eye `e`, the glass turned `yaw` / `pitch` from it). */
export function viewDir(e: EyePose, yaw: number, pitch: number): { x: number; y: number; z: number } {
  const a = e.yaw + yaw, p = e.pitch + pitch, c = Math.cos(p)
  return { x: -Math.sin(a) * c, y: Math.sin(p), z: -Math.cos(a) * c }
}
/** Turns the view (yaw, and pitch within its clamp) to look at `t` from `e`. */
export function aimAt(s: GlassState, e: EyePose, t: { x: number; y: number; z: number }): void {
  const dx = t.x - e.x, dy = t.y - e.y, dz = t.z - e.z, K = TUNING.spyglass
  s.yaw = wrapAngle(Math.atan2(-dx, -dz) - e.yaw)
  s.pitch = Math.max(K.pitchMin, Math.min(K.pitchMax, Math.atan2(dy, Math.hypot(dx, dz)) - e.pitch))
}

/** The glass on the screen (canvas px): the circle (`cx`, `cy`, `r`), the reticle's radius, the block where the name lines go (centred on `x`, the first line at `y`, `w` wide) and the zoom label's place (its right end). */
export interface GlassLayout { cx: number; cy: number; r: number; reticle: number; name: { x: number; y: number; w: number }; zoom: { x: number; y: number }; /** Line height (px) of the name block. */ line: number }
export function glassLayout(W: number, H: number, k: number, touch: boolean, safe?: Rect): GlassLayout {
  const s = safe ?? { x: 0, y: 0, w: W, h: H }, cx = s.x + s.w / 2, cy = s.y + s.h / 2, r = 0.47 * Math.min(s.w, s.h)
  const line = Math.max(11 * k, r * (touch ? 0.1 : 0.085))
  return { cx, cy, r, reticle: TUNING.spyglass.reticle * r, name: { x: cx, y: cy + 0.4 * r, w: 1.3 * r }, zoom: { x: cx + 0.7 * r, y: cy + 0.7 * r }, line }
}

/** Something the glass can name: a key (the photo list's subject key, or 'pirate:<size>:<id>'), its name, a point on it (x, y, z), its size `r` (m) and, for a pirate, its crew's skills. */
export interface GlassCand { key: string; name: string; x: number; y: number; z: number; r: number; crew?: { pilot: number; fighter: number; engineer: number } }
/** The picking circle's radius as an angle (rad): the reticle's pixels over half the picture's height, at the field of view `fovDeg`. */
export const pickCone = (fovDeg: number, reticlePx: number, viewH: number): number => Math.atan(Math.tan(fovDeg * Math.PI / 360) * reticlePx / (viewH / 2))
/** What is in the middle: the candidates within `range` m (horizontally) whose angle off the axis `dir` (less the angle their size covers) is within `cone`; the nearest the axis first (then the smaller one, then the nearer one); the first one `hidden` does not hide (asked only of those in the cone). `dist` = metres from the eye (horizontal). */
export function centredSubject(eye: { x: number; y: number; z: number }, dir: { x: number; y: number; z: number }, cands: readonly GlassCand[], cone: number, range: number, hidden: (c: GlassCand) => boolean): { cand: GlassCand; dist: number } | undefined {
  const hit: { cand: GlassCand; score: number; d: number; flat: number }[] = []
  for (const c of cands) {
    const vx = c.x - eye.x, vy = c.y - eye.y, vz = c.z - eye.z, flat = Math.hypot(vx, vz), d = Math.hypot(vx, vy, vz)
    if (flat > range || d < 1e-6) continue
    const ang = Math.acos(Math.max(-1, Math.min(1, (vx * dir.x + vy * dir.y + vz * dir.z) / d))), score = Math.max(0, ang - Math.atan(c.r / d))
    if (score <= cone) hit.push({ cand: c, score, d, flat })
  }
  hit.sort((a, b) => a.score - b.score || a.cand.r - b.cand.r || a.d - b.d) // (Q802: the same score, e.g. a trophy on a rock village's terrace aimed at: the smaller thing wins)
  for (const h of hit) if (!hidden(h.cand)) return { cand: h.cand, dist: h.flat }
  return undefined
}
