// Q349 S2 (Pavel, 2026-11-27): the LIVE soundtrack. A soundfont synth (spessasynth_lib, Apache-2.0, an AudioWorklet) plays each piece's small MIDI file
// (public/assets/music/<stem>.mid) with one compressed piano soundfont (piano.sf3: the FreePats Upright Piano KW at Vorbis q2, tools/music/make-sf3.mjs) into the SAME music bus as the recorded
// files, so the bus, the playlist, Music off and the reload-resume work the same (src/audio/engine.ts). Everything of the library is loaded with a dynamic import() only when this backend is made:
// the recorded path, the main bundle and a phone never fetch it. Any failure (the import, the worklet, a fetch, the soundfont) is reported once through `hooks.onFail` and the engine goes on with the
// recorded files at the same piece and position (decisions.md, Q349).
// Q350 regional music (Pavel, 2026-11-27): the INSTRUMENT follows the area under the ship (src/sim/musicArea.ts), the piece does not change. Piano = program 0 of piano.sf3; harp, choir, flute and oboe are four presets of instruments.sf3
// (FluidR3_GM, MIT, tools/music/make-instruments.mjs; no program 0 in it, so it never shadows the piano). The crossfade plays the piece on TWO layers: src/audio/midiLayers.ts rewrites each MIDI so every note channel is played
// a second time on a free channel; the layers are note for note the same, so they stay in step by construction and an area change never restarts or seeks the piece. The sounding layer is on at its instrument's level (TUNING.music.gain) with its instrument's program;
// the other layer is MUTED (a muted channel drops its notes, so it costs no voices) until a change: then it gets the new program, is unmuted, and the two gains ramp equal-power over the fade (the channels' own SYSTEM gain and mute,
// which no MIDI message can touch; the files use CC7 for their dynamics and never CC11). The program of each channel is locked (presetLock) so the file's own program changes cannot undo the choice. A note already held on the
// sounding layer when the change starts is not on the new layer (it fades out with the old one); new notes are. If instruments.sf3 cannot be loaded the piano plays everywhere (never a failure of the live engine).
import type { MIDIData, Sequencer, WorkletSynthesizer } from 'spessasynth_lib'
import type { MusicArea } from '../sim/musicArea.ts'
import { TUNING } from '../sim/tuning.ts'
import { layerMidi } from './midiLayers.ts'

export interface LiveHooks {
  /** The piece reached its end (the engine starts the next enabled one). */
  onEnded(): void
  /** Every ~2 s while playing: the engine keeps the reload-resume. */
  onTick(): void
  /** The synth could not start: the engine falls back to the recorded files. Called at most once. */
  onFail(): void
}
export interface LiveMusic {
  readonly kind: 'live'
  /** Never: a play() while loading just waits (the engine's MusicBackend shape asks for it). */
  busy(): boolean
  /** The piece loaded (or loading) and where its playhead is; null before the first load. */
  stem(): string | null
  /** Seconds into the piece, counted like the RECORDING: its leading silence is trimmed (tools/music/render-music.sh), so this is the MIDI time minus the time of the first note. (The reload-resume key and a hand-over between the engines both mean these seconds.) */
  time(): number
  /** True while the music is not wanted (a pause, or nothing started): while the synth is still loading, a wanted play counts as playing. */
  paused(): boolean
  /** True only once the synth is really playing (not while it is still loading): what "Now playing" and `musicPlaying()` ask. */
  heard(): boolean
  /** Loads piece `stem` with the playhead at `t` s (recording seconds, see `time`), stopped: `play()` starts it. */
  load(stem: string, t?: number): void
  play(): void
  pause(): void
  /** Q350: the instrument to play (the area under the ship). It crossfades over `fadeS` seconds (0 = switches at once, also what happens when the music is not playing or the piece has no room for a second layer); the piece and its position are untouched. A piece loaded later starts in this instrument. Without instruments.sf3 everything stays piano. */
  setArea(id: MusicArea, fadeS: number): void
  /** Q774: the engine's name for `setArea(id, 0)` (the recorded backend has a quiet version that settles nothing). */
  setAreaQuiet(id: MusicArea): void
  /** Q730: the instrument heard now (the one fading in once a crossfade has begun; the piano while instruments.sf3 is missing). */
  instrument(): MusicArea
  /** Stops and destroys the synth for good (its worklet stops processing). */
  dispose(): void
}
/** The General MIDI program of each instrument: piano = the piano.sf3 preset, the others come from instruments.sf3 (tools/music/make-instruments.mjs). */
export const AREA_PROGRAM: Readonly<Record<MusicArea, number>> = {
  piano: 0, harp: 46, choir: 52, flute: 73, oboe: 68,
  // (Q778, Pavel 2026-11-28: GM program numbers of the 19 more instruments, all in instruments.sf3)
  strings: 48, violin: 40, cello: 42, pizzicato: 45, guitar: 24, sitar: 104, panflute: 75, ocarina: 79, kalimba: 108, accordion: 21, clarinet: 71, bassoon: 70, horn: 60, recorder: 74, celesta: 8, musicbox: 10, vibraphone: 11, marimba: 12, harpsichord: 6,
}
/** How often the crossfade's gains are set (ms). */
export const FADE_STEP_MS = 50

