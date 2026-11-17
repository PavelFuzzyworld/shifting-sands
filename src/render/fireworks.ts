// Draws the fireworks (Q347, src/sim/fireworks.ts): every spark and rising shell as a glow billboard (the same soft glow as the lanterns). At night they are additive (light);
// by day they are blended normally and a little larger: additive colours on the bright desert sky add up to white and vanish. Call from render3D.onRenderTransparent. Preallocated temporaries: nothing is made per frame.
import { Color, render3D, vec2, vec3 } from 'littlejsengine'
import { FW_COLOURS, sparkGlow, type Fireworks } from '../sim/fireworks.ts'
import { glowTexture } from './sky.ts'

const pos = vec3(), size = vec2(1), col = new Color(1, 1, 1, 1)

export function drawFireworks(f: Fireworks, night: number): void {
  if (!f.sparks.length && !f.shells.length) return
  const tex = glowTexture()
  if (!tex) return
  const was = render3D.additive
  const add = night > 0.5, big = add ? 1.7 : 3.2
  render3D.additive = add
  try {
    for (const p of f.sparks) {
      const g = sparkGlow(p), c = FW_COLOURS[p.colour]!
      if (g <= 0.01) continue
      col.set(c[0], c[1], c[2], g)
      size.set(big, big)
      render3D.drawBillboard(pos.set(p.x, p.y, p.z), size, tex, col)
    }
    for (const s of f.shells) { col.set(1, 0.9, 0.7, 0.9); size.set(1.2, 1.2); render3D.drawBillboard(pos.set(s.x, s.y, s.z), size, tex, col) }
  } finally {
    render3D.additive = was
  }
}
