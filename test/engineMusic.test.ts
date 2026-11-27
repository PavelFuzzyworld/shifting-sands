// Q349 S2: the engine's music hand-over (src/audio/engine.ts switchTo / liveHooks / unlock) with a fake live backend, a fake <audio> element and a fake AudioContext (no browser here):
// the choice at start, the hand-over at the same piece and position, a live failure handing over for good (liveFailed sticks), and unlock() starting again when a failed hand-over left no backend.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

interface FakeLive { kind: 'live'; hooks: { onEnded(): void; onTick(): void; onFail(): void }; stemNow: string | null; at: number; want: boolean; isHeard: boolean; disposed: boolean; loads: [string, number][] }
const h = vi.hoisted(() => ({ lives: [] as unknown[], audios: [] as unknown[], audioThrows: false }))
vi.mock('../src/audio/liveMusic.ts', () => ({
  createLiveMusic: (_c: unknown, _b: unknown, _base: string, hooks: FakeLive['hooks']) => {
    const f: FakeLive & Record<string, unknown> = { kind: 'live', hooks, stemNow: null, at: 0, want: false, isHeard: false, disposed: false, loads: [] }
    Object.assign(f, {
      busy: () => false, stem: () => f.stemNow, time: () => f.at, paused: () => !f.want, heard: () => f.isHeard,
      load: (s: string, t = 0) => { f.stemNow = s; f.at = t; f.loads.push([s, t]) },
      play: () => { f.want = true }, pause: () => { f.want = false }, dispose: () => { f.disposed = true },
    })
    h.lives.push(f)
    return f
  },
}))
import { createAudio } from '../src/audio/engine.ts'
import { encodeMusicResume } from '../src/audio/mix.ts'

class FakeAudio {
  src = ''; paused = true; ended = false; currentTime = 0; duration = 100; preload = ''
  private ls: Record<string, ((...a: unknown[]) => void)[]> = {}
  constructor() { if (h.audioThrows) throw new Error('no audio'); h.audios.push(this) }
  canPlayType() { return 'probably' }
  addEventListener(t: string, f: (...a: unknown[]) => void) { (this.ls[t] ??= []).push(f) }
  fire(t: string) { for (const f of [...(this.ls[t] ?? [])]) f() }
  async play() { this.paused = false }
  pause() { this.paused = true }
  removeAttribute() { this.src = '' }
  load() {}
}
const param = () => ({ value: 0, setTargetAtTime() {}, setValueAtTime() {}, linearRampToValueAtTime() {}, exponentialRampToValueAtTime() {} })
const node = () => ({ gain: param(), frequency: param(), Q: param(), playbackRate: param(), type: '', buffer: null, loop: false, connect() {}, disconnect() {}, start() {}, stop() {}, onended: null })
class FakeCtx {
  state = 'running'; sampleRate = 48000; destination = node(); currentTime = 0
  createGain() { return node() } createDynamicsCompressor() { return node() } createBiquadFilter() { return node() } createOscillator() { return node() }
  createBufferSource() { return node() } createMediaElementSource() { return node() }
  createBuffer(_c: number, n: number) { return { getChannelData: () => new Float32Array(n) } }
  async resume() {} async suspend() {} decodeAudioData() { return Promise.reject(new Error('no')) }
}
const store = new Map<string, string>()
const lives = (): FakeLive[] => h.lives as FakeLive[]
const audios = (): FakeAudio[] => h.audios as FakeAudio[]

beforeEach(() => {
  h.lives.length = 0; h.audios.length = 0; h.audioThrows = false; store.clear()
  vi.stubGlobal('AudioContext', FakeCtx); vi.stubGlobal('AudioWorkletNode', class {}); vi.stubGlobal('Audio', FakeAudio)
  vi.stubGlobal('document', { hidden: false })
  vi.stubGlobal('sessionStorage', { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => { store.set(k, v) } })
  vi.stubGlobal('fetch', vi.fn(async () => ({ ok: false })))
  vi.stubGlobal('window', Object.assign(globalThis, { isSecureContext: true, addEventListener() {} }))
})
afterEach(() => { vi.unstubAllGlobals() })

const mk = (mobile = false) => createAudio('./', ['a', 'b', 'c'], mobile)

