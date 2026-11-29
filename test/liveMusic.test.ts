// Q349 S2: the live music backend (src/audio/liveMusic.ts) against a fake spessasynth_lib (no AudioWorklet in node): a load that is overtaken by another, a late songEnded, the start timeout,
// dispose destroying the synth, a MIDI error, and the recording-seconds position (the recordings have their leading silence trimmed, so a position means MIDI time minus the first note).
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const h = vi.hoisted(() => {
  const state = { sys: [] as [number, string, unknown][], synths: [] as unknown[], seqs: [] as unknown[], firstNote: 4, firsts: {} as Record<string, number>, manual: false, pending: [] as (() => void)[], addModule: undefined as undefined | (() => Promise<void>) }
  return state
})
interface FakeSeq { handlers: Record<string, (e: unknown) => void>; currentTime: number; play: ReturnType<typeof vi.fn>; pause: ReturnType<typeof vi.fn>; loadNewSongList: ReturnType<typeof vi.fn> }
interface FakeSynth { destroy: ReturnType<typeof vi.fn>; connect: ReturnType<typeof vi.fn>; disconnect: ReturnType<typeof vi.fn> }
vi.mock('spessasynth_lib', () => {
  class WorkletSynthesizer {
    connect = vi.fn(); disconnect = vi.fn(); stopAll = vi.fn(); destroy = vi.fn()
    soundBankManager = { addSoundBank: vi.fn(async () => {}) }
    // Q350: the channels' system parameters and program changes, recorded as [channel, name, value]
    midiChannels = Array.from({ length: 16 }, (_, c) => ({ setSystemParameter: (n: string, v: unknown) => { h.sys.push([c, n, v]) } }))
    programChange = vi.fn((c: number, p: number) => { h.sys.push([c, 'program', p]) })
    isReady = Promise.resolve()
    constructor() { h.synths.push(this) }
  }
  class Sequencer {
    handlers: Record<string, (e: unknown) => void> = {}
    eventHandler = { addEvent: (t: string, _id: string, cb: (e: unknown) => void) => { this.handlers[t] = cb } }
    currentTime = 0
    play = vi.fn(); pause = vi.fn()
    // the sequencer announces each song with `songChange` (its fileName, its first note): at once, or (h.manual) when the test calls the queued announcement
    loadNewSongList = vi.fn((list: { fileName: string }[]) => {
      const fileName = list[0]!.fileName, first = h.firsts[fileName] ?? h.firstNote
      const say = (): void => { this.handlers.songChange?.({ songIndex: 0, midiData: { fileName, firstNoteOn: 1, midiTicksToSeconds: () => first } }) }
      if (h.manual) h.pending.push(say); else queueMicrotask(say)
    })
    constructor() { h.seqs.push(this) }
  }
  return { WorkletSynthesizer, Sequencer }
})
vi.mock('spessasynth_lib/dist/spessasynth_processor.min.js?url', () => ({ default: 'processor.js' }))

import { TUNING } from '../src/sim/tuning.ts'
import { MUSIC_AREAS } from '../src/sim/musicArea.ts'
import { AREA_PROGRAM, BANK_LIMIT_MS, BANK_WAIT_MS, createLiveMusic, FADE_STEP_MS, LOAD_LIMIT_MS, START_LIMIT_MS } from '../src/audio/liveMusic.ts'

const flush = async (n = 8): Promise<void> => { for (let i = 0; i < n; i++) await new Promise((r) => setTimeout(r, 0)) }
const mk = (state: 'running' | 'suspended' = 'running') => {
  const ctx = { state, audioWorklet: { addModule: vi.fn(h.addModule ?? (async () => {})) } } as unknown as AudioContext
  const hooks = { onEnded: vi.fn(), onTick: vi.fn(), onFail: vi.fn() }
  const m = createLiveMusic(ctx, {} as AudioNode, './', hooks)
  return { ctx, hooks, m, seq: () => h.seqs.at(-1) as FakeSeq, synth: () => h.synths.at(-1) as FakeSynth }
}

