// Audio v1 (Q195): the WebAudio side. The world is procedural: a shared noise buffer feeds wind, sand hiss and scrape voices; thumps and
// crunches are one-shot nodes; only the menu clicks (Q296) are files (Kenney UI Pack .ogg, src/audio/uiSounds.ts), and the music (Q333, an <audio> element on its own bus; Q349 S2: or, live, a soundfont synth playing the pieces' MIDI, src/audio/liveMusic.ts, into the same bus). The sim-to-gain mapping is src/audio/mix.ts (pure, tested); this file only plays it. The context is created on the
// first user gesture (`unlock`), never at module load (iOS and Chrome keep it suspended until then; a gamepad press does not count as a gesture).
import { TUNING } from '../sim/tuning.ts'
import type { MusicEngineMode } from '../sim/musicEngine.ts'
import { createLiveMusic } from './liveMusic.ts'
import { chooseMusicEngine, decodeMusicResume, encodeMusicResume, nextEnabledTrack, type AudioMix, type ThumpEvent } from './mix.ts'
import { UI_CLIP, UI_SOUNDS } from './uiSounds.ts'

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
  /** Menu clip gain 0..1 (src/audio/uiSounds.ts uiGain): its own bus, so it stays up while the game is paused (the world's master is 0 then). */
  setUi(g: number): void
  /** Plays a menu clip (a file name from UI_CLIP) once it has decoded; silent before the first gesture, while locked, or when the gain is 0. `rate` (default 1) is the pitch, `delay` (s) a start after now: the race's cues (src/audio/raceSounds.ts) play the same clips higher, lower and in short runs. */
  ui(clip: string, rate?: number, delay?: number): void
  /** Music bus gain 0..1 (src/audio/mix.ts musicGain): its own bus, straight to the speakers (not through the compressor, which would pump the piano), up while paused / on the map. */
  setMusic(g: number): void
  /** The file stem of the music being heard now (e.g. 'reverie'), or null (Music off, not started, locked, or the tab hidden). */
  musicPlaying(): string | null
  /** Pavel, 2026-11-16 ("change music" on C / Triangle): skips to the next piece of the playlist now. Returns its file stem, or null when there is no music element yet (sound never started). */
  nextMusic(): string | null
  /** Q349 S2 (src/settings.ts musicEngine): the music engine setting. The engine is chosen when the music starts and again when this changes (the piece goes on at the same position); `auto` is live on a desktop, recorded on a phone or tablet (src/audio/mix.ts chooseMusicEngine). Cheap to call every frame. */
  setMusicEngine(m: MusicEngineMode): void
  /** The pieces switched off (src/settings.ts musicOff): if the piece playing is one of them the next enabled piece starts; with every piece off no music plays (Music keeps its setting). Cheap to call every frame. */
  setMusicOff(off: readonly string[]): void
  suspend(): void
  resume(): void
}

interface Voices {
  wind: { gain: GainNode; filter: BiquadFilterNode }
  hiss: { gain: GainNode; filter: BiquadFilterNode }
  scrape: { gain: GainNode; filter: BiquadFilterNode }
  engine: { gain: GainNode; osc: OscillatorNode }
  train: { gain: GainNode; filter: BiquadFilterNode }
}

/** Q507: the reload-resume text of the music (sessionStorage: per tab, survives a reload, not a new tab). Storage may be blocked: then nothing is kept. */
const MUSIC_RESUME_KEY = 'shifting-sands:music:v1'
const readResume = (): string | null => { try { return sessionStorage.getItem(MUSIC_RESUME_KEY) } catch { return null } }
const writeResume = (text: string): void => { try { sessionStorage.setItem(MUSIC_RESUME_KEY, text) } catch { /* blocked storage: nothing kept */ } }

