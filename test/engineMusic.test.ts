// Q349 S2: the engine's music hand-over (src/audio/engine.ts switchTo / liveHooks / unlock) with a fake live backend, a fake <audio> element and a fake AudioContext (no browser here):
// the choice at start, the hand-over at the same piece and position, a live failure handing over for good (liveFailed sticks), and unlock() starting again when a failed hand-over left no backend.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

interface FakeLive { kind: 'live'; hooks: { onEnded(): void; onTick(): void; onFail(): void }; stemNow: string | null; at: number; want: boolean; isHeard: boolean; disposed: boolean; loads: [string, number][]; areas: [string, number][] }
const h = vi.hoisted(() => ({ lives: [] as unknown[], audios: [] as unknown[], audioThrows: false, noOgg: false, refuse: false }))
vi.mock('../src/audio/liveMusic.ts', () => ({
  createLiveMusic: (_c: unknown, _b: unknown, _base: string, hooks: FakeLive['hooks']) => {
    const f: FakeLive & Record<string, unknown> = { kind: 'live', hooks, stemNow: null, at: 0, want: false, isHeard: false, disposed: false, loads: [], areas: [] }
    Object.assign(f, {
      setArea: (id: string, fadeS: number) => { f.areas.push([id, fadeS]) },
      setAreaQuiet: (id: string) => { f.areas.push([id, 0]) },
      busy: () => false, stem: () => f.stemNow, time: () => f.at, paused: () => !f.want, heard: () => f.isHeard, instrument: () => f.areas.at(-1)?.[0] ?? 'piano',
      load: (s: string, t = 0) => { f.stemNow = s; f.at = t; f.loads.push([s, t]) },
      play: () => { f.want = true }, pause: () => { f.want = false }, dispose: () => { f.disposed = true },
    })
    h.lives.push(f)
    return f
  },
}))
import { createAudio } from '../src/audio/engine.ts'
import { encodeMusicResume } from '../src/audio/mix.ts'
import { FIGHT_STEMS, nextFightStem } from '../src/audio/fightMusic.ts'
import { TRACKS } from '../src/content/about.ts'
import { TUNING } from '../src/sim/tuning.ts'
import { MUSIC_AREAS, RECORDED_INSTRUMENTS, type MusicArea } from '../src/sim/musicArea.ts'

class FakeAudio {
  src = ''; paused = true; ended = false; currentTime = 0; duration = 100; preload = ''; muted = false
  private ls: Record<string, ((...a: unknown[]) => void)[]> = {}
  constructor() { if (h.audioThrows) throw new Error('no audio'); h.audios.push(this) }
  canPlayType() { return h.noOgg ? '' : 'probably' }
  addEventListener(t: string, f: (...a: unknown[]) => void, o?: { signal?: AbortSignal }) {
    (this.ls[t] ??= []).push(f)
    o?.signal?.addEventListener('abort', () => { this.ls[t] = (this.ls[t] ?? []).filter((x) => x !== f) }) // (an aborted signal removes the listener, like a browser)
  }
  count(t: string): number { return (this.ls[t] ?? []).length }
  fire(t: string) { for (const f of [...(this.ls[t] ?? [])]) f() }
  async play() { if (h.refuse && this.src.includes('.flute.')) throw new Error('refused'); this.paused = false }
  pause() { this.paused = true }
  removeAttribute() { this.src = '' }
  load() {}
}
const param = () => ({ value: 0, cancelScheduledValues() {}, setTargetAtTime() {}, setValueAtTime() {}, linearRampToValueAtTime() {}, exponentialRampToValueAtTime() {} })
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
  h.lives.length = 0; h.audios.length = 0; h.audioThrows = false; h.noOgg = false; h.refuse = false; store.clear()
  vi.stubGlobal('AudioContext', FakeCtx); vi.stubGlobal('AudioWorkletNode', class {}); vi.stubGlobal('Audio', FakeAudio)
  vi.stubGlobal('document', { hidden: false })
  vi.stubGlobal('sessionStorage', { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => { store.set(k, v) } })
  vi.stubGlobal('fetch', vi.fn(async () => ({ ok: false })))
  vi.stubGlobal('window', Object.assign(globalThis, { isSecureContext: true, addEventListener() {} }))
})
afterEach(() => { vi.unstubAllGlobals() })