/** How long the library, worklet and piano.sf3 (about 3.9 MB in all; the 5.3 MB instruments.sf3 loads OUTSIDE this guard, with BANK_LIMIT_MS, Q778) may take before the live engine is given up, counted only while the audio context runs and the tab is shown (a hidden tab, or a context that is not unlocked yet, does not eat it): a stalled fetch must not mean silence for ever. */
export const START_LIMIT_MS = 120_000
/** How long a loaded MIDI may take to be announced by the sequencer (`songChange`) before it counts as a failure; counted like START_LIMIT_MS (only while the context runs and the tab is shown), so a suspended context, a hidden tab or a slow sample preload does not kill the live engine for the session. */
export const LOAD_LIMIT_MS = 30_000
/** How long instruments.sf3 may take (counted like START_LIMIT_MS) before the piano is kept for the session: the area instruments are an extra, never worth the live engine. */
export const BANK_LIMIT_MS = 120_000 // (Q778: was 30 s for a 1.1 MB bank; the bank is now 5x bigger, and giving it up means the piano everywhere for the session)
/** Q765 (Pavel 2026-11-28: "when a game starts, the music starts playing with a piano, then changes to the actual instrument of the current location. can we avoid starting with the wrong instrument?"): a piece whose area wants an instrument from instruments.sf3 waits for that bank up to this long before it starts; only a slower (or failed) bank starts it on the piano, which then crossfades as before. */
export const BANK_WAIT_MS = 8_000
const TICK_MS = 2000

/** The time (s) of a piece's first note: the recordings start there. */
const firstNoteSeconds = (m: MIDIData): number => { const t = m.midiTicksToSeconds(m.firstNoteOn); return Number.isFinite(t) && t > 0 ? t : 0 }

