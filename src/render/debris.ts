// The burst of leaves and wood when the ship tears a palm down (Q222): two short-lived ParticleEmitter3D (the engine destroys
// each when its last particle is gone). Green leaves from the crown, brown splinters from the trunk.
import { ParticleEmitter3D, hsl, vec3 } from 'littlejsengine'

/** The pirate palm's height (m): the burst's proportions below are tuned for it. */
const PALM_HEIGHT = 4.2

/** `height`: the felled prop's real height (its footprint height x scale, Q249): the leaves burst from the canopy (76 % up, 3.2 m on a pirate palm), the splinters from the lower trunk. `warm`: a burst of invisible specks at the ship at load, so the first real one costs nothing extra to set up. */
export function palmDebris(x: number, y: number, z: number, warm = false, height = PALM_HEIGHT): void {
  const k = warm ? 0.001 : 1
  const crown = height * 0.76, trunk = height * 0.19, size = Math.min(2, Math.max(1, height / PALM_HEIGHT)) // a big tree's canopy is wider
  const leaf = hsl(0.28, 0.6, 0.4), leafB = hsl(0.2, 0.55, 0.35), leafEnd = hsl(0.22, 0.5, 0.3, 0)
  const wood = hsl(0.08, 0.5, 0.3), woodB = hsl(0.07, 0.4, 0.2), woodEnd = hsl(0.07, 0.4, 0.2, 0)
  // (pos, emitSize, emitTime, emitRate, coneAngle, tile, colours..., particleTime, sizeStart, sizeEnd, speed, damping, gravity, fadeRate, randomness)
  new ParticleEmitter3D(vec3(x, y + crown, z), 1.6 * size, 0.1, 260, Math.PI, undefined, leaf, leafB, leafEnd, leafEnd, 1.4, 0.45 * k, 0.25 * k, 0.12, 0.96, -0.006, 0.4, 0.4)
  new ParticleEmitter3D(vec3(x, y + trunk, z), 0.8 * size, 0.1, 160, Math.PI, undefined, wood, woodB, woodEnd, woodEnd, 1.1, 0.25 * k, 0.12 * k, 0.14, 0.96, -0.009, 0.3, 0.4)
}

/** Q772 S4: the chips of stone a piece of the pirate base throws up as it lands (`size` ~ the piece's bulk, 0.5..2): grey and tan specks, quick and low. */
export function stoneChips(x: number, y: number, z: number, size = 1): void {
  const a = hsl(0.1, 0.12, 0.5), b = hsl(0.09, 0.2, 0.36), end = hsl(0.09, 0.15, 0.4, 0)
  new ParticleEmitter3D(vec3(x, y + 0.4, z), 0.9 * size, 0.08, Math.round(120 * size), Math.PI, undefined, a, b, end, end, 1.0, 0.22, 0.1, 0.1, 0.95, -0.008, 0.4, 0.4)
}
