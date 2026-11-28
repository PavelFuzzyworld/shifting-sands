// Q558 S3: a struck singing bowl (the storm's music, src/audio/stormMusic.ts). Inharmonic partials, each a slightly detuned PAIR of sines (they beat, as a real bowl wobbles), a soft strike and a long decay,
// higher partials dying sooner. The numbers are pure (tested, and rendered to a WAV by tools/bowl-check.mjs); `strikeBowl` only plays them.
import { TUNING } from '../sim/tuning.ts'

export interface BowlPartial { freq: number; gain: number; /** seconds to fall to silence */ life: number; /** Hz between the pair */ beat: number }
const RATIOS = [1, 2.83, 5.42, 8.9] as const
const LEVELS = [1, 0.5, 0.22, 0.08] as const
const LIFE = [1, 0.7, 0.45, 0.28] as const // (x the bowl's life)
const BEATS = [0.4, 0.9, 1.4, 2] as const
/** Seconds the strike takes to reach full (soft, not a click). */
export const BOWL_ATTACK = 0.05
/** The level (x peak) at the end of a partial's life: -60 dB. */
export const BOWL_FLOOR = 1e-3
/** Seconds after the strike until the fundamental (the longest partial) has fallen ~40 dB: a bowl counts as still ringing (voice cap) only until then. */
export const bowlAudible = (life: number): number => BOWL_ATTACK + life * Math.log(0.01) / Math.log(BOWL_FLOOR)

/** The partials of a bowl struck at f0 Hz with peak `gain` and total `life` s (the fundamental's). Partials above 12 kHz are left out. */
export function bowlPartials(f0: number, gain: number, life: number): BowlPartial[] {
  const out: BowlPartial[] = []
  RATIOS.forEach((r, i) => { if (f0 * r < 12000) out.push({ freq: f0 * r, gain: gain * LEVELS[i]! / 2, life: life * LIFE[i]!, beat: BEATS[i]! }) }) // (/2: two sines each)
  return out
}
/** The envelope of one partial at t s after the strike: a linear attack, then exponential down to -60 dB at `life`. */
export function bowlEnv(p: BowlPartial, t: number): number {
  if (t <= 0 || t >= BOWL_ATTACK + p.life) return 0
  if (t < BOWL_ATTACK) return p.gain * (t / BOWL_ATTACK)
  return p.gain * Math.pow(BOWL_FLOOR, (t - BOWL_ATTACK) / p.life)
}

/** Plays one strike into `dest` at ctx time `at`; stops and disconnects every oscillator when it has died away. Returns the ctx time it stops being counted as ringing (-40 dB). */
export function strikeBowl(c: BaseAudioContext, dest: AudioNode, f0: number, gain: number, at: number, life = TUNING.stormLook.bowlLife): number {
  const end = at + bowlAudible(life)
  for (const p of bowlPartials(f0, gain, life)) {
    const g = c.createGain(); g.gain.setValueAtTime(0, at); g.gain.linearRampToValueAtTime(p.gain, at + BOWL_ATTACK)
    g.gain.exponentialRampToValueAtTime(BOWL_FLOOR * p.gain, at + BOWL_ATTACK + p.life)
    g.connect(dest)
    const oscs: OscillatorNode[] = [p.freq, p.freq + p.beat].map((f) => { const o = c.createOscillator(); o.type = 'sine'; o.frequency.value = f; o.connect(g); o.start(at); o.stop(at + BOWL_ATTACK + p.life + 0.05); return o })
    oscs[0]!.onended = () => { for (const o of oscs) o.disconnect(); g.disconnect() }
  }
  return end
}
