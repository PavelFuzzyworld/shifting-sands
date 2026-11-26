// NPC vessel lights (Q267): a glow billboard on every lamp of the vessels within GLOW_RANGE of the camera (faded with distance like the villages' lanterns and
// with the night level), plus ONE real Light3D (LIGHT_SLOTS_NPC) overhead of the cluster of lit vessels: it hangs above their centroid weighted by each one's distance fade, so it glides and never hops from ship to ship (src/sim/vesselLights.ts).
// The lit windows are a separate thing: the emissive map in render/traffic.ts (buildWindowEmissiveMap).
import { Color, Light3D, TextureInfo, hsl, render3D, vec2, vec3 } from 'littlejsengine'
import { TUNING } from '../sim/tuning.ts'
import { lanternLevel } from '../sim/daylight.ts'
import { LIGHT_SLOTS_NPC } from '../sim/lanternLights.ts'
import { lampPoints, nearestLitVessels, type Vessel } from '../sim/vesselLights.ts'
import type { Catalog } from './modelCatalog.ts'
import { glowTexture } from './sky.ts'
import { submitTorches } from './torches.ts'

/** Glows are drawn for lamps this near the camera (m), fading over the last GLOW_FADE m. */
const GLOW_RANGE = 500, GLOW_FADE = 100
const WARM = hsl(0.09, 0.9, 0.6)

export interface VesselLights {
  /** Every frame: the vessels (with their poses), the player's position and the night factor (daylight.night, 0 day .. 1 night). */
  update(vessels: readonly Vessel[], px: number, pz: number, night: number): void
  /** Draw the glows (call from render3D.onRenderTransparent); `t` is seconds, for the flicker. */
  draw(t: number): void
  /** For tests / debugging: how many real lights are on. */
  lightsOn(): number
  destroy(): void
}

export function buildVesselLights(): VesselLights {
  const lights: Light3D[] = []
  let lamps: { x: number; y: number; z: number }[] = []
  let level = 0
  const posTmp = vec3(), colTmp = new Color(1, 0.62, 0.28, 1) // scratch, reused every frame
  return {
    update(vessels, px, pz, night) {
      const L = TUNING.vesselLights
      level = lanternLevel(night)
      while (lights.length < LIGHT_SLOTS_NPC) lights.push(new Light3D(vec3(0, 0, 0), L.lightRadius, WARM, 0))
      lamps = []
      if (level <= 0) { for (const l of lights) l.intensity = 0; return }
      for (const v of vessels) if (Math.hypot(v.pose.x - px, v.pose.z - pz) <= GLOW_RANGE + GLOW_FADE) lamps.push(...lampPoints(v.pose, v.hull))
      submitTorches('vessel', lamps, level, 0.2)
      // ONE overhead light for the whole cluster (a light that hopped from ship to ship felt wrong): it hangs `lightHeight` m above the centroid of the lit vessels, weighted by how lit
      // each is (so it glides as ships come and go, never jumps), its radius reaches the farthest of them, and its strength follows the total weight. Every vessel also has its own glow billboards.
      const lit = nearestLitVessels(vessels, px, pz, 64)
      let wsum = 0, cx = 0, cy = 0, cz = 0
      for (const e of lit) { const p = e.vessel.pose; wsum += e.level; cx += p.x * e.level; cy += p.y * e.level; cz += p.z * e.level }
      const light = lights[0]!
      let target = 0, tx = light.pos3D.x, ty = light.pos3D.y, tz = light.pos3D.z, tr = light.radius
      if (wsum > 1e-4) {
        cx /= wsum; cy /= wsum; cz /= wsum
        let spread = 0
        for (const e of lit) spread = Math.max(spread, Math.hypot(e.vessel.pose.x - cx, e.vessel.pose.z - cz))
        tx = cx; ty = cy + L.lightHeight; tz = cz
        tr = Math.min(L.lightMaxRadius, L.lightRadius + spread)
        target = L.lightIntensity * level * Math.min(1, wsum)
        if (light.intensity <= 0.001) { light.pos3D = vec3(tx, ty, tz); light.radius = tr } // it was off: appear in place
      }
      const k = 0.15 // a little smoothing on top
      light.pos3D = vec3(light.pos3D.x + (tx - light.pos3D.x) * k, light.pos3D.y + (ty - light.pos3D.y) * k, light.pos3D.z + (tz - light.pos3D.z) * k)
      light.radius += (tr - light.radius) * k
      light.intensity += (target - light.intensity) * k
    },
    draw(t) {
      if (level <= 0.001 || lamps.length === 0) return
      const tex = glowTexture()
      if (!tex) return
      const cam = render3D.camera.pos, size = vec2(TUNING.vesselLights.glowSize)
      const was = render3D.additive
      render3D.additive = true
      try {
        for (const l of lamps) {
          const d = Math.hypot(l.x - cam.x, l.y - cam.y, l.z - cam.z)
          const fade = Math.max(0, Math.min(1, (GLOW_RANGE + GLOW_FADE - d) / GLOW_FADE))
          if (fade <= 0) continue
          colTmp.a = level * fade * (0.88 + 0.12 * Math.sin(t * 6.3 + l.x * 0.7 + l.z * 1.3))
          posTmp.set(l.x, l.y + 0.3, l.z)
          render3D.drawBillboard(posTmp, size, tex, colTmp)
        }
      } finally {
        render3D.additive = was
      }
    },
    lightsOn: () => lights.filter((l) => l.intensity > 0).length,
    destroy() { for (const l of lights) l.destroy(); lights.length = 0; lamps = [] },
  }
}

/**
 * The cells of the Watercraft Pack's colormap (water/Textures/colormap.png, a 512 x 512 palette of 8 x 8 cells, each a vertical gradient strip) that glow at night, as fractions
 * of the image (x0, y0, x1, y1, y down): the pale-blue window glass (right end of the 4th row, left end of the 5th). Everything else is black. (Not the yellow cell of the 4th row: it is
 * the pack's yellow PAINT as well as its lamps, so the yellow hulls, the train tugs and some ships, glowed at night as if fluorescent (Pavel, 2026-11-25). The lamps keep their flames and glows.)
 */
export const WINDOW_CELLS: readonly (readonly [number, number, number, number])[] = [
  [0.875, 0.5, 1, 0.75], // pale blue (windows)
  [0, 0.75, 0.125, 1], // pale blue, lighter (windows)
]

let windowMap: TextureInfo | undefined
/** The emissive map for the water/ models: the colormap with only WINDOW_CELLS kept (black elsewhere), so lit windows glow when emissiveMapColor > 0. Built once; undefined if the catalog has no water texture. */
export function buildWindowEmissiveMap(catalog: Catalog, model = 'water/ship-cargo-a'): TextureInfo | undefined {
  if (windowMap) return windowMap
  const src = catalog.get(model).texture?.image
  if (!src) return undefined
  const w = src.width, h = src.height
  const c = document.createElement('canvas')
  c.width = w; c.height = h
  const g = c.getContext('2d')!
  g.fillStyle = '#000'
  g.fillRect(0, 0, w, h)
  for (const [x0, y0, x1, y1] of WINDOW_CELLS) g.drawImage(src as CanvasImageSource, x0 * w, y0 * h, (x1 - x0) * w, (y1 - y0) * h, x0 * w, y0 * h, (x1 - x0) * w, (y1 - y0) * h)
  return (windowMap = new TextureInfo(c))
}
