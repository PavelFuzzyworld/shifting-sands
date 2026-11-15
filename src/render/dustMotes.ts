// Dust motes (Q235): a light layer of soft drifting specks round the camera, so the haze reads as DUST and not only as fog. Up to TUNING.dust.motes glow billboards
// (NOT additive: they are dust, not light) in a cube of TUNING.dust.moteBox metres that wraps round the camera and drifts with the wind. The count follows the dust
// and the quality ladder's particle scale (the "half the particles" step halves it). Everything is preallocated: nothing is created per frame.
import { Color, render3D, vec2, vec3 } from 'littlejsengine'
import { TUNING } from '../sim/tuning.ts'
import { CAPS } from '../sim/quality.ts'
import { stream } from '../sim/rng.ts'
import type { RGB } from '../sim/daylight.ts'
import { glowTexture } from './sky.ts'

const MAX = 200 // array size: the tuning panel may raise TUNING.dust.motes up to this
const MIN_DUST = 0.05 // not drawn below this
const ox = new Float32Array(MAX), oy = new Float32Array(MAX), oz = new Float32Array(MAX), size = new Float32Array(MAX), speed = new Float32Array(MAX)
let ready = false
let drawCount = 0
let alpha = 0
const colour = new Color(1, 1, 1, 1), pos = vec3(), sz = vec2(1)
const cam = { x: 0, y: 0, z: 0 }

/** Fills the offsets once: uniform in the cube (0..1), a size 0.35..0.9 m and a drift speed factor 1..2 (wind 3-6 m/s is windSpeed x 0.4 x factor, see update). */
function init(): void {
  const r = stream(1, 'dustMotes')
  for (let i = 0; i < MAX; i++) { ox[i] = r(); oy[i] = r(); oz[i] = r(); size[i] = 0.35 + 0.55 * r(); speed[i] = 1 + r() }
  ready = true
}

let t = 0
/** How many motes are drawn this frame (tests / the debug line). */
export const dustMoteCount = (): number => drawCount

/** Call every frame with the camera position, the wind (unit direction x, z and speed m/s), the dust 0..1, the fog colour and the daylight brightness 0..1. */
export function updateDustMotes(dt: number, camX: number, camY: number, camZ: number, windX: number, windZ: number, windSpeed: number, dust: number, fog: RGB, brightness: number): void {
  if (!ready) init()
  t += dt
  cam.x = camX; cam.y = camY; cam.z = camZ
  const n = Math.min(MAX, Math.floor(TUNING.dust.motes * dust * CAPS.particleScale))
  drawCount = dust < MIN_DUST ? 0 : n
  alpha = 0.25 * dust * brightness
  colour.set(Math.min(1, fog[0] * 0.85 + 0.15), Math.min(1, fog[1] * 0.85 + 0.15), Math.min(1, fog[2] * 0.85 + 0.15), alpha)
  const drift = Math.min(6, Math.max(3, windSpeed * 0.4)) // 3..6 m/s
  driftX = windX * drift * t
  driftZ = windZ * drift * t
}
let driftX = 0, driftZ = 0

/** Draws the motes (call from render3D.onRenderTransparent, after drawSky). */
export function drawDustMotes(): void {
  if (drawCount <= 0 || alpha < 0.005) return
  const tex = glowTexture()
  if (!tex) return
  const B = TUNING.dust.moteBox, half = B / 2
  const was = render3D.additive
  render3D.additive = false
  try {
    for (let i = 0; i < drawCount; i++) {
      // each mote sits at its own offset in the cube, carried by the wind and wrapped round the camera so the cube follows it
      const wx = (((ox[i]! * B + driftX * speed[i]! * 0.5 - cam.x + half) % B) + B) % B - half
      const wz = (((oz[i]! * B + driftZ * speed[i]! * 0.5 - cam.z + half) % B) + B) % B - half
      sz.set(size[i]!, size[i]!)
      render3D.drawBillboard(pos.set(cam.x + wx, cam.y + (oy[i]! - 0.4) * B * 0.6, cam.z + wz), sz, tex, colour)
    }
  } finally {
    render3D.additive = was
  }
}