const mk = (mobile = false) => { const a = createAudio('./', ['a', 'b', 'c'], mobile); a.setMusicArea('piano'); return a } // (these tests are about the engines: the plain piano files; the areas have their own describe below)

describe('the music hand-over (Q349 S2)', () => {
  it('Auto starts the live engine on a desktop and the recordings on a phone; Recorded and an insecure page never go live', () => {
    const d = mk(); d.setMusic(0.5); d.unlock()
    expect(lives()).toHaveLength(1); expect(audios()).toHaveLength(0); expect(lives()[0]!.loads).toEqual([['a', 0]]); expect(lives()[0]!.want).toBe(true)
    lives().length = 0
    const p = mk(true); p.setMusic(0.5); p.unlock()
    expect(lives()).toHaveLength(0); expect(audios()).toHaveLength(2)
    audios().length = 0
    const r = mk(); r.setMusicEngine('recorded'); r.setMusic(0.5); r.unlock()
    expect(lives()).toHaveLength(0); expect(audios()).toHaveLength(2)
    audios().length = 0
    ;(globalThis as { isSecureContext?: boolean }).isSecureContext = false
    const i = mk(); i.setMusicEngine('live'); i.setMusic(0.5); i.unlock()
    expect(lives()).toHaveLength(0); expect(audios()).toHaveLength(2)
  })
  it('a reload resumes the saved piece and position (recording seconds) on the live engine', () => {
    store.set('shifting-sands:music:v1', encodeMusicResume('b', 42.5))
    const a = mk(); a.setMusic(0.5); a.unlock()
    expect(lives()[0]!.loads).toEqual([['b', 42.5]])
  })
  it('musicPlaying() is the stem only once the live synth is really playing', () => {
    const a = mk(); a.setMusic(0.5); a.unlock()
    expect(a.musicPlaying()).toBeNull() // (loading)
    expect(a.musicInstrument()).toBeNull()
    lives()[0]!.isHeard = true
    expect(a.musicPlaying()).toBe('a')
    a.setMusicArea('oboe'); expect(a.musicInstrument()).toBe('oboe') // (Q730: the live backend's instrument is passed through)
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
    expect(audios()).toHaveLength(2) // (one recorded backend: its elements A and B)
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
    expect(audios()).toHaveLength(2); expect(audios()[0]!.src).toMatch(/b\.ogg$/)
    audios()[0]!.fire('loadedmetadata'); expect(audios()[0]!.currentTime).toBe(7)
    expect(lives()).toHaveLength(1) // (liveFailed stuck: recorded, not a new synth)
  })
})

// Q350 regional music: the engine passes the area to the backend; the recorded backend crossfades two <audio> elements.
const mkArea = (mobile = true) => createAudio('./', ['a', 'b', 'c'], mobile) // (no setMusicArea: the default area is the dunes of home, the harp)
/** Starts a recorded engine playing piece 'a' and lets the first play() finish. */
async function recorded(area?: MusicArea): Promise<{ a: ReturnType<typeof mkArea>; main: FakeAudio; spare: FakeAudio }> {
  const a = mkArea()
  if (area) a.setMusicArea(area)
  a.setMusic(0.5); a.unlock()
  await vi.advanceTimersByTimeAsync(0)
  return { a, main: audios()[0]!, spare: audios()[1]! }
}
const advance = async (ms: number): Promise<void> => { await vi.advanceTimersByTimeAsync(ms) }