beforeEach(() => {
  h.synths.length = 0; h.seqs.length = 0; h.sys.length = 0; h.firstNote = 4; h.firsts = {}; h.manual = false; h.pending.length = 0; h.addModule = undefined
  vi.stubGlobal('fetch', vi.fn(async () => ({ ok: true, arrayBuffer: async () => new ArrayBuffer(4) })))
})
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals() })

describe('createLiveMusic (Q349 S2)', () => {
  it('plays a piece from the start, and is not "heard" until the synth really plays', async () => {
    const { m, seq } = mk()
    m.load('reverie'); m.play()
    expect(m.paused()).toBe(false); expect(m.heard()).toBe(false) // (still loading: wanted, not heard)
    await flush()
    expect(seq().play).toHaveBeenCalledTimes(1); expect(m.heard()).toBe(true)
    expect(seq().loadNewSongList).toHaveBeenCalledWith([expect.objectContaining({ fileName: 'reverie.mid' })])
    m.dispose()
  })
  it('positions are recording seconds: a resume at 10 s is MIDI time 14 s when the first note is at 4 s, and time() reads back 10', async () => {
    const { m, seq } = mk()
    m.load('schubert-impromptu-d899-3', 10); m.play()
    await flush()
    expect(seq().currentTime).toBe(14)
    seq().currentTime = 20
    expect(m.time()).toBe(16)
    m.pause()
    expect(m.time()).toBe(16) // (kept while paused)
    expect(m.paused()).toBe(true); expect(m.heard()).toBe(false)
    m.dispose()
  })
  it('a load overtaken by another one loads only the newer piece', async () => {
    const { m, seq } = mk()
    m.load('a'); m.play()
    m.load('b')
    await flush()
    expect(seq().loadNewSongList).toHaveBeenCalledTimes(1)
    expect(seq().loadNewSongList).toHaveBeenCalledWith([expect.objectContaining({ fileName: 'b.mid' })])
    expect(m.stem()).toBe('b')
    m.dispose()
  })
  it('a late songEnded (after a load or a pause) does not skip a piece; a real end moves on once', async () => {
    const { m, hooks, seq } = mk()
    m.load('a'); m.play(); await flush()
    seq().handlers.songEnded!({})
    expect(hooks.onEnded).toHaveBeenCalledTimes(1)
    seq().handlers.songEnded!({}) // (the same end twice)
    expect(hooks.onEnded).toHaveBeenCalledTimes(1)
    m.load('b'); m.play(); await flush()
    m.pause()
    seq().handlers.songEnded!({}) // (arrives after the pause)
    expect(hooks.onEnded).toHaveBeenCalledTimes(1)
    m.play(); m.load('c') // (arrives after a load, before it is playing)
    seq().handlers.songEnded!({})
    expect(hooks.onEnded).toHaveBeenCalledTimes(1)
    m.dispose()
  })
  it('a MIDI error is a failure, reported once', async () => {
    const { m, hooks, seq } = mk()
    m.load('a'); m.play(); await flush()
    seq().handlers.midiError!(new Error('bad'))
    seq().handlers.midiError!(new Error('bad'))
    expect(hooks.onFail).toHaveBeenCalledTimes(1)
  })
  it('a failed fetch (no piano.sf3) is a failure and the half-made synth is destroyed', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => ({ ok: false })))
    const { m, hooks, synth } = mk()
    m.load('a'); m.play(); await flush()
    expect(hooks.onFail).toHaveBeenCalledTimes(1)
    expect(synth().destroy).toHaveBeenCalledTimes(1)
  })
  it('dispose destroys the synth (else the worklet keeps processing) and later events do nothing', async () => {
    const { m, hooks, seq, synth } = mk()
    m.load('a'); m.play(); await flush()
    const s = seq(), sy = synth()
    m.dispose(); m.dispose()
    expect(sy.destroy).toHaveBeenCalledTimes(1)
    s.handlers.songEnded!({}); s.handlers.midiError!(new Error('x'))
    expect(hooks.onEnded).not.toHaveBeenCalled(); expect(hooks.onFail).not.toHaveBeenCalled()
  })
  it('dispose while the worklet module is still loading makes no synth at all', async () => {
    let done!: () => void
    h.addModule = () => new Promise<void>((r) => { done = r })
    const { m, hooks } = mk()
    m.load('a'); await flush()
    m.dispose(); done(); await flush()
    expect(h.synths).toHaveLength(0); expect(hooks.onFail).not.toHaveBeenCalled()
  })
  it('the start timeout counts only while the context runs; it fails after START_LIMIT_MS of running time', async () => {
    vi.useFakeTimers()
    h.addModule = () => new Promise<void>(() => {}) // (never loads)
    const a = mk('suspended')
    a.m.load('a')
    await vi.advanceTimersByTimeAsync(START_LIMIT_MS * 2)
    expect(a.hooks.onFail).not.toHaveBeenCalled() // (a context that is not unlocked yet: no time counted)
    const b = mk('running')
    b.m.load('a')
    await vi.advanceTimersByTimeAsync(START_LIMIT_MS - 2000)
    expect(b.hooks.onFail).not.toHaveBeenCalled()
    await vi.advanceTimersByTimeAsync(4000)
    expect(b.hooks.onFail).toHaveBeenCalledTimes(1)
    a.m.dispose()
  })
  it('a songChange that never comes fails the CURRENT load after LOAD_LIMIT_MS of running time; a superseded load that times out ends quietly', async () => {
    vi.useFakeTimers()
    h.manual = true
    const a = mk('running')
    a.m.load('a'); a.m.play()
    await vi.advanceTimersByTimeAsync(LOAD_LIMIT_MS - 2000)
    expect(a.hooks.onFail).not.toHaveBeenCalled()
    await vi.advanceTimersByTimeAsync(4000)
    expect(a.hooks.onFail).toHaveBeenCalledTimes(1)
    const b = mk('running') // (a second backend: load x, then y overtakes it; only y's announcement comes)
    b.m.load('x'); b.m.play()
    await vi.advanceTimersByTimeAsync(100)
    b.m.load('y')
    await vi.advanceTimersByTimeAsync(100)
    h.pending[h.pending.length - 1]!() // (y's)
    await vi.advanceTimersByTimeAsync(LOAD_LIMIT_MS * 2)
    expect(b.hooks.onFail).not.toHaveBeenCalled()
    expect(b.seq().play).toHaveBeenCalledTimes(1)
    const c = mk('suspended') // (a context that is not running: no time counted)
    c.m.load('z')
    await vi.advanceTimersByTimeAsync(LOAD_LIMIT_MS * 3)
    expect(c.hooks.onFail).not.toHaveBeenCalled()
    for (const x of [a, b, c]) x.m.dispose()
  })
  it('a load overtaken while it waits for songChange: the superseded piece\'s announcement is not taken, the seek uses the right first note', async () => {
    h.manual = true; h.firsts = { 'a.mid': 4, 'b.mid': 6 }
    const { m, seq } = mk()
    m.load('a', 10); m.play(); await flush()
    expect(h.pending).toHaveLength(1)
    m.load('b', 10); await flush()
    expect(h.pending).toHaveLength(2)
    h.pending[0]!() // (a's, late)
    await flush()
    expect(seq().play).not.toHaveBeenCalled()
    h.pending[1]!()
    await flush()
    expect(seq().currentTime).toBe(16) // 10 s of recording + b's first note at 6 s
    expect(seq().play).toHaveBeenCalledTimes(1)
    expect(m.time()).toBe(10)
    m.dispose()
  })
  it('a superseded load that fails (its .mid fetch) does not fail the engine', async () => {
    let rejectA!: () => void
    vi.stubGlobal('fetch', vi.fn(async (url: string) => {
      if (url.endsWith('a.mid')) await new Promise<void>((_, no) => { rejectA = () => no(new Error('a.mid')) })
      return { ok: true, arrayBuffer: async () => new ArrayBuffer(4) }
    }))
    const { m, hooks, seq } = mk()
    m.load('b0'); await flush() // (the synth is ready after this)
    m.load('a'); await flush()
    m.load('b'); m.play(); await flush()
    rejectA(); await flush()
    expect(hooks.onFail).not.toHaveBeenCalled()
    expect(seq().play).toHaveBeenCalled(); expect(m.stem()).toBe('b')
    // ... but the CURRENT load failing does
    vi.stubGlobal('fetch', vi.fn(async () => ({ ok: false })))
    m.load('c'); await flush()
    expect(hooks.onFail).toHaveBeenCalledTimes(1)
    m.dispose()
  })
})

