// Q791 (Pavel 2026-11-29: "it took me forever to figure out that i had the 'pirates ignore me' mode set last time"): the dev build's always-visible list of the debug MODES that are on right now (state that stays on until toggled, not held keys). PURE; src/main.ts draws `devModesLabel` bottom left, in local runs only.
export interface DevModes {
  /** L1 + Options: pirates leave you alone (`piratePeace`). */
  piratePeace?: boolean
  /** L1 + L2: the attack mode (Q790). */
  attack?: boolean
  /** L1 + touchpad / M: the maps fully revealed (Q565). */
  mapReveal?: boolean
  /** L1 + Cross / B: time frozen. */
  frozen?: boolean
  /** L1 + R1 / J: the story flag `baseDestroyed` (Q794 groundwork). */
  baseDestroyed?: boolean
  /** ?utopia: the perfect world. */
  utopia?: boolean
}
/** The short names of the modes that are on, in a fixed order. */
export function activeDevModes(m: DevModes): string[] {
  const out: string[] = []
  if (m.piratePeace) out.push('pirates ignore you')
  if (m.attack) out.push('attack (invincible, one shot wipes a part)')
  if (m.mapReveal) out.push('maps revealed')
  if (m.frozen) out.push('time frozen')
  if (m.baseDestroyed) out.push('pirate base destroyed')
  if (m.utopia) out.push('utopia')
  return out
}
/** "DEV: pirates ignore you · attack ..." or undefined when nothing is on. */
export function devModesLabel(m: DevModes): string | undefined {
  const a = activeDevModes(m)
  return a.length ? `DEV: ${a.join(' · ')}` : undefined
}
