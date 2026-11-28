// Applies the day/night lighting (src/sim/daylight.ts) to the LittleJS 3D renderer and draws what hangs in the sky: the sun, the moon and
// the stars, as soft glow billboards on a sphere round the camera (inside the fog start, so fog cannot wash them out).
// Also the shared glow texture. The dome colours are rebuilt (setSky makes a new dome) at most every `domeEvery` seconds of game time.
import { Color, TextureInfo, render3D, vec2, vec3, type Vector3 } from 'littlejsengine'
import { TUNING } from '../sim/tuning.ts'
import { daylightAt, type Daylight, type RGB } from '../sim/daylight.ts'
import { dustedDaylight } from '../sim/dust.ts'
import { stormDaylight } from '../sim/stormLook.ts'
import { stream } from '../sim/rng.ts'

const col = (c: RGB, a = 1): Color => new Color(c[0], c[1], c[2], a)

let glow: TextureInfo | undefined
/** A soft round glow (white, transparent at the edge), made once. */
export function glowTexture(): TextureInfo | undefined {
  if (glow) return glow
  if (typeof document === 'undefined') return undefined
  const size = 64, c = document.createElement('canvas')
  c.width = c.height = size
  const ctx = c.getContext('2d')
  if (!ctx) return undefined
  const g = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2)
  for (let i = 0; i <= 16; i++) { const t = i / 16; g.addColorStop(t, `rgba(255,255,255,${((1 - t) ** 2.2).toFixed(4)})`) }
  ctx.fillStyle = g
  ctx.fillRect(0, 0, size, size)
  glow = new TextureInfo(c, true, false, false)
  return glow
}

const DOME_EVERY = 0.4 // seconds of game time between dome rebuilds
let lastDome = -1e9
let lastDomeReal = 0
let lastDomeDust = 0
let currentDust = 0
let stormLevel = 0, lastDomeStorm = 0
let current: Daylight = daylightAt(0)
let base: Daylight = current
let starDirs: [number, number, number][] = []
const posTmp = vec3(), starCol = new Color(0.85, 0.9, 1, 1), starSize = vec2(1) // scratch objects, reused every frame

/** Q558 S1: the dust storm's strength 0..1 at the camera's ship (src/sim/stormLook.ts stormDaylight, applied after the dust): set it once a tick before applyDaylight; 0 = no storm, the daylight exactly as before. */
export function setStormLight(s: number): void { stormLevel = s }

/** Sets sky, fog, sun / moon light and ambient for the time of day under `dust` (0..1, src/sim/dust.ts) and the camera pole length `camDist` (the fog starts past it). `force` rebuilds the dome now (scene changes, a time jump). */
export function applyDaylight(tod: number, force = false, dust = 0, camDist: number = TUNING.camera.distance): Daylight {
  base = dustedDaylight(daylightAt(tod), dust, camDist)
  const dl = stormDaylight(base, stormLevel, camDist)
  current = dl
  currentDust = dust
  // The light switches between sun and moon; ambient, fog and light colour change every call (cheap), the dome mesh only now and then.
  const gap = Math.abs(dl.tod - lastDome), moved = Math.min(gap, TUNING.day.length - gap) // distance in the day, wrapping
  const now = performance.now()
  if (force || ((moved >= DOME_EVERY || Math.abs(dust - lastDomeDust) > 0.02 || Math.abs(stormLevel - lastDomeStorm) > 0.02) && now - lastDomeReal >= 100)) { // also at most 10 times a second of real time, so scrubbing time does not rebuild it every frame
    lastDomeReal = now
    render3D.setSky(col(dl.skyTop), col(dl.skyHorizon), col(dl.skyBottom), 0.45)
    lastDome = dl.tod
    lastDomeDust = dust
    lastDomeStorm = stormLevel
  }
  render3D.ambientColor = col(dl.ambientTop)
  render3D.ambientGroundColor = col(dl.ambientGround)
  render3D.setFog(dl.fogStart, dl.fogEnd, col(dl.fog))
  render3D.sunDirection = vec3(dl.lightDir[0], dl.lightDir[1], dl.lightDir[2])
  render3D.sunColor = col(dl.lightColor)
  return dl
}

export const currentDaylight = (): Daylight => current
/** The daylight with the weather's dust but WITHOUT the storm layer: what a storm's wall and streaks are coloured by, so a storm's own darkening is not counted twice (Q558 S1 review). */
export const baseDaylight = (): Daylight => base
/** The dust level the current daylight was made with (0..1). */
export const currentDustLevel = (): number => currentDust

/** Stars: fixed unit directions in the upper hemisphere (a few below the horizon line are dropped), the same every run. */
function makeStars(): void {
  const rng = stream(1, 'stars')
  starDirs = []
  while (starDirs.length < TUNING.daylight.stars) {
    const z = rng() * 2 - 1, a = rng() * Math.PI * 2, r = Math.sqrt(1 - z * z)
    const y = z
    if (y < 0.12) continue
    starDirs.push([r * Math.cos(a), y, r * Math.sin(a)])
  }
}

/** Draw the sun, moon and stars (call from render3D.onRenderTransparent). */
export function drawSky(): void {
  const tex = glowTexture()
  if (!tex) return
  if (starDirs.length !== TUNING.daylight.stars) makeStars()
  const D = TUNING.daylight, cam = render3D.camera.pos, R = current.skyRadius, k = R / D.skyRadius // the sky sphere shrinks under dust; sizes scale with it so the angular size stays
  const at = (d: readonly [number, number, number]): Vector3 => posTmp.set(cam.x + d[0] * R, cam.y + d[1] * R, cam.z + d[2] * R)
  const was = render3D.additive
  render3D.additive = true
  try {
    if (current.starAlpha > 0.01) {
      const c = starCol
      c.a = current.starAlpha
      if (starSize.x !== D.starSize * k) starSize.set(D.starSize * k, D.starSize * k)
      const size = starSize
      for (const d of starDirs) render3D.drawBillboard(at(d), size, tex, c)
    }
    if (current.sunAlpha > 0.01) render3D.drawBillboard(at(current.sunDir), vec2(D.sunSize * k), tex, col(current.sunDisc, current.sunAlpha))
    if (current.moonAlpha > 0.01) render3D.drawBillboard(at(current.moonDir), vec2(D.moonSize * k), tex, col(current.moonDisc, current.moonAlpha * 0.9))
  } finally {
    render3D.additive = was
  }
}
