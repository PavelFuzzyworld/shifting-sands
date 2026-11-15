// Lighthouse lamps (Q268): from dusk to dawn each lighthouse (src/sim/lighthouses.ts) has a glow at its lamp room and a beam that turns (crossed, unlit additive ribbons that fade along
// their length). Only the NEAREST lit lighthouse within `lampRange` metres has a real light: ONE Light3D (LIGHT_SLOTS_LIGHTHOUSE) that sits on the beam `poolDist` m out and just above
// the ground, so a pool of light sweeps over the sand; the quality ladder switches it off (CAPS.lighthouseLight). Beyond the fog the tower and the beam are gone, so a FAR BEACON is
// drawn like a star: a glow billboard on the sky sphere (skyRadius, inside the fog start) in the direction of the lamp, flaring when the beam points at the camera (`facingFlash`).
import { Color, Light3D, render3D, vec2, vec3 } from 'littlejsengine'
import { TUNING } from '../sim/tuning.ts'
import { CAPS } from '../sim/quality.ts'
import { currentDaylight, currentDustLevel, glowTexture } from './sky.ts'
import { beamAngle, beamOn, facingFlash, lampPos, nearestLitLighthouse, type Lighthouse } from '../sim/lighthouses.ts'

/** The nearest lit lighthouse gets the real light only within this distance (m). */
const LAMP_RANGE = 600
/** Beams and lamp glows are drawn within this distance (m); beyond it only the far beacon shows. */
const BEAM_RANGE = 900
/** The far beacon fades out between these distances (m). */
const BEACON_FULL = 800, BEACON_NONE = 2600

let light: Light3D | undefined
let list: readonly Lighthouse[] = []
let level = 0 // 0..1: how lit the lamps are (night factor)
let clock = 0
let beams = 0
const posTmp = vec3(), fromTmp = vec3(), toTmp = vec3(), acrossTmp = vec3(), upTmp = vec3(0, 1, 0), beamHead = new Color(1, 0.92, 0.65, 1), beamTail = new Color(1, 0.92, 0.65, 0), beamCols = [beamHead, beamTail], beamWidths = [1, 1], glowCol = new Color(1, 0.85, 0.5, 1), glowSize = vec2(1)
const lightCol = new Color(1, 0.88, 0.62, 1)
const ribbonPts = [fromTmp, toTmp] // the beam's two points, reused every frame (no allocation in the draw path)
const RIBBON_PASSES: readonly (readonly [number, number])[] = [[1, 0.16], [0.45, 0.3]]

/** Call every frame: the world's lighthouses, the ship's position, the night factor (0 day .. 1 night), the beam clock (s) and the ground height. Sets the one real light. */
export function updateLighthouses(all: readonly Lighthouse[], x: number, z: number, night: number, dt: number): void {
  list = all
  clock += dt // the beam turns on the lighthouses' OWN spin timer (seconds of world time passed to this function, 0 while frozen): not the day clock, so scrubbing the time of day does not spin or jump the beam; only darkness (the sun) switches it on
  const t = clock
  level = beamOn(night) ? Math.min(1, (night - TUNING.lighthouses.nightOn) / 0.2) : 0
  const K = TUNING.lighthouses
  if (!light) light = new Light3D(vec3(0, 0, 0), K.poolRadius, lightCol, 0)
  const near = level > 0 && CAPS.lighthouseLight ? nearestLitLighthouse(all, x, z, LAMP_RANGE) : undefined
  if (!near) { light.intensity = 0; return }
  const a = beamAngle(near, t), px = near.x + Math.cos(a) * K.poolDist, pz = near.z + Math.sin(a) * K.poolDist
  // (Pavel: no bobbing: the light hangs at the lamp's own height, constant, whatever the ground under the sweeping pool)
  light.pos3D.set(px, lampPos(near).y, pz)
  light.radius = K.poolRadius
  light.intensity = 2 * level * Math.min(1, Math.max(0, (LAMP_RANGE - Math.hypot(near.x - x, near.z - z)) / 150))
}

/** Draws the lamp glows, the beams and the far beacons (call from render3D.onRenderTransparent, after drawSky). */
export function drawLighthouses(): void {
  beams = 0
  if (level <= 0.001 || !list.length) return
  const tex = glowTexture()
  if (!tex) return
  const K = TUNING.lighthouses, cam = render3D.camera.pos, D = TUNING.daylight, fogStart = currentDaylight().fogStart
  const was = render3D.additive
  render3D.additive = true
  try {
    for (const l of list) {
      if (!l.lit) continue
      const lamp = lampPos(l), d = Math.hypot(lamp.x - cam.x, lamp.z - cam.z), a = beamAngle(l, clock)
      if (d < BEAM_RANGE) {
        // the lamp's glow
        glowSize.set(14, 14)
        glowCol.a = level * 0.9
        render3D.drawBillboard(posTmp.set(lamp.x, lamp.y, lamp.z), glowSize, tex, glowCol)
        // the beam: two crossed sets of ribbons (a sheet standing on edge and a flat one), each a wide faint one and a narrow bright one; it comes down to the sand at its far end
        const ex = lamp.x + Math.cos(a) * K.beamLen, ez = lamp.z + Math.sin(a) * K.beamLen, ey = lamp.y // (level: the beam does not rise and fall with the ground it sweeps over)
        fromTmp.set(lamp.x, lamp.y, lamp.z); toTmp.set(ex, ey, ez)
        const across = acrossTmp.set(-Math.sin(a), 0, Math.cos(a))
        for (const pass of RIBBON_PASSES) {
          const w = pass[0]
          beamHead.a = pass[1] * level
          beamWidths[0] = 1.5 * w; beamWidths[1] = K.beamWidth * w
          render3D.drawRibbon(ribbonPts, beamWidths, undefined, beamCols, upTmp)
          render3D.drawRibbon(ribbonPts, beamWidths, undefined, beamCols, across)
        }
        beams++
      }
      if (d > fogStart) { // the far beacon: on the sky sphere toward the lamp (the star technique: fog cannot hide it)
        const dx = lamp.x - cam.x, dy = lamp.y - cam.y, dz = lamp.z - cam.z, len = Math.hypot(dx, dy, dz) || 1
        const flash = facingFlash(l, a, cam.x, cam.z), R = currentDaylight().skyRadius, k = R / D.skyRadius // under dust the sky sphere is smaller: the glow shrinks with it
        const fade = Math.max(0, Math.min(1, (BEACON_NONE - d) / (BEACON_NONE - BEACON_FULL)))
        glowSize.set(K.farGlow * k * (1.5 + 5 * flash), K.farGlow * k * (1.5 + 5 * flash))
        glowCol.a = level * fade * (0.4 + 0.6 * flash) * (1 - TUNING.dust.beaconDim * currentDustLevel())
        if (glowCol.a > 0.01) render3D.drawBillboard(posTmp.set(cam.x + dx / len * R, cam.y + dy / len * R, cam.z + dz / len * R), glowSize, tex, glowCol)
      }
    }
  } finally {
    render3D.additive = was
  }
}

/** Is the lighthouse light on now (0 or 1; for the debug line and the perf light count)? */
export const lighthouseLightOn = (): number => (light && light.intensity > 0 ? 1 : 0)
/** The beam's spin timer (s). */
export const lighthouseSpin = (): number => clock
/** Spins the beams `dt` s without drawing (the test hook's `advance`). */
export const spinLighthouses = (dt: number): void => { clock += dt }
/** How many beams were drawn last frame (tests / debugging). */
export const lighthouseBeams = (): number => beams