/** The file stem of a music URL ('…/assets/music/reverie.ogg' -> 'reverie'), or null. */
const stemOf = (src: string): string | null => /([\w-]+)\.(ogg|m4a)$/.exec(src)?.[1] ?? null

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
    noise = c.createBuffer(1, c.sampleRate * 2, c.sampleRate)
    const d = noise.getChannelData(0)
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1 // audio is not part of the deterministic sim
    const wind = { gain: silent(c), filter: filter(c, 'bandpass', TUNING.audio.windFreqLow, 0.7) }
    loopNoise(c, 0.5).connect(wind.filter); wind.filter.connect(wind.gain); wind.gain.connect(master)
    const hiss = { gain: silent(c), filter: filter(c, 'highpass', TUNING.audio.hissFreqLow, 0.5) }
    loopNoise(c, 1).connect(hiss.filter); hiss.filter.connect(hiss.gain); hiss.gain.connect(master)
    const scrape = { gain: silent(c), filter: filter(c, 'bandpass', TUNING.audio.scrapeFreq, 4) }
    loopNoise(c, 1.3).connect(scrape.filter); scrape.filter.connect(scrape.gain); scrape.gain.connect(master)
    const lfo = c.createOscillator(), depth = c.createGain() // a 9 Hz square wobble on the scrape gain: a rasp
    lfo.type = 'square'; lfo.frequency.value = 9; depth.gain.value = 0.35
    lfo.connect(depth); depth.connect(scrape.gain.gain); lfo.start()
    const osc = c.createOscillator()
    osc.type = 'sawtooth'; osc.frequency.value = 45
    const low = filter(c, 'lowpass', 300, 0.7), engine = { gain: silent(c), osc }
    osc.connect(low); low.connect(engine.gain); engine.gain.connect(master); osc.start()
    const train = { gain: silent(c), filter: filter(c, 'lowpass', 140, 0.7) } // the Ridge Line's rumble (Q260): low noise, gain by distance (src/audio/mix.ts)
    loopNoise(c, 0.3).connect(train.filter); train.filter.connect(train.gain); train.gain.connect(master)
    v = { wind, hiss, scrape, engine, train }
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
    const allOff = (): boolean => playlist.every((t) => musicOff.includes(t))
  const playMusic = (): void => {
    if (!music || allOff() || !music.paused() || music.busy() || document.hidden) return // (busy: a play() is in flight; or the piece ended and the 'ended' handler loads the next one: a play() now would restart the old one)
    music.play()
  }
  /** Q507: a reload goes on with the same piece from where it was (kept per tab in sessionStorage, like the open pause menu, Q313). */
  const keep = (): void => { const stem = music?.stem(); if (stem) writeResume(encodeMusicResume(stem, music!.time() || 0)) }
  /** The end of a piece (the playlist, Q350 first step): the next enabled one starts on the same backend, round and round. */
  const pieceEnded = (): void => { const t = nextEnabledTrack(playlist, music?.stem() ?? null, musicOff); if (t && music) { music.load(t); keep() } if (wantMusic > 0) playMusic() } // (keep: a reload right after the end goes on with the NEXT piece)

  const fileBackend = (c: AudioContext): MusicBackend => {
    const el = new Audio()
    let ext: 'ogg' | 'm4a' = el.canPlayType('audio/ogg; codecs=opus') ? 'ogg' : 'm4a'
    let pending = false, savedAt = -1, dead = false, source: MediaElementAudioSourceNode | undefined
    const url = (stem: string): string => `${base}assets/music/${stem}.${ext}`
    el.preload = 'auto'
    el.addEventListener('timeupdate', () => { const t = Math.floor(el.currentTime / 2); if (t !== savedAt) { savedAt = t; keep() } }) // (every 2 s of play)
    el.addEventListener('emptied', () => { savedAt = -1 }) // (a new piece: its first save comes at once)
    el.addEventListener('ended', () => { if (!dead) pieceEnded() })
    // an .ogg that fails (older iOS Safari) switches the whole playlist to the .m4a files
    el.addEventListener('error', () => { if (!dead && ext === 'ogg') { ext = 'm4a'; const stem = stemOf(el.src); if (stem) el.src = url(stem); if (wantMusic > 0) playMusic() } })
    source = c.createMediaElementSource(el)
    source.connect(musicBus!)
    return {
      kind: 'recorded',
      stem: () => stemOf(el.src),
      time: () => el.currentTime,
      paused: () => el.paused,
      heard: () => !el.paused,
      busy: () => pending || el.ended,
      load(stem, t = 0) {
        el.src = url(stem)
        if (t > 0) el.addEventListener('loadedmetadata', () => { if (stemOf(el.src) === stem && t < (el.duration || Infinity) - 1) el.currentTime = t }, { once: true })
      },
      play() { pending = true; void el.play().catch(() => {}).finally(() => { pending = false }) },
      pause() { el.pause() },
      dispose() { dead = true; el.pause(); el.removeAttribute('src'); el.load(); source?.disconnect() },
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
    if (kind === 'recorded') return fileBackend(c)
    return (liveBackend = createLiveMusic(c, musicBus!, base, liveHooks()))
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
      const first = resume?.stem ?? nextEnabledTrack(playlist, null, musicOff) ?? playlist[0] ?? 'reverie'
      window.addEventListener('pagehide', keep)
      music = makeBackend(c, pickEngine())
      music.load(first, resume?.t ?? 0)
      if (wantMusic > 0) playMusic()
    } catch { music = undefined }
  }

  const burst = (c: AudioContext, ms: number, type: BiquadFilterType, freq: number, q: number, gain: number): void => {
    const src = c.createBufferSource(), f = filter(c, type, freq, q), g = c.createGain()
    src.buffer = noise!
    const t = c.currentTime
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
    nextMusic() {
      if (!music) return null
      const stem = nextEnabledTrack(playlist, music.stem(), musicOff)
      if (!stem) return null
      music.load(stem)
      if (wantMusic > 0) playMusic()
      return stem
    },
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
      music.load(next)
      if (wantMusic > 0) playMusic()
    },
    musicPlaying() {
      if (!music || allOff() || !music.heard() || wantMusic <= 0 || ctx?.state !== 'running') return null
      return music.stem()
    },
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
    suspend() { music?.pause(); if (ctx && ctx.state === 'running') void ctx.suspend().catch(() => {}) }, // (the music stops where it is, so a hidden tab does not run it on unheard)
    resume() { if (ctx && ctx.state === 'suspended') void ctx.resume().catch(() => {}); if (wantMusic > 0) playMusic() },
  }
}
