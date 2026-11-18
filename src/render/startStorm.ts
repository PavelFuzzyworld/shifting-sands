// Q383: the start storm's clouds (src/sim/startStorm.ts says where): big soft billboards of the glow texture, NOT additive (dust, not light),
// tinted like the dust in this light. Drawn from render3D.onRenderTransparent.
import { Color, render3D, vec2, vec3 } from 'littlejsengine'
import type { Cloud } from '../sim/startStorm.ts'
import { glowTexture } from './sky.ts'

const pos = vec3(), sz = vec2(1), colour = new Color(1, 1, 1, 1)
let list: readonly Cloud[] = [], tint: [number, number, number] = [1, 1, 1], strength = 0

/** The clouds to draw this frame, their colour (r, g, b 0..1) and the overall strength 0..1 (the fade). */
export function setStartStorm(clouds: readonly Cloud[], rgb: [number, number, number], k: number): void { list = clouds; tint = rgb; strength = k }

export function drawStartStorm(): void {
  if (strength <= 0.01 || !list.length) return
  const tex = glowTexture()
  if (!tex) return
  const was = render3D.additive
  render3D.additive = false
  try {
    for (const c of list) {
      colour.set(tint[0], tint[1], tint[2], c.alpha * strength)
      sz.set(c.size, c.size * 0.7)
      render3D.drawBillboard(pos.set(c.x, c.y, c.z), sz, tex, colour)
    }
  } finally { render3D.additive = was }
}
