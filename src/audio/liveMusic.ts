// Q349 S2 (Pavel, 2026-11-27): the LIVE soundtrack. A soundfont synth (spessasynth_lib, Apache-2.0, an AudioWorklet) plays each piece's small MIDI file
// (public/assets/music/<stem>.mid) with one compressed piano soundfont (piano.sf3: the FreePats Upright Piano KW at Vorbis q2, tools/music/make-sf3.mjs) into the SAME music bus as the recorded
// files, so the bus, the playlist, Music off and the reload-resume work the same (src/audio/engine.ts). Everything of the library is loaded with a dynamic import() only when this backend is made:
// the recorded path, the main bundle and a phone never fetch it. Any failure (the import, the worklet, a fetch, the soundfont) is reported once through `hooks.onFail` and the engine goes on with the
// recorded files at the same piece and position (decisions.md, Q349).
import type { MIDIData, Sequencer, WorkletSynthesizer } from 'spessasynth_lib'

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
  /** Stops and destroys the synth for good (its worklet stops processing). */
  dispose(): void
}

/** How long the library, worklet and soundfont may take (about 4.7 MB in all) before the live engine is given up, counted only while the audio context runs and the tab is shown (a hidden tab, or a context that is not unlocked yet, does not eat it): a stalled fetch must not mean silence for ever. */
export const START_LIMIT_MS = 120_000
/** How long a loaded MIDI may take to be announced by the sequencer (`songChange`) before it counts as a failure; counted like START_LIMIT_MS (only while the context runs and the tab is shown), so a suspended context, a hidden tab or a slow sample preload does not kill the live engine for the session. */
export const LOAD_LIMIT_MS = 30_000
const TICK_MS = 2000

/** The time (s) of a piece's first note: the recordings start there. */
const firstNoteSeconds = (m: MIDIData): number => { const t = m.midiTicksToSeconds(m.firstNoteOn); return Number.isFinite(t) && t > 0 ? t : 0 }

export function createLiveMusic(ctx: AudioContext, bus: AudioNode, base: string, hooks: LiveHooks): LiveMusic {
  let synth: WorkletSynthesizer | undefined, seq: Sequencer | undefined
  let want = false, playing = false, ready = false, dead = false, failed = false, destroyed = false
  let cur: string | null = null, at = 0, token = 0, timer = 0, first = 0
  let onChange: ((name: string | undefined, firstNote: number) => void) | undefined // (the load that waits for the sequencer's `songChange`: it takes only its own piece's announcement)
  const fail = (): void => { if (failed || dead) return; failed = true; hooks.onFail() }
  const destroySynth = (): void => { if (destroyed || !synth) return; destroyed = true; try { synth.disconnect(bus); synth.stopAll(true); synth.destroy() } catch { /* already gone */ } } // (destroy: otherwise the worklet keeps processing)
  const stopTimer = (): void => { if (timer) { clearInterval(timer); timer = 0 } }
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
    load(stem, t = 0) {
      cur = stem; at = t; ready = false; playing = false; stopTimer()
      const mine = ++token
      void started.then(async () => {
        if (dead || !seq) return
        seq.pause()
        const r = await fetch(`${base}assets/music/${stem}.mid`)
        if (!r.ok) throw new Error(`${stem}.mid`)
        const binary = await r.arrayBuffer()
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
        if (t > 0) seq.currentTime = t + firstNote
        ready = true
        startSeq()
      }).catch(() => { if (mine === token) fail() }) // (a superseded load's failure is nobody's)
    },
    play() { want = true; startSeq() },
    pause() {
      want = false
      if (playing && seq) { at = seconds(); seq.pause(); playing = false }
      stopTimer()
    },
    dispose() {
      dead = true; want = false; playing = false; stopTimer(); guard.stop()
      try { seq?.pause() } catch { /* already gone */ }
      destroySynth()
    },
  }
}
