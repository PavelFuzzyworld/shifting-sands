// Day/night lighting (M2 slice 5): the time of day -> sun and moon, light colour, sky, fog, ambient, stars, a night factor for the
// lanterns, the HUD clock. Pure: no engine, no DOM. Colours are plain [r, g, b] triples (0..1); src/render/sky.ts applies them.
//
// `tod` is seconds into the day (0 = the first light of dawn, TUNING.day.length = the same moment next day; values outside wrap).
// Key moments, all from TUNING.day: sunrise = dawnEnd / 2, noon = half way between sunrise and sunset, sunset = the middle of the dusk,
// midnight = half way between nightStart and the end of the day. The sun's height follows a cosine that is zero at sunrise and sunset
// (so the day is longer than the night, as in the tuning numbers), its compass direction turns once round per day, and the moon is
// exactly opposite the sun. Colours are keyframed on those moments and blended smoothly between them.
import { TUNING } from './tuning.ts'

export type RGB = readonly [number, number, number]
export type Vec3 = readonly [number, number, number]

const TAU = Math.PI * 2
const clamp01 = (v: number): number => Math.max(0, Math.min(1, v))
const smooth = (t: number): number => { const k = clamp01(t); return k * k * (3 - 2 * k) }
const mix = (a: number, b: number, t: number): number => a + (b - a) * t
const mix3 = (a: RGB, b: RGB, t: number): RGB => [mix(a[0], b[0], t), mix(a[1], b[1], t), mix(a[2], b[2], t)]

/** HSL (all 0..1) to RGB, as LittleJS's hsl(). */
export function hslRgb(h: number, s: number, l: number): RGB {
  const q = l < 0.5 ? l * (1 + s) : l + s - l * s, p = 2 * l - q
  const f = (t: number): number => {
    t = ((t % 1) + 1) % 1
    return t < 1 / 6 ? p + (q - p) * 6 * t : t < 1 / 2 ? q : t < 2 / 3 ? p + (q - p) * (2 / 3 - t) * 6 : p
  }
  return [f(h + 1 / 3), f(h), f(h - 1 / 3)]
}
const hsl = hslRgb

/** One keyframe of the day. `sun` is the light colour while the sun is up (its brightness included); `amb` is the share of the sky colours that lights the scene as ambient; `lift` is added to the ambient (a floor of cool light at night). */
interface Key { top: RGB; horizon: RGB; bottom: RGB; fog: RGB; sun: RGB; amb: number; lift: RGB }

const NO_LIFT: RGB = [0, 0, 0]
const PALETTE: Record<'predawn' | 'sunrise' | 'morning' | 'noon' | 'afternoon' | 'sunset' | 'twilight' | 'midnight', Key> = {
  predawn: { top: hsl(0.64, 0.5, 0.1), horizon: hsl(0.64, 0.38, 0.26), bottom: hsl(0.65, 0.4, 0.09), fog: hsl(0.64, 0.32, 0.18), sun: [0.5, 0.35, 0.3], amb: 0.4, lift: [0.07, 0.09, 0.17] },
  sunrise: { top: hsl(0.6, 0.45, 0.45), horizon: hsl(0.05, 0.85, 0.68), bottom: hsl(0.07, 0.5, 0.45), fog: hsl(0.06, 0.65, 0.66), sun: [1.15, 0.72, 0.45], amb: 0.6, lift: [0.02, 0.02, 0.04] },
  morning: { top: hsl(0.58, 0.5, 0.62), horizon: hsl(0.1, 0.65, 0.84), bottom: hsl(0.1, 0.4, 0.6), fog: hsl(0.1, 0.5, 0.82), sun: [1, 0.93, 0.82], amb: 0.45, lift: NO_LIFT },
  // noon is exactly the fixed look the game had before slice 5 (setSky(hsl(.58,.5,.65), hsl(.1,.6,.85), hsl(.1,.4,.6), .45), fog hsl(.1,.5,.82), white sun).
  noon: { top: hsl(0.58, 0.5, 0.65), horizon: hsl(0.1, 0.6, 0.85), bottom: hsl(0.1, 0.4, 0.6), fog: hsl(0.1, 0.5, 0.82), sun: [1, 1, 1], amb: 0.45, lift: NO_LIFT },
  afternoon: { top: hsl(0.58, 0.5, 0.6), horizon: hsl(0.09, 0.7, 0.8), bottom: hsl(0.09, 0.45, 0.55), fog: hsl(0.09, 0.55, 0.78), sun: [1, 0.9, 0.72], amb: 0.45, lift: NO_LIFT },
  sunset: { top: hsl(0.72, 0.45, 0.36), horizon: hsl(0.03, 0.9, 0.6), bottom: hsl(0.04, 0.5, 0.33), fog: hsl(0.04, 0.7, 0.52), sun: [1.1, 0.55, 0.3], amb: 0.55, lift: [0.02, 0.02, 0.05] },
  twilight: { top: hsl(0.66, 0.5, 0.15), horizon: hsl(0.69, 0.42, 0.3), bottom: hsl(0.66, 0.4, 0.12), fog: hsl(0.67, 0.36, 0.22), sun: [0.3, 0.2, 0.25], amb: 0.35, lift: [0.06, 0.08, 0.16] },
  midnight: { top: hsl(0.65, 0.55, 0.06), horizon: hsl(0.63, 0.45, 0.13), bottom: hsl(0.65, 0.4, 0.05), fog: hsl(0.63, 0.4, 0.11), sun: [0.2, 0.2, 0.3], amb: 0.3, lift: [0.07, 0.09, 0.18] },
}
/** Moonlight: the colour of the directional light at night (a cool blue); it is added on top of the ambient lift. */
const MOON_LIGHT: RGB = [0.22, 0.3, 0.55]
const MOON_DISC: RGB = [0.9, 0.93, 1]