export function createLiveMusic(ctx: AudioContext, bus: AudioNode, base: string, hooks: LiveHooks): LiveMusic {
  let synth: WorkletSynthesizer | undefined, seq: Sequencer | undefined
  let want = false, playing = false, ready = false, dead = false, failed = false, destroyed = false
  let cur: string | null = null, at = 0, token = 0, timer = 0, first = 0
  let hasBank = false // (instruments.sf3 loaded)
  let bankSettled: () => void = () => {}
  const bankDone = new Promise<void>((res) => { bankSettled = res }) // (Q765: resolves when instruments.sf3 has loaded, failed or timed out)
  let waitedOut = false // (Q765: a wait ran out once: later pieces start at once, on the piano until the bank arrives, so a hanging bank never silences every piece for BANK_WAIT_MS)
  let wakeWait: (() => void) | undefined // (Q765: ends a running wait early: the area turned to the piano, which needs no bank)
  let wantArea: MusicArea = 'piano', shown: MusicArea = 'piano', fadeTo: MusicArea | null = null, fadeTimer = 0
  let layers: { a: number[]; b: number[] } = { a: [], b: [] }, front = 0 // (front: which layer sounds, 0 = a, 1 = b)
  let onChange: ((name: string | undefined, firstNote: number) => void) | undefined // (the load that waits for the sequencer's `songChange`: it takes only its own piece's announcement)
  const fail = (): void => { if (failed || dead) return; failed = true; hooks.onFail() }
  const destroySynth = (): void => { if (destroyed || !synth) return; destroyed = true; try { synth.disconnect(bus); synth.stopAll(true); synth.destroy() } catch { /* already gone */ } } // (destroy: otherwise the worklet keeps processing)
  const stopTimer = (): void => { if (timer) { clearInterval(timer); timer = 0 } }
  const eff = (a: MusicArea): MusicArea => (a === 'piano' || hasBank ? a : 'piano')
  const chans = (k: number): number[] => (k === 0 ? layers.a : layers.b)
  /** Gives channels `cs` the instrument's program (unlocking the preset for that one change, then locking it again against the file's own program changes). */
  const setProgram = (cs: number[], area: MusicArea): void => {
    if (!synth) return
    for (const c of cs) {
      const ch = synth.midiChannels[c]
      if (!ch) continue
      ch.setSystemParameter('presetLock', false); synth.programChange(c, AREA_PROGRAM[area]); ch.setSystemParameter('presetLock', true)
    }
  }
  const setMix = (cs: number[], muted: boolean, gain: number): void => {
    for (const c of cs) { const ch = synth?.midiChannels[c]; if (ch) { ch.setSystemParameter('isMuted', muted); ch.setSystemParameter('gain', gain) } }
  }
  const stopFade = (): void => { if (fadeTimer) { clearInterval(fadeTimer); fadeTimer = 0 } fadeTo = null }
  /** The front layer plays `area` alone, the other one is muted. */
  const snap = (area: MusicArea): void => {
    stopFade()
    setProgram(chans(front), area); setMix(chans(front), false, TUNING.music.gain[area]) // (the instrument's level, so the areas are equally loud)
    if (chans(1 - front).length) setMix(chans(1 - front), true, 0)
    shown = area
  }
  /** Ends a running crossfade at once: the new layer is the front. */
  const finishFade = (): void => {
    if (fadeTo === null) return
    const to = fadeTo, old = front
    stopFade()
    front = 1 - front
    setMix(chans(old), true, 0); setMix(chans(front), false, TUNING.music.gain[to])
    shown = to
  }
  /** Moves the sound to the wanted instrument (a crossfade while playing, else at once). Nothing before a piece is loaded: the load applies it. */
  const retarget = (fadeS: number): void => {
    if (!synth || !layers.a.length) return
    const target = eff(wantArea)
    if (target === (fadeTo ?? shown)) return
    if (fadeTo !== null) finishFade()
    if (target === shown) return
    const other = chans(1 - front), mine = chans(front), gMine = TUNING.music.gain[shown], gOther = TUNING.music.gain[target]
    if (!(fadeS > 0) || !playing || !other.length) { snap(target); return }
    fadeTo = target
    setProgram(other, target); setMix(other, false, 0)
    const steps = Math.max(1, Math.round((fadeS * 1000) / FADE_STEP_MS)); let k = 0
    fadeTimer = setInterval(() => {
      k++
      const f = Math.min(1, k / steps)
      setMix(mine, false, gMine * Math.cos((f * Math.PI) / 2)); setMix(other, false, gOther * Math.sin((f * Math.PI) / 2)) // (equal power)
      if (k >= steps) finishFade()
    }, FADE_STEP_MS) as unknown as number
  }
  const seconds = (): number => Math.max(0, (seq?.currentTime ?? 0) - first)

  /** A guard that rejects after `limitMs` of time spent with a running context and a shown tab (checked every second); `stop()` ends it. */
  const runningGuard = (limitMs: number, what: string): { limit: Promise<never>; stop(): void } => {
    let spent = 0, id = 0
    const limit = new Promise<never>((_, no) => {
      id = setInterval(() => {
        const hidden = typeof document !== 'undefined' && document.hidden
        if (ctx.state === 'running' && !hidden) spent += 1000
        if (spent >= limitMs) { clearInterval(id); no(new Error(what)) }
      }, 1000) as unknown as number
    })
    return { limit, stop: () => clearInterval(id) }
  }

  const init = async (): Promise<void> => {
    const [lib, worklet] = await Promise.all([import('spessasynth_lib'), import('spessasynth_lib/dist/spessasynth_processor.min.js?url')])
    await ctx.audioWorklet.addModule(worklet.default)
    if (dead) return
    const s = new lib.WorkletSynthesizer(ctx)
    synth = s
    if (dead) { destroySynth(); return } // (disposed while the synth was being made)
    s.connect(bus)
    const r = await fetch(`${base}assets/music/piano.sf3`)
    if (!r.ok) throw new Error('piano.sf3')
    await s.soundBankManager.addSoundBank(await r.arrayBuffer(), 'piano') // (hands the buffer to the worklet)
    await s.isReady
    if (dead) { destroySynth(); return }
    const q = new lib.Sequencer(s) // (loops 0 times by default: a piece ends with `songEnded`, and the engine moves on)
    // a late `songEnded` (the worklet's message can arrive after a load or a pause) must not skip a piece: only a piece that is really playing can end (load and pause clear `playing`)
    q.eventHandler.addEvent('songEnded', 'shift-music', () => { if (!playing) return; playing = false; want = false; at = 0; stopTimer(); hooks.onEnded() })
    q.eventHandler.addEvent('songChange', 'shift-music', (e) => {
      const name = e.midiData.fileName, f = firstNoteSeconds(e.midiData)
      if (name === undefined || name === `${cur}.mid`) first = f // (a superseded piece's late announcement must not set the current one's first note)
      onChange?.(name, f)
    })
    q.eventHandler.addEvent('midiError', 'shift-music', () => { fail() }) // (a MIDI file the sequencer cannot parse: the live engine is given up)
    seq = q
    void loadBank(s) // (Q350: not awaited; Q765: a piece whose area wants a bank instrument waits for it up to BANK_WAIT_MS in load(), the piano area never waits)
  }
  /** Q350: the 23 area instruments (5.3 MB since Q778; was the four, 1.1 MB), loaded AFTER the synth is ready, with their own timeout: the piano plays until they arrive (then the current area crossfades in), and a failure, a hang or a timeout only leaves the piano everywhere: never a failure of the live engine, never a delay of the first note beyond BANK_WAIT_MS (Q765). */
  const loadBank = async (s: WorkletSynthesizer): Promise<void> => {
    const g = runningGuard(BANK_LIMIT_MS, 'instruments.sf3 timed out')
    try {
      await Promise.race([(async () => {
        const ri = await fetch(`${base}assets/music/instruments.sf3`)
        if (!ri.ok) throw new Error('instruments.sf3')
        await s.soundBankManager.addSoundBank(await ri.arrayBuffer(), 'instruments')
      })(), g.limit])
      if (dead) return
      hasBank = true
      retarget(TUNING.music.areaFade)
    } catch { /* piano only */ } finally { g.stop(); bankSettled() }
  }
  const guard = runningGuard(START_LIMIT_MS, 'live music start timed out')
  const started = Promise.race([init(), guard.limit])
  started.then(guard.stop, guard.stop)
  started.catch(() => { if (!dead) destroySynth(); fail() })

  const startSeq = (): void => {
    if (!ready || !seq || playing || !want) return
    seq.play(); playing = true
    if (!timer) timer = setInterval(hooks.onTick, TICK_MS) as unknown as number
  }

  return {
    kind: 'live',
    busy: () => false,
    stem: () => cur,
    time: () => (playing && seq ? seconds() : at),
    paused: () => !want,
    heard: () => playing,
    instrument: () => fadeTo ?? shown,
    load(stem, t = 0) {
      cur = stem; at = t; ready = false; playing = false; stopTimer()
      const mine = ++token
      void started.then(async () => {
        if (dead || !seq) return
        seq.pause()
        const r = await fetch(`${base}assets/music/${stem}.mid`)
        if (!r.ok) throw new Error(`${stem}.mid`)
        const lay = layerMidi(await r.arrayBuffer()), binary = lay.bytes // (Q350: the second layer for the crossfade)
        if (dead || mine !== token || !seq) return // (a newer load, or a dispose, overtook this one)
        const wait = runningGuard(LOAD_LIMIT_MS, `${stem}.mid: no songChange`)
        let mark: ((name: string | undefined, n: number) => void) | undefined
        const changed = new Promise<number>((res, no) => {
          mark = onChange = (name, n) => { if (name === undefined || name === `${stem}.mid`) res(n) } // (another piece's announcement is not ours)
          wait.limit.catch((e: Error) => { if (mine === token) no(e); else res(0) }) // (a superseded load that times out just ends)
        })
        seq.loadNewSongList([{ binary, fileName: `${stem}.mid` }])
        // the resume position is in recording seconds: the MIDI's own time is that plus the first note's (the recording starts at the first note), known once the sequencer has announced the song
        const firstNote = await changed.finally(() => { wait.stop(); if (onChange === mark) onChange = undefined })
        if (dead || mine !== token || !seq) return
        if (wantArea !== 'piano' && !hasBank && !waitedOut) { // (Q765: the area's instrument is not here yet: wait for it a little rather than start on the piano)
          const w = runningGuard(BANK_WAIT_MS, 'bank wait')
          await Promise.race([bankDone, w.limit.catch(() => { waitedOut = true }), new Promise<void>((res) => { wakeWait = res })]).finally(() => { w.stop(); wakeWait = undefined })
          if (dead || mine !== token || !seq) return
        }
        stopFade(); front = 0 // (the channels of the new piece: the file's own note channels, else every melodic channel)
        layers = lay.a.length ? { a: lay.a, b: lay.b } : { a: [0, 1, 2, 3, 4, 5, 6, 7, 8, 10, 11, 12, 13, 14, 15], b: [] }
        snap(eff(wantArea)) // (the piece starts in the current area's instrument)
        if (t > 0) seq.currentTime = t + firstNote
        ready = true
        startSeq()
      }).catch(() => { if (mine === token) fail() }) // (a superseded load's failure is nobody's)
    },
    play() { want = true; startSeq() },
    pause() {
      want = false
      if (playing && seq) { at = seconds(); seq.pause(); playing = false }
      stopTimer(); finishFade() // (a crossfade does not run on while the music is paused)
    },
    setArea(id, fadeS) {
      wantArea = id
      if (id === 'piano') wakeWait?.()
      retarget(fadeS)
    },
    setAreaQuiet(id) { this.setArea(id, 0) },
    dispose() {
      dead = true; want = false; playing = false; stopTimer(); stopFade(); guard.stop()
      try { seq?.pause() } catch { /* already gone */ }
      destroySynth()
    },
  }
}
