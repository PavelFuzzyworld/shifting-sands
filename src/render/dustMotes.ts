// Dust motes (Q235, reworked Q437): a light layer of tiny drifting specks round the camera, so the haze reads as DUST and not only as fog. Up to
// TUNING.dust.motes glow billboards (NOT additive: they are dust, not light) in a cube of TUNING.dust.moteBox metres round the camera. Each mote lives
// TUNING.dust.moteLifeMin..moteLifeMax s, fading in and out, and moves with the wind of each frame (src/sim/dustMoteLife.ts), so a wind change shows as new motes going
// the new way, never old ones turning round. The count follows the dust and the quality ladder's particle scale. Everything is preallocated.
import { Color, render3D, vec2, vec3 } from 'littlejsengine'
import { TUNING } from '../sim/tuning.ts'
import { CAPS } from '../sim/quality.ts'
import { stream } from '../sim/rng.ts'
import type { RGB } from '../sim/daylight.ts'
import { createMoteField, moteAlpha, moteNearFade, stepMotes, type MoteField, type MoteTuning } from '../sim/dustMoteLife.ts'
import { glowTexture } from './sky.ts'

const MAX = 400 // array size: the tuning panel may raise TUNING.dust.motes up to this
const MIN_DUST = 0.05 // not drawn below this
const rand = stream(1, 'dustMotes')
let field: MoteField | null = null
let drawCount = 0
let alpha = 0
const colour = new Color(1, 1, 1, 1), pos = vec3(), sz = vec2(1)
const cam = { x: 0, y: 0, z: 0 }
const mt: MoteTuning = { box: 50, lifeMin: 3, lifeMax: 6, sizeMin: 0.05, sizeMax: 0.15 }
const base: [number, number, number] = [1, 1, 1]

/** How many motes are drawn this frame (tests / the debug line). */
export const dustMoteCount = (): number => drawCount

/** Call every frame with the camera position, the wind (unit direction x, z and speed m/s), the dust 0..1, the fog colour and the daylight brightness 0..1. */
export function updateDustMotes(dt: number, camX: number, camY: number, camZ: number, windX: number, windZ: number, windSpeed: number, dust: number, fog: RGB, brightness: number): void {
  const d = TUNING.dust
  mt.box = d.moteBox; mt.lifeMin = d.moteLifeMin; mt.lifeMax = d.moteLifeMax; mt.sizeMin = d.moteSizeMin; mt.sizeMax = d.moteSizeMax
  if (!field) field = createMoteField(MAX, camX, camY, camZ, mt, rand)
  cam.x = camX; cam.y = camY; cam.z = camZ
  const n = Math.min(MAX, Math.floor(d.motes * dust * CAPS.particleScale))
  drawCount = dust < MIN_DUST ? 0 : n
  alpha = d.moteAlpha * Math.min(1, 0.4 + dust) * brightness
  base[0] = Math.min(1, fog[0] * 0.85 + 0.15); base[1] = Math.min(1, fog[1] * 0.85 + 0.15); base[2] = Math.min(1, fog[2] * 0.85 + 0.15)
  const drift = Math.min(15, Math.max(3, windSpeed * 0.4)) // 3..6 m/s in ordinary wind, up to 15 inside a storm (Q439)
  stepMotes(field, MAX, dt, camX, camY, camZ, windX, windZ, drift, mt, rand) // (all of them, so a mote that comes on as the dust thickens is mid-life, not frozen)
}

/** Draws the motes (call from render3D.onRenderTransparent, after drawSky). */
export function drawDustMotes(): void {
  if (!field || drawCount <= 0 || alpha < 0.005) return
  const tex = glowTexture()
  if (!tex) return
  const f = field, near = TUNING.dust.moteNear
  const was = render3D.additive
  render3D.additive = false
  try {
    for (let i = 0; i < drawCount; i++) {
      const dx = f.x[i]! - cam.x, dy = f.y[i]! - cam.y, dz = f.z[i]! - cam.z
      const a = alpha * moteAlpha(f.age[i]!, f.life[i]!) * moteNearFade(Math.hypot(dx, dy, dz), near)
      if (a < 0.004) continue
      colour.set(base[0], base[1], base[2], a)
      sz.set(f.size[i]!, f.size[i]!)
      render3D.drawBillboard(pos.set(f.x[i]!, f.y[i]!, f.z[i]!), sz, tex, colour)
    }
  } finally {
    render3D.additive = was
  }
}
