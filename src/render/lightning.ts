// Q558 S5 / Q452 (Pavel, 2026-11-27): the Fury's lightning, seen: a glowing RING on the ground for two seconds before each bolt (it brightens steadily as the bolt nears), then the BOLT (a tall jagged flash, two crossed upright quads, additive) for
// a fraction of a second. The screen flash is the caller's (src/main.ts). Drawn in the transparent pass like the storm wall: depth TESTED, additive, no fog (it is light, and the Fury's own fog is thick), at most MAX of each, cheap on phones
// (a few quads, two small canvas textures made once; none without a canvas: the tests). No allocation per frame.
import { Color, TextureInfo, render3D, vec2, vec3 } from 'littlejsengine'
import { TUNING } from '../sim/tuning.ts'

const MAX = 6
/** A ring to show: its spot, the ground's height there (the top of the dunes round it), and seconds to the bolt. */
export interface RingShape { x: number; z: number; y: number; t: number }
/** A bolt to show: its spot, the ground height, and its age (s). */
export interface BoltShape { x: number; z: number; y: number; age: number; id: number }
/** How long (s) a bolt stays drawn. */
export const BOLT_LIFE = 0.35
/** How tall a bolt is drawn (m). */
export const BOLT_HEIGHT = 420

const rings: RingShape[] = [], bolts: BoltShape[] = []
export function setLightning(r: readonly RingShape[], b: readonly BoltShape[]): void {
  rings.length = 0; bolts.length = 0
  for (let i = 0; i < r.length && rings.length < MAX; i++) rings.push(r[i]!)
  for (let i = 0; i < b.length && bolts.length < MAX; i++) bolts.push(b[i]!)
}
/** How many rings and bolts are set (tests, the debug line). */
export const lightningCounts = (): { rings: number; bolts: number } => ({ rings: rings.length, bolts: bolts.length })

/** The bolt's brightness 0..1 at age `age` s: full for the first third of BOLT_LIFE (a flash, not a fade), then gone by its end. Pure (tested). */
export const boltGlow = (age: number): number => (age <= BOLT_LIFE / 3 ? 1 : Math.max(0, 1 - (age - BOLT_LIFE / 3) / (BOLT_LIFE * 2 / 3)))

/** The ring's brightness 0..1 at `t` s before the bolt: it fades in over the first quarter second, then brightens STEADILY toward the bolt (no blinking: a photosensitivity rule). Pure (tested). */
export function ringGlow(t: number, total: number = TUNING.fury.ringTime): number {
  const e = Math.max(0, total - t), fade = Math.min(1, e / 0.25), rise = 0.55 + 0.45 * Math.min(1, e / Math.max(0.01, total))
  return Math.max(0, Math.min(1, fade * rise))
}

let ringTex: TextureInfo | undefined, boltTex: TextureInfo | undefined
function canvas(w: number, h: number): CanvasRenderingContext2D | undefined {
  if (typeof document === 'undefined') return undefined
  const c = document.createElement('canvas')
  c.width = w; c.height = h
  return c.getContext('2d') ?? undefined
}
/** A glowing ring (a donut of light with a soft halo, a faint fill inside). */
function ringTexture(): TextureInfo | undefined {
  if (ringTex) return ringTex
  const S = 128, g = canvas(S, S)
  if (!g) return undefined
  const gr = g.createRadialGradient(S / 2, S / 2, 0, S / 2, S / 2, S / 2)
  gr.addColorStop(0, 'rgba(160,190,255,0.10)'); gr.addColorStop(0.62, 'rgba(160,190,255,0.14)'); gr.addColorStop(0.78, 'rgba(230,240,255,0.95)'); gr.addColorStop(0.84, 'rgba(180,205,255,0.55)'); gr.addColorStop(0.95, 'rgba(120,160,255,0.12)'); gr.addColorStop(1, 'rgba(120,160,255,0)')
  g.fillStyle = gr; g.fillRect(0, 0, S, S)
  ringTex = new TextureInfo(g.canvas, true, false, false)
  return ringTex
}
/** A jagged bolt from the top middle down to the bottom middle, white core and a blue glow. */
function boltTexture(): TextureInfo | undefined {
  if (boltTex) return boltTex
  const W = 64, H = 256, g = canvas(W, H)
  if (!g) return undefined
  let seed = 7
  const rnd = (): number => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296 }
  const pts: [number, number][] = []
  let x = W / 2
  for (let y = 0; y <= H; y += 16) { pts.push([x, y]); x = Math.max(10, Math.min(W - 10, x + (rnd() - 0.5) * 22)) }
  const path = (): void => { g.beginPath(); pts.forEach(([px, py], i) => (i ? g.lineTo(px, py) : g.moveTo(px, py))) }
  g.lineJoin = 'round'; g.lineCap = 'round'
  g.strokeStyle = 'rgba(110,150,255,0.45)'; g.lineWidth = 22; path(); g.stroke()
  g.strokeStyle = 'rgba(170,200,255,0.8)'; g.lineWidth = 11; path(); g.stroke()
  g.strokeStyle = 'rgba(255,255,255,1)'; g.lineWidth = 5; path(); g.stroke()
  const b = pts[8]!; g.strokeStyle = 'rgba(200,220,255,0.8)'; g.lineWidth = 3; g.beginPath(); g.moveTo(b[0], b[1]); g.lineTo(b[0] + 18, b[1] + 34); g.lineTo(b[0] + 26, b[1] + 70); g.stroke() // a fork
  boltTex = new TextureInfo(g.canvas, true, false, false)
  return boltTex
}

