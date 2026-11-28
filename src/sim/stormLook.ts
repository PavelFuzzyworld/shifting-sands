// Q558 S1 (Pavel, 2026-11-27: "VERY strong inside: at the core you see about 40-60 m, the sun is gone, the light is brown and about half as bright"): the LOOK of a dust storm, pure (no engine, no DOM).
// `stormDaylight` is a second layer on top of the weather's dust (src/sim/dust.ts dustedDaylight): the everyday dust is not thinned, the storm only adds to it. It is a function of the
// strength 0..1 at the camera (src/sim/storms.ts), which is a simulated agent's, never of the clock (decisions.md Q293). Strength 0 returns the daylight itself (the old look, exactly).
// Q580: the wall seen from outside is drawn with no fog (since Q734 in the transparent pass, depth tested; it was a sky layer before the opaque scene) (src/render/stormWall.ts), its far puffs put on a sphere inside the camera's far plane (`projectToShell`: the stars' trick) with per-puff shades (`wallShade`, `wallRgb`),
// because a puff 600 m away is past the fog's end and used to come out exactly the fog's colour: invisible.
import type { Daylight, RGB } from './daylight.ts'
import { TUNING } from './tuning.ts'

const clamp01 = (v: number): number => Math.max(0, Math.min(1, v))
const mix = (a: number, b: number, t: number): number => a + (b - a) * t
const mix3 = (a: RGB, b: RGB, t: number): RGB => [mix(a[0], b[0], t), mix(a[1], b[1], t), mix(a[2], b[2], t)]
const lum = (c: readonly [number, number, number]): number => 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]

/** The daylight with a storm of `s` (0..1) over the camera, for a camera pole of `camDist` m, applied AFTER the dust step: the fog closes to about 50 m from the ship (camDist + fogStartPad .. camDist + fogEndPad from the camera), goes a dark ochre
 *  at the day's brightness (dark at night), the light is cut and browned, the sky is the fog's colour, the sun, moon and stars are gone by strength `sunGone`, the sky sphere stays inside the fog start. Strength 0 returns `dl` itself. */
export function stormDaylight(dl: Daylight, s: number, camDist: number): Daylight {
  const k = clamp01(s)
  if (k <= 0) return dl
  const K = TUNING.stormLook
  const fogStart = Math.min(dl.fogStart, mix(dl.fogStart, camDist + K.fogStartPad, k))
  const fogEnd = Math.max(Math.min(dl.fogEnd, mix(dl.fogEnd, camDist + K.fogEndPad, k)), fogStart + K.minBand)
  const bright = lum(dl.fog) / (lum(TUNING.dust.tint) || 1) // the day's brightness: the fog's own over the dust tint's
  const ochre: RGB = [K.fog[0] * bright, K.fog[1] * bright, K.fog[2] * bright]
  const fog = mix3(dl.fog, ochre, k)
  const dim = 1 - K.lightDim * k, amb = 1 - K.ambientDim * k
  const lt = (i: 0 | 1 | 2): number => dl.lightColor[i] * dim * mix(1, K.lightTint[i], k)
  const gone = 1 - clamp01(k / Math.max(0.01, K.sunGone)) // the sun, moon and stars fade out as the storm closes in
  return {
    ...dl,
    fog, fogStart, fogEnd, skyRadius: Math.min(dl.skyRadius, 0.85 * fogStart),
    skyTop: mix3(dl.skyTop, fog, k), skyHorizon: mix3(dl.skyHorizon, fog, k), skyBottom: mix3(dl.skyBottom, fog, k),
    lightColor: [lt(0), lt(1), lt(2)],
    ambientTop: [dl.ambientTop[0] * amb, dl.ambientTop[1] * amb, dl.ambientTop[2] * amb], ambientGround: [dl.ambientGround[0] * amb, dl.ambientGround[1] * amb, dl.ambientGround[2] * amb],
    starAlpha: dl.starAlpha * gone, sunAlpha: dl.sunAlpha * gone, moonAlpha: dl.moonAlpha * gone,
  }
}

/** The shade 0..1 of a wall puff: dark and heavy at the foot (row 0), lighter toward the top (row rows - 1), and a slow boil of +-0.12 as the storm ages (`phase`, rad; each puff its own). */
export function wallShade(row: number, rows: number, phase: number): number {
  const up = rows > 1 ? row / (rows - 1) : 0.5
  return clamp01(0.15 + 0.6 * up + 0.12 * Math.sin(phase))
}

/** The colour of a wall puff of `shade` (0..1) in the light of `bright` (0..1, the day's brightness: the fog's over the dust tint's, capped at 1): `wallDark` to `wallLight` at full daylight, dark at night. Writes into `out`. */
export function wallRgb(shade: number, bright: number, out: [number, number, number]): [number, number, number] {
  const K = TUNING.stormLook, t = clamp01(shade), b = clamp01(bright)
  out[0] = mix(K.wallDark[0], K.wallLight[0], t) * b
  out[1] = mix(K.wallDark[1], K.wallLight[1], t) * b
  out[2] = mix(K.wallDark[2], K.wallLight[2], t) * b
  return out
}

/** The day's brightness 0..1 for the wall's colour: the daylight's fog over the dust tint, capped at 1. */
export const wallBright = (dl: Pick<Daylight, 'fog'>): number => clamp01(lum(dl.fog) / (lum(TUNING.dust.tint) || 1))

/** Moves a wall puff (x, y, z, size) that is farther than `radius` from the camera onto the sphere of `radius` m round it, in the same direction, and scales its size by radius / distance (the same angular size). One already inside the sphere is left alone. */
export function projectToShell(p: { x: number; y: number; z: number; size: number }, camX: number, camY: number, camZ: number, radius: number): void {
  const dx = p.x - camX, dy = p.y - camY, dz = p.z - camZ, d = Math.hypot(dx, dy, dz)
  if (!(d > radius) || !(radius > 0)) return
  const k = radius / d
  p.x = camX + dx * k; p.y = camY + dy * k; p.z = camZ + dz * k; p.size *= k
}

/** Q558 S1 review: whether the sun's shadows are switched off: from strength 0.7 up (the sun is gone, the light half as bright and brown), back on below 0.6 (a hysteresis, so a strength on the line does not flicker). */
export const shadowsOffFor = (s: number, wasOff: boolean): boolean => (wasOff ? s >= 0.6 : s >= 0.7)

/** Q558 S4: how lit the lanterns are by the storm alone, 0..1: nothing below `lanternAt` strength, fully lit from `lanternFull`, smooth between. */
export function stormLanternLevel(s: number): number {
  const K = TUNING.stormLook, t = clamp01((s - K.lanternAt) / Math.max(1e-6, K.lanternFull - K.lanternAt))
  return t * t * (3 - 2 * t)
}

/** Q558 S4: the night factor the lanterns are lit by: the night's own (0 day .. 1 night), or, in a storm of strength `s`, the night that would light them as much (so `lanternLevel(lanternNight(night, s))` = max(night's level, the storm's)). No storm returns `night` itself. */
export function lanternNight(night: number, s: number): number {
  const lv = stormLanternLevel(s)
  return lv <= 0 ? night : Math.max(night, TUNING.lantern.litAt + 0.2 * lv)
}
