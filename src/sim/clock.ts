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
