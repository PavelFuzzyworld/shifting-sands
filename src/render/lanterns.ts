// Village lanterns (M2 slice 5): every lantern of the villages near the ship is a glow billboard, lit at dusk and night and off by day;
// each village also has ONE real point light over its centre (wide radius, warm) that lights the walls and the sand, faded smoothly with the ship's distance; only the nearest LIGHT_SLOTS_VILLAGE (2) villages get one, so the other engine light slots stay free for the ship, torches and pirates. Lantern positions come from the villages' layouts (src/sim/village.ts).
import { Color, Light3D, hsl, render3D, vec2, vec3 } from 'littlejsengine'
import { TUNING } from '../sim/tuning.ts'
import { lanternLevel } from '../sim/daylight.ts'
import { LIGHT_SLOTS_VILLAGE, litVillages, villageLightPos, type LampVillage } from '../sim/lanternLights.ts'
import { glowTexture } from './sky.ts'
import { flushTorches, submitTorches } from './torches.ts'

export interface LanternPoint { x: number; y: number; z: number; /** Where a wall torch's stick is fixed (src/render/wallTorches.ts). */ stick?: { x: number; y: number; z: number } }

const WARM = hsl(0.09, 0.9, 0.6)
let lights: Light3D[] = []
let all_: readonly LanternPoint[] = []
let level = 0
const posTmp = vec3(), colTmp = new Color(1, 0.62, 0.28, 1) // scratch, reused every frame

/** Call every frame with the alive villages, the ship's position and the night factor. Each of the two nearest villages has one real light over its centre, faded with the ship's distance (src/sim/lanternLights.ts); LIGHT_SLOTS_VILLAGE Light3D in all. */
export function updateLanterns(all: readonly LanternPoint[], villages: readonly LampVillage[], x: number, z: number, night: number): void {
  const L = TUNING.lantern
  level = lanternLevel(night)
  while (lights.length < LIGHT_SLOTS_VILLAGE) lights.push(new Light3D(vec3(0, 0, 0), L.lightRadius, WARM, 0))
  let slot = 0
  if (level > 0) {
    for (const { village, level: near } of litVillages(villages, x, z)) {
      const p = villageLightPos(village), light = lights[slot++]!
      light.pos3D = vec3(p.x, p.y, p.z)
      light.radius = L.lightRadius
      light.intensity = L.lightIntensity * level * near
    }
  }
  for (; slot < lights.length; slot++) lights[slot]!.intensity = 0
  all_ = all
  submitTorches('village', all, level, 0.4)
}

/** Draw every lantern's glow (call from render3D.onRenderTransparent). `t` is seconds, for the flicker. */
export function drawLanterns(t: number): void {
  flushTorches() // the real flames (every source has submitted by now)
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
      const lv = level
      if (lv <= 0.001) continue
      colTmp.a = Math.min(1, lv * fade * flicker)
      posTmp.set(l.x, l.y + 0.5, l.z)
      render3D.drawBillboard(posTmp, size, tex, colTmp)
    }
  } finally {
    render3D.additive = was
  }
}

/** The lights, for tests / debugging: how many are on. */
export const lightsOn = (): number => { let n = 0; for (const l of lights) if (l.intensity > 0) n++; return n }
/** Drops the light objects (a scene change keeps them; this is for a full reset). */
export function resetLanterns(): void { for (const l of lights) l.destroy(); lights = []; all_ = [] }
