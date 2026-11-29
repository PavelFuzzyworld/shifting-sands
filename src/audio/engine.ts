// Audio v1 (Q195): the WebAudio side. The world is procedural: a shared noise buffer feeds wind, sand hiss and scrape voices; thumps and
// crunches are one-shot nodes; only the menu clicks (Q296) are files (Kenney UI Pack .ogg, src/audio/uiSounds.ts), and the music (Q333, an <audio> element on its own bus; Q349 S2: or, live, a soundfont synth playing the pieces' MIDI, src/audio/liveMusic.ts, into the same bus). The sim-to-gain mapping is src/audio/mix.ts (pure, tested); this file only plays it. The context is created on the
// first user gesture (`unlock`), never at module load (iOS and Chrome keep it suspended until then; a gamepad press does not count as a gesture).
import { TUNING } from '../sim/tuning.ts'
import type { MusicEngineMode } from '../sim/musicEngine.ts'
import { RECORDED_INSTRUMENTS, type MusicArea } from '../sim/musicArea.ts'
import { createLiveMusic } from './liveMusic.ts'
import { createStormMusic, duckGain, type StormMusic } from './stormMusic.ts'
import { isFightStem, nextFightStem, FIGHT_INSTRUMENT, fightMusicStep, newFightMusic } from './fightMusic.ts'
import { createStormDrums, drumLevel, type StormDrums } from './stormDrums.ts'
import { chooseMusicEngine, decodeMusicResume, encodeMusicResume, musicFile, nextEnabledTrack, type AudioMix, type ThumpEvent } from './mix.ts'
import { UI_CLIP, UI_SOUNDS } from './uiSounds.ts'
import { strikeBursts, type StrikeSound } from './lightningSound.ts'

export type AudioState = 'locked' | 'running' | 'off'
export interface AudioOut {
  /** Create / resume the context (call from a user gesture; harmless to call again). */
  unlock(): void
  /** 'locked' = not started yet (or the browser refused), 'running', 'off' = WebAudio is not available. */
  state(): AudioState
  setMaster(g: number): void
  update(mix: AudioMix): void
  thump(t: ThumpEvent): void
  crunch(gain: number): void
  /** Q558 S5: a lightning cue (src/audio/lightningSound.ts): the crackle when a ring appears, the thunder when the bolt falls; `level` 0..1 (strikeLevel by the distance). On the world's master: Sound off silences it. */
  strike(kind: StrikeSound, level: number): void
  /** Menu clip gain 0..1 (src/audio/uiSounds.ts uiGain): its own bus, so it stays up while the game is paused (the world's master is 0 then). */
  setUi(g: number): void
  /** Plays a menu clip (a file name from UI_CLIP) once it has decoded; silent before the first gesture, while locked, or when the gain is 0. `rate` (default 1) is the pitch, `delay` (s) a start after now: the race's cues (src/audio/raceSounds.ts) play the same clips higher, lower and in short runs. */
  ui(clip: string, rate?: number, delay?: number): void
  /** Music bus gain 0..1 (src/audio/mix.ts musicGain): its own bus, straight to the speakers (not through the compressor, which would pump the piano), up while paused / on the map. */
  setMusic(g: number): void
  /** Q558 S3: the storm's strength 0..1 at the ship and the frame's seconds: ducks the playlist / live synth (TUNING.stormLook.duck) and plays the storm's singing bowls + drone on the music bus (Music off = silent; nothing runs with no storm). */
  /** Q558 S3 / Q589: the storm's strength at the ship (bowls, drone, the music duck) and `approach` 0..1 (`stormApproach`: a moving storm on its way; the drums). */
  setStorm(strength: number, dt: number, approach?: number): void
  /** The file stem of the music being heard now (e.g. 'reverie'), or null (Music off, not started, locked, or the tab hidden). */
  musicPlaying(): string | null
  /** Q730: the instrument heard now (src/sim/musicArea.ts; the piano wherever no area version can play: .m4a, a missing file, the live bank not loaded), or null when `musicPlaying()` is null. */
  musicInstrument(): MusicArea | null
  /** Pavel, 2026-11-16 ("change music" on C / Triangle): skips to the next piece of the playlist now. Returns its file stem, or null when there is no music element yet (sound never started). */
  nextMusic(): string | null
  /** Q349 S2 (src/settings.ts musicEngine): the music engine setting. The engine is chosen when the music starts and again when this changes (the piece goes on at the same position); `auto` is live on a desktop, recorded on a phone or tablet (src/audio/mix.ts chooseMusicEngine). Cheap to call every frame. */
  setMusicEngine(m: MusicEngineMode): void
  /** Q759 (Reset settings): forgets the reload-resume point (the next start begins at the first enabled piece); the piece playing now is not written again until the next piece starts. */
  forgetResume(): void
  /** The pieces switched off (src/settings.ts musicOff): if the piece playing is one of them the next enabled piece starts; with every piece off no music plays (Music keeps its setting). Cheap to call every frame. */
  setMusicOff(off: readonly string[]): void
  /** Q350 regional music (Pavel, 2026-11-27; src/sim/musicArea.ts): the instrument of the area under the ship. The piece keeps playing and crossfades to that instrument (TUNING.music.areaFade s, at the same spot); a piece that starts later starts in it. Cheap to call every frame. Nothing is played or changed before the first gesture has started the music. */
  setMusicArea(id: MusicArea): void
  /** Q774 (Pavel, 2026-11-29): a fight is on (`on`; `dt` = the frame's seconds, called every tick like setStorm). The playlist fades out and a fight piece (Scherzo or Op. 19 No. 5, strings, src/audio/fightMusic.ts) fades in and loops; when the fight ends it fades out and the playlist comes back where it stopped. A fight wins over a storm: the storm's bowls, drone, drums and the playlist's duck are off meanwhile (the roar stays: it is sound). Music off / all pieces off = silent as always. Nothing happens before the music has started. */
  setFight(on: boolean, dt: number): void
  /** Q774: the fight's piece is wanted or still loaded (a fight is on, or a fight piece is still fading out after it): the change-music press is ignored then. */
  fightMusicHeld(): boolean
  suspend(): void
  resume(): void
}