describe('the music hand-over (Q349 S2)', () => {
  it('Auto starts the live engine on a desktop and the recordings on a phone; Recorded and an insecure page never go live', () => {
    const d = mk(); d.setMusic(0.5); d.unlock()
    expect(lives()).toHaveLength(1); expect(audios()).toHaveLength(0); expect(lives()[0]!.loads).toEqual([['a', 0]]); expect(lives()[0]!.want).toBe(true)
    lives().length = 0
    const p = mk(true); p.setMusic(0.5); p.unlock()
    expect(lives()).toHaveLength(0); expect(audios()).toHaveLength(1)
    audios().length = 0
    const r = mk(); r.setMusicEngine('recorded'); r.setMusic(0.5); r.unlock()
    expect(lives()).toHaveLength(0); expect(audios()).toHaveLength(1)
    audios().length = 0
    ;(globalThis as { isSecureContext?: boolean }).isSecureContext = false
    const i = mk(); i.setMusicEngine('live'); i.setMusic(0.5); i.unlock()
    expect(lives()).toHaveLength(0); expect(audios()).toHaveLength(1)
  })
  it('a reload resumes the saved piece and position (recording seconds) on the live engine', () => {
    store.set('shifting-sands:music:v1', encodeMusicResume('b', 42.5))
    const a = mk(); a.setMusic(0.5); a.unlock()
    expect(lives()[0]!.loads).toEqual([['b', 42.5]])
  })
  it('musicPlaying() is the stem only once the live synth is really playing', () => {
    const a = mk(); a.setMusic(0.5); a.unlock()
    expect(a.musicPlaying()).toBeNull() // (loading)
    lives()[0]!.isHeard = true
    expect(a.musicPlaying()).toBe('a')
  })
  it('changing the setting hands the piece over at the same stem and position, and the live synth is destroyed', () => {
    const a = mk(); a.setMusic(0.5); a.unlock()
    lives()[0]!.stemNow = 'b'; lives()[0]!.at = 12; lives()[0]!.isHeard = true
    a.setMusicEngine('recorded')
    expect(lives()[0]!.disposed).toBe(true); expect(lives()[0]!.want).toBe(false)
    const el = audios()[0]!
    expect(el.src).toMatch(/b\.ogg$/)
    el.fire('loadedmetadata')
    expect(el.currentTime).toBe(12); expect(el.paused).toBe(false) // (playing: Music is on)
    el.currentTime = 20
    a.setMusicEngine('live') // (and back: a new live backend, again at the same place)
    expect(lives()).toHaveLength(2); expect(lives()[1]!.loads).toEqual([['b', 20]]); expect(el.paused).toBe(true)
  })
  it('a live failure hands over to the recordings at the same piece and position, silently, and sticks: the setting cannot bring live back', () => {
    const a = mk(); a.setMusic(0.5); a.unlock()
    const live = lives()[0]!
    live.stemNow = 'c'; live.at = 33
    live.hooks.onFail()
    expect(live.disposed).toBe(true)
    const el = audios()[0]!
    expect(el.src).toMatch(/c\.ogg$/); el.fire('loadedmetadata'); expect(el.currentTime).toBe(33)
    a.setMusicEngine('recorded'); a.setMusicEngine('live')
    expect(lives()).toHaveLength(1) // (no second synth)
    expect(audios()).toHaveLength(1)
  })
  it('a late message of a handed-over live backend does not touch the playlist', () => {
    const a = mk(); a.setMusic(0.5); a.unlock()
    const live = lives()[0]!
    a.setMusicEngine('recorded')
    const el = audios()[0]!
    const src = el.src
    live.hooks.onEnded(); live.hooks.onTick()
    expect(el.src).toBe(src)
  })
  it('a failure when the recordings cannot be made leaves no backend; the next unlock() gesture starts one again at the saved place', () => {
    const a = mk(); a.setMusic(0.5); a.unlock()
    const live = lives()[0]!
    live.stemNow = 'b'; live.at = 7
    h.audioThrows = true
    live.hooks.onFail()
    expect(live.disposed).toBe(true); expect(a.musicPlaying()).toBeNull()
    store.set('shifting-sands:music:v1', encodeMusicResume('b', 7))
    h.audioThrows = false
    a.unlock()
    expect(audios()).toHaveLength(1); expect(audios()[0]!.src).toMatch(/b\.ogg$/)
    audios()[0]!.fire('loadedmetadata'); expect(audios()[0]!.currentTime).toBe(7)
    expect(lives()).toHaveLength(1) // (liveFailed stuck: recorded, not a new synth)
  })
})