const corners = [vec3(), vec3(), vec3(), vec3()], normal = vec3(0, 1, 0), uvs = [vec2(0, 0), vec2(0, 1), vec2(1, 0), vec2(1, 1)], uvsFlip = [vec2(1, 0), vec2(1, 1), vec2(0, 0), vec2(0, 1)], colour = new Color(1, 1, 1, 1)

/** Draws the rings and bolts in the transparent pass (depth tested, additive, no fog). */
export function drawLightning(): void {
  if ((rings.length === 0 && bolts.length === 0) || render3D.capturingCube) return
  const r = render3D, saved = { blend: r.blend, additive: r.additive, depthTest: r.depthTest, depthWrite: r.depthWrite, fogEnd: r.fogEnd, lighting: r.lighting, cullBackFaces: r.cullBackFaces, transparentQueue: r.transparentQueue }
  r.transparentQueue = undefined
  r.blend = true; r.additive = true; r.depthTest = true; r.depthWrite = false; r.fogEnd = 0; r.lighting = false; r.cullBackFaces = false
  try {
    const R = TUNING.fury.ringRadius, cam = r.camera.pos
    const rt = ringTexture()
    if (rt) for (const q of rings) {
      const a = ringGlow(q.t)
      if (a <= 0.01) continue
      colour.set(0.75, 0.85, 1, a)
      const y = q.y + 0.7, s = R * 1.25 // (the donut's bright band lies at 0.8 of the texture's half width: the quad is a quarter wider than the radius)
      corners[0]!.set(q.x - s, y, q.z - s); corners[1]!.set(q.x - s, y, q.z + s); corners[2]!.set(q.x + s, y, q.z - s); corners[3]!.set(q.x + s, y, q.z + s)
      r.drawStrip(corners, normal, uvs, colour, rt)
    }
    const bt = boltTexture()
    if (bt) for (const b of bolts) {
      const k = boltGlow(b.age)
      if (k <= 0.01) continue
      colour.set(0.9, 0.95, 1, Math.min(1, k * 1.4))
      const w = 36, h = BOLT_HEIGHT, flip = b.id % 2 === 0 ? uvs : uvsFlip
      const vx = b.x - cam.x, vz = b.z - cam.z, vl = Math.hypot(vx, vz) || 1, px = -vz / vl, pz = vx / vl // (the quad facing the camera, and its cross)
      for (let q = 0; q < 2; q++) {
        const ax = q === 0 ? px : vx / vl, az = q === 0 ? pz : vz / vl, m = q === 0 ? 1 : 0.55
        colour.a = Math.min(1, k * 1.4) * m
        corners[0]!.set(b.x - ax * w, b.y + h, b.z - az * w); corners[1]!.set(b.x - ax * w, b.y, b.z - az * w); corners[2]!.set(b.x + ax * w, b.y + h, b.z + az * w); corners[3]!.set(b.x + ax * w, b.y, b.z + az * w)
        r.drawStrip(corners, normal, flip, colour, bt)
      }
    }
    r.flush()
  } finally { Object.assign(r, saved) }
}
