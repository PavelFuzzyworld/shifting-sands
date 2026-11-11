// Which lanterns are real point lights (Pavel, 2026-11-10: "the lights in a village keep changing as I sail around it"). The real lights
// of a village are a FIXED set chosen once from its layout, whatever the ship does; only their brightness changes, smoothly with the
// distance from the ship to the village. Pure: no engine, no DOM.
import { TUNING } from './tuning.ts'

export interface Lamp { x: number; y: number; z: number }
export interface LampVillage { cx: number; cz: number; lanterns: readonly Lamp[] }

/** The `n` lanterns of a village that are real lights: spread out as far as they go (farthest-point sampling, starting from the lantern farthest from the centre; ties go to the lower index). Depends on the village alone, never on the ship. */
export function lightSet<T extends Lamp>(lanterns: readonly T[], cx: number, cz: number, n = TUNING.lantern.maxLights): T[] {
  if (lanterns.length <= n) return [...lanterns]
  const d2 = (a: Lamp, b: Lamp): number => (a.x - b.x) ** 2 + (a.z - b.z) ** 2
  let first = 0
  for (let i = 1; i < lanterns.length; i++) if (d2(lanterns[i]!, { x: cx, y: 0, z: cz }) > d2(lanterns[first]!, { x: cx, y: 0, z: cz }) + 1e-9) first = i
  const out = [lanterns[first]!]
  while (out.length < n) {
    let best = -1, bestD = -1
    for (let i = 0; i < lanterns.length; i++) {
      if (out.includes(lanterns[i]!)) continue
      const d = Math.min(...out.map((o) => d2(lanterns[i]!, o)))
      if (d > bestD + 1e-9) { bestD = d; best = i }
    }
    out.push(lanterns[best]!)
  }
  return out
}

/** How much of a village's light shows at `dist` metres from its centre: 1 inside `lightFull`, 0 beyond `lightFar`, a smooth fall in between (monotone). */
export function distanceLevel(dist: number): number {
  const L = TUNING.lantern
  const t = Math.max(0, Math.min(1, (L.lightFar - dist) / (L.lightFar - L.lightFull)))
  return t * t * (3 - 2 * t)
}

/** The villages that have light now, nearest first, each with its distance level (> 0). At most `max` (2 by default: two villages cross-fading use 2 x maxLights <= 8 Light3D in all). */
export function litVillages<T extends LampVillage>(villages: readonly T[], x: number, z: number, max = 2): { village: T; level: number }[] {
  const out: { village: T; level: number }[] = []
  for (const v of villages) {
    const level = distanceLevel(Math.hypot(v.cx - x, v.cz - z))
    if (level > 0) out.push({ village: v, level })
  }
  out.sort((a, b) => b.level - a.level)
  return out.slice(0, max)
}
