// Q558 S5 / Q452 (Pavel, 2026-11-27: "a crackle sound" when a strike's ring appears, then "thunder"; thunder counts as SOUND): the lightning's sounds as PURE lists of noise bursts, played by src/audio/engine.ts `strike` through the
// world's master (so Sound off, volume 0 and All sound off silence them). Nothing is a file: filtered noise only.
import { TUNING } from '../sim/tuning.ts'

export type StrikeSound = 'crackle' | 'thunder'
/** One filtered noise burst: `at` s after the cue, lasting `ms`, through a `type` filter at `freq` Hz (Q `q`), peaking at `gain`. */
export interface StrikeBurst { at: number; ms: number; type: 'highpass' | 'bandpass' | 'lowpass'; freq: number; q: number; gain: number }

/** How loud a strike `dist` m from the ship is, 0..1: 1 under 60 m, falling to 0 at TUNING.fury.heard m (squared: thunder carries far, but a far one is a mutter). */
export function strikeLevel(dist: number): number {
  const H = TUNING.fury.heard, d = Math.max(0, dist)
  if (d >= H) return 0
  const k = d <= 60 ? 1 : 1 - (d - 60) / (H - 60)
  return k * k
}

/** The cue's bursts at `level` (0..1) from `rnd` (floats in [0, 1)): a crackle = seven short sharp bursts in the first half second (a ring warming up), thunder = a hard crack, then a low roll of two long dark bursts. */
export function strikeBursts(kind: StrikeSound, level: number, rnd: () => number): StrikeBurst[] {
  const g = Math.max(0, Math.min(1, level))
  if (g <= 0) return []
  if (kind === 'crackle') {
    const out: StrikeBurst[] = []
    for (let i = 0; i < 7; i++) out.push({ at: i * 0.06 + rnd() * 0.04, ms: 25 + rnd() * 35, type: 'highpass', freq: 2500 + rnd() * 2500, q: 0.8, gain: 0.16 * g * (0.5 + 0.5 * rnd()) })
    return out
  }
  return [
    { at: 0, ms: 90, type: 'bandpass', freq: 1800, q: 0.9, gain: 0.5 * g },
    { at: 0.04, ms: 1400, type: 'lowpass', freq: 380, q: 0.7, gain: 0.75 * g },
    { at: 0.5, ms: 2600, type: 'lowpass', freq: 160, q: 0.7, gain: 0.7 * g },
    { at: 1.4, ms: 2200, type: 'lowpass', freq: 110, q: 0.6, gain: 0.45 * g },
  ]
}
