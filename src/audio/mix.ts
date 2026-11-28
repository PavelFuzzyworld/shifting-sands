// Audio v1 (Q195): the pure mapping from the sim to the voices' gains and pitches. No WebAudio here (src/audio/engine.ts plays it), so it is tested
// (test/audioMix.test.ts). Gains are 0..1 before the master; frequencies in Hz. Tunables: TUNING.audio.
import type { MusicEngineMode } from '../sim/musicEngine.ts'
import { TUNING } from '../sim/tuning.ts'

export interface AudioIn {
  /** Ship speed (m/s). */
  speed: number
  /** Sideways speed (m/s), as in shipHaptics. */
  slip: number
  /** 0 flat .. 1 steep face, as in shipHaptics. */
  rough: number
  /** 0..1 brake. */
  brake: number
  /** Speed along an obstacle being scraped (ShipState.scrape; 0 = no contact). */
  scrape: number
  /** Dust in the air 0..1 (the weather's dust, src/sim/dust.ts). */
  dust: number
  /** Gust strength 0..1 at the ship. */
  gust: number
  /** 0..1 throttle. */
  throttle: number
  /** Distance (m) to the nearest train of the Ridge Line (Q260), undefined / Infinity = none: the rumble is audible within 200 m. */
  trainDist?: number
  /** Q558 S1: the dust storm's strength 0..1 at the ship (0 / undefined = none): the roar of its wind. It counts as SOUND, not music: the master gain (Sound off, paused, the map open) and docking at a village (`quietWorld`) silence it; a frozen targeting panel does not (it is the world's voice, like the wind). */
  storm?: number
}
export interface Voice { gain: number; freq: number }
export interface AudioMix { wind: Voice; hiss: Voice; scrape: Voice; engine: Voice; train: Voice; roar: Voice }
/** How far (m) a train's rumble carries. */
export const TRAIN_HEARD = 200
export interface ThumpEvent { gain: number; f0: number; f1: number; ms: number }

const clamp01 = (v: number): number => Math.max(0, Math.min(1, v))
const mix = (a: number, b: number, t: number): number => a + (b - a) * t

/** Q558 S1 (Pavel, 2026-11-27: "a roaring wind"): the storm's roar by strength 0..1: gain = roar x strength^1.5 (it builds as the wall arrives and is full only deep inside), its low-pass opens from roarFreqLow to roarFreqHigh Hz with the strength. Strength 0 = silent (the mix is then the old one). */
export function stormRoar(storm: number): Voice {
  const K = TUNING.stormLook, s = clamp01(storm)
  return { gain: clamp01(K.roar * s ** 1.5), freq: mix(K.roarFreqLow, K.roarFreqHigh, s) }
}

/** The continuous voices for one frame. */
export function audioMix(i: AudioIn): AudioMix {
  const A = TUNING.audio
  const sp = clamp01(i.speed / A.hissFull), sc = clamp01(i.scrape / A.scrapeFull)
  return {
    wind: { gain: clamp01(A.wind * (0.5 + 0.5 * i.gust) + A.windDust * i.dust), freq: mix(A.windFreqLow, A.windFreqHigh, 0.5 * i.gust + 0.5 * i.dust) },
    hiss: { gain: clamp01(A.hiss * sp ** 1.3 * (0.7 + 0.5 * i.rough) * (1 + 0.5 * i.brake)), freq: mix(A.hissFreqLow, A.hissFreqHigh, sp) },
    scrape: { gain: i.scrape < 0.3 ? 0 : clamp01(A.scrape * sc), freq: A.scrapeFreq * (0.8 + 0.4 * sc) },
    engine: { gain: clamp01(A.engine * (0.3 + 0.7 * i.throttle)), freq: 45 + 50 * sp },
    train: { gain: clamp01(A.train * clamp01(1 - (i.trainDist ?? Infinity) / TRAIN_HEARD)), freq: 140 }, // (Q260: a low rumble by distance, at 0 until it is tuned)
    roar: stormRoar(i.storm ?? 0),
  }
}

/** Pavel, 2026-11-20: while the world is FROZEN (the targeting panel, a scene that stops time) the ship's own voices (sand hiss, scrape, engine) fade out over TUNING.audio.frozenFade s and fade back in when time runs again; the wind and the train are the world's and stay. `quiet` is 1 = full, 0 = silent. */
export function stepQuiet(quiet: number, frozen: boolean, dt: number): number {
  const step = dt / Math.max(0.01, TUNING.audio.frozenFade)
  return frozen ? Math.max(0, quiet - step) : Math.min(1, quiet + step)
}
/** The mix with the ship's own voices scaled by `quiet` (stepQuiet). */
/** Q541 (Pavel, 2026-11-21: "the sand buzz sound should stop while docked at a village"): docked, everything outside the village is frozen, so the world's own voices (the wind and dust, the train) fade out too, with the same fade as `stepQuiet`. */
export const quietWorld = (m: AudioMix, quiet: number): AudioMix => (quiet >= 1 ? m : { ...m, wind: { ...m.wind, gain: m.wind.gain * quiet }, train: { ...m.train, gain: m.train.gain * quiet }, roar: { ...m.roar, gain: m.roar.gain * quiet } })
export const quietShip = (m: AudioMix, quiet: number): AudioMix => (quiet >= 1 ? m : { ...m, hiss: { ...m.hiss, gain: m.hiss.gain * quiet }, scrape: { ...m.scrape, gain: m.scrape.gain * quiet }, engine: { ...m.engine, gain: m.engine.gain * quiet } })

