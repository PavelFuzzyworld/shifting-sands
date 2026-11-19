// Dust mote motion (Q437): pure, no engine. Each mote has a world position, an age and a life (TUNING.dust.moteLife s). It moves by the wind of THIS frame
// (pos += wind(now) x speed x dt), so a wind turn or a gust bends the paths a little and never throws a mote backwards (the old code moved every mote by
// wind(now) x TOTAL time, so any turn swung them hundreds of metres: the stop-and-reverse Pavel saw). Its alpha fades in and out with a sine over its life;
// when the life is over it is born again at a random spot in the box round the camera. A mote that drifts out of the box wraps to the other side
// (it is tiny and far away there, so the jump does not show).

export interface MoteField {
  readonly n: number
  readonly x: Float32Array; readonly y: Float32Array; readonly z: Float32Array
  readonly age: Float32Array; readonly life: Float32Array
  /** Size (m) and drift speed factor (1..2) per mote. */
  readonly size: Float32Array; readonly speed: Float32Array
}

export interface MoteTuning { box: number; lifeMin: number; lifeMax: number; sizeMin: number; sizeMax: number }

/** Alpha share 0..1 of a mote of this age and life: 0 at birth and at death, 1 halfway (a sine hump). */
export function moteAlpha(age: number, life: number): number {
  if (!(life > 0) || age <= 0 || age >= life) return 0
  return Math.sin(Math.PI * age / life)
}

/** Alpha share 0..1 by distance from the camera (m): nothing nearer than `near`, full from `near` + 2 m on, so no mote fills the screen. */
export function moteNearFade(dist: number, near: number): number {
  const t = (dist - near) / 2
  return t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t)
}

function respawn(f: MoteField, i: number, camX: number, camY: number, camZ: number, t: MoteTuning, r: () => number, randomAge: boolean): void {
  f.x[i] = camX + (r() - 0.5) * t.box
  f.y[i] = camY + (r() - 0.4) * t.box * 0.6
  f.z[i] = camZ + (r() - 0.5) * t.box
  f.life[i] = t.lifeMin + (t.lifeMax - t.lifeMin) * r()
  f.age[i] = randomAge ? r() * f.life[i]! : 0 // the first fill starts at random ages so they do not all fade together
  f.size[i] = t.sizeMin + (t.sizeMax - t.sizeMin) * r()
  f.speed[i] = 1 + r()
}

/** A field of `n` motes spread through the box round the camera, at random points of their lives. */
export function createMoteField(n: number, camX: number, camY: number, camZ: number, t: MoteTuning, r: () => number): MoteField {
  const f: MoteField = { n, x: new Float32Array(n), y: new Float32Array(n), z: new Float32Array(n), age: new Float32Array(n), life: new Float32Array(n), size: new Float32Array(n), speed: new Float32Array(n) }
  for (let i = 0; i < n; i++) respawn(f, i, camX, camY, camZ, t, r, true)
  return f
}

const wrap = (v: number, c: number, half: number): number => { const d = v - c; return d > half ? v - 2 * half : d < -half ? v + 2 * half : v }

/** One step for the first `count` motes: age them, move them with this frame's wind (unit windX, windZ x drift m/s x each mote's speed factor),
 *  respawn the dead, wrap the strays round the camera. */
export function stepMotes(f: MoteField, count: number, dt: number, camX: number, camY: number, camZ: number, windX: number, windZ: number, drift: number, t: MoteTuning, r: () => number): void {
  const half = t.box / 2
  for (let i = 0; i < Math.min(count, f.n); i++) {
    const age = f.age[i]! + dt
    if (age >= f.life[i]!) { respawn(f, i, camX, camY, camZ, t, r, false); continue }
    f.age[i] = age
    const v = drift * f.speed[i]! * 0.5
    f.x[i] = wrap(f.x[i]! + windX * v * dt, camX, half)
    f.z[i] = wrap(f.z[i]! + windZ * v * dt, camZ, half)
    f.y[i] = wrap(f.y[i]!, camY + half * 0.1, half * 0.6) // (keep the band round the camera's height as it climbs or dips)
  }
}