// Q350 regional music: the instrument follows the area, crossfaded on a second layer of the same piece.
const be32 = (n: number): number[] => [(n >>> 24) & 255, (n >>> 16) & 255, (n >>> 8) & 255, n & 255]
/** A one-note file on channel 0 (so the second layer is channel 1). */
const oneNote = (): ArrayBuffer => {
  const t = [0, 0x90, 60, 90, 96, 0x80, 60, 0, 0, 0xff, 0x2f, 0]
  return Uint8Array.from([0x4d, 0x54, 0x68, 0x64, ...be32(6), 0, 0, 0, 1, 0x01, 0xe0, 0x4d, 0x54, 0x72, 0x6b, ...be32(t.length), ...t]).buffer
}
const layered = (instruments = true): void => {
  vi.stubGlobal('fetch', vi.fn(async (url: string) => (!instruments && url.endsWith('instruments.sf3') ? { ok: false } : { ok: true, arrayBuffer: async () => (url.endsWith('.mid') ? oneNote() : new ArrayBuffer(4)) })))
}
/** What happened to one channel since `from`: [name, value] pairs. */
const ch = (c: number, from = 0): [string, unknown][] => h.sys.slice(from).filter((e) => e[0] === c).map((e) => [e[1], e[2]])
const last = (c: number, name: string): unknown => h.sys.filter((e) => e[0] === c && e[1] === name).at(-1)?.[2]