describe('regional music: the engine (Q350)', () => {
  beforeEach(() => { vi.useFakeTimers() })
  afterEach(() => { vi.useRealTimers() })

  it('the live backend gets the area when it is made (before its first piece) and every change after, with the crossfade time; the same area is not sent twice', () => {
    const a = createAudio('./', ['a', 'b', 'c'], false)
    a.setMusicArea('flute'); a.setMusic(0.5); a.unlock()
    const live = lives()[0]!
    expect(live.areas).toEqual([['flute', 0]]) // (at once: the piece starts in it)
    a.setMusicArea('flute')
    a.setMusicArea('oboe')
    expect(live.areas.at(-1)).toEqual(['oboe', TUNING.music.areaFade]); expect(live.areas).toHaveLength(2)
    a.setMusicEngine('recorded') // (the other backend starts in the current area as well)
    expect(audios()[0]!.src).toMatch(/\/a\.oboe\.ogg$/)
  })
  it('before any gesture nothing is made or changed', () => {
    const a = mkArea(); a.setMusicArea('choir'); a.setMusicArea('oboe')
    expect(audios()).toHaveLength(0); expect(lives()).toHaveLength(0)
  })
  it('recorded: a piece starts directly in the area\'s version, and so does the next one', async () => {
    const { a, main } = await recorded('harp')
    expect(main.src).toMatch(/\/a\.harp\.ogg$/); expect(a.musicPlaying()).toBe('a') // (Now playing: the piece, whatever the instrument)
    expect(a.nextMusic()).toBe('b')
    expect(main.src).toMatch(/\/b\.harp\.ogg$/)
  })
  it('Q778: an instrument with no recording (live synth only) plays the PIANO file on the recorded engine, from the start and as a change, and Now playing names the piano', async () => {
    expect([...RECORDED_INSTRUMENTS].sort()).toEqual(['choir', 'flute', 'harp', 'oboe', 'piano']) // (the ones with files in public/assets/music: add an id here only with its files)
    for (const area of MUSIC_AREAS) if (!RECORDED_INSTRUMENTS.has(area)) {
      h.audios.length = 0 // (a fresh engine each time)
      const { a, main } = await recorded(area)
      expect(main.src).toMatch(/\/a\.ogg$/) // (the plain piano file: never <stem>.<instrument>.ogg, which does not exist)
      expect(a.musicInstrument()).toBe('piano')
      expect(a.nextMusic()).toBe('b'); expect(main.src).toMatch(/\/b\.ogg$/)
      a.setMusic(0)
    }
    h.audios.length = 0
    const { a, main, spare } = await recorded('harp')
    expect(main.src).toMatch(/\/a\.harp\.ogg$/)
    a.setMusicArea('sitar') // (a change to a live-only instrument fetches nothing new: the piano is wanted, and the harp crossfades to it)
    spare.fire('loadedmetadata'); await advance(0); spare.fire('seeked'); await advance(TUNING.music.areaFade * 1000 + 500)
    expect(audios().every((e) => !e.src.includes('sitar'))).toBe(true)
    const heard = audios().filter((e) => e.src !== '') // (one element is left, on the plain piano file, playing)
    expect(heard).toHaveLength(1); expect(heard[0]!.src).toMatch(/\/a\.ogg$/); expect(heard[0]!.paused).toBe(false)
    expect(a.musicInstrument()).toBe('piano')
    a.setMusic(0)
  })
  it('recorded: a change crossfades to the area version at the same spot; one element is left playing, the old one released', async () => {
    const { a, main, spare } = await recorded('piano')
    main.currentTime = 33.5
    expect(a.musicInstrument()).toBe('piano')
    a.setMusicArea('flute')
    expect(spare.src).toMatch(/\/a\.flute\.ogg$/)
    spare.fire('loadedmetadata'); await advance(0) // (loaded: it starts at the main one's spot)
    expect(spare.paused).toBe(false); expect(spare.currentTime).toBe(33.5)
    expect(a.musicInstrument()).toBe('piano') // (Q730: Now playing names the instrument heard: still the piano until the fade starts)
    spare.fire('seeked') // (in place: the fade starts)
    expect(a.musicInstrument()).toBe('flute')
    expect(main.paused).toBe(false) // (both play during the fade)
    expect(a.musicPlaying()).toBe('a')
    await advance(TUNING.music.areaFade * 1000 + 500)
    expect(main.paused).toBe(true); expect(main.src).toBe('') // (the old element is released)
    expect(spare.paused).toBe(false); expect(a.musicPlaying()).toBe('a')
    spare.currentTime = 80
    expect(a.nextMusic()).toBe('b') // (the roles swapped: the spare is the main element now, one element per piece)
    expect(spare.src).toMatch(/\/b\.flute\.ogg$/); expect(audios()).toHaveLength(2)
    a.setMusicArea('oboe') // (and back the other way)
    expect(main.src).toMatch(/\/b\.oboe\.ogg$/)
  })
  it('recorded: when the music is paused the version is swapped in place, the position kept; play goes on in it', async () => {
    const { a, main, spare } = await recorded('piano')
    main.currentTime = 12; a.setMusic(0) // (Music off pauses where it is)
    expect(a.musicInstrument()).toBeNull() // (Q730: nothing heard, nothing named)
    expect(main.paused).toBe(true)
    a.setMusicArea('choir')
    expect(main.src).toMatch(/\/a\.choir\.ogg$/); expect(spare.src).not.toMatch(/choir/) // (no second element needed)
    main.fire('loadedmetadata'); expect(main.currentTime).toBe(12)
    a.setMusic(0.5); expect(main.paused).toBe(false)
  })
  it('recorded: a pause in the middle of the fade drops it: the old version stays, and plays in the area version once it is wanted again', async () => {
    const { a, main, spare } = await recorded('piano')
    a.setMusicArea('flute'); spare.fire('loadedmetadata'); await advance(0)
    a.setMusic(0) // (the pause)
    expect(spare.src).toBe(''); expect(main.src).toMatch(/\/a\.ogg$/); expect(main.paused).toBe(true)
    await advance(10000)
    expect(main.src).toMatch(/\/a\.ogg$/) // (the dropped fade's timer does not swap anything)
    a.setMusic(0.5); await advance(0)
    expect(main.src).toMatch(/\/a\.flute\.ogg$/); expect(main.paused).toBe(false)
  })
  it('recorded: a missing area file stays on the current version (and is not tried again for the next pieces)', async () => {
    const { a, main, spare } = await recorded('piano')
    a.setMusicArea('flute')
    spare.fire('error')
    expect(spare.src).toBe(''); expect(main.src).toMatch(/\/a\.ogg$/); expect(main.paused).toBe(false)
    await advance(10000)
    expect(main.src).toMatch(/\/a\.ogg$/)
    a.nextMusic(); expect(main.src).toMatch(/\/b\.ogg$/) // (flute is left out: the piano version)
    a.setMusicArea('oboe'); expect(audios()[1]!.src).toMatch(/\/b\.oboe\.ogg$/) // (another instrument is still tried)
  })
  it('recorded: an area version that fails when the piece starts in it falls back to the piano version at the same place', async () => {
    store.set('shifting-sands:music:v1', encodeMusicResume('b', 42.5))
    const a = mkArea(); a.setMusicArea('choir'); a.setMusic(0.5); a.unlock()
    const main = audios()[0]!
    expect(main.src).toMatch(/\/b\.choir\.ogg$/)
    main.fire('error')
    expect(main.src).toMatch(/\/b\.ogg$/); main.fire('loadedmetadata'); expect(main.currentTime).toBe(42.5)
    await advance(0); expect(a.musicInstrument()).toBe('piano') // (Q730: Now playing says what is heard)
  })
  it('recorded: a refused play() of the second element (iOS outside a gesture) keeps the current version', async () => {
    h.refuse = true
    const { a, main, spare } = await recorded('piano')
    a.setMusicArea('flute'); spare.fire('loadedmetadata'); await advance(0)
    expect(main.src).toMatch(/\/a\.ogg$/); expect(main.paused).toBe(false); expect(spare.src).toBe('')
    await advance(10000)
    expect(main.src).toMatch(/\/a\.ogg$/)
  })
  it('recorded on the .m4a path (no Ogg): areas are ignored, the piano plays everywhere', async () => {
    h.noOgg = true
    const { a, main, spare } = await recorded('harp')
    expect(main.src).toMatch(/\/a\.m4a$/)
    a.setMusicArea('flute'); a.setMusicArea('oboe')
    expect(main.src).toMatch(/\/a\.m4a$/); expect(spare.src).toBe(''); expect(a.nextMusic()).toBe('b'); expect(main.src).toMatch(/\/b\.m4a$/)
    expect(a.musicInstrument()).toBe('piano') // (Q730)
  })
  it('recorded: an .ogg failure of the piano version is still the playlist\'s .m4a fallback (older iOS)', async () => {
    const { main } = await recorded('piano')
    main.fire('error') // (the piano .ogg itself: older iOS)
    expect(main.src).toMatch(/\/a\.m4a$/)
  })
  it('recorded: the end of a piece during a fade drops the fade and moves on to the next piece in the area\'s version', async () => {
    const { a, main, spare } = await recorded('piano')
    a.setMusicArea('flute'); spare.fire('loadedmetadata'); await advance(0)
    main.ended = true; main.fire('ended')
    expect(main.src).toMatch(/\/b\.flute\.ogg$/); expect(spare.src).toBe('')
  })
  it('recorded: a change DURING a started fade completes it, then loads the new version into the element that is heard (never the released one)', async () => {
    const { a, main, spare } = await recorded('piano')
    a.setMusicArea('flute'); spare.fire('loadedmetadata'); await advance(0); spare.fire('seeked') // (the fade to flute has started)
    spare.currentTime = 40
    a.setMusicArea('oboe') // (a change in the middle: the flute becomes the main element at once, the oboe fades in on the other)
    expect(spare.src).toMatch(/\/a\.flute\.ogg$/); expect(main.src).toMatch(/\/a\.oboe\.ogg$/)
    main.fire('loadedmetadata'); await advance(0); main.fire('seeked')
    await advance(TUNING.music.areaFade * 1000 + 500)
    expect(main.src).toMatch(/\/a\.oboe\.ogg$/); expect(main.paused).toBe(false); expect(spare.src).toBe('') // (the oboe plays, the flute is released)
    expect(a.nextMusic()).toBe('b'); expect(main.src).toMatch(/\/b\.oboe\.ogg$/)
  })
  it('recorded: a pause during a started fade drops it; a change while paused swaps the heard element in place', async () => {
    const { a, main, spare } = await recorded('piano')
    a.setMusicArea('flute'); spare.fire('loadedmetadata'); await advance(0); spare.fire('seeked')
    a.setMusic(0) // (the pause drops the fade: the old element stays the main one, paused)
    expect(main.src).toMatch(/\/a\.ogg$/)
    a.setMusicArea('oboe')
    expect(main.src).toMatch(/\/a\.oboe\.ogg$/) // (paused: in place on the heard element)
  })
  it('recorded: the second element ending a few ms before the old one near the piece end is the piece\'s end: the next piece starts (no stuck music)', async () => {
    const { a, main, spare } = await recorded('piano')
    a.setMusicArea('flute'); spare.fire('loadedmetadata'); await advance(0); spare.fire('seeked')
    spare.ended = true; spare.fire('ended')
    expect(spare.src).toMatch(/\/b\.flute\.ogg$/) // (it became the main element, was found ended, and loaded the next piece in the area's version)
    expect(main.src).toBe('')
  })
  it('recorded: no fade runs before the second element\'s seeked, and one that never comes drops the fade after 3 s', async () => {
    const { a, main, spare } = await recorded('piano')
    main.currentTime = 50
    a.setMusicArea('flute'); spare.fire('loadedmetadata'); await advance(0)
    expect(spare.currentTime).toBe(50)
 await advance(2000)
    expect(main.src).toMatch(/\/a\.ogg$/); expect(spare.src).toMatch(/flute/) // (no seeked yet: no fade has run)
    await advance(2000)
    expect(spare.src).toBe(''); expect(main.paused).toBe(false) // (3 s without a seeked: dropped)
  })
  it('recorded: a trailing spare is moved ahead once; if it is then within 0.1 s the fade runs', async () => {
    const { a, main, spare } = await recorded('piano')
    main.currentTime = 50
    a.setMusicArea('flute'); spare.fire('loadedmetadata'); await advance(0)
    main.currentTime = 50.2 // (the seek took 0.2 s: the spare, at 50, trails)
    spare.fire('seeked')
    expect(spare.currentTime).toBeGreaterThanOrEqual(50.2) // (moved ahead by the measured seek time, once)
    await advance(1000)
    expect(main.src).toMatch(/\/a\.ogg$/); expect(spare.src).toMatch(/flute/) // (the second 'seeked' has not come yet: no fade has run, none dropped)
    spare.currentTime = 50.25; main.currentTime = 50.3; spare.fire('seeked') // (now within 0.1 s)
    await advance(TUNING.music.areaFade * 1000 + 500)
    expect(spare.src).toMatch(/\/a\.flute\.ogg$/); expect(main.src).toBe('')
  })
  it('recorded: a spare that is still more than 0.1 s off after the correction is dropped; the current version plays on', async () => {
    const { a, main, spare } = await recorded('piano')
    main.currentTime = 50
    a.setMusicArea('flute'); spare.fire('loadedmetadata'); await advance(0)
    main.currentTime = 50.5; spare.fire('seeked') // (corrected once)
    main.currentTime = 51; spare.currentTime = 50.5; spare.fire('seeked') // (still 0.5 s off)
    expect(spare.src).toBe(''); expect(main.src).toMatch(/\/a\.ogg$/); expect(main.paused).toBe(false)
  })
  it('recorded: a refused second element is remembered (no fetch on every area change) until the next gesture primes it again', async () => {
    h.refuse = true
    const { a, main, spare } = await recorded('piano')
    a.setMusicArea('flute'); spare.fire('loadedmetadata'); await advance(0)
    expect(spare.src).toBe('')
    a.setMusicArea('oboe'); expect(spare.src).toBe('') // (not tried: no new file)
    a.setMusicArea('choir'); expect(spare.src).toBe('')
    h.refuse = false
    a.unlock(); await advance(0) // (a gesture: primed again, the wanted version tried now)
    expect(spare.src).toMatch(/\/a\.choir\.ogg$/)
    expect(main.src).toMatch(/\/a\.ogg$/)
  })
  it('recorded: the fade\'s listeners are removed when it ends or is dropped (no closure left behind per area change)', async () => {
    const { a, main, spare } = await recorded('piano')
    const base = spare.count('seeked') + main.count('seeked'), meta = spare.count('loadedmetadata') + main.count('loadedmetadata')
    for (const [area, el] of [['flute', spare], ['oboe', main], ['choir', spare]] as const) { // (three complete fades, the roles swapping)
      a.setMusicArea(area); el.fire('loadedmetadata'); await advance(0); el.fire('seeked'); await advance(TUNING.music.areaFade * 1000 + 500)
    }
    a.setMusicArea('harp'); spare.fire('loadedmetadata'); main.fire('loadedmetadata'); await advance(0); a.setMusic(0) // (and one dropped by a pause)
    expect(spare.count('seeked') + main.count('seeked')).toBe(base)
    expect(spare.count('loadedmetadata') + main.count('loadedmetadata')).toBeLessThanOrEqual(meta)
  })
  it('recorded: gesture() does nothing when nothing was refused (no re-priming on every click)', async () => {
    const { a, spare } = await recorded('piano')
    spare.src = 'marker'
    a.unlock(); a.unlock(); await advance(0)
    expect(spare.src).toBe('marker'); expect(spare.muted).toBe(false)
  })
})

