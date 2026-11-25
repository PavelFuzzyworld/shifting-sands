// Highlights (Q297; first user: the waypoint): a tall column of light standing on the ground at each highlight (src/sim/highlights.ts), visible from far away. Near (inside the fog) it is a
// camera-facing ribbon from the ground to its height, fading toward the top: a normal-blended body (the colour shows against a bright sky), a wide additive pass and a narrow bright core (unlit, no real
// Light3D), with a glow at its foot. From the fog's start the ribbon fades into the fog, so a FAR BEACON takes over: the same ribbon on the sky sphere along the directions to the column's foot and top (the
// lighthouse technique, src/render/lighthouses.ts), dimmed by dust like the lighthouse beacons. NOT time dependent: a constant glow (no day-clock pulsing; the one animation, a slow shimmer, runs on its own timer).
// The quality ladder's "half the particles" step (CAPS.particleScale) drops the wide additive pass.
import { Color, render3D, vec2, vec3, type Vector3 } from 'littlejsengine'
import { TUNING } from '../sim/tuning.ts'
import { CAPS } from '../sim/quality.ts'
import { currentDaylight, currentDustLevel, glowTexture } from './sky.ts'
import { HIGHLIGHT_STYLE, beamVisibleFrom, dustDim, farFade, highlightBlend, type Highlight } from '../sim/highlights.ts'
import { easeVisibility } from '../sim/lighthouses.ts'
import type { ColliderHash } from '../sim/collision.ts'

let list: readonly Highlight[] = []
let ground: (x: number, z: number) => number = () => 0
let clock = 0 // the private shimmer timer (s of real frames): never the day clock
let drawn = 0
let seedNow = 1, hashNow: ColliderHash | undefined, frameDt = 0
/** Per far beacon (by highlight id): how visible it is (eased 0..1), the share of the column seen (`from`: the lowest visible height / the column's height, eased toward `fromTarget`) and the time to the next line-of-sight check. */
const seen = new Map<string, { x: number; z: number; vis: number; target: number; from: number; fromTarget: number; wait: number }>()
const posTmp = vec3(), a0 = vec3(), a1 = vec3(), a2 = vec3(), pts = [a0, a1, a2], widths = [1, 1, 1], glowSize = vec2(1)
const head = new Color(1, 1, 1, 1), mid = new Color(1, 1, 1, 1), tail = new Color(1, 1, 1, 0), cols = [head, mid, tail], glowCol = new Color(1, 1, 1, 1)

/** Call every frame: what is highlighted now, the ground height under a point and the frame time. */
export function updateHighlights(all: readonly Highlight[], groundY: (x: number, z: number) => number, dt: number, seed = 1, hash?: ColliderHash): void {
  list = all
  ground = groundY
  clock += dt
  frameDt = dt
  seedNow = seed; hashNow = hash
  for (const id of seen.keys()) if (!all.some((h) => h.id === id)) seen.delete(id)
}

