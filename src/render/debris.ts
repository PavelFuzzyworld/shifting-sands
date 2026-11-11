// The burst of leaves and wood when the ship tears a palm down (Q222): two short-lived ParticleEmitter3D (the engine destroys
// each when its last particle is gone). Green leaves from the crown, brown splinters from the trunk.
import { ParticleEmitter3D, hsl, vec3 } from 'littlejsengine'

/** `warm`: a burst of invisible specks at the ship at load, so the first real one costs nothing extra to set up. */
export function palmDebris(x: number, y: number, z: number, warm = false): void {
  const k = warm ? 0.001 : 1
  const leaf = hsl(0.28, 0.6, 0.4), leafB = hsl(0.2, 0.55, 0.35), leafEnd = hsl(0.22, 0.5, 0.3, 0)
  const wood = hsl(0.08, 0.5, 0.3), woodB = hsl(0.07, 0.4, 0.2), woodEnd = hsl(0.07, 0.4, 0.2, 0)
  // (pos, emitSize, emitTime, emitRate, coneAngle, tile, colours..., particleTime, sizeStart, sizeEnd, speed, damping, gravity, fadeRate, randomness)
  new ParticleEmitter3D(vec3(x, y + 3.2, z), 1.6, 0.1, 260, Math.PI, undefined, leaf, leafB, leafEnd, leafEnd, 1.4, 0.45 * k, 0.25 * k, 0.12, 0.96, -0.006, 0.4, 0.4)
  new ParticleEmitter3D(vec3(x, y + 0.8, z), 0.8, 0.1, 160, Math.PI, undefined, wood, woodB, woodEnd, woodEnd, 1.1, 0.25 * k, 0.12 * k, 0.14, 0.96, -0.009, 0.3, 0.4)
}
