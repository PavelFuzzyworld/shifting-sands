// Dust (Q235): the weather and its effect on the day's light. Pure: no engine, no DOM.
// The weather is ONE slow saved variable `dust` 0 (clear: exactly the look the game had) .. 1 (thick haze). A tiny Markov process with its own saved random
// state: it holds a target for a while, then draws a new one (thick most of the time, sometimes medium, rarely clear) and `dust` eases toward it. It is stepped
// with play time (the caller passes worldDt), so it stops while paused or time-frozen; it is NOT a function of the day clock (decisions.md Q293).
// `dustedDaylight` applies a dust level to a Daylight: fog distances follow the camera pole (the ship itself never fogs), the fog and the sky go sand-coloured,
// the sky sphere with the sun, moon and stars shrinks to stay inside the fog start, and the light, stars and discs dim.
import type { Daylight, RGB } from './daylight.ts'
import { hashString } from './rng.ts'
import { TUNING } from './tuning.ts'

export interface Weather {
  v: 1
  /** Dust now, 0..1. */
  dust: number
  /** Where it is heading, 0..1. */
  target: number
  /** Seconds of play time until a new target is drawn. */
  hold: number
  /** xorshift32 state, never 0. */
  rng: number
}

const clamp01 = (v: number): number => Math.max(0, Math.min(1, v))
const mix = (a: number, b: number, t: number): number => a + (b - a) * t
const mix3 = (a: RGB, b: RGB, t: number): RGB => [mix(a[0], b[0], t), mix(a[1], b[1], t), mix(a[2], b[2], t)]
const lum = (c: RGB): number => 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]

/** The next float 0..1 of the weather's own random state (xorshift32). */
function next(w: Weather): number {
  let x = w.rng >>> 0
  x ^= x << 13; x >>>= 0
  x ^= x >>> 17
  x ^= x << 5; x >>>= 0
  w.rng = x || 1
  return w.rng / 4294967296
}

/** A new world's weather: thick dust (TUNING.dust.start), its own random state from the seed. */
export function newWeather(seed: number): Weather {
  const K = TUNING.dust
  return { v: 1, dust: K.start, target: K.start, hold: K.holdMin, rng: (hashString(`${seed}:weather`) | 1) >>> 0 }
}

/** Advances the weather by `dt` seconds of play time: a new target when the hold is over, and dust eases toward the target. Deterministic for the same dt sequence. */
export function stepWeather(w: Weather, dt: number): void {
  if (!(dt > 0)) return
  const K = TUNING.dust
  w.hold -= dt
  if (w.hold <= 0) {
    const total = K.kinds.reduce((a, k) => a + k[2], 0)
    let pick = next(w) * total, kind = K.kinds[K.kinds.length - 1]!
    for (const k of K.kinds) { if (pick < k[2]) { kind = k; break } pick -= k[2] }
    w.target = clamp01(kind[0] + (kind[1] - kind[0]) * next(w))
    w.hold = K.holdMin + (K.holdMax - K.holdMin) * next(w)
  }
  const diff = w.target - w.dust, step = Math.min(Math.abs(diff), K.ease * dt)
  w.dust = clamp01(w.dust + Math.sign(diff) * step)
}

export const weatherKey = (seed: number): string => `shifting-sands:weather:v1:seed${seed}`

export const encodeWeather = (w: Weather): string => JSON.stringify([w.v, +w.dust.toFixed(5), +w.target.toFixed(5), +w.hold.toFixed(2), w.rng >>> 0])

/** A saved weather, or undefined for anything missing, malformed or of another version. */
export function decodeWeather(text: string | null | undefined): Weather | undefined {
  if (!text) return undefined
  try {
    const a: unknown = JSON.parse(text)
    if (!Array.isArray(a) || a.length !== 5 || a[0] !== 1) return undefined
    const [, dust, target, hold, rng] = a as unknown[]
    if (![dust, target, hold, rng].every((n) => typeof n === 'number' && Number.isFinite(n))) return undefined
    if ((dust as number) < 0 || (dust as number) > 1 || (target as number) < 0 || (target as number) > 1 || (hold as number) < 0 || (rng as number) <= 0 || (rng as number) > 4294967295) return undefined
    return { v: 1, dust: dust as number, target: target as number, hold: hold as number, rng: (rng as number) >>> 0 }
  } catch {
    return undefined
  }
}

/** The daylight with `dust` (0..1) applied for a camera pole of `camDist` metres. Dust 0 returns `dl` itself (the old look, exactly). */
export function dustedDaylight(dl: Daylight, dust: number, camDist: number): Daylight {
  const d = clamp01(dust)
  if (d <= 0) return dl
  const K = TUNING.dust
  const fogStart = mix(dl.fogStart, camDist + K.thickStartPad, d)
  const fogEnd = Math.max(mix(dl.fogEnd, camDist + K.thickEndPad, d), fogStart + K.minBand)
  const tint: RGB = K.tint, tl = lum(tint) || 1
  const k = lum(dl.fog) / tl // the tint at the fog's own brightness: dark at night
  const fog = mix3(dl.fog, [tint[0] * k, tint[1] * k, tint[2] * k], d * K.tintMix)
  const dim = (a: number, by: number): number => a * (1 - by * d)
  const skyRadius = Math.min(dl.skyRadius, 0.85 * fogStart)
  return {
    ...dl,
    fog, fogStart, fogEnd, skyRadius,
    skyTop: mix3(dl.skyTop, fog, d * K.skyTop), skyHorizon: mix3(dl.skyHorizon, fog, d), skyBottom: mix3(dl.skyBottom, fog, d),
    lightColor: [dim(dl.lightColor[0], K.sunDim), dim(dl.lightColor[1], K.sunDim), dim(dl.lightColor[2], K.sunDim)],
    starAlpha: dim(dl.starAlpha, K.starsDim), sunAlpha: dim(dl.sunAlpha, K.discDim), moonAlpha: dim(dl.moonAlpha, K.discDim),
    sunDisc: mix3(dl.sunDisc, tint, 0.3 * d),
  }
}
