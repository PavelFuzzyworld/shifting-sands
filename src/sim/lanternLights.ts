// The real point light of a village (Pavel, 2026-11-10: "the lights in a village keep changing as I sail around it"; Q218: one light per
// village, not four, to leave engine light slots free). One Light3D hangs over the village centre, never moves, and only its brightness changes, smoothly with the
// distance from the ship to the village; the lantern glow billboards sell the rest. Pure: no engine, no DOM.
import { TUNING } from './tuning.ts'

export interface Lamp { x: number; y: number; z: number }
export interface LampVillage { cx: number; cz: number; lanterns: readonly Lamp[]; /** The height the light hangs from (a village's structural lanterns); the mean of `lanterns` when absent. */ lightY?: number }

/** The engine allows 8 real Light3D in all (RENDER3D_MAX_LIGHTS). Villages use one each, for the nearest LIGHT_SLOTS_VILLAGE villages; the ship's three lanterns take LIGHT_SLOTS_SHIP (3, below), the nearest NPC vessel LIGHT_SLOTS_NPC (1); the nearest lighthouse's one lamp light LIGHT_SLOTS_LIGHTHOUSE (1); the last one, once reserved for pirates (never built: they have no Light3D), is the ridden train's headlamp pool LIGHT_SLOTS_TRAIN (Q641, 2026-11-23). Torches have no Light3D. */
export const ENGINE_LIGHT_SLOTS = 8
export const LIGHT_SLOTS_VILLAGE = 2
/** The ship's three lanterns (Q216: bow, middle, stern, on the centre line): 3 more slots. Village 2 + ship 3 = 5 used. */
export const LIGHT_SLOTS_SHIP = 3
/** The nearest NPC vessel's one real light (Q267, src/render/vesselLights.ts). Village 2 + ship 3 + NPC 1 = 6 used. */
export const LIGHT_SLOTS_NPC = 1
/** The nearest lit lighthouse's one real light (Q268, src/render/lighthouses.ts): 2 + 3 + 1 + 1 = 7 used. */
export const LIGHT_SLOTS_LIGHTHOUSE = 1
/** Q641 (Pavel 2026-11-23, "yes please" to a real light ahead of the train you ride): the ridden train's headlamp pool on the sand ahead (src/render/trains.ts): 2 + 3 + 1 + 1 + 1 = all 8. Only while riding a train at night. */
export const LIGHT_SLOTS_TRAIN = 1

/** Where a village's one real light hangs: over its centre (x, z), at the mean height of its structural lanterns (`lightY`, else of all lanterns) plus `lift` metres. */
export function villageLightPos(v: LampVillage, lift = 6): Lamp {
  const y = v.lightY ?? (v.lanterns.length ? v.lanterns.reduce((s, l) => s + l.y, 0) / v.lanterns.length : 0)
  return { x: v.cx, y: y + lift, z: v.cz }
}

/** How much of a village's light shows at `dist` metres from its centre: 1 inside `lightFull`, 0 beyond `lightFar`, a smooth fall in between (monotone). */
export function distanceLevel(dist: number): number {
  const L = TUNING.lantern
  const t = Math.max(0, Math.min(1, (L.lightFar - dist) / (L.lightFar - L.lightFull)))
  return t * t * (3 - 2 * t)
}

/** The villages that have light now, nearest first, each with its distance level (> 0). At most `max` (LIGHT_SLOTS_VILLAGE = 2: two villages cross-fading use 2 Light3D). */
export function litVillages<T extends LampVillage>(villages: readonly T[], x: number, z: number, max = LIGHT_SLOTS_VILLAGE): { village: T; level: number }[] {
  const out: { village: T; level: number }[] = []
  for (const v of villages) {
    const level = distanceLevel(Math.hypot(v.cx - x, v.cz - z))
    if (level > 0) out.push({ village: v, level })
  }
  out.sort((a, b) => b.level - a.level)
  return out.slice(0, max)
}
