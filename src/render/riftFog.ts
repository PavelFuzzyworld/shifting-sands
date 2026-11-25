// Q563: the white fog that fills the rifts (Pavel 2026-11-21). One translucent mesh per rift (stacked ribbons, src/sim/riftFog.ts), drawn from render3D.onRenderTransparent with depth test on (ships and the walls hide it correctly) and no depth write,
// lit by the scene (up normals + vertex colours, like the cannon zones: white by day, dim blue at night, and the engine's distance fog applies). A soft cloud texture on the uvs slides slowly along the canyon (`TUNING.rifts.fogDrift`): the uvs of a
// rift are rewritten about 12 times a second (a few thousand vertices), not every frame.
import { Color, Mesh, TextureInfo, Vector2, render3D, vec3 } from 'littlejsengine'
import { getRifts } from '../sim/rifts.ts'
import { buildRiftFog } from '../sim/riftFog.ts'
import { heightAtRest } from '../sim/terrain.ts'
import { TUNING } from '../sim/tuning.ts'

interface Built { mesh: Mesh; v0: Float32Array; cx: number; cz: number; r: number }
let built: { seed: number; key: string; list: Built[] } | undefined
let tex: TextureInfo | undefined
let lastDrift = -1
const tint = new Color(1, 1, 1, 1)
export interface LightIn { ambientTop: readonly [number, number, number]; lightColor: readonly [number, number, number]; night: number }
/** The fog's colour under `l`: white x (ambient + 0.8 x the light), half way to grey, dimmed up to 40 % at night. Writes into `tint`. */
export function fogTint(l: LightIn): Color {
  const K = TUNING.rifts.fogColor, dim = 1 - 0.4 * l.night
  const r = Math.min(1, l.ambientTop[0] + 0.8 * l.lightColor[0]), g = Math.min(1, l.ambientTop[1] + 0.8 * l.lightColor[1]), b = Math.min(1, l.ambientTop[2] + 0.8 * l.lightColor[2])
  const y = 0.3 * r + 0.59 * g + 0.11 * b
  return tint.set(K[0]! * (y + (r - y) * 0.5) * dim, K[1]! * (y + (g - y) * 0.5) * dim, K[2]! * (y + (b - y) * 0.5) * dim, 1)
}

/** A tileable soft cloud: blurred white blobs on a clear ground, wrapped so the tile repeats seamlessly. */
function cloudTexture(): TextureInfo {
  const S = 128, c = document.createElement('canvas')
  c.width = c.height = S
  const g = c.getContext('2d')!
  g.fillStyle = 'rgba(255,255,255,0.62)'; g.fillRect(0, 0, S, S)
  let seed = 7
  const rnd = (): number => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296 }
  for (let i = 0; i < 46; i++) {
    const x = rnd() * S, y = rnd() * S, r = 10 + rnd() * 22, dark = rnd() < 0.45
    for (const ox of [-S, 0, S]) for (const oy of [-S, 0, S]) {
      const gr = g.createRadialGradient(x + ox, y + oy, 0, x + ox, y + oy, r)
      gr.addColorStop(0, dark ? 'rgba(255,255,255,0)' : 'rgba(255,255,255,0.5)'); gr.addColorStop(1, 'rgba(255,255,255,0)')
      g.globalCompositeOperation = dark ? 'destination-out' : 'source-over'
      g.fillStyle = gr; g.beginPath(); g.arc(x + ox, y + oy, r, 0, 6.2832); g.fill()
    }
  }
  g.globalCompositeOperation = 'source-over'
  return new TextureInfo(c, true, true, false)
}

function build(seed: number, key: string): void {
  if (built) for (const b of built.list) b.mesh.dispose()
  const list: Built[] = []
  for (const r of getRifts(seed)) {
    const d = buildRiftFog(r, (x, z) => heightAtRest(seed, x, z))
    if (!d.indices.length) continue
    const points = [], colors = [], uvs = [], v0 = new Float32Array(d.alpha.length)
    let cx = 0, cz = 0
    for (let i = 0; i < d.alpha.length; i++) {
      points.push(vec3(d.points[3 * i]!, d.points[3 * i + 1]!, d.points[3 * i + 2]!)); cx += d.points[3 * i]!; cz += d.points[3 * i + 2]!
      colors.push(new Color(1, 1, 1, d.alpha[i]!)); uvs.push(new Vector2(d.uv[2 * i]!, d.uv[2 * i + 1]!)); v0[i] = d.uv[2 * i + 1]!
    }
    cx /= d.alpha.length; cz /= d.alpha.length
    let rad = 0
    for (let i = 0; i < d.alpha.length; i++) rad = Math.max(rad, Math.hypot(d.points[3 * i]! - cx, d.points[3 * i + 2]! - cz))
    const mesh = new Mesh().addTriangles(points, d.indices, vec3(0, 1, 0), uvs, colors)
    mesh.doubleSided = true; mesh.dynamicDraw = true
    list.push({ mesh, v0, cx, cz, r: rad })
  }
  built = { seed, key, list }
}

/** Draws every rift's fog within TUNING.rifts.fogRange of the camera (call from render3D.onRenderTransparent). `seed` = the world's; `time` = seconds, for the drift; `light` = the scene's light (daylight: ambientTop, lightColor, night): the fog is drawn UNLIT (a lit up-facing sheet came out blue-grey by day) in white shaded by that light, half desaturated (mist, not a blue glow), and dimmer at night. */
export function drawRiftFog(seed: number, time: number, light: LightIn): void {
  const K = TUNING.rifts, key = `${K.fogLayers},${K.fogTop},${K.fogStep},${K.fogAlpha},${K.fogDeep},${K.fogEdge},${K.fogTile},${K.depth}`
  if (!built || built.seed !== seed || built.key !== key) build(seed, key)
  if (!built!.list.length) return
  tex ??= cloudTexture()
  const col = fogTint(light), lit = render3D.lighting
  render3D.lighting = false
  const cam = render3D.camera.pos, drift = Math.floor(time * 12) !== lastDrift
  if (drift) lastDrift = Math.floor(time * 12)
  for (const b of built!.list) {
    if (Math.hypot(cam.x - b.cx, cam.z - b.cz) > b.r + K.fogRange) continue
    if (drift) {
      const off = time * K.fogDrift / K.fogTile
      for (let i = 0; i < b.v0.length; i++) b.mesh.uvs[i]!.y = b.v0[i]! + off
      b.mesh.dirty = true
    }
    render3D.drawMesh(b.mesh, vec3(0, 0, 0), tex, col)
  }
  render3D.lighting = lit
}
