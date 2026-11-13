// Tilt steering (Q251 stage 2): turn the phone like a steering wheel. PURE: main.ts / tiltDom.ts feed it deviceorientation angles (beta, gamma in degrees) and the
// screen's rotation (screen.orientation.angle). The wheel angle is read from where gravity points inside the screen plane (not from beta or gamma alone, which hit
// gimbal lock when the phone is held upright), so it works in any of the four screen rotations. Neutral = the angle at calibration (when switched on, on resume, or
// after the screen turns); the steer is the angle away from it with a dead zone, full at `max` degrees. Clockwise = steer right (TUNING.touch.tiltSign flips it).
const D2R = Math.PI / 180

export interface Tilt {
  /** Wheel angle (deg, clockwise positive) of the last sample; null until a usable one arrives (no sensor, or the phone is flat). */
  angle: number | null
  /** The angle that counts as straight; null = take the next usable sample. */
  neutral: number | null
  /** The screen rotation of the last sample. */
  screen: number
}
export const newTilt = (): Tilt => ({ angle: null, neutral: null, screen: 0 })

/** The wheel angle (deg, clockwise positive, from straight up) and how much of gravity lies in the screen plane (0 flat .. 1 upright). */
export function wheelAngle(beta: number, gamma: number, screenAngle: number): { angle: number; plane: number } {
  const b = beta * D2R, g = gamma * D2R, a = screenAngle * D2R
  // World up in device coordinates (x right, y top, z out of the screen) for the Z-X'-Y'' angles the browsers report: (-cos b sin g, sin b, cos b cos g).
  const ux = -Math.cos(b) * Math.sin(g), uy = Math.sin(b)
  // Into screen coordinates: the screen is rotated by `a` (screen.orientation.angle).
  const right = ux * Math.cos(a) - uy * Math.sin(a), up = ux * Math.sin(a) + uy * Math.cos(a)
  return { angle: -Math.atan2(right, up) / D2R, plane: Math.hypot(right, up) }
}

const wrap = (d: number): number => ((((d + 180) % 360) + 360) % 360) - 180

/** One deviceorientation sample (beta / gamma may be null: no sensor). A new screen rotation or a flat phone does not count as a pose. */
export function tiltFeed(t: Tilt, beta: number | null, gamma: number | null, screenAngle: number, minPlane: number): void {
  if (beta === null || gamma === null || !Number.isFinite(beta) || !Number.isFinite(gamma)) { t.angle = null; return }
  if (screenAngle !== t.screen) { t.screen = screenAngle; t.neutral = null } // the screen turned: the old neutral means nothing
  const w = wheelAngle(beta, gamma, screenAngle)
  if (w.plane < minPlane) { t.angle = null; return }
  t.angle = w.angle
  if (t.neutral === null) t.neutral = w.angle
}
/** Straight is wherever the phone is now (on switching tilt on, on resuming, or by hand). */
export function tiltCalibrate(t: Tilt): void { t.neutral = t.angle }

/** The steer, -1..1: the angle from neutral minus the dead zone, rescaled so `max` degrees is full; 0 without a pose. */
export function tiltSteer(t: Tilt, dead: number, max: number, sign: number): number {
  if (t.angle === null || t.neutral === null) return 0
  const d = wrap(t.angle - t.neutral) * (sign < 0 ? -1 : 1), m = Math.abs(d)
  if (m <= dead) return 0
  return Math.sign(d) * Math.min(1, (m - dead) / Math.max(1e-6, max - dead))
}
