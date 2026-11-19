// Q439: the wall of a dust storm seen from outside (src/sim/storms.ts says where the puffs are): big soft billboards of the glow texture, NOT additive (dust, not light),
// tinted like the dust in this light. Like src/render/startStorm.ts but with its own list (the dinghy start storm keeps its own). No allocation per frame: the puffs are copied into preallocated arrays.
import { Color, render3D, vec2, vec3 } from 'littlejsengine'
import { glowTexture } from './sky.ts'

/** The shape the storm sim hands over (structurally the same as its Puff). */
export interface WallPuff { x: number; y: number; z: number; size: number; alpha: number }
const MAX = 80
const px = new Float32Array(MAX), py = new Float32Array(MAX), pz = new Float32Array(MAX), ps = new Float32Array(MAX), pa = new Float32Array(MAX)
const pos = vec3(), sz = vec2(1), colour = new Color(1, 1, 1, 1)
let count = 0, r = 1, g = 1, b = 1, strength = 0

/** The puffs to draw this frame (at most 80 are kept), their colour (r, g, b 0..1) and the overall strength 0..1 (the fade). */
export function setStormWall(puffs: readonly WallPuff[], rgb: readonly [number, number, number], k: number): void {
  count = Math.min(MAX, puffs.length)
  for (let i = 0; i < count; i++) { const p = puffs[i]!; px[i] = p.x; py[i] = p.y; pz[i] = p.z; ps[i] = p.size; pa[i] = p.alpha }
  r = rgb[0]; g = rgb[1]; b = rgb[2]; strength = k
}

export function drawStormWall(): void {
  if (strength <= 0.01 || count === 0) return
  const tex = glowTexture()
  if (!tex) return
  const was = render3D.additive
  render3D.additive = false
  try {
    for (let i = 0; i < count; i++) {
      colour.set(r, g, b, pa[i]! * strength)
      sz.set(ps[i]!, ps[i]! * 0.7)
      render3D.drawBillboard(pos.set(px[i]!, py[i]!, pz[i]!), sz, tex, colour)
    }
  } finally { render3D.additive = was }
}