describe('the fight music (Q774)', () => {
  const FIGHT_STEM = FIGHT_STEMS[0]!, FIGHT_STEM_B = FIGHT_STEMS[1]!
  const run = (a: ReturnType<typeof mk>, on: boolean, s: number): void => { for (let i = 0; i < Math.round(s * 60); i++) a.setFight(on, 1 / 60) }
  const fadeS = TUNING.music.fightFade
  const started = (): { a: ReturnType<typeof mk>; live: FakeLive } => { const a = mk(); a.setMusic(0.5); a.unlock(); const live = lives()[0]!; live.stemNow = 'b'; live.at = 12; live.isHeard = true; return { a, live } }

  it('a fight fades the playlist out, plays the Scherzo on strings, and a fight that ends brings the playlist piece back where it stopped', () => {
    const { a, live } = started()
    run(a, true, fadeS * 0.5)
    expect(live.stemNow).toBe('b') // (still fading out: nothing switched)
    run(a, true, fadeS * 0.7)
    expect(live.stemNow).toBe(FIGHT_STEM); expect(live.loads.at(-1)).toEqual([FIGHT_STEM, 0]); expect(live.areas.at(-1)).toEqual(['strings', 0])
    expect(a.musicPlaying()).toBe(FIGHT_STEM); expect(a.musicInstrument()).toBe('strings')
    live.at = 40
    run(a, false, fadeS * 1.2)
    expect(live.stemNow).toBe('b'); expect(live.loads.at(-1)).toEqual(['b', 12]); expect(live.areas.at(-1)).toEqual(['piano', 0]) // (the area's instrument is back)
    expect(live.want).toBe(true)
  })
  it('a fight over before the fade has finished switches nothing', () => {
    const { a, live } = started()
    const loads = live.loads.length
    run(a, true, fadeS * 0.5); run(a, false, 3)
    expect(live.loads).toHaveLength(loads); expect(live.stemNow).toBe('b')
  })
  it('Q788: the fights take turns, starting with the piece after the one the last fight started with', () => {
    const { a, live } = started()
    const seen: string[] = []
    for (let i = 0; i < 3; i++) { run(a, true, fadeS * 2.5); seen.push(live.stemNow!); run(a, false, fadeS * 2.5) }
    expect(seen).toEqual([FIGHT_STEMS[0], FIGHT_STEMS[1], FIGHT_STEMS[0]])
    expect(live.stemNow).toBe('b')
  })
  it('Q788: a fight that outlasts its piece goes on with the other fight piece, alternating; the next fight starts with the piece not heard last', () => {
    const { a, live } = started()
    run(a, true, fadeS * 2.5)
    expect(live.stemNow).toBe(FIGHT_STEM)
    live.hooks.onEnded(); expect(live.stemNow).toBe(FIGHT_STEM_B); expect(live.loads.at(-1)).toEqual([FIGHT_STEM_B, 0])
    expect(a.musicPlaying()).toBe(FIGHT_STEM_B)
    live.hooks.onEnded(); expect(live.stemNow).toBe(FIGHT_STEM)
    live.hooks.onEnded(); expect(live.stemNow).toBe(FIGHT_STEM_B)
    run(a, false, fadeS * 2.5); expect(live.stemNow).toBe('b')
    run(a, true, fadeS * 2.5); expect(live.stemNow).toBe(FIGHT_STEM) // (the last fight ENDED on Op. 19 No. 5: the next one starts with the other piece)
  })
  it('Q788: a backend made again mid-fight loads the fight piece that is playing now, and the playlist resume never keeps a fight piece', () => {
    const { a, live } = started()
    run(a, true, fadeS * 2.5); live.hooks.onEnded(); expect(live.stemNow).toBe(FIGHT_STEM_B)
    live.at = 33; live.hooks.onFail()
    expect(audios()[0]!.src).toMatch(new RegExp(`${FIGHT_STEM_B}\\.ogg$`))
    expect(store.get('shifting-sands:music:v1') ?? '').not.toContain(FIGHT_STEM_B)
    expect(nextFightStem(FIGHT_STEM_B)).toBe(FIGHT_STEM); expect(nextFightStem(null)).toBe(FIGHT_STEM)
  })
  it('the Scherzo loops while the fight lasts; "next music" does not skip it; an area change waits for the end', () => {
    const { a, live } = started()
    run(a, true, fadeS * 2.5)
    live.hooks.onEnded()
    expect(live.loads.at(-1)).toEqual([FIGHT_STEM_B, 0]) // (Q788: the other piece)
    expect(a.nextMusic()).toBeNull(); expect(live.stemNow).toBe(FIGHT_STEM_B)
    const areas = live.areas.length
    a.setMusicArea('harp'); expect(live.areas).toHaveLength(areas)
    run(a, false, fadeS * 2.5)
    expect(live.areas.at(-1)).toEqual(['harp', 0]); expect(live.stemNow).toBe('b')
  })
  it('Music off is silent in a fight (the piece is paused, the bus is 0) and a piece switched off meanwhile is not resumed', () => {
    const { a, live } = started()
    a.setMusic(0); expect(live.want).toBe(false)
    run(a, true, fadeS * 2.5)
    expect(live.stemNow).toBe(FIGHT_STEM); expect(live.want).toBe(false); expect(a.musicPlaying()).toBeNull()
    a.setMusicOff(['b'])
    run(a, false, fadeS * 2.5)
    expect(live.stemNow).toBe('c') // (b was switched off while it waited: the next enabled piece, from its start)
    expect(live.loads.at(-1)).toEqual(['c', 0])
  })
  it('the Scherzo is not in the playlist: a reload never resumes it, and the playlist ending never picks it', () => {
    const { a, live } = started()
    run(a, true, fadeS * 2.5)
    a.unlock() // (any gesture)
    live.at = 99; live.hooks.onTick()
    for (const st of FIGHT_STEMS) { expect(store.get('shifting-sands:music:v1') ?? '').not.toContain(st); expect(Object.keys(TRACKS)).not.toContain(st) }
  })
  it('the recorded engine plays the strings render from the plain file (no area version)', () => {
    const a = mk(); a.setMusicEngine('recorded'); a.setMusicArea('harp'); a.setMusic(0.5); a.unlock()
    const el = audios()[0]!; el.src = './assets/music/b.harp.ogg'
    run(a, true, fadeS * 2.5)
    expect(audios().some((x) => x.src.endsWith(`${FIGHT_STEM}.ogg`))).toBe(true)
    run(a, false, fadeS * 2.5)
    expect(audios().some((x) => x.src.includes(`${FIGHT_STEM}.harp`))).toBe(false) // (no area version of the Scherzo is ever asked for)
    expect(audios()[0]!.src).toMatch(/b\.harp\.ogg$/) // (the playlist piece is back in the area's instrument)
  })
  it('the live synth failing in the middle of a fight hands the Scherzo over to the recordings, at the same position', () => {
    const { a, live } = started()
    run(a, true, fadeS * 2.5)
    live.at = 33
    live.hooks.onFail()
    const el = audios()[0]!
    expect(el.src).toMatch(new RegExp(`${FIGHT_STEM}\\.ogg$`))
    el.fire('loadedmetadata'); expect(el.currentTime).toBe(33)
    expect(a.musicInstrument()).toBe(null === a.musicPlaying() ? null : 'strings')
    run(a, false, fadeS * 2.5)
    expect(el.src).toMatch(/b\.ogg$/) // (the playlist piece is back, in the piano's plain file: the recorded engine here has no area versions for it)
  })
})