/** Draws the columns and far beacons (call from render3D.onRenderTransparent, after drawSky). */
export function drawHighlights(): void {
  drawn = 0
  if (!list.length) return
  const tex = glowTexture()
  if (!tex) return
  const cam = render3D.camera.pos, D = TUNING.daylight, dl = currentDaylight(), low = CAPS.particleScale < 1
  const was = render3D.additive
  try {
    for (const h of list) {
      const st = HIGHLIGHT_STYLE[h.kind], gy = ground(h.x, h.z), d = Math.hypot(h.x - cam.x, h.z - cam.z), [r, g, b] = h.colour
      const shimmer = 1 + 0.06 * Math.sin(clock * 1.7 + h.x * 0.01) // slight, on the private timer
      const blend = highlightBlend(d, dl.fogStart, dl.fogEnd)
      if (blend.column) { // the column itself: real world geometry, so the fog takes it from fogStart on
        const w = st.width * shimmer, dim = 1 - 0.35 * currentDustLevel() // dust haze softens the near column a little too
        a0.set(h.x, gy, h.z); a1.set(h.x, gy + st.height * 0.5, h.z); a2.set(h.x, gy + st.height, h.z)
        ribbonPasses(low, r, g, b, st.strength * dim, w, 1, 0.5, 0.2)
        render3D.additive = true
        glowSize.set(w * 3.2, w * 3.2)
        glowCol.set(r, g, b, 0.85 * st.strength * dim)
        render3D.drawBillboard(posTmp.set(h.x, gy + w * 0.8, h.z), glowSize, tex, glowCol)
      }
      if (blend.far > 0) { // the far beacon: the same column on the sky sphere (radius skyRadius, inside the fog start), so fog cannot hide it, and neither can depth: a line of sight decides (the ground, walls and rocks between hide it from the bottom up; Pavel 2026-11-25)
        let sf = seen.get(h.id)
        const fresh = !sf || sf.x !== h.x || sf.z !== h.z // (a moved waypoint keeps its id: its sight starts afresh)
        if (!sf || fresh) { sf = { x: h.x, z: h.z, vis: 0, target: 0, from: 0, fromTarget: 0, wait: 0 }; seen.set(h.id, sf) }
        sf.wait -= frameDt
        if (sf.wait <= 0) {
          sf.wait = TUNING.lighthouses.losEvery
          const lo = beamVisibleFrom(seedNow, cam.x, cam.y, cam.z, h, gy, st.height, hashNow)
          sf.target = lo === undefined ? 0 : 1
          if (lo !== undefined) { sf.fromTarget = lo; if (sf.vis <= 0) sf.from = lo } // (a beacon coming into view starts at its own visible height)
          if (fresh) sf.vis = sf.target // (the column hands over to the far beacon: no fade-in from nothing)
        }
        sf.vis = easeVisibility(sf.vis, sf.target, frameDt)
        sf.from += (sf.fromTarget - sf.from) * Math.min(1, frameDt / Math.max(1e-3, TUNING.lighthouses.fade))
        const fade = farFade(d) * blend.far * sf.vis
        if (fade <= 0.005) continue
        const R = dl.skyRadius, k = R / D.skyRadius, dim = dustDim(currentDustLevel(), TUNING.dust.beaconDim)
        const at = (out: Vector3, y: number): Vector3 => { const dx = h.x - cam.x, dy = gy + y - cam.y, dz = h.z - cam.z, len = Math.hypot(dx, dy, dz) || 1; return out.set(cam.x + dx / len * R, cam.y + dy / len * R, cam.z + dz / len * R) }
        const y0 = st.height * Math.min(0.95, sf.from) // (from the lowest visible height up)
        at(a0, y0); at(a1, (y0 + st.height) * 0.5); at(a2, st.height)
        const w = Math.max(0.5 * k, st.width * (R / Math.max(d, 1))) * 1.4 * shimmer // the column's width as it appears on the sphere, never thinner than a few pixels
        ribbonPasses(low, r, g, b, st.strength * fade * dim, w, 1, 0.55, 0.3)
        render3D.additive = true
        glowSize.set(w * 5, w * 5)
        glowCol.set(r, g, b, 0.8 * st.strength * fade * dim * Math.max(0, 1 - sf.from * st.height / 4)) // (the foot's glow only while the foot itself is seen: gone once 4 m of the column are hidden)
        render3D.drawBillboard(posTmp.set(a0.x, a0.y, a0.z), glowSize, tex, glowCol)
      } else seen.delete(h.id) // near: the real column; the next far view checks its sight afresh
      drawn++
    }
  } finally {
    render3D.additive = was
  }
}

/** The column's ribbon (a0 -> a1 -> a2, camera-facing): a normal-blended body so the colour shows against a bright sky or sand, then additive passes for the shine. */
function ribbonPasses(low: boolean, r: number, g: number, b: number, strength: number, w: number, k0: number, a1k: number, bodyAlpha: number): void {
  const pass = (additive: boolean, widthK: number, alpha: number): void => {
    render3D.additive = additive
    head.set(r, g, b, alpha * strength); mid.set(r, g, b, alpha * strength * a1k); tail.set(r, g, b, 0)
    widths[0] = w * widthK * k0; widths[1] = w * widthK * 0.75; widths[2] = w * widthK * 0.45
    render3D.drawRibbon(pts, widths, undefined, cols) // (the side defaults to the camera: the ribbon always faces the viewer)
  }
  pass(false, 1, bodyAlpha * 1.6)
  if (!low) pass(true, 1, bodyAlpha)
  pass(true, 0.3, 0.6)
}

/** How many highlights were drawn last frame (tests / debugging). */
export const highlightsDrawn = (): number => drawn
