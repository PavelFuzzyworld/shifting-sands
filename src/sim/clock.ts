// Day/night clock. `t` is seconds since run start.
import { TUNING } from './tuning.ts'

export type Phase = 'dawn' | 'day' | 'dusk' | 'night'

export function dayOf(t: number): number {
  return Math.floor(t / TUNING.day.length) + 1
}

/** Seconds into the current day, 0..dayLength. */
export function timeOfDay(t: number): number {
  return t - (dayOf(t) - 1) * TUNING.day.length
}

export function phaseOf(t: number): Phase {
  const s = timeOfDay(t)
  const d = TUNING.day
  if (s < d.dawnEnd) return 'dawn'
  if (s < d.duskStart) return 'day'
  if (s < d.nightStart) return 'dusk'
  return 'night'
}

export function isNight(t: number): boolean {
  return phaseOf(t) === 'night'
}

/** The HUD's words for the time of day (Pavel, 2026-11-16: "remove the accurate time from the hud and replace it instead with a text description, like dusk"): the four phases, with the day split into
 *  morning / midday / afternoon (thirds of the time between dawn and dusk) and the night into evening (its first quarter) and night. The words live in src/content/clock.ts. */
export type TimeWords = 'dawn' | 'morning' | 'midday' | 'afternoon' | 'dusk' | 'evening' | 'night'
export function timeWords(t: number): TimeWords {
  const s = timeOfDay(t), d = TUNING.day, p = phaseOf(t)
  if (p === 'day') { const f = (s - d.dawnEnd) / (d.duskStart - d.dawnEnd); return f < 1 / 3 ? 'morning' : f < 2 / 3 ? 'midday' : 'afternoon' }
  if (p === 'night') return (s - d.nightStart) / (d.length - d.nightStart) < 0.25 ? 'evening' : 'night'
  return p
}
