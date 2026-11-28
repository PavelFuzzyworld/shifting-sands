// Q589 (Pavel 2026-11-22: "storms bring in the drums": add drums to the soundtrack and bring them up when a storm is approaching). While a moving dust storm is on its way to the
// ship, drums come in on the MUSIC bus (they are music: Music off = silent), louder, busier and a little faster the closer the storm is; at the storm's wall they hand over to the
// singing bowls and the drone of Q558 S3 (src/audio/stormMusic.ts) and fall silent inside. Synthesised (a pitched-down sine body and a short noise slap), so the live synth and the
// recorded fallback both get them and nothing is shipped. The decisions are pure (`stormApproach`, `drumLevel`, `drumHits`, `drumBpm`, `drumVoice`, tested); `createStormDrums` plays them.
import { TUNING } from '../sim/tuning.ts'

const clamp01 = (v: number): number => Math.max(0, Math.min(1, v))

/** How near a storm is, 0..1, from the seconds until it reaches the ship (`stormArrival`; Infinity = none on its way): 0 at TUNING.stormLook.drumLead s or more, 1 when it is here. */
export const stormApproach = (arrival: number): number => (Number.isFinite(arrival) ? clamp01(1 - arrival / TUNING.stormLook.drumLead) : 0)
/** The drums' level 0..1: the approach, faded out as the storm's own strength at the ship rises to TUNING.stormLook.drumHandover (inside, the bowls play instead). */
export const drumLevel = (approach: number, strength: number): number => clamp01(approach) * (1 - clamp01(strength / TUNING.stormLook.drumHandover))
/** Under this level nothing plays (and the pattern starts again from the bar's first beat next time). */
export const DRUM_MIN = 0.02
/** Beats per minute at level l: TUNING.stormLook.drumBpm[0] far off .. [1] at the wall. */
export const drumBpm = (l: number): number => { const [a, b] = TUNING.stormLook.drumBpm; return a + (b - a) * clamp01(l) }
/** Steps per bar (eighth notes of a 4/4 bar). */
export const DRUM_STEPS = 8

export type DrumKind = 'low' | 'high'
export interface DrumHit { kind: DrumKind; gain: number }
/** The hits on step `i` (0..7, eighths) of the bar at level l: far off one low beat a bar, then the half bar and a pick-up, then high answers on 2 and 4, then ghost notes; each gain x the level's loudness. */
export function drumHits(i: number, l: number): DrumHit[] {
  if (l < DRUM_MIN) return []
  const out: DrumHit[] = [], loud = TUNING.stormLook.drum * (0.35 + 0.65 * clamp01(l)), step = ((i % DRUM_STEPS) + DRUM_STEPS) % DRUM_STEPS
  const add = (kind: DrumKind, g: number): void => { out.push({ kind, gain: loud * g }) }
  if (step === 0) add('low', 1)
  if (l >= 0.3 && step === 4) add('low', 0.8)
  if (l >= 0.3 && step === 7) add('low', 0.45)
  if (l >= 0.55 && (step === 2 || step === 6)) add('high', 0.6)
  if (l >= 0.8 && (step === 3 || step === 5)) add('high', 0.28)
  return out
}

/** One drum's sound: the body's pitch falls from `f0` to `f1` Hz over `drop` s and dies over `life` s; a noise slap (band-passed at `slapFreq`) of `slapLife` s at `slap` x the gain. */
export interface DrumVoice { f0: number; f1: number; drop: number; life: number; slap: number; slapFreq: number; slapLife: number }
export const drumVoice = (kind: DrumKind): DrumVoice => (kind === 'low' ? { f0: 96, f1: 52, drop: 0.14, life: 0.9, slap: 0.35, slapFreq: 900, slapLife: 0.05 } : { f0: 190, f1: 128, drop: 0.08, life: 0.4, slap: 0.5, slapFreq: 1800, slapLife: 0.035 })

export interface StormDrums {
  /** Every frame: the drums' level (`drumLevel`; 0 = none) and the frame's seconds. */
  update(level: number, dt: number): void
}
/** `dest` = the music bus; `noise` = a looping white-noise buffer (the engine's). Hits are scheduled a little ahead on the context's clock, so the beat stays steady when frames stutter. */
export function createStormDrums(c: AudioContext, dest: AudioNode, noise: () => AudioBuffer | undefined): StormDrums {
  let next = -1, step = 0, lv = 0
  const hit = (h: DrumHit, at: number): void => {
    const v = drumVoice(h.kind), end = at + v.life + 0.05
    const g = c.createGain(); g.gain.setValueAtTime(0, at); g.gain.linearRampToValueAtTime(h.gain, at + 0.004); g.gain.exponentialRampToValueAtTime(h.gain * 1e-3, at + v.life); g.connect(dest)
    const o = c.createOscillator(); o.type = 'sine'; o.frequency.setValueAtTime(v.f0, at); o.frequency.exponentialRampToValueAtTime(v.f1, at + v.drop); o.connect(g); o.start(at); o.stop(end)
    const nb = noise()
    let src: AudioBufferSourceNode | undefined, sg: GainNode | undefined, bp: BiquadFilterNode | undefined
    if (nb) {
      src = c.createBufferSource(); src.buffer = nb
      bp = c.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = v.slapFreq; bp.Q.value = 0.9
      sg = c.createGain(); sg.gain.setValueAtTime(h.gain * v.slap, at); sg.gain.exponentialRampToValueAtTime(h.gain * v.slap * 1e-3, at + v.slapLife)
      src.connect(bp); bp.connect(sg); sg.connect(dest); src.start(at, Math.random() * 1.5); src.stop(at + v.slapLife + 0.02)
    }
    o.onended = () => { o.disconnect(); g.disconnect(); src?.disconnect(); bp?.disconnect(); sg?.disconnect() }
  }
  return {
    update(level, dt) {
      const now = c.currentTime
      lv += (level - lv) * Math.min(1, dt / TUNING.stormLook.musicFade) // (eased, so a storm turning away fades the drums out rather than cutting them)
      if (lv < DRUM_MIN) { next = -1; step = 0; return }
      if (next < now) next = now + 0.05
      while (next < now + 0.2) { // (look ahead 0.2 s)
        for (const h of drumHits(step, lv)) hit(h, next)
        next += 60 / drumBpm(lv) / 2; step = (step + 1) % DRUM_STEPS
      }
    },
  }
}