describe('regional music: the instrument by area (Q350)', () => {
  it('a piece starts in the area\'s instrument: its program locked, layer A at full gain, the second layer muted (no voices)', async () => {
    layered()
    const { m, hooks } = mk()
    m.setArea('harp', 0)
    m.load('a'); m.play(); await flush()
    expect(last(0, 'program')).toBe(AREA_PROGRAM.harp); expect(AREA_PROGRAM.harp).toBe(46)
    expect(ch(0)).toContainEqual(['presetLock', true]); expect(last(0, 'presetLock')).toBe(true) // (locked at the end: the file's own program changes cannot undo it)
    expect(last(0, 'isMuted')).toBe(false); expect(last(0, 'gain')).toBe(TUNING.music.gain.harp)
    expect(last(1, 'isMuted')).toBe(true); expect(last(1, 'gain')).toBe(0)
    expect(hooks.onFail).not.toHaveBeenCalled()
    m.dispose()
  })
  it('the programs: piano 0, harp 46, choir 52, flute 73, oboe 68; Q778: the 19 more, one General MIDI program each', () => {
    expect(AREA_PROGRAM).toMatchObject({ piano: 0, harp: 46, choir: 52, flute: 73, oboe: 68 })
    expect(AREA_PROGRAM).toMatchObject({ strings: 48, violin: 40, cello: 42, pizzicato: 45, guitar: 24, sitar: 104, panflute: 75, ocarina: 79, kalimba: 108, accordion: 21, clarinet: 71, bassoon: 70, horn: 60, recorder: 74, celesta: 8, musicbox: 10, vibraphone: 11, marimba: 12, harpsichord: 6 })
    for (const a of MUSIC_AREAS) expect(Number.isInteger(AREA_PROGRAM[a])).toBe(true)
    expect(new Set(Object.values(AREA_PROGRAM)).size).toBe(MUSIC_AREAS.length) // (no two instruments share a program)
  })
  it('an area change while playing crossfades on the second layer: the piece is not reloaded, restarted or moved; one layer is left playing', async () => {
    vi.useFakeTimers(); layered()
    const { m, seq } = mk()
    m.setArea('piano', 0)
    m.load('a'); m.play(); await vi.advanceTimersByTimeAsync(50)
    const s = seq(), loads = s.loadNewSongList.mock.calls.length, plays = s.play.mock.calls.length, at = s.currentTime
    const from = h.sys.length
    expect(m.instrument()).toBe('piano')
    m.setArea('flute', 4)
    expect(last(1, 'program')).toBe(73); expect(last(1, 'isMuted')).toBe(false) // (the other layer: the new instrument, switched on)
    expect(m.instrument()).toBe('flute') // (Q730: Now playing names the instrument fading in)
    await vi.advanceTimersByTimeAsync(2000) // (halfway: both audible, equal power)
    const g0 = last(0, 'gain') as number, g1 = last(1, 'gain') as number
    expect(g0).toBeGreaterThan(0.5); expect(g0).toBeLessThan(0.8); expect(g1).toBeGreaterThan(0.5); expect(g1).toBeLessThan(0.8)
    expect(last(0, 'isMuted')).toBe(false)
    await vi.advanceTimersByTimeAsync(2100)
    expect(ch(0, from)).toContainEqual(['isMuted', true]); expect(last(0, 'isMuted')).toBe(true) // (the old layer ends muted)
    expect(last(1, 'gain')).toBe(TUNING.music.gain.flute); expect(last(1, 'isMuted')).toBe(false)
    expect(s.loadNewSongList).toHaveBeenCalledTimes(loads); expect(s.play).toHaveBeenCalledTimes(plays); expect(s.currentTime).toBe(at); expect(m.heard()).toBe(true) // (same piece, same place)
    m.setArea('oboe', 4) // (and on: the roles swapped, layer A is the new one)
    expect(last(0, 'program')).toBe(68); expect(last(0, 'isMuted')).toBe(false)
    await vi.advanceTimersByTimeAsync(4100)
    expect(last(1, 'isMuted')).toBe(true); expect(last(0, 'gain')).toBe(TUNING.music.gain.oboe)
    m.dispose()
  })
  it('the steps are FADE_STEP_MS apart and a new change in the middle of a fade completes the first one at once', async () => {
    vi.useFakeTimers(); layered()
    const { m } = mk()
    m.setArea('piano', 0)
    m.load('a'); m.play(); await vi.advanceTimersByTimeAsync(50)
    m.setArea('harp', 4)
    const n0 = h.sys.length
    await vi.advanceTimersByTimeAsync(FADE_STEP_MS)
    expect(h.sys.length - n0).toBe(4) // (two layers x isMuted + gain, once per step)
    await vi.advanceTimersByTimeAsync(1000)
    m.setArea('choir', 4)
    expect(last(0, 'program')).toBe(52); expect(last(0, 'gain')).toBe(0) // (the harp is complete: layer B is the front, at full gain; the choir comes up on layer A)
    expect(last(1, 'gain')).toBe(TUNING.music.gain.harp); expect(last(1, 'program')).toBe(46)
    await vi.advanceTimersByTimeAsync(4100)
    expect(last(0, 'gain')).toBe(TUNING.music.gain.choir); expect(last(1, 'isMuted')).toBe(true)
    m.dispose()
  })
  it('paused or loading, a change is at once (no timer); the piece comes back in the new instrument', async () => {
    vi.useFakeTimers(); layered()
    const { m } = mk()
    m.setArea('piano', 0)
    m.load('a'); m.play(); await vi.advanceTimersByTimeAsync(50)
    m.pause()
    m.setArea('oboe', 4)
    expect(last(0, 'program')).toBe(68); expect(last(0, 'gain')).toBe(TUNING.music.gain.oboe); expect(last(1, 'isMuted')).toBe(true)
    const n = h.sys.length
    await vi.advanceTimersByTimeAsync(5000)
    expect(h.sys.length).toBe(n) // (nothing runs on)
    m.dispose()
  })
  it('pausing in the middle of a fade completes it; dispose stops the timer', async () => {
    vi.useFakeTimers(); layered()
    const { m } = mk()
    m.setArea('piano', 0)
    m.load('a'); m.play(); await vi.advanceTimersByTimeAsync(50)
    m.setArea('flute', 4)
    await vi.advanceTimersByTimeAsync(1000)
    m.pause()
    expect(last(1, 'gain')).toBe(TUNING.music.gain.flute); expect(last(0, 'isMuted')).toBe(true)
    m.play(); m.setArea('harp', 4); await vi.advanceTimersByTimeAsync(500)
    m.dispose()
    const n = h.sys.length
    await vi.advanceTimersByTimeAsync(5000)
    expect(h.sys.length).toBe(n)
  })
  it('without instruments.sf3 the piano plays everywhere and the live engine does not fail', async () => {
    layered(false)
    const { m, hooks } = mk()
    m.setArea('harp', 0)
    m.load('a'); m.play(); await flush()
    expect(last(0, 'program')).toBe(0)
    m.setArea('choir', 4); await flush()
    expect(h.sys.some((e) => e[1] === 'program' && e[2] !== 0)).toBe(false)
    expect(m.instrument()).toBe('piano') // (Q730: Now playing says piano, the instrument heard)
    expect(hooks.onFail).not.toHaveBeenCalled(); expect(m.heard()).toBe(true)
    m.dispose()
  })
  it('a file that cannot be layered still changes instrument (at once, on every melodic channel)', async () => {
    const { m } = mk() // (the default fetch gives a 4-byte "MIDI": no layers)
    m.setArea('oboe', 4)
    m.load('a'); m.play(); await flush()
    expect(last(0, 'program')).toBe(68); expect(last(15, 'program')).toBe(68); expect(ch(9).length).toBe(0) // (never the drum channel)
    m.setArea('piano', 4)
    expect(last(0, 'program')).toBe(0)
    m.dispose()
  })
  it('a HANGING instruments.sf3 delays the first note only BANK_WAIT_MS (Q765), never fails the engine: then the piano plays, and after the bank\'s own timeout it stays piano', async () => {
    vi.useFakeTimers()
    vi.stubGlobal('fetch', vi.fn((url: string) => (url.endsWith('instruments.sf3') ? new Promise(() => {}) : Promise.resolve({ ok: true, arrayBuffer: async () => (url.endsWith('.mid') ? oneNote() : new ArrayBuffer(4)) }))))
    const { m, hooks, seq } = mk()
    m.setArea('harp', 0)
    m.load('a'); m.play(); await vi.advanceTimersByTimeAsync(50)
    expect(m.heard()).toBe(false); expect(seq().play).not.toHaveBeenCalled() // (waiting for the harp, not starting on the piano)
    await vi.advanceTimersByTimeAsync(BANK_WAIT_MS + 1100)
    expect(m.heard()).toBe(true); expect(seq().play).toHaveBeenCalledTimes(1) // (the wait is over: on the piano)
    expect(last(0, 'program')).toBe(0)
    await vi.advanceTimersByTimeAsync(START_LIMIT_MS + BANK_LIMIT_MS)
    expect(hooks.onFail).not.toHaveBeenCalled(); expect(m.heard()).toBe(true); expect(last(0, 'program')).toBe(0)
    m.dispose()
  })
  it('Q765: a bank that arrives within the wait starts the piece in the area\'s instrument, never on the piano first', async () => {
    vi.useFakeTimers()
    let arrive!: () => void
    vi.stubGlobal('fetch', vi.fn((url: string) => (url.endsWith('instruments.sf3') ? new Promise((res) => { arrive = () => res({ ok: true, arrayBuffer: async () => new ArrayBuffer(4) }) }) : Promise.resolve({ ok: true, arrayBuffer: async () => (url.endsWith('.mid') ? oneNote() : new ArrayBuffer(4)) }))))
    const { m, seq } = mk()
    m.setArea('flute', 0)
    m.load('a'); m.play(); await vi.advanceTimersByTimeAsync(2000)
    expect(seq().play).not.toHaveBeenCalled()
    arrive(); await vi.advanceTimersByTimeAsync(50)
    expect(seq().play).toHaveBeenCalledTimes(1); expect(last(0, 'program')).toBe(73); expect(m.instrument()).toBe('flute')
    m.dispose()
  })
  it('Q765: a dispose or a newer load during the wait: the old piece never plays; an area turning to the piano ends the wait; after one wait ran out the next piece starts at once', async () => {
    vi.useFakeTimers()
    vi.stubGlobal('fetch', vi.fn((url: string) => (url.endsWith('instruments.sf3') ? new Promise(() => {}) : Promise.resolve({ ok: true, arrayBuffer: async () => (url.endsWith('.mid') ? oneNote() : new ArrayBuffer(4)) }))))
    const d = mk()
    d.m.setArea('harp', 0); d.m.load('a'); d.m.play(); await vi.advanceTimersByTimeAsync(1000)
    d.m.dispose(); await vi.advanceTimersByTimeAsync(BANK_WAIT_MS + 2000)
    expect(d.seq().play).not.toHaveBeenCalled(); expect(d.hooks.onFail).not.toHaveBeenCalled()
    const p = mk()
    p.m.setArea('harp', 0); p.m.load('a'); p.m.play(); await vi.advanceTimersByTimeAsync(1000)
    p.m.setArea('piano', 0); await vi.advanceTimersByTimeAsync(50)
    expect(p.seq().play).toHaveBeenCalledTimes(1); expect(last(0, 'program')).toBe(0) // (the piano needs no bank: no more waiting)
    p.m.dispose()
    const n = mk()
    n.m.setArea('harp', 0); n.m.load('a'); n.m.play(); await vi.advanceTimersByTimeAsync(BANK_WAIT_MS + 1100)
    expect(n.seq().play).toHaveBeenCalledTimes(1)
    n.m.load('b'); n.m.play(); await vi.advanceTimersByTimeAsync(50)
    expect(n.seq().play).toHaveBeenCalledTimes(2) // (the wait ran out once: the next piece does not wait again)
    n.m.dispose()
  })
  it('a bank that arrives after the wait crossfades the current area in on the playing piece; a bank that fails never fails the engine', async () => {
    vi.useFakeTimers()
    let arrive!: () => void
    vi.stubGlobal('fetch', vi.fn((url: string) => (url.endsWith('instruments.sf3') ? new Promise((res) => { arrive = () => res({ ok: true, arrayBuffer: async () => new ArrayBuffer(4) }) }) : Promise.resolve({ ok: true, arrayBuffer: async () => (url.endsWith('.mid') ? oneNote() : new ArrayBuffer(4)) }))))
    const { m, hooks, seq } = mk()
    m.setArea('flute', 0)
    m.load('a'); m.play(); await vi.advanceTimersByTimeAsync(BANK_WAIT_MS + 1100)
    expect(last(0, 'program')).toBe(0)
    const plays = seq().play.mock.calls.length
    arrive(); await vi.advanceTimersByTimeAsync(50)
    expect(last(1, 'program')).toBe(73); expect(last(1, 'isMuted')).toBe(false) // (the flute comes up on the other layer)
    await vi.advanceTimersByTimeAsync(TUNING.music.areaFade * 1000 + 200)
    expect(last(1, 'gain')).toBe(TUNING.music.gain.flute); expect(last(0, 'isMuted')).toBe(true)
    expect(seq().play).toHaveBeenCalledTimes(plays); expect(hooks.onFail).not.toHaveBeenCalled()
    m.dispose()
    layered(false) // (a failing bank)
    const f = mk()
    f.m.setArea('flute', 0); f.m.load('a'); f.m.play(); await vi.advanceTimersByTimeAsync(50)
    expect(f.hooks.onFail).not.toHaveBeenCalled(); expect(f.m.heard()).toBe(true)
    f.m.dispose()
  })
})
