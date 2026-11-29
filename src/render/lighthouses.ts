// Lighthouse lamps (Q268): from dusk to dawn each lighthouse (src/sim/lighthouses.ts) has a glow at its lamp room and a beam that turns (soft crossed additive ribbons with a gradient across their width, cut where the ground or a rock blocks them: Q763, Q764). Only the NEAREST lit lighthouse within `lampRange` metres has a real light: ONE Light3D (LIGHT_SLOTS_LIGHTHOUSE) that sits on the beam `poolDist` m out (never past a cut) and just above
// the ground, so a pool of light sweeps over the sand; the quality ladder switches it off (CAPS.lighthouseLight). Beyond the fog the tower and the beam are gone, so a FAR BEACON is
// drawn like a star: a glow billboard on the sky sphere (skyRadius, inside the fog start) in the direction of the lamp, flaring when the beam points at the camera (`facingFlash`).
import { Color, Light3D, render3D, TextureInfo, vec2, vec3 } from 'littlejsengine'
import { TUNING } from '../sim/tuning.ts'
import { CAPS } from '../sim/quality.ts'
import { currentDaylight, currentDustLevel, glowTexture } from './sky.ts'
import { beaconScale, beamAngle, beamCut, beamOn, easeVisibility, facingFlash, firePos, lampHidden, lampPos, lighthouseVisibility, nearestLitLighthouse, poolDistance, stepCutState, type CutState, type Lighthouse } from '../sim/lighthouses.ts'
import type { ColliderHash } from '../sim/collision.ts'
import { submitTorches } from './torches.ts'

/** The nearest lit lighthouse gets the real light only within this distance (m). */
const LAMP_RANGE = 600
/** Beams and lamp glows are drawn within this distance (m); beyond it only the far beacon shows. */
const BEAM_RANGE = 900

let frameDt = 1 / 60 // the visibility test and its fade run on real frame time (not world time: they must also work while time is frozen), set at the top of every draw: a 30 or 120 fps display fades at the same speed
let lastDraw = 0
let light: Light3D | undefined
let list: readonly Lighthouse[] = []
let level = 0 // 0..1: how lit the lamps are (night factor)
let clock = 0
let beams = 0
let seedNow = 1, hashNow: ColliderHash | undefined
/** Per lighthouse (by id): the far beacon's eased visibility 0..1, the line-of-sight target it eases toward (hidden by rock = 0) and the time (s) until the next line-of-sight test. */
const seen = new Map<number, { vis: number; target: number; wait: number }>()
const posTmp = vec3(), acrossTmp = vec3(), upTmp = vec3(0, 1, 0), glowCol = new Color(1, 0.85, 0.5, 1), glowSize = vec2(1)
const lightCol = new Color(1, 0.88, 0.62, 1)
/** The beam is one soft sheet pair (Q764): BEAM_POINTS points along it (a cone that widens, a smooth fade), all reused every frame (no allocation in the draw path). */
const BEAM_POINTS = 10
/** The two passes (width share, brightness share): a wide soft glow and a narrow bright core, both with the same smooth profile, so they add up to one smooth falloff (no band edge). */
const BEAM_PASSES: readonly (readonly [number, number])[] = [[1, 1], [0.3, 0.8]]
const ribbonPts = Array.from({ length: BEAM_POINTS }, () => vec3()), beamCols = Array.from({ length: BEAM_POINTS }, () => new Color(1, 0.92, 0.65, 0)), beamWidths = new Array<number>(BEAM_POINTS).fill(1)
/** Per lighthouse (by id): where the world cuts its beam (Q763): the eased drawn length and the throttled target (`stepCutState`). Made on demand for every beam that is drawn or lights the pool, forgotten when not asked for a frame, cleared with a new world. */
const cuts = new Map<number, CutState>()
let frameNo = 0
/** The drawn length (m) of lighthouse `l`'s beam now (at most once a frame; the first time at once). */
function cutLength(l: Lighthouse): number {
  const st = stepCutState(cuts.get(l.id), frameNo, frameDt, () => beamCut(seedNow, l, beamAngle(l, clock), hashNow))
  cuts.set(l.id, st)
  return st.len
}
let beamTex: TextureInfo | undefined
/** A soft falloff across the beam (Q764): white whose alpha is a raised cosine of the distance from the middle line (v across the ribbon), 0 at both edges with no slope there: no band, no hard edge. */
function beamTexture(): TextureInfo | undefined {
  if (beamTex) return beamTex
  if (typeof document === 'undefined') return undefined
  const rows = 64, c = document.createElement('canvas')
  c.width = 4; c.height = rows
  const ctx = c.getContext('2d')
  if (!ctx) return undefined
  for (let i = 0; i < rows; i++) {
    const x = ((i + 0.5) / rows) * 2 - 1, a = ((1 + Math.cos(Math.PI * x)) / 2)
    ctx.fillStyle = `rgba(255,255,255,${a.toFixed(4)})`
    ctx.fillRect(0, i, 4, 1)
  }
  beamTex = new TextureInfo(c, true, false, false)
  return beamTex
}