/** The key moments of the day, in seconds. */
export function dayMoments(): { sunrise: number; noon: number; sunset: number; midnight: number } {
  const d = TUNING.day
  const sunrise = d.dawnEnd / 2, sunset = (d.duskStart + d.nightStart) / 2
  return { sunrise, noon: (sunrise + sunset) / 2, sunset, midnight: (d.nightStart + d.length) / 2 }
}
/** Noon, in seconds into the day: what the test scenes use unless they say otherwise. */
export const noonTime = (): number => dayMoments().noon

/** Wraps a time into 0..length. */
export const wrapDay = (tod: number): number => ((tod % TUNING.day.length) + TUNING.day.length) % TUNING.day.length

/** The sine-like height of the sun: 1 at noon, 0 at sunrise and sunset, about -0.367 at midnight with the stock numbers. The sun's altitude is this times TUNING.daylight.sunNoonAltitude. */
export function sunHeight(tod: number): number {
  const m = dayMoments(), L = TUNING.day.length
  const halfDay = (m.sunset - m.sunrise) / 2 / L
  const c0 = Math.cos(TAU * halfDay)
  return (Math.cos(TAU * (tod - m.noon) / L) - c0) / (1 - c0)
}

export interface Daylight {
  /** Seconds into the day, wrapped. */
  tod: number
  /** Sun height -1..1 (see sunHeight) and altitude (rad, negative below the horizon). */
  height: number
  altitude: number
  /** Unit vectors toward the sun and the moon (either may be below the horizon). */
  sunDir: Vec3
  moonDir: Vec3
  /** Unit vector toward the light that shines now (the sun by day, the moon by night; never lower than minLightHeight) and its colour (brightness included). */
  lightDir: Vec3
  lightColor: RGB
  skyTop: RGB
  skyHorizon: RGB
  skyBottom: RGB
  fog: RGB
  fogStart: number
  fogEnd: number
  ambientTop: RGB
  ambientGround: RGB
  /** 0 by day .. 1 at night (lanterns, stars), and the alpha of the stars, the sun disc and the moon disc. */
  night: number
  starAlpha: number
  sunAlpha: number
  moonAlpha: number
  sunDisc: RGB
  moonDisc: RGB
}

/** The direction (unit) of a body at `height` (-1..1 times the noon altitude) and compass angle `az`. */
function dirOf(altitude: number, az: number): Vec3 {
  const c = Math.cos(altitude)
  return [c * Math.cos(az), Math.sin(altitude), c * Math.sin(az)]
}

/** Lifts a direction to at least `minY` straight up, keeping it a unit vector. */
function lifted(d: Vec3, minY: number): Vec3 {
  if (d[1] >= minY) return d
  const h = Math.hypot(d[0], d[2])
  if (h < 1e-6) return [0, 1, 0]
  const k = Math.sqrt(1 - minY * minY) / h
  return [d[0] * k, minY, d[2] * k]
}

/** Keyframe blend at `tod`. */
function blend(tod: number): Key {
  const d = TUNING.day, m = dayMoments()
  const times = [0, m.sunrise, d.dawnEnd, m.noon, d.duskStart, m.sunset, d.nightStart, m.midnight, d.length]
  const keys = [PALETTE.predawn, PALETTE.sunrise, PALETTE.morning, PALETTE.noon, PALETTE.afternoon, PALETTE.sunset, PALETTE.twilight, PALETTE.midnight, PALETTE.predawn]
  let i = 0
  while (i < times.length - 2 && tod >= times[i + 1]!) i++
  const a = keys[i]!, b = keys[i + 1]!
  const t = smooth((tod - times[i]!) / (times[i + 1]! - times[i]!))
  return {
    top: mix3(a.top, b.top, t), horizon: mix3(a.horizon, b.horizon, t), bottom: mix3(a.bottom, b.bottom, t), fog: mix3(a.fog, b.fog, t),
    sun: mix3(a.sun, b.sun, t), amb: mix(a.amb, b.amb, t), lift: mix3(a.lift, b.lift, t),
  }
}

