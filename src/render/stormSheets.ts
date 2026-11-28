// Q558 S1 (Pavel, 2026-11-27: "blowing sand streaks"): the sheets of blown sand inside a dust storm (src/sim/stormSheets.ts moves them): long thin soft billboards lying along the wind, turned on the screen to its direction, NOT additive
// (sand, not light), in a light sand colour at the day's brightness (lighter than the fog, or they would not show). Alpha x the strength; the count x the quality ladder's particle scale. Everything preallocated.
import { Color, render3D, vec2, vec3 } from 'littlejsengine'
import { TUNING } from '../sim/tuning.ts'
import { CAPS } from '../sim/quality.ts'
import { stream } from '../sim/rng.ts'
import { createSheetField, sheetAlpha, sheetCount, stepSheets, type SheetField } from '../sim/stormSheets.ts'
import { glowTexture } from './sky.ts'

const MAX = 160
const rand = stream(1, 'stormSheets')
let field: SheetField | null = null
let drawCount = 0, alpha = 0, angle = 0
const colour = new Color(1, 1, 1, 1), pos = vec3(), sz = vec2(1)
let r = 1, g = 0.82, b = 0.58

/** How many streaks are drawn this frame (tests / the debug line). */
export const stormSheetCount = (): number => drawCount

/** Call every frame with the camera position, the wind (unit x, z), the storm's strength 0..1 here and the day's brightness 0..1 (src/sim/stormLook.ts wallBright). */
export function advanceStormSheets(dt: number, camX: number, camY: number, camZ: number, windX: number, windZ: number, strength: number, bright: number): void {
  const K = TUNING.stormLook
  if (!field) field = createSheetField(MAX, camX, camY, camZ, rand)
  drawCount = sheetCount(MAX, strength, CAPS.particleScale)
  alpha = K.sheetAlpha * strength
  r = 1 * bright; g = 0.82 * bright; b = 0.58 * bright // (light sand: lighter than the ochre fog, so the streaks read against it)
  if (drawCount <= 0) return
  stepSheets(field, MAX, dt, camX, camY, camZ, windX, windZ, rand)
  // the wind's direction on the screen: its parts along the camera's right and up (the camera looks along -cameraBack)
  const back = render3D.cameraBack
  const fx = -back.x, fy = -back.y, fz = -back.z
  let rx = -fz, rz = fx // right = forward x up (0, 1, 0)
  const rl = Math.hypot(rx, rz) || 1
  rx /= rl; rz /= rl
  const ux = -rz * fy, uz = rx * fy // the up axis, x and z parts (right x forward)
  angle = Math.atan2(windX * ux + windZ * uz, windX * rx + windZ * rz)
}

/** Draws the streaks (call from render3D.onRenderTransparent, after drawDustMotes). */
export function drawStormSheets(): void {
  if (!field || drawCount <= 0 || alpha < 0.005) return
  const tex = glowTexture()
  if (!tex) return
  const f = field, K = TUNING.stormLook
  const was = render3D.additive
  render3D.additive = false
  try {
    for (let i = 0; i < drawCount; i++) {
      const a = alpha * sheetAlpha(f.age[i]!, f.life[i]!)
      if (a < 0.004) continue
      colour.set(r, g, b, a)
      sz.set(K.sheetLen * f.len[i]!, K.sheetWidth)
      render3D.drawBillboard(pos.set(f.x[i]!, f.y[i]!, f.z[i]!), sz, tex, colour, angle)
    }
  } finally { render3D.additive = was }
}