/** Call every frame: the world's lighthouses, the ship's position, the night factor (0 day .. 1 night), the beam clock (s) and the ground height. Sets the one real light. */
export function updateLighthouses(all: readonly Lighthouse[], x: number, z: number, night: number, dt: number, seed = 1, hash?: ColliderHash): void {
  list = all
  if (seed !== seedNow) { seen.clear(); cuts.clear() } // a new world: lighthouse ids are reused
  seedNow = seed; hashNow = hash
  clock += dt // the beam turns on the lighthouses' OWN spin timer (seconds of world time passed to this function, 0 while frozen): not the day clock, so scrubbing the time of day does not spin or jump the beam; only darkness (the sun) switches it on
  const t = clock
  level = beamOn(night) ? Math.min(1, (night - TUNING.lighthouses.nightOn) / 0.2) : 0
  const K = TUNING.lighthouses
  if (!light) light = new Light3D(vec3(0, 0, 0), K.poolRadius, lightCol, 0)
  submitTorches('lighthouse', level > 0 ? all.filter((l) => l.lit).map(firePos) : [], level, 0) // (Q484: the lamp room's big fire is a real flame; the torch pool keeps the nearest few)
  frameNo++
  for (const [id, st] of cuts) if (st.frame < frameNo - 1 || level <= 0) cuts.delete(id) // (a beam not asked for last frame: out of range, or the lamps are off)
  const near = level > 0 && CAPS.lighthouseLight ? nearestLitLighthouse(all, x, z, LAMP_RANGE) : undefined
  if (!near) { light.intensity = 0; return }
  const a = beamAngle(near, t), pd = poolDistance(cutLength(near)), px = near.x + Math.cos(a) * pd, pz = near.z + Math.sin(a) * pd
  // (Pavel: no bobbing: the light hangs at the lamp's own height, constant, whatever the ground under the sweeping pool)
  light.pos3D.set(px, lampPos(near).y, pz)
  light.radius = K.poolRadius
  light.intensity = 2 * level * Math.min(1, Math.max(0, (LAMP_RANGE - Math.hypot(near.x - x, near.z - z)) / 150))
}

/** Draws the lamp glows, the beams and the far beacons (call from render3D.onRenderTransparent, after drawSky). */
export function drawLighthouses(): void {
  beams = 0
  const now = performance.now()
  frameDt = lastDraw > 0 ? Math.max(0, Math.min(0.1, (now - lastDraw) / 1000)) : 1 / 60 // (clamped: a tab that was in the background must not jump the fade)
  lastDraw = now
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
        // the beam (Q764): two crossed sheets (one standing on edge, one flat), each ONE ribbon with a smooth gradient across it (beamTexture), a cone that widens from the lamp, fading smoothly along its length and, where the world
        // cuts it (Q763: ground, a rock, a wall), over its last `cutFade` metres
        const btex = beamTexture(), len = cutLength(l)
        if (btex) {
          acrossTmp.set(-Math.sin(a), 0, Math.cos(a))
          for (const [wShare, aShare] of BEAM_PASSES) {
            for (let i = 0; i < BEAM_POINTS; i++) {
              const f = i / (BEAM_POINTS - 1), sd = len * f, fl = sd / K.beamLen, cutT = Math.min(1, (len - sd) / K.cutFade)
              ribbonPts[i]!.set(lamp.x + Math.cos(a) * sd, lamp.y, lamp.z + Math.sin(a) * sd) // (level: the beam does not rise and fall with the ground it sweeps over)
              beamWidths[i] = (K.beamStart + (K.beamWidth - K.beamStart) * fl) * wShare
              beamCols[i]!.a = K.beamAlpha * aShare * level * (1 - fl) ** K.beamFalloff * (len >= K.beamLen ? 1 : cutT * cutT * (3 - 2 * cutT))
            }
            render3D.drawRibbon(ribbonPts, beamWidths, btex, beamCols, upTmp)
            render3D.drawRibbon(ribbonPts, beamWidths, btex, beamCols, acrossTmp)
          }
        }
        beams++
      }
      if (d > fogStart) { // the far beacon: on the sky sphere toward the lamp (the star technique: fog cannot hide it, but neither does depth, so a line-of-sight test decides: a rock between hides it; the visibility eases)
        let st = seen.get(l.id)
        if (!st) { st = { vis: 0, target: 0, wait: 0 }; seen.set(l.id, st) }
        const dustF = 1 - TUNING.dust.beaconDim * currentDustLevel()
        const range = lighthouseVisibility(d, false, dustF)
        if (range <= 0) { st.wait = 0; st.vis = 0; continue } // out of range: no ray march at all (it is redone the moment it comes in range)
        st.wait -= frameDt
        if (st.wait <= 0) { st.wait = K.losEvery; st.target = lampHidden(seedNow, cam.x, cam.y, cam.z, l, hashNow) ? 0 : 1 }
        st.vis = easeVisibility(st.vis, st.target, frameDt)
        const fade = range * st.vis
        if (fade <= 0.005) continue
        const dx = lamp.x - cam.x, dy = lamp.y - cam.y, dz = lamp.z - cam.z, len = Math.hypot(dx, dy, dz) || 1
        const flash = facingFlash(l, a, cam.x, cam.z), R = currentDaylight().skyRadius, k = R / D.skyRadius * beaconScale(d) // under dust the sky sphere is smaller: the glow shrinks with it; a far one is a small point
        glowSize.set(K.farGlow * k * (1 + 3.5 * flash), K.farGlow * k * (1 + 3.5 * flash))
        glowCol.a = level * fade * (0.4 + 0.6 * flash) * dustF
        if (glowCol.a > 0.01) render3D.drawBillboard(posTmp.set(cam.x + dx / len * R, cam.y + dy / len * R, cam.z + dz / len * R), glowSize, tex, glowCol)
      } else seen.delete(l.id) // near: it is the real tower; the next far view starts hidden and fades in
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
/** The kept cut states (tests). */
export const lighthouseCuts = (): ReadonlyMap<number, CutState> => cuts
/** How many beams were drawn last frame (tests / debugging). */
export const lighthouseBeams = (): number => beams