interface Voices {
  wind: { gain: GainNode; filter: BiquadFilterNode }
  hiss: { gain: GainNode; filter: BiquadFilterNode }
  scrape: { gain: GainNode; filter: BiquadFilterNode }
  engine: { gain: GainNode; osc: OscillatorNode }
  train: { gain: GainNode; filter: BiquadFilterNode }
  roar: { gain: GainNode; filter: BiquadFilterNode }
}

/** Q507: the reload-resume text of the music (sessionStorage: per tab, survives a reload, not a new tab). Storage may be blocked: then nothing is kept. */
const MUSIC_RESUME_KEY = 'shifting-sands:music:v1'
const readResume = (): string | null => { try { return sessionStorage.getItem(MUSIC_RESUME_KEY) } catch { return null } }
const clearResume = (): void => { try { sessionStorage.removeItem(MUSIC_RESUME_KEY) } catch { /* blocked storage: nothing kept */ } }
const writeResume = (text: string): void => { try { sessionStorage.setItem(MUSIC_RESUME_KEY, text) } catch { /* blocked storage: nothing kept */ } }

/** The file stem of a music URL ('…/assets/music/reverie.ogg' or the area version 'reverie.harp.ogg' -> 'reverie'), or null. */
const stemOf = (src: string): string | null => /([\w-]+)(?:\.(?:harp|choir|flute|oboe))?\.(?:ogg|m4a)$/.exec(src)?.[1] ?? null
/** A silent 1-sample WAV: the spare <audio> element plays it once inside the first gesture so iOS lets it play later without one (Q350). */
const SILENT_WAV = 'data:audio/wav;base64,UklGRiYAAABXQVZFZm10IBAAAAABAAEAQB8AAEAfAAABAAgAZGF0YQIAAACAgA=='

/** What plays one piece at a time (Q349 S2): the recorded files (`fileBackend`) or the live synth (src/audio/liveMusic.ts). Both play into the music bus and answer the same few questions, so the playlist, Music off, next and the reload-resume (below) do not care which one it is. */
interface MusicBackend {
  readonly kind: 'live' | 'recorded'
  /** The piece loaded now (its file stem), or null. */
  stem(): string | null
  /** Seconds into the piece. */
  time(): number
  /** Not playing (and not wanted: a live start that is still loading counts as playing). */
  paused(): boolean
  /** Really sounding now (what `musicPlaying()` and the Now playing text ask): the recordings from a play(), the live synth only once it has started (not while it is still loading). */
  heard(): boolean
  /** A play() is in flight, or the piece has ended and the 'ended' handler has not moved on yet: playMusic leaves it alone. */
  busy(): boolean
  /** Loads piece `stem` with the playhead at `t` s, stopped: play() starts it. */
  load(stem: string, t?: number): void
  play(): void
  pause(): void
  /** Q350: the instrument for the area under the ship, crossfaded over `fadeS` s (0 = at once); the piece and its position stay. A later load starts in it. */
  setArea(id: MusicArea, fadeS: number): void
  /** Q774: only sets the instrument the NEXT load starts in: no settling, no crossfade, nothing fetched (the recorded backend's setArea would start one). */
  setAreaQuiet(id: MusicArea): void
  /** Q730: the instrument heard now (once a crossfade has begun: the one fading in). */
  instrument(): MusicArea
  /** Q350: called on every user gesture (`unlock()`): the recorded backend uses it to try a refused second element again. Optional. */
  gesture?(): void
  /** Releases it for good. */
  dispose(): void
}

