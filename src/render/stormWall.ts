// Q734 (Pavel, 2026-11-27: "the terrain shows up clearly through the storm"): no longer a sky layer. Drawn in the transparent pass with the depth TEST on, so land behind the wall is covered by it and land in front covers it;
// this works because the wall is only drawn within TUNING.storms.wallRange (500 m, Q733), inside the camera's far plane. The history below is kept for the colour and fog reasons.
// Q439: the wall of a dust storm seen from outside (src/sim/storms.ts says where the puffs are): big soft cloud billboards, NOT additive (dust, not light). Q558 S1 / Q580 (Pavel, 2026-11-27): it USED TO BE a sky layer drawn before
// the opaque scene with no depth test (replaced by Q734 above); it is still drawn with no fog, so the fog cannot turn it into the fog's own colour (the Q580 bug: a puff 600 m away was past the fog's end). Each puff has its own shade of
// brown (dark at the foot, light on top, boiling with the storm's age) at the day's brightness and a lumpy cloud texture of its own. Far puffs are kept inside the camera's far plane (src/sim/stormLook.ts projectToShell).
// No allocation per frame: the puffs are copied into preallocated arrays.
import { Color, TextureInfo, render3D, vec2, vec3 } from 'littlejsengine'
import { CAPS } from '../sim/quality.ts'
import { TUNING } from '../sim/tuning.ts'
import { wallRgb } from '../sim/stormLook.ts'

/** The shape the storm sim hands over (structurally the same as its Puff). */
export interface WallPuff { x: number; y: number; z: number; size: number; alpha: number; shade: number }
const MAX = 400 // 2 walls (a moving storm and the perpetual one) x TUNING.storms.wallPuffs (the T panel allows 160) x the particle scale (at most 1)
const px = new Float32Array(MAX), py = new Float32Array(MAX), pz = new Float32Array(MAX), ps = new Float32Array(MAX), pa = new Float32Array(MAX), psh = new Float32Array(MAX), dist = new Float32Array(MAX), order = new Uint16Array(MAX)
const pos = vec3(), sz = vec2(1), colour = new Color(1, 1, 1, 1), rgb: [number, number, number] = [1, 1, 1]
let count = 0, bright = 1, strength = 0

/** The puffs to draw this frame (at most two walls' worth, 2 x wallPuffs x the particle scale, are kept: the sim hands over that many at most, so nothing is cut one-sidedly), the day's brightness 0..1 (src/sim/stormLook.ts wallBright) and the overall strength 0..1 (the fade: 0 inside the storm). */
export function setStormWall(puffs: readonly WallPuff[], brightness: number, k: number): void {
  count = Math.min(MAX, 2 * Math.max(4, Math.round(TUNING.storms.wallPuffs * CAPS.particleScale)), puffs.length)
  for (let i = 0; i < count; i++) { const p = puffs[i]!; px[i] = p.x; py[i] = p.y; pz[i] = p.z; ps[i] = p.size; pa[i] = p.alpha; psh[i] = p.shade }
  bright = brightness; strength = k
}
/** How many puffs the last `setStormWall` kept (tests, the debug line). */
export const stormWallCount = (): number => count

let cloud: TextureInfo | undefined
/** A lumpy cloud: a few soft blobs round the middle, a darker rim underneath, transparent at the edge. Made once (none without a canvas: the tests). */
function cloudTexture(): TextureInfo | undefined {
  if (cloud) return cloud
  if (typeof document === 'undefined') return undefined
  const S = 96, c = document.createElement('canvas')
  c.width = c.height = S
  const g = c.getContext('2d')
  if (!g) return undefined
  let seed = 11
  const rnd = (): number => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296 }
  for (let i = 0; i < 14; i++) {
    const a = rnd() * 6.2832, d = rnd() * S * 0.2, x = S / 2 + Math.cos(a) * d, y = S / 2 + Math.sin(a) * d * 0.8, r = S * (0.16 + 0.2 * rnd())
    const gr = g.createRadialGradient(x, y, 0, x, y, r)
    gr.addColorStop(0, 'rgba(255,255,255,0.55)'); gr.addColorStop(0.55, 'rgba(255,255,255,0.28)'); gr.addColorStop(1, 'rgba(255,255,255,0)')
    g.fillStyle = gr; g.beginPath(); g.arc(x, y, r, 0, 6.2832); g.fill()
  }
  const edge = g.createRadialGradient(S / 2, S / 2, S * 0.18, S / 2, S / 2, S / 2) // fade the whole to nothing at the square's edge
  edge.addColorStop(0, 'rgba(0,0,0,1)'); edge.addColorStop(1, 'rgba(0,0,0,0)')
  g.globalCompositeOperation = 'destination-in'
  g.fillStyle = edge; g.fillRect(0, 0, S, S)
  cloud = new TextureInfo(c, true, false, false)
  return cloud
}

/** Draws the wall in the transparent pass (Q734): depth TESTED against the opaque scene, so nearer land and ships cover it and land BEHIND it is hidden by it; no depth write, no fog (its own shade is the haze). Far puffs first. */
export function drawStormWall(): void {
  if (strength <= 0.01 || count === 0 || render3D.capturingCube) return
  const tex = cloudTexture()
  if (!tex) return
  const cam = render3D.camera.pos
  for (let i = 0; i < count; i++) {
    dist[i] = (px[i]! - cam.x) ** 2 + (py[i]! - cam.y) ** 2 + (pz[i]! - cam.z) ** 2
    let j = i
    while (j > 0 && dist[order[j - 1]!]! < dist[i]!) { order[j] = order[j - 1]!; j-- } // insertion sort, far first
    order[j] = i
  }
  // drawn at once, not through the transparent queue: a queued draw keeps blend / depth state but NOT fogEnd, so it would be replayed in the fog's own colour (the Q580 bug again)
  const r = render3D, saved = { blend: r.blend, additive: r.additive, depthTest: r.depthTest, depthWrite: r.depthWrite, fogEnd: r.fogEnd, lighting: r.lighting, transparentQueue: r.transparentQueue }
  r.transparentQueue = undefined
  r.blend = true; r.additive = false; r.depthTest = true; r.depthWrite = false; r.fogEnd = 0; r.lighting = false
  try {
    for (let k = 0; k < count; k++) {
      const i = order[k]!
      wallRgb(psh[i]!, bright, rgb)
      colour.set(rgb[0], rgb[1], rgb[2], Math.min(1, pa[i]! * strength))
      sz.set(ps[i]! * 1.25, ps[i]!)
      r.drawBillboard(pos.set(px[i]!, py[i]!, pz[i]!), sz, tex, colour)
    }
    r.flush()
  } finally { Object.assign(r, saved) }
}