/** Everything the renderer needs at a time of day. */
export function daylightAt(timeOfDay: number): Daylight {
  const tod = wrapDay(timeOfDay), D = TUNING.daylight, L = TUNING.day.length
  const s = sunHeight(tod)
  const altitude = s * D.sunNoonAltitude * Math.PI / 180
  const az = D.sunNoonAzimuth * Math.PI / 180 + TAU * (tod - dayMoments().noon) / L
  const sunDir = dirOf(altitude, az)
  const moonDir = dirOf(-altitude, az + Math.PI)
  const k = blend(tod)
  const sunFade = smooth((s + 0.03) / 0.1), moonFade = smooth((-0.03 - s) / 0.1)
  const sunLit = s > -0.03
  const lightColor: RGB = sunLit ? [k.sun[0] * sunFade, k.sun[1] * sunFade, k.sun[2] * sunFade] : [MOON_LIGHT[0] * moonFade, MOON_LIGHT[1] * moonFade, MOON_LIGHT[2] * moonFade]
  const night = clamp01((0.25 - s) / 0.4)
  const ambient = (c: RGB, lift: RGB, lk: number): RGB => [c[0] * k.amb + lift[0] * lk, c[1] * k.amb + lift[1] * lk, c[2] * k.amb + lift[2] * lk]
  return {
    tod, height: s, altitude, sunDir, moonDir,
    lightDir: lifted(sunLit ? sunDir : moonDir, D.minLightHeight), lightColor,
    skyTop: k.top, skyHorizon: k.horizon, skyBottom: k.bottom, fog: k.fog,
    fogStart: mix(D.fogStartDay, D.fogStartNight, night), fogEnd: mix(D.fogEndDay, D.fogEndNight, night),
    ambientTop: ambient(k.top, k.lift, 1), ambientGround: ambient(k.bottom, k.lift, 0.6),
    night, starAlpha: clamp01((-0.02 - s) / 0.2) * D.starAlpha,
    sunAlpha: smooth((s + 0.02) / 0.06), moonAlpha: smooth(-s / 0.08),
    sunDisc: mix3(k.sun, [1, 1, 0.92], 0.35), moonDisc: MOON_DISC,
  }
}

/** Is a lantern lit, and how much (0..1): off by day, on from `litAt` of night, fully on 0.2 later. */
export const lanternLevel = (night: number): number => clamp01((night - TUNING.lantern.litAt) / 0.2)

/** The clock as hours 0..24 for the HUD: sunrise is 06:00, noon 12:00, sunset 18:00, midnight 24:00 (the day itself starts at about 04:00, the first light; after midnight the clock keeps rising from 00:00 to the start of the next day). */
export function clockHours(timeOfDay: number): number {
  const m = dayMoments(), L = TUNING.day.length
  let tod = wrapDay(timeOfDay)
  if (tod > m.midnight) tod -= L // after midnight: continue from 00:00 (the previous-midnight breakpoint below)
  const pts: [number, number][] = [[m.midnight - L, 0], [m.sunrise, 6], [m.noon, 12], [m.sunset, 18], [m.midnight, 24]]
  for (let i = 0; i < pts.length - 1; i++) {
    const [t0, h0] = pts[i]!, [t1, h1] = pts[i + 1]!
    if (tod <= t1) return h0 + (h1 - h0) * (tod - t0) / (t1 - t0)
  }
  return 24
}

/** "HH:MM". */
export function formatClock(timeOfDay: number): string {
  const mins = Math.floor(clockHours(timeOfDay) * 60) % 1440
  return `${String(Math.floor(mins / 60)).padStart(2, '0')}:${String(mins % 60).padStart(2, '0')}`
}

/** HUD clock colour: white by day, warm gold at dawn and dusk, cool blue at night. */
export function clockColor(timeOfDay: number): RGB {
  const s = sunHeight(wrapDay(timeOfDay))
  const warm = smooth((0.35 - s) / 0.3), cool = smooth((0 - s) / 0.2)
  return mix3(mix3([1, 1, 1], [1, 0.72, 0.32], warm), [0.55, 0.7, 1], cool)
}

/** The engine's shadow bias for the light's direction (toward the light): `base` at a high sun (noon: lightDir y about 0.85 of its length), up to base x (1 + lowSun) when the light is near the horizon (sunrise, sunset, the moon's lowest): grazing light makes the ground shadow itself, so it needs a bigger bias. */
export function shadowBiasFor(base: number, lowSun: number, lightDir: Vec3): number {
  const len = Math.hypot(lightDir[0], lightDir[1], lightDir[2]) || 1
  const low = Math.max(0, Math.min(1, (0.85 - lightDir[1] / len) / 0.7))
  return base * (1 + lowSun * low)
}