export function createAudio(base = './', playlist: readonly string[] = ['reverie'], mobile = false): AudioOut {
  let ctx: AudioContext | undefined
  let master: GainNode | undefined
  let noise: AudioBuffer | undefined
  let v: Voices | undefined
  let unavailable = typeof AudioContext === 'undefined' && typeof (globalThis as { webkitAudioContext?: unknown }).webkitAudioContext === 'undefined'
  let wantMaster = 0, wantUi = 0
  let uiBus: GainNode | undefined
  let musicBus: GainNode | undefined, wantMusic = 0
  let playBus: GainNode | undefined, stormMusic: StormMusic | undefined, stormDrums: StormDrums | undefined, wantStorm = 0 // (Q558 S3: playBus = the playlist / live synth's own gain (the storm duck) before the music bus; the bowls go straight to the music bus)
  let fightBus: GainNode | undefined
  const fightSt = newFightMusic()
  let fightLast: string | null = null, fightCur = nextFightStem(null) // (Q788: the fight piece heard last, and the fight piece loaded now: a new fight starts with the other one)
  let fightWant = false, fightSaved: { stem: string | null; t: number } | undefined // (Q774: fightSt.active = the fight piece is loaded; fightSaved = the playlist piece it interrupted and where)
  let music: MusicBackend | undefined
  const clips = new Map<string, AudioBuffer>() // decoded once, after the first gesture (the context exists then)

  const loopNoise = (c: AudioContext, rate: number): AudioBufferSourceNode => {
    const src = c.createBufferSource()
    src.buffer = noise!
    src.loop = true
    src.playbackRate.value = rate
    src.start()
    return src
  }
  const filter = (c: AudioContext, type: BiquadFilterType, freq: number, q: number): BiquadFilterNode => {
    const f = c.createBiquadFilter()
    f.type = type; f.frequency.value = freq; f.Q.value = q
    return f
  }
  const silent = (c: AudioContext): GainNode => { const g = c.createGain(); g.gain.value = 0; return g }

  function build(c: AudioContext): void {
    master = c.createGain()
    master.gain.value = wantMaster
    const comp = c.createDynamicsCompressor()
    master.connect(comp)
    uiBus = c.createGain()
    uiBus.gain.value = wantUi
    uiBus.connect(comp)
    comp.connect(c.destination)
    musicBus = c.createGain()
    musicBus.gain.value = wantMusic
    musicBus.connect(c.destination)
    playBus = c.createGain()
    playBus.gain.value = duckGain(wantStorm)
    fightBus = c.createGain() // (Q774: the fade for the fight's piece; playlist and live synth -> playBus (the storm duck) -> fightBus (the fight fade) -> the music bus)
    fightBus.gain.value = fightSt.gain
    fightBus.connect(musicBus)
    playBus.connect(fightBus)
    stormMusic = createStormMusic(c, musicBus)
    stormDrums = createStormDrums(c, musicBus, () => noise) // (Q589: the drums of an approaching storm, music bus)
    noise = c.createBuffer(1, c.sampleRate * 2, c.sampleRate)
    const d = noise.getChannelData(0)
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1 // audio is not part of the deterministic sim
    const wind = { gain: silent(c), filter: filter(c, 'bandpass', TUNING.audio.windFreqLow, 0.7) }
    loopNoise(c, 0.5).connect(wind.filter); wind.filter.connect(wind.gain); wind.gain.connect(master)
    const hiss = { gain: silent(c), filter: filter(c, 'highpass', TUNING.audio.hissFreqLow, 0.5) }
    loopNoise(c, 1).connect(hiss.filter); hiss.filter.connect(hiss.gain); hiss.gain.connect(master)
    const scrape = { gain: silent(c), filter: filter(c, 'bandpass', TUNING.audio.scrapeFreq, 4) }
    const rasp = c.createGain() // the wobble is its own gain IN SERIES (base 1): an AudioParam ADDS what is connected to it, so a wobble on scrape.gain itself would play at +-0.35 even at gain 0 (the reviewer's Q558 finding)
    loopNoise(c, 1.3).connect(scrape.filter); scrape.filter.connect(rasp); rasp.connect(scrape.gain); scrape.gain.connect(master)
    const lfo = c.createOscillator(), depth = c.createGain() // a 9 Hz square wobble on the rasp: x (1 +- 0.35)
    lfo.type = 'square'; lfo.frequency.value = 9; depth.gain.value = 0.35
    lfo.connect(depth); depth.connect(rasp.gain); lfo.start()
    const osc = c.createOscillator()
    osc.type = 'sawtooth'; osc.frequency.value = 45
    const low = filter(c, 'lowpass', 300, 0.7), engine = { gain: silent(c), osc }
    osc.connect(low); low.connect(engine.gain); engine.gain.connect(master); osc.start()
    const train = { gain: silent(c), filter: filter(c, 'lowpass', 140, 0.7) } // the Ridge Line's rumble (Q260): low noise, gain by distance (src/audio/mix.ts)
    loopNoise(c, 0.3).connect(train.filter); train.filter.connect(train.gain); train.gain.connect(master)
    const roar = { gain: silent(c), filter: filter(c, 'lowpass', TUNING.stormLook.roarFreqLow, 0.9) } // Q558 S1: a storm's roaring wind: slow low noise, louder and brighter with the strength (src/audio/mix.ts stormRoar)
    const swell = c.createGain() // the gusts are a gain IN SERIES (base 1), so roar.gain alone sets the loudness: 0 is silent
    loopNoise(c, 0.35).connect(roar.filter); roar.filter.connect(swell); swell.connect(roar.gain); roar.gain.connect(master)
    const gust = c.createOscillator(), gustDepth = c.createGain() // a slow 0.23 Hz swell on the roar: gusts, x (1 +- 0.25)
    gust.type = 'sine'; gust.frequency.value = 0.23; gustDepth.gain.value = 0.25
    gust.connect(gustDepth); gustDepth.connect(swell.gain); gust.start()
    v = { wind, hiss, scrape, engine, train, roar }
  }

  /** Fetches and decodes the menu clips (best effort: a failure leaves that clip silent). */
  const loadClips = (c: AudioContext): void => {
    for (const f of UI_SOUNDS.map((k) => UI_CLIP[k])) {
      const load = (name: string): Promise<AudioBuffer> => fetch(`${base}assets/sounds/${name}`).then((r) => { if (!r.ok) throw new Error(name); return r.arrayBuffer() }).then((b) => c.decodeAudioData(b))
      // Ogg Vorbis first; an older iOS Safari cannot decode it, so the same clip as AAC in an .m4a (decisions.md, "UI clips")
      void load(f).catch(() => load(f.replace(/\.ogg$/, '.m4a'))).then((d) => { clips.set(f, d) }).catch(() => {})
    }
  }

  /** The soundtrack (Q333, public/assets/music/), one piece after another (`playlist`, the order of TRACKS in src/content/about.ts) into the music bus. Two backends (Q349 S2, Pavel 2026-11-27): the recorded files
   *  (`fileBackend`: an <audio> element, streamed: decoded into buffers the 4 and 8 minute pieces would take ~85 and ~165 MB; Ogg Opus where the browser can play it, else the AAC .m4a, older iOS Safari) and the
   *  live synth (src/audio/liveMusic.ts, from the .mid files). Which one: `chooseMusicEngine` (the Music engine setting, the device, AudioWorklet support), when the music starts and when the setting changes, the piece going on at the
   *  same position; never by itself mid-piece, except that ANY live failure (the start, a MIDI error, a failed .mid fetch, a piece that never starts: liveMusic.ts `onFail`) hands over to the recorded files at the same piece and position, and stays there for the rest of the session. First played inside the unlocking gesture (iOS
   *  refuses play() outside one); after that it is paused while Music is off (no Now Playing entry, no hold on a phone's audio session) and played again without a gesture. */
  let musicOff: readonly string[] = [], musicOffKey = ''
  let engineSetting: MusicEngineMode = 'auto', liveFailed = false
  let area: MusicArea = 'harp' // (Q350: the instrument asked for; the dunes of home until the game says otherwise, src/sim/musicArea.ts MUSIC_HOME)
    const allOff = (): boolean => playlist.every((t) => musicOff.includes(t))
  /** The piece really heard now (`musicPlaying`), or null. */
  const heardStem = (): string | null => (!music || allOff() || !music.heard() || wantMusic <= 0 || ctx?.state !== 'running' ? null : music.stem())
  const playMusic = (): void => {
    if (!music || allOff() || !music.paused() || music.busy() || document.hidden) return // (busy: a play() is in flight; or the piece ended and the 'ended' handler loads the next one: a play() now would restart the old one)
    music.play()
  }
  /** Q507: a reload goes on with the same piece from where it was (kept per tab in sessionStorage, like the open pause menu, Q313). */
  let resumeForgotten = false // Q759: Reset settings cleared the resume point: the piece playing then is not written back (pagehide) until the next piece starts
  const keep = (): void => { const stem = music?.stem(); if (stem && !isFightStem(stem) && !resumeForgotten) writeResume(encodeMusicResume(stem, music!.time() || 0)) }
  /** The end of a piece (the playlist, Q350 first step): the next enabled one starts on the same backend, round and round. */
  const pieceEnded = (): void => { if (fightSt.active) { fightCur = nextFightStem(fightCur); fightLast = fightCur; music?.load(fightCur); if (wantMusic > 0) playMusic(); return } /* (Q774/Q788: a fight that outlasts its piece goes on with the other one) */ const t = nextEnabledTrack(playlist, music?.stem() ?? null, musicOff); resumeForgotten = false; if (t && music) { music.load(t); keep() } if (wantMusic > 0) playMusic() } // (keep: a reload right after the end goes on with the NEXT piece)

  /** The recorded files. Q350 (Pavel, 2026-11-27): TWO <audio> elements (A and B, each made once with its own createMediaElementSource and gain node, roles swapped, never more) so that the piece can crossfade to its area version
   *  (<stem>.<instrument>.ogg, rendered sample-aligned with the piano recording: tools/music/render-area.sh): the other element loads the area version, is started at the same currentTime, the two gains cross over TUNING.music.areaFade s
   *  (equal power), then the old element is stopped and released. Ogg only: on the .m4a path (older iOS Safari) areas are ignored and the piano plays everywhere. A version that cannot be fetched or played stays out for the session
   *  (`broken`) and the piano version plays instead; a refused play() of the second element (iOS outside a gesture) keeps the current version; the second element is primed inside the first gesture (a silent clip) so iOS allows it later. */
  const fileBackend = (c: AudioContext): MusicBackend => {
    interface Slot { el: HTMLAudioElement; gain: GainNode; source: MediaElementAudioSourceNode }
    const mkSlot = (): Slot => {
      const el = new Audio(), gain = c.createGain(), source = c.createMediaElementSource(el)
      el.preload = 'auto'
      source.connect(gain); gain.connect(playBus!)
      return { el, gain, source }
    }
    const slots = [mkSlot(), mkSlot()]
    let cur = 0
    const main = (): Slot => slots[cur]!, spare = (): Slot => slots[1 - cur]!
    let ext: 'ogg' | 'm4a' = main().el.canPlayType('audio/ogg; codecs=opus') ? 'ogg' : 'm4a'
    let pending = false, savedAt = -1, dead = false, loadT = 0
    let ver: MusicArea = 'piano', want: MusicArea = 'piano' // (ver: the version loaded in the main element; want: the area asked for)
    const broken = new Set<MusicArea>()
    let fade: { to: MusicArea; timer: number; started: boolean; stage: number; t0: number; ac: AbortController } | null = null
    let spareRefused = false
    const versionFor = (stem: string): MusicArea => (isFightStem(stem) ? 'piano' : effective(want)) // (Q774: the fight's piece exists only as the plain file, the strings render: never an area version)
    const effective = (a: MusicArea): MusicArea => (ext === 'ogg' && RECORDED_INSTRUMENTS.has(a) && !broken.has(a) ? a : 'piano') // (Q778: an instrument with no recorded version, live-synth only, plays the piano recording: never a 404)
    const url = (stem: string, area: MusicArea): string => `${base}assets/music/${musicFile(stem, area, ext)}`
    const seekWhenReady = (el: HTMLAudioElement, stem: string, t: number): void => {
      if (t > 0) el.addEventListener('loadedmetadata', () => { if (stemOf(el.src) === stem && t < (el.duration || Infinity) - 1) el.currentTime = t }, { once: true })
    }
    /** Sets a slot's gain: at once, or (rampS > 0) from where it is now to `v` over rampS s. */
    const setGain = (s: Slot, v: number, rampS = 0): void => {
      const g = s.gain.gain, t = c.currentTime, now = g.value
      g.cancelScheduledValues(t); g.setValueAtTime(rampS > 0 ? now : v, t)
      if (rampS > 0) g.linearRampToValueAtTime(v, t + rampS)
    }
    const release = (s: Slot): void => { s.el.pause(); s.el.removeAttribute('src'); s.el.load() }
    /** Drops a crossfade that has not completed: the spare is released and the main element plays on alone (its gain ramps back to full over 0.15 s, not a jump). */
    const abortFade = (): void => {
      if (!fade) return
      clearTimeout(fade.timer); fade.ac.abort(); fade = null // (abort: the fade's listeners on the element go with it)
      release(spare()); setGain(spare(), 0); setGain(main(), 1, 0.15)
    }
    /** The spare becomes the main element: the old one is released and the new one ramps to full gain over 0.15 s. If the new one has already played to its end (the spare ended a few ms before the old one near the piece end) the piece is over: the next one starts. */
    const completeFade = (): void => {
      if (!fade) return
      const f = fade, old = main()
      clearTimeout(f.timer); f.ac.abort(); fade = null
      cur = 1 - cur; ver = f.to
      release(old); setGain(old, 0); setGain(main(), 1, 0.15)
      if (main().el.ended) pieceEnded()
    }
    /** Brings the sound to the wanted version: in place while the music is not playing (the position kept), else a crossfade over `fadeS` s. */
    const settle = (fadeS: number): void => {
      const stem = stemOf(main().el.src), target = effective(want)
      if (!stem || isFightStem(stem) || main().el.ended) return // (Q774: the fight's piece has one version; nothing loaded: `load` starts in the wanted version; ended: the next piece does)
      if (fade ? fade.to === target : ver === target) return
      if (fade) { if (fade.started) completeFade(); else abortFade() }
      const m = main() // (read AFTER completeFade: it swaps the roles; the new version must load into the element that is heard, not the released one)
      if (m.el.ended || target === ver) return // (ended: completeFade found the piece over and moved on)
      if (m.el.paused) { // not playing: swap the file under the playhead
        const t = m.el.currentTime
        m.el.src = url(stem, target); ver = target; loadT = t; seekWhenReady(m.el, stem, t)
        return
      }
      if (spareRefused) return // (a refused play() of the second element: not tried again until the next gesture, `gesture` below, so a refusal does not re-fetch a file on every area change)
      const sp = spare(), f: NonNullable<typeof fade> = { to: target, timer: 0, started: false, stage: 0, t0: 0, ac: new AbortController() }
      fade = f
      setGain(sp, 0)
      sp.el.src = url(stem, target)
      sp.el.addEventListener('loadedmetadata', () => {
        if (fade !== f || dead) return
        sp.el.currentTime = m.el.currentTime
        sp.el.play().then(() => {
          if (fade !== f || dead) return
          f.stage = 1; f.t0 = performance.now()
          sp.el.currentTime = m.el.currentTime // (it is running now: the same spot again; the 'seeked' below decides when the fade may start)
          f.timer = setTimeout(() => { if (fade === f) abortFade() }, 3000) as unknown as number // (no 'seeked' in 3 s: give up, the current version plays on)
        }).catch(() => { spareRefused = true; if (fade === f) abortFade() }) // (refused, e.g. Safari outside a gesture: the current version plays on)
      }, { once: true, signal: f.ac.signal })
      // The fade starts only once the second element sits at the playing one's spot: after the seek it trails by the seek time (tens of ms); it is moved ahead by that measured time ONCE (stage 2); the fade starts if the two are then within 0.1 s, else it is dropped
      sp.el.addEventListener('seeked', () => {
        if (fade !== f || dead || f.stage === 0 || f.started) return
        const lag = (performance.now() - f.t0) / 1000, drift = m.el.currentTime - sp.el.currentTime // (drift > 0: the second one trails)
        if (Math.abs(drift) > 0.03 && f.stage === 1) { f.stage = 2; f.t0 = performance.now(); sp.el.currentTime = m.el.currentTime + lag; return }
        if (Math.abs(drift) > 0.1) { abortFade(); return }
        f.started = true; clearTimeout(f.timer)
        const t0 = c.currentTime, d = Math.max(0, fadeS), N = 8
        for (const [slot, out] of [[m, true], [sp, false]] as const) {
          const g = slot.gain.gain
          g.cancelScheduledValues(t0); g.setValueAtTime(out ? 1 : 0, t0)
          for (let i = 1; i <= N; i++) { const x = (i / N) * (Math.PI / 2); g.linearRampToValueAtTime(out ? Math.cos(x) : Math.sin(x), t0 + (d * i) / N) } // (equal power)
        }
        f.timer = setTimeout(completeFade, d * 1000 + 150) as unknown as number
      }, { signal: f.ac.signal })
    }
    /** An area version that cannot be loaded or played is left out for the session; the piano version of the same piece goes on at the same place. */
    const mainError = (): void => {
      const m = main()
      if (ver !== 'piano') {
        const t = m.el.currentTime > 0 ? m.el.currentTime : loadT, stem = stemOf(m.el.src)
        broken.add(ver); ver = 'piano'
        if (stem) { m.el.src = url(stem, 'piano'); loadT = t; seekWhenReady(m.el, stem, t) }
        if (wantMusic > 0) playMusic()
        return
      }
      if (ext === 'ogg') { ext = 'm4a'; abortFade(); const stem = stemOf(m.el.src); if (stem) m.el.src = url(stem, 'piano'); if (wantMusic > 0) playMusic() }
    }
    for (const s of slots) {
      const own = (): boolean => s === main()
      s.el.addEventListener('timeupdate', () => { if (!own()) return; const t = Math.floor(s.el.currentTime / 2); if (t !== savedAt) { savedAt = t; keep() } }) // (every 2 s of play)
      s.el.addEventListener('emptied', () => { if (own()) savedAt = -1 }) // (a new piece: its first save comes at once)
      s.el.addEventListener('ended', () => { if (dead) return; if (own()) { abortFade(); pieceEnded() } else if (fade?.started) completeFade() }) // (the second one can end first, a few ms before the old one: then it is the piece's end)
      // an .ogg that fails (older iOS Safari) switches the whole playlist to the .m4a files; an area version that fails is just left out
      s.el.addEventListener('error', () => {
        if (dead) return
        if (own()) mainError()
        else if (fade) { broken.add(fade.to); abortFade() }
      })
    }
    /** Plays the second element's silent clip once so iOS allows it to play later; call inside a gesture. */
    const prime = (): Promise<void> => {
      const sp = spare()
      sp.el.muted = true; sp.el.src = SILENT_WAV
      return sp.el.play().then(() => { sp.el.pause() }).catch(() => {}).finally(() => { sp.el.muted = false })
    }
    if (ext === 'ogg') void prime() // (priming the second element inside the gesture that made this backend: see above)
    setGain(main(), 1); setGain(spare(), 0)
    return {
      kind: 'recorded',
      stem: () => stemOf(main().el.src),
      time: () => main().el.currentTime,
      paused: () => main().el.paused,
      heard: () => !main().el.paused,
      instrument: () => (fade?.started ? fade.to : ver),
      busy: () => pending || main().el.ended,
      load(stem, t = 0) {
        abortFade()
        const m = main()
        ver = versionFor(stem); loadT = t
        m.el.src = url(stem, ver)
        seekWhenReady(m.el, stem, t)
      },
      play() {
        settle(0) // (a swap in place when the wanted version changed while it was paused; never a crossfade: it is not playing)
        pending = true; void main().el.play().catch(() => {}).finally(() => { pending = false })
      },
      pause() { abortFade(); main().el.pause() },
      setArea(id, fadeS) { want = id; settle(fadeS) },
      setAreaQuiet(id) { want = id },
      gesture() { // a user gesture: a refused second element is primed again and the wanted version is tried now
        if (!spareRefused || dead || fade) return
        spareRefused = false
        void prime().then(() => { if (!dead && !fade) settle(TUNING.music.areaFade) })
      },
      dispose() {
        dead = true; clearTimeout(fade?.timer)
        for (const s of slots) { s.el.pause(); s.el.removeAttribute('src'); s.el.load(); s.source.disconnect(); s.gain.disconnect() }
      },
    }
  }
  /** The live backend made by `makeBackend` (at most one; destroyed, not kept, when the recordings take over: spessasynth has no cheap pause, a paused synth still renders every audio block, and a kept one would cost CPU for the whole session; switching back loads the 3 MB soundfont again from the browser's cache). */
  let liveBackend: MusicBackend | undefined
  const liveHooks = (): { onEnded(): void; onTick(): void; onFail(): void } => {
    const mine = (): boolean => !!liveBackend && music === liveBackend // (a late message of a backend that has been handed over must not touch the playlist)
    return {
      onEnded: () => { if (mine()) pieceEnded() },
      onTick: () => { if (mine()) keep() },
      onFail: () => { liveFailed = true; if (music?.kind === 'live') switchTo('recorded'); else { liveBackend?.dispose(); liveBackend = undefined } },
    }
  }
  const pickEngine = (): 'live' | 'recorded' => (liveFailed ? 'recorded' : chooseMusicEngine(engineSetting, { mobile, worklet: typeof AudioWorkletNode !== 'undefined' && window.isSecureContext }))
  const makeBackend = (c: AudioContext, kind: 'live' | 'recorded'): MusicBackend => {
    const b = kind === 'recorded' ? fileBackend(c) : (liveBackend = createLiveMusic(c, playBus!, base, liveHooks()))
    b.setAreaQuiet(fightSt.active ? FIGHT_INSTRUMENT : area) // (Q350: before its first load, so the piece starts in the current area's instrument)
    return b
  }
  /** Hands the piece over to the other backend at the same position (the setting changed, or the live synth failed). The new backend is made BEFORE the old one is touched: if it cannot be made the old one plays on
   *  (a failed live synth is gone either way: then there is no music until the next gesture, when `unlock()` starts it again). Positions are recording seconds in both (src/audio/liveMusic.ts `time`). */
  const switchTo = (kind: 'live' | 'recorded'): void => {
    if (!ctx || !music || music.kind === kind) return
    const old = music
    let next: MusicBackend
    try { next = makeBackend(ctx, kind) } catch {
      if (old.kind === 'live' && liveFailed) { old.dispose(); liveBackend = undefined; music = undefined }
      return
    }
    const stem = old.stem() ?? nextEnabledTrack(playlist, null, musicOff) ?? playlist[0] ?? 'reverie', t = old.time() || 0
    old.pause(); old.dispose()
    if (old === liveBackend) liveBackend = undefined
    music = next
    music.load(stem, t)
    if (wantMusic > 0) playMusic() // (iOS refuses a play() outside a gesture, which a hand-over from a failed live start is: the piece waits paused and the next gesture's `unlock()` plays it)
  }
  const startMusic = (c: AudioContext): void => {
    try {
      const resume = decodeMusicResume(readResume(), playlist, musicOff)
      const first = fightSt.active ? fightCur : resume?.stem ?? nextEnabledTrack(playlist, null, musicOff) ?? playlist[0] ?? 'reverie' // (Q774: a backend made again in the middle of a fight plays the fight's piece)
      window.addEventListener('pagehide', keep)
      music = makeBackend(c, pickEngine())
      music.load(first, fightSt.active ? 0 : resume?.t ?? 0)
      if (wantMusic > 0) playMusic()
    } catch { music = undefined }
  }

  const burst = (c: AudioContext, ms: number, type: BiquadFilterType, freq: number, q: number, gain: number, delay = 0): void => {
    const src = c.createBufferSource(), f = filter(c, type, freq, q), g = c.createGain()
    src.buffer = noise!
    const t = c.currentTime + Math.max(0, delay)
    g.gain.setValueAtTime(gain, t)
    g.gain.exponentialRampToValueAtTime(0.001, t + ms / 1000)
    src.connect(f); f.connect(g); g.connect(master!)
    src.onended = () => { src.disconnect(); f.disconnect(); g.disconnect() }
    src.start(t, Math.random(), ms / 1000 + 0.02)
  }

  return {
    unlock() {
      if (unavailable) return
      try {
        if (!ctx) {
          const Ctor = window.AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext
          ctx = new Ctor({ latencyHint: 'interactive' })
          build(ctx)
          loadClips(ctx)
          startMusic(ctx)
          const s = ctx.createBufferSource() // the iOS unlock trick: play one silent sample inside the gesture
          s.buffer = ctx.createBuffer(1, 1, ctx.sampleRate)
          s.connect(ctx.destination); s.start()
        }
        if (ctx.state !== 'running') void ctx.resume().catch(() => {})
        music?.gesture?.()
        if (!music) startMusic(ctx) // (a failed hand-over left no backend: the gesture starts one again, at the saved piece and position)
        if (wantMusic > 0) playMusic() // (a refused first play is retried on the next gesture)
      } catch { unavailable = true }
    },
    state: () => (unavailable ? 'off' : ctx?.state === 'running' ? 'running' : 'locked'),
    setMaster(g) {
      wantMaster = g
      if (ctx && master) master.gain.setTargetAtTime(g, ctx.currentTime, 0.05)
    },
    setMusic(g) {
      wantMusic = g
      if (ctx && musicBus) musicBus.gain.setTargetAtTime(g, ctx.currentTime, 0.15)
      if (g > 0) playMusic()
      else if (music && !music.paused()) music.pause() // (Music off: stop where it is, it goes on from there)
    },
    setStorm(strength, dt, approach = 0) {
      wantStorm = strength
      if (!ctx || !playBus || ctx.state !== 'running') return
      if (fightWant) { strength = 0; approach = 0 } // (Q774: a fight wins over a storm's music: no duck, no bowls, drone or drums while it lasts)
      playBus.gain.setTargetAtTime(duckGain(strength), ctx.currentTime, 0.5)
      if (wantMusic > 0) stormMusic?.update(strength, dt); else stormMusic?.update(0, dt) // (Music off: the bowls stop striking and the drone dies away)
      stormDrums?.update(wantMusic > 0 ? drumLevel(approach, strength) : 0, dt) // (Q589: Music off = no drums)
    },
    nextMusic() {
      if (!music || fightWant || fightSt.active) return null // (Q774: the fight's piece is not skipped)
      const stem = nextEnabledTrack(playlist, music.stem(), musicOff)
      if (!stem) return null
      resumeForgotten = false // (a new piece starts: it is the resume point again)
      music.load(stem)
      if (wantMusic > 0) playMusic()
      return stem
    },
    forgetResume() { resumeForgotten = true; clearResume() },
    setMusicEngine(m) {
      if (m === engineSetting) return
      engineSetting = m
      if (ctx && music) switchTo(pickEngine())
    },
    setMusicOff(off) {
      if (off === musicOff) return // (the settings replace the array on every change: same array, nothing to do, no string built)
      const key = off.join('|')
      if (key === musicOffKey) return
      musicOffKey = key; musicOff = off
      if (!music) return
      if (allOff()) { if (!music.paused()) music.pause(); return }
      const cur = music.stem()
      if (cur === null || !musicOff.includes(cur)) { if (wantMusic > 0) playMusic(); return } // (coming back from all off: the paused piece goes on)
      const next = nextEnabledTrack(playlist, cur, musicOff)!
      resumeForgotten = false // (the playing piece was switched off: the next one starts and is the resume point again)
      music.load(next)
      if (wantMusic > 0) playMusic()
    },
    setMusicArea(id) {
      if (id === area) return
      area = id
      if (!fightSt.active) music?.setArea(id, TUNING.music.areaFade) // (Q774: the fight's piece stays on strings; the area applies when the playlist is back)
    },
    setFight(on, dt) {
      fightWant = on
      if (!ctx || !fightBus || !music || ctx.state !== 'running') return
      const act = fightMusicStep(fightSt, on, dt)
      fightBus.gain.setTargetAtTime(fightSt.gain, ctx.currentTime, 0.02)
      if (act === 'enter') {
        fightSaved = { stem: music.stem(), t: music.time() || 0 }
        music.setAreaQuiet(FIGHT_INSTRUMENT)
        fightCur = nextFightStem(fightLast); fightLast = fightCur // (Q788: the fights take turns)
        music.load(fightCur, 0)
        if (wantMusic > 0) playMusic()
      } else if (act === 'leave') {
        const was = fightSaved; fightSaved = undefined
        const keepIt = was?.stem && playlist.includes(was.stem) && !musicOff.includes(was.stem) // (a piece switched off meanwhile: the next enabled one from its start)
        const stem = keepIt ? was!.stem! : nextEnabledTrack(playlist, was?.stem ?? null, musicOff)
        music.setAreaQuiet(area)
        if (stem) { const t = keepIt ? was!.t : 0; music.load(stem, t); if (!resumeForgotten) writeResume(encodeMusicResume(stem, t)) } else music.pause() // (not keep(): the seek has not landed yet and it would write 0)
        if (wantMusic > 0) playMusic()
      }
    },
    musicPlaying: heardStem,
    fightMusicHeld: () => fightWant || fightSt.active,
    musicInstrument() { return heardStem() === null ? null : fightSt.active && music!.kind === 'recorded' ? FIGHT_INSTRUMENT : music!.instrument() }, // (Q774/Q788: the recorded fight pieces are the strings' render in the piano's file slot)
    setUi(g) {
      wantUi = g
      if (ctx && uiBus) uiBus.gain.setTargetAtTime(g, ctx.currentTime, 0.02)
    },
    ui(clip, rate = 1, delay = 0) {
      const buf = clips.get(clip)
      if (!ctx || !uiBus || !buf || ctx.state !== 'running' || wantUi <= 0) return
      const src = ctx.createBufferSource()
      src.buffer = buf
      if (rate !== 1) src.playbackRate.value = Math.max(0.25, Math.min(4, rate))
      src.connect(uiBus)
      src.onended = () => src.disconnect()
      src.start(delay > 0 ? ctx.currentTime + delay : 0)
    },
    update(m) {
      if (!ctx || !v || ctx.state !== 'running') return
      const t = ctx.currentTime, k = TUNING.audio.smoothing
      v.wind.gain.gain.setTargetAtTime(m.wind.gain, t, k); v.wind.filter.frequency.setTargetAtTime(m.wind.freq, t, k)
      v.hiss.gain.gain.setTargetAtTime(m.hiss.gain, t, k); v.hiss.filter.frequency.setTargetAtTime(m.hiss.freq, t, k)
      v.scrape.gain.gain.setTargetAtTime(m.scrape.gain, t, k); v.scrape.filter.frequency.setTargetAtTime(m.scrape.freq, t, k)
      v.engine.gain.gain.setTargetAtTime(m.engine.gain, t, k); v.engine.osc.frequency.setTargetAtTime(m.engine.freq, t, k)
      v.train.gain.gain.setTargetAtTime(m.train.gain, t, k); v.train.filter.frequency.setTargetAtTime(m.train.freq, t, k)
      v.roar.gain.gain.setTargetAtTime(m.roar.gain, t, k); v.roar.filter.frequency.setTargetAtTime(m.roar.freq, t, k)
    },
    thump(e) {
      if (!ctx || !master || !noise || ctx.state !== 'running') return
      const t = ctx.currentTime, end = t + e.ms / 1000
      const osc = ctx.createOscillator(), g = ctx.createGain()
      osc.type = 'sine'
      osc.frequency.setValueAtTime(e.f0, t)
      osc.frequency.exponentialRampToValueAtTime(e.f1, end)
      g.gain.setValueAtTime(0, t)
      g.gain.linearRampToValueAtTime(e.gain, t + 0.005)
      g.gain.exponentialRampToValueAtTime(0.001, end)
      osc.connect(g); g.connect(master)
      osc.onended = () => { osc.disconnect(); g.disconnect() }
      osc.start(t); osc.stop(end + 0.02)
      burst(ctx, 80, 'lowpass', 400, 0.7, e.gain * 0.6) // the clunk
    },
    crunch(g) {
      if (!ctx || !master || !noise || ctx.state !== 'running') return
      burst(ctx, 180, 'bandpass', 900, 1, g)
    },
    strike(kind, level) {
      if (!ctx || !master || !noise || ctx.state !== 'running') return
      for (const b of strikeBursts(kind, level, Math.random)) burst(ctx, b.ms, b.type, b.freq, b.q, b.gain, b.at)
    },
    suspend() { music?.pause(); if (ctx && ctx.state === 'running') void ctx.suspend().catch(() => {}) }, // (the music stops where it is, so a hidden tab does not run it on unheard)
    resume() { if (ctx && ctx.state === 'suspended') void ctx.resume().catch(() => {}); if (wantMusic > 0) playMusic() },
  }
}
