// Village lanterns (M2 slice 5): every lantern of the villages near the ship is a glow billboard, lit at dusk and night and off by day;
// a fixed set of up to TUNING.lantern.maxLights (4) of each village's lanterns are also real point lights that light the walls and the sand, faded smoothly with the ship's distance (never swapped as the ship moves). Lantern positions come from the villages' layouts (src/sim/village.ts).
import { Color, Light3D, hsl, render3D, vec2, vec3 } from 'littlejsengine'
import { TUNING } from '../sim/tuning.ts'
import { lanternLevel } from '../sim/daylight.ts'
import { lightSet, litVillages, type Lamp, type LampVillage } from '../sim/lanternLights.ts'
import { glowTexture } from './sky.ts'

export interface LanternPoint { x: number; y: number; z: number }

const WARM = hsl(0.09, 0.9, 0.6)
let lights: Light3D[] = []
let all_: readonly LanternPoint[] = []
let level = 0
const posTmp = vec3(), colTmp = new Color(1, 0.62, 0.28, 1) // scratch, reused every frame

const chosen = new WeakMap<LampVillage, Lamp[]>()
/** The fixed real-light set of a village (chosen once, from its layout alone). */
const setOf = (v: LampVillage): Lamp[] => { let c = chosen.get(v); if (!c) { c = lightSet(v.lanterns, v.cx, v.cz); chosen.set(v, c) } return c }

/** Call every frame with the alive villages, the ship's position and the night factor. The real lights are each village's fixed set, faded with the ship's distance to the village (src/sim/lanternLights.ts); the two nearest villages share the pool, so 2 x maxLights <= 8 Light3D. */
export function updateLanterns(all: readonly LanternPoint[], villages: readonly LampVillage[], x: number, z: number, night: number): void {
  const L = TUNING.lantern
  level = lanternLevel(night)
  while (lights.length < 2 * L.maxLights) lights.push(new Light3D(vec3(0, 0, 0), L.lightRadius, WARM, 0))
  let slot = 0
  if (level > 0) {
    for (const { village, level: near } of litVillages(villages, x, z)) {
      for (const p of setOf(village)) {
        const light = lights[slot++]!
        light.pos3D = vec3(p.x, p.y + 0.5, p.z)
        light.radius = L.lightRadius
        light.intensity = L.lightIntensity * level * near
      }
    }
  }
  for (; slot < lights.length; slot++) lights[slot]!.intensity = 0
  all_ = all
}

/** Draw every lantern's glow (call from render3D.onRenderTransparent). `t` is seconds, for the flicker. */
export function drawLanterns(t: number): void {
  if (level <= 0.001) return
  const tex = glowTexture()
  if (!tex) return
  const cam = render3D.camera.pos, size = vec2(TUNING.lantern.glowSize)
  const was = render3D.additive
  render3D.additive = true
  try {
    for (const l of all_) {
      const d = Math.hypot(l.x - cam.x, l.y - cam.y, l.z - cam.z)
      const fade = Math.max(0, Math.min(1, (520 - d) / 140))
      if (fade <= 0) continue
      const flicker = 0.88 + 0.12 * Math.sin(t * 6.3 + l.x * 0.7 + l.z * 1.3)
      colTmp.a = level * fade * flicker
      posTmp.set(l.x, l.y + 0.5, l.z)
      render3D.drawBillboard(posTmp, size, tex, colTmp)
    }
  } finally {
    render3D.additive = was
  }
}

/** The lights, for tests / debugging: how many are on. */
export const lightsOn = (): number => lights.filter((l) => l.intensity > 0).length
/** Drops the light objects (a scene change keeps them; this is for a full reset). */
export function resetLanterns(): void { for (const l of lights) l.destroy(); lights = []; all_ = [] }
