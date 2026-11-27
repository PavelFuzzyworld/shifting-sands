// Q349 S2: the live music backend (src/audio/liveMusic.ts) against a fake spessasynth_lib (no AudioWorklet in node): a load that is overtaken by another, a late songEnded, the start timeout,
// dispose destroying the synth, a MIDI error, and the recording-seconds position (the recordings have their leading silence trimmed, so a position means MIDI time minus the first note).
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const h = vi.hoisted(() => {
  const state = { synths: [] as unknown[], seqs: [] as unknown[], firstNote: 4, firsts: {} as Record<string, number>, manual: false, pending: [] as (() => void)[], addModule: undefined as undefined | (() => Promise<void>) }
  return state
})
interface FakeSeq { handlers: Record<string, (e: unknown) => void>; currentTime: number; play: ReturnType<typeof vi.fn>; pause: ReturnType<typeof vi.fn>; loadNewSongList: ReturnType<typeof vi.fn> }
interface FakeSynth { destroy: ReturnType<typeof vi.fn>; connect: ReturnType<typeof vi.fn>; disconnect: ReturnType<typeof vi.fn> }
vi.mock('spessasynth_lib', () => {
  class WorkletSynthesizer {
    connect = vi.fn(); disconnect = vi.fn(); stopAll = vi.fn(); destroy = vi.fn()
    soundBankManager = { addSoundBank: vi.fn(async () => {}) }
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

import { createLiveMusic, LOAD_LIMIT_MS, START_LIMIT_MS } from '../src/audio/liveMusic.ts'

const flush = async (n = 8): Promise<void> => { for (let i = 0; i < n; i++) await new Promise((r) => setTimeout(r, 0)) }
const mk = (state: 'running' | 'suspended' = 'running') => {
  const ctx = { state, audioWorklet: { addModule: vi.fn(h.addModule ?? (async () => {})) } } as unknown as AudioContext
  const hooks = { onEnded: vi.fn(), onTick: vi.fn(), onFail: vi.fn() }
  const m = createLiveMusic(ctx, {} as AudioNode, './', hooks)
  return { ctx, hooks, m, seq: () => h.seqs.at(-1) as FakeSeq, synth: () => h.synths.at(-1) as FakeSynth }
}

beforeEach(() => {
  h.synths.length = 0; h.seqs.length = 0; h.firstNote = 4; h.firsts = {}; h.manual = false; h.pending.length = 0; h.addModule = undefined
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