/** A hit: null under thumpMin m/s or within thumpGap s of the last one (`state.lastT`, scene time); else a low sine drop plus a clunk, louder and longer for a harder hit. Muting is the master gain's job. */
export function thumpFor(impact: number, now: number, state: { lastT: number }): ThumpEvent | null {
  const A = TUNING.audio
  if (impact < A.thumpMin || now - state.lastT < A.thumpGap) return null
  state.lastT = now
  const k = Math.min(1, impact / A.thumpFull)
  return { gain: A.thump * (0.35 + 0.65 * k), f0: 140 - 50 * k, f1: 38, ms: 180 + 220 * k }
}

/** A palm torn down: a crunch with its own 0.15 s gap (like shipHaptics crunchPulse), so a hit and a felled palm can both be heard. */
export function crunchFor(now: number, state: { lastT: number }): { gain: number } | null {
  if (now - state.lastT < 0.15) return null
  state.lastT = now
  return { gain: TUNING.audio.crunch }
}

/** The master gain: 0 when sound is off, the tab is hidden, the game is paused or the map is open (world sounds stop); else the perceptual curve (volume / 100) squared. */
export function masterGain(s: { soundOn: boolean; soundVolume: number; allSound?: boolean }, paused: boolean, mapOpen: boolean, hidden: boolean): number {
  if (s.allSound === false || !s.soundOn || hidden || paused || mapOpen) return 0
  return TUNING.audio.master * (clamp01(s.soundVolume / 100)) ** 2
}

/** The playlist (Q350 first step): the track after `cur` in `order`, wrapping round to the first; the first when `cur` is null or not in the list. */
export function nextTrack(order: readonly string[], cur: string | null): string {
  const i = cur === null ? -1 : order.indexOf(cur)
  return order[(i + 1) % order.length] ?? cur ?? '' // ('' only for an empty list)
}

/** The playlist with pieces switched off (Pavel, 2026-11-18): the first ENABLED track after `cur` in `order` (wrapping round; `cur` itself last, so one enabled piece loops); null when every piece is off. */
export function nextEnabledTrack(order: readonly string[], cur: string | null, off: readonly string[] = []): string | null {
  const i = cur === null ? -1 : order.indexOf(cur)
  for (let k = 1; k <= order.length; k++) { const t = order[(i + k + order.length) % order.length]!; if (!off.includes(t)) return t }
  return null
}

/** Q507 (Pavel, 2026-11-20: "when reloading, keep the music playing the same song, and resume from the last played position"): the piece and position (s) kept for a reload, as stored text. */
export const encodeMusicResume = (stem: string, t: number): string => JSON.stringify({ v: 1, stem, t: Math.max(0, Math.round(t * 10) / 10) })
/** The piece and position to start with after a reload: the saved one when it is still in `order` and not switched off, else null (start the playlist as usual). */
export function decodeMusicResume(text: string | null | undefined, order: readonly string[], off: readonly string[] = []): { stem: string; t: number } | null {
  if (!text) return null
  try {
    const o = JSON.parse(text) as { v?: unknown; stem?: unknown; t?: unknown }
    if (o.v !== 1 || typeof o.stem !== 'string' || typeof o.t !== 'number' || !Number.isFinite(o.t) || o.t < 0) return null
    if (!order.includes(o.stem) || off.includes(o.stem)) return null
    return { stem: o.stem, t: o.t }
  } catch { return null }
}

/** The music bus gain (Q333): 0 when Music is off or the tab is hidden, else TUNING.audio.music x (volume / 100)^2. Independent of the Sound setting, and unlike the
 *  world's master it stays up while the game is paused and while the map is open (Pavel, 2026-11-16). */
export function musicGain(s: { musicOn: boolean; musicVolume: number; allSound?: boolean }, hidden: boolean): number {
  if (s.allSound === false || !s.musicOn || hidden) return 0
  return TUNING.audio.music * clamp01(s.musicVolume / 100) ** 2
}

/** Q349 S2 (Pavel, 2026-11-27: "default Auto: desktop = live, phones / tablets = recorded"): which music engine plays. Recorded whenever the browser has no AudioWorklet (an insecure page, an old browser: the synth cannot run);
 *  else the setting: 'live' and 'recorded' as chosen, 'auto' = live on a desktop, recorded on a phone or tablet (`mobile`: the touch widgets' device test, src/main.ts). */
export function chooseMusicEngine(setting: MusicEngineMode, device: { mobile: boolean; worklet: boolean }): 'live' | 'recorded' {
  if (!device.worklet) return 'recorded'
  if (setting === 'auto') return device.mobile ? 'recorded' : 'live'
  return setting
}

/** Q350 (Pavel, 2026-11-27): the file name of a recorded piece in an instrument's version: the piano is the plain <stem>.ogg / .m4a; the area instruments exist as <stem>.<instrument>.ogg only (no .m4a: an Ogg-less browser plays the piano everywhere). */
export function musicFile(stem: string, area: string, ext: 'ogg' | 'm4a'): string {
  return area === 'piano' || ext === 'm4a' ? `${stem}.${ext}` : `${stem}.${area}.ogg`
}
