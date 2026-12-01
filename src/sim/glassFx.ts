// Q814 / Q815 (Pavel 2026-11-30): the spyglass's picture looks hand-held and focused like a real lens. PURE (no engine, no DOM): src/main.ts steps it each tick while the glass is open and src/render/postFx.ts puts its numbers into the one post pass.
//  - Q814 SWAY: the picture drifts a little (slow incommensurate sines, a fraction of the screen's size, never more than `amp`): breathing and a hand's tremor, not a shake. It settles to `still` of its size while the player is not turning the view, and to nothing while a photo is taken
//    (the photo's picture is the post pass's, so a still frame is taken); the pause menu's Rumble row at 0 % (the game's only "stop the shaking" setting) and the OS's reduced-motion setting turn it off.
//  - Q815 DEPTH OF FIELD: the focus distance is the rendered depth under the crosshair (Q827, src/render/centreDepth.ts; sky = far), eased in the log of the distance so a near-to-far change feels like turning a focus ring; the sharp band widens with the distance.
import { TUNING } from './tuning.ts'

export interface GlassFx {
  /** Seconds the glass has been open (the sway's clock; the world is frozen in the glass, so it has its own). */
  t: number
  /** 0..1, how much of the sway shows: 1 while the view is being turned, `still` when it rests, 0 for a photo. Low-passed. */
  steady: number
  /** 0..1: the effects fade in over `fadeIn` s after the glass opens and out over `fadeOut` s once it is closed. */
  fade: number
  /** The focus distance now (m); undefined = take the target at once. */
  focus?: number
}
export const newGlassFx = (): GlassFx => ({ t: 0, steady: 1, fade: 0, focus: undefined })
/** The sway of the picture as a part of the screen at time `t`, in a box `amp` wide each way: two slow sines per axis at unrelated rates (so it never repeats visibly). Pure, smooth and bounded: |x|, |y| <= amp. */
export function swayAt(t: number, amp: number): { x: number; y: number } {
  const K = TUNING.spyglass.fx.sway, w = 2 * Math.PI
  return {
    x: amp * (0.62 * Math.sin(w * K.rateX * t) + 0.38 * Math.sin(w * K.rateX * 2.7 * t + 1.3)),
    y: amp * (0.62 * Math.sin(w * K.rateY * t + 0.7) + 0.38 * Math.sin(w * K.rateY * 3.1 * t + 2.1)),
  }
}
/** The focus the centre of the glass asks for (Pavel 2026-11-30: "focus on the object in the center"): `reading` = the rendered depth under the crosshair (src/render/centreDepth.ts: metres, or `sky` for the far plane); a thing there = its distance (within [near, far]); sky = the far focus (a lens aimed at the sky is at infinity); no reading yet (or the glass cannot read the depth) = `keep`, the focus as it is (the far focus when there is none). */
export function focusTarget(reading: { dist: number; sky: boolean } | undefined, keep?: number): number {
  const K = TUNING.spyglass.fx.dof
  if (!reading) return keep ?? K.far
  if (reading.sky || !Number.isFinite(reading.dist) || reading.dist <= 0) return K.far
  return Math.max(K.near, Math.min(K.far, reading.dist))
}
export interface FxInput { on: boolean; /** The player is turning the view (stick, keys, a drag). */ moving: boolean; /** A photo is being taken. */ hold: boolean; /** focusTarget(...) now. */ target: number }
/** One tick: the clock, the steadiness, the fade and the focus (a low-pass on the log of the distance, tau `focusSmooth`; the first one snaps). While `on` is false it fades out over `fadeOut` s (keeping its last focus and sway) and then forgets the focus. */
export function stepGlassFx(f: GlassFx, dt: number, i: FxInput): void {
  const K = TUNING.spyglass.fx
  if (!i.on) { f.fade = Math.max(0, f.fade - dt / K.fadeOut); if (f.fade <= 0) { f.focus = undefined; f.t = 0; f.steady = 1 } else f.t += dt; return } // (eases out over fadeOut with the last focus and sway, then forgets them)
  f.t += dt
  const toward = i.hold ? 0 : i.moving ? 1 : K.sway.still
  f.steady += (toward - f.steady) * (1 - Math.exp(-dt / K.sway.settle))
  f.fade = Math.min(1, f.fade + dt / K.fadeIn)
  f.focus = f.focus === undefined ? i.target : Math.exp(Math.log(f.focus) + (Math.log(i.target) - Math.log(f.focus)) * (1 - Math.exp(-dt / K.dof.focusSmooth)))
}
/** The numbers the post pass takes, or undefined when nothing should be drawn (the glass is closed and faded out). `swayScale` 0..1 = the Rumble row / reduced motion (0 = no sway); `viewH` = the canvas height in px (the blur is in pixels). */
export interface FxValues { swayX: number; swayY: number; focus: number; range: number; blur: number }
export function glassFxValues(f: GlassFx, zoom: number, viewH: number, swayScale: number): FxValues | undefined {
  if (f.fade <= 0 || f.focus === undefined) return undefined
  const K = TUNING.spyglass.fx, s = swayAt(f.t, K.sway.amp * Math.sqrt(zoom / TUNING.spyglass.zoomStart) * f.steady * f.fade * Math.max(0, Math.min(1, swayScale)))
  const focus = f.focus, range = Math.max(K.dof.rangeMin, focus * K.dof.rangeShare)
  const blur = Math.min(32, Math.min(K.dof.blurMax, K.dof.blurBase + K.dof.blurZoom * zoom) * viewH / 720 * f.fade) // (a deeper zoom = a shallower field)
  return { swayX: s.x, swayY: s.y, focus, range, blur }
}
