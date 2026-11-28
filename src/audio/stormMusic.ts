// Q558 S3 (Pavel, 2026-11-27): inside a dust storm the music changes: struck singing bowls and a low drone, on the MUSIC bus (they are music: Music off = silent); the normal music (playlist + live synth) ducks to
// TUNING.stormLook.duck by the storm's strength and returns when it has passed. The decisions are pure (`stormMusicStep`, `duckGain`, tested); `createStormMusic` plays them. The roar stays SOUND (mix.ts).
import { TUNING } from '../sim/tuning.ts'
import { strikeBowl } from './bowl.ts'

/** Bowl pitches (Hz): a D major pentatonic, low-mid (D3 E3 F#3 A3 B3 D4 and A2). */
export const BOWL_PITCHES = [110, 146.83, 164.81, 185, 220, 246.94, 293.66] as const
/** Under this strength nothing strikes (the wall's edge is silent). */
export const STORM_MUSIC_MIN = 0.03

const clamp01 = (v: number): number => Math.max(0, Math.min(1, v))

/** What the normal music is multiplied by at storm strength s: 1 outside, TUNING.stormLook.duck at 1, linear between. */
export const duckGain = (s: number): number => 1 + (TUNING.stormLook.duck - 1) * clamp01(s)

export interface StormMusicState { wait: number; last: number }
export const newStormMusic = (): StormMusicState => ({ wait: -1, last: -1 })
/** Seconds to the next strike for strength s: gapMax at 0 .. gapMin at 1, x 0.7..1.3 by `r` (0..1). */
export const bowlGap = (s: number, r: number): number => (TUNING.stormLook.bowlGapMax + (TUNING.stormLook.bowlGapMin - TUNING.stormLook.bowlGapMax) * clamp01(s)) * (0.7 + 0.6 * r)
/** A bowl's peak gain at strength s (louder deeper in; `r` 0..1 varies it). */
export const bowlLoudness = (s: number, r: number): number => TUNING.stormLook.bowl * (0.4 + 0.6 * clamp01(s)) * (0.7 + 0.3 * r)

export interface Strike { freq: number; gain: number }
/** One step of dt seconds: the strike to play now, if any (`ringing` = bowls still sounding; none past TUNING.stormLook.bowlMax). Strength under the minimum resets (the next storm starts with a short wait). `rand` is 0..1. */
export function stormMusicStep(st: StormMusicState, s: number, dt: number, ringing: number, rand: () => number): Strike | null {
  if (s < STORM_MUSIC_MIN) { st.wait = -1; return null }
  if (st.wait < 0) { st.wait = 1 + 2 * rand(); return null } // (first strike 1-3 s after entering)
  st.wait -= dt
  if (st.wait > 0) return null
  st.wait = bowlGap(s, rand())
  if (ringing >= TUNING.stormLook.bowlMax) return null
  let i = Math.floor(rand() * BOWL_PITCHES.length) % BOWL_PITCHES.length
  if (i === st.last) i = (i + 1) % BOWL_PITCHES.length
  st.last = i
  return { freq: BOWL_PITCHES[i]!, gain: bowlLoudness(s, rand()) }
}

export interface StormMusic {
  /** Every frame: the storm strength at the ship (0 = none) and the frame's seconds. */
  update(strength: number, dt: number): void
  dispose(): void
}
/** `dest` = the music bus (the bowls and drone go straight into it, not through the duck). Nothing runs (no nodes) while there is no storm. */
export function createStormMusic(c: AudioContext, dest: AudioNode, rand: () => number = Math.random): StormMusic {
  const st = newStormMusic()
  const ends: number[] = []
  let drone: { gain: GainNode; oscs: OscillatorNode[] } | undefined, offAt = -1 // (offAt: when the drone has faded out and is torn down; -1 = not leaving)
  const stopDrone = (): void => { if (!drone) return; for (const o of drone.oscs) { try { o.stop() } catch { /* already stopped */ } o.disconnect() } drone.gain.disconnect(); drone = undefined }
  const startDrone = (): void => {
    const gain = c.createGain(); gain.gain.value = 0
    const lp = c.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 220
    const oscs = [[1, 'sine', 0], [2.003, 'sine', 0.35], [0.997, 'triangle', 0.5]].map(([m, type, lv]) => { const o = c.createOscillator(); o.type = type as OscillatorType; o.frequency.value = TUNING.stormLook.droneFreq * (m as number); const g = c.createGain(); g.gain.value = lv === 0 ? 1 : (lv as number); o.connect(g); g.connect(lp); o.start(); return o })
    lp.connect(gain); gain.connect(dest)
    drone = { gain, oscs }
  }
  return {
    update(strength, dt) {
      const now = c.currentTime
      while (ends.length && ends[0]! <= now) ends.shift()
      const s = strength < STORM_MUSIC_MIN ? 0 : strength
      if (s > 0 && !drone) startDrone()
      if (drone) {
        if (s > 0) offAt = -1; else if (offAt < 0) offAt = now + 5 * (TUNING.stormLook.musicFade / 3)
        const target = TUNING.stormLook.drone * s
        drone.gain.gain.setTargetAtTime(target, now, TUNING.stormLook.musicFade / 3)
        if (s === 0 && now >= offAt) { stopDrone(); offAt = -1 }
      }
      const k = stormMusicStep(st, s, dt, ends.length, rand)
      if (k) ends.push(strikeBowl(c, dest, k.freq, k.gain, now + 0.02))
    },
    dispose() { stopDrone() },
  }
}
