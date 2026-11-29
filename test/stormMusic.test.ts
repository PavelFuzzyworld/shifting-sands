// Q558 S3: the storm's singing bowls + drone (src/audio/bowl.ts, stormMusic.ts) and the music duck; the music bus wiring in the engine.
import { describe, expect, it, vi } from 'vitest'
import { BOWL_ATTACK, BOWL_FLOOR, bowlAudible, bowlEnv, bowlPartials, strikeBowl } from '../src/audio/bowl.ts'
import { BOWL_PITCHES, bowlGap, createStormMusic, duckGain, newStormMusic, stormMusicStep, STORM_MUSIC_MIN } from '../src/audio/stormMusic.ts'
import { TUNING } from '../src/sim/tuning.ts'

const seeded = (): (() => number) => { let s = 12345; return () => (s = (s * 16807) % 2147483647) / 2147483647 }
const count = (strength: number, secs: number, ringingOf: (t: number) => number = () => 0): number => {
  const st = newStormMusic(), r = seeded(); let n = 0
  for (let t = 0; t < secs; t += 1 / 60) if (stormMusicStep(st, strength, 1 / 60, ringingOf(t), r)) n++
  return n
}

describe('bowl', () => {
  it('has the four inharmonic partials, higher ones quieter and shorter, each a detuned pair', () => {
    const p = bowlPartials(146.83, 0.2, 8)
    expect(p.map((x) => x.freq / 146.83)).toEqual([1, 2.83, 5.42, 8.9].map((r) => expect.closeTo(r, 6)))
    for (let i = 1; i < p.length; i++) { expect(p[i]!.gain).toBeLessThan(p[i - 1]!.gain); expect(p[i]!.life).toBeLessThan(p[i - 1]!.life); expect(p[i]!.beat).toBeGreaterThan(0) }
    expect(p[0]!.life).toBe(8)
  })
  it('leaves out partials above 12 kHz', () => { expect(bowlPartials(2000, 1, 8)).toHaveLength(3) })
  it('strikes softly, peaks, then dies away to nothing', () => {
    const p = bowlPartials(146.83, 0.2, 8)[0]!
    expect(bowlEnv(p, 0)).toBe(0)
    expect(bowlEnv(p, BOWL_ATTACK / 2)).toBeCloseTo(p.gain / 2, 6)
    expect(bowlEnv(p, BOWL_ATTACK)).toBeCloseTo(p.gain, 6)
    expect(bowlEnv(p, 4)).toBeLessThan(bowlEnv(p, 1))
    expect(bowlEnv(p, BOWL_ATTACK + p.life + 0.1)).toBe(0)
  })
})

describe('storm music scheduling', () => {
  it('never strikes with no storm', () => { expect(count(0, 120)).toBe(0); expect(count(STORM_MUSIC_MIN * 0.9, 120)).toBe(0) })
  it('strikes more often deeper in', () => { expect(count(1, 120)).toBeGreaterThan(count(0.1, 120)); expect(count(0.5, 120)).toBeGreaterThan(5) })
  it('gaps shrink with strength within the tuned range', () => {
    const T = TUNING.stormLook
    expect(bowlGap(0, 0.5)).toBeCloseTo(T.bowlGapMax, 6); expect(bowlGap(1, 0.5)).toBeCloseTo(T.bowlGapMin, 6)
  })
  it('never exceeds the voice cap', () => { expect(count(1, 60, () => TUNING.stormLook.bowlMax)).toBe(0) })
  it('picks pitches from the set, never the same twice running, louder deeper in', () => {
    const st = newStormMusic(), r = seeded(), got: { freq: number; gain: number }[] = []
    for (let t = 0; t < 600; t += 1 / 60) { const k = stormMusicStep(st, 1, 1 / 60, 0, r); if (k) got.push(k) }
    expect(got.length).toBeGreaterThan(10)
    got.forEach((k, i) => { expect(BOWL_PITCHES).toContain(k.freq); if (i) expect(k.freq).not.toBe(got[i - 1]!.freq) })
    const soft = newStormMusic(); let g = 0; for (let t = 0; t < 600 && !g; t += 1 / 60) g = stormMusicStep(soft, 0.1, 1 / 60, 0, () => 0.5)?.gain ?? 0
    const loud = newStormMusic(); let h = 0; for (let t = 0; t < 600 && !h; t += 1 / 60) h = stormMusicStep(loud, 1, 1 / 60, 0, () => 0.5)?.gain ?? 0
    expect(h).toBeGreaterThan(g)
  })
  it('leaving the storm resets the wait', () => {
    const st = newStormMusic(); stormMusicStep(st, 1, 1, 0, () => 0.5); stormMusicStep(st, 0, 1, 0, () => 0.5)
    expect(st.wait).toBe(-1)
  })
})

describe('bowl ring', () => {
  it('is -60 dB at its end and counts as ringing only until -40 dB', () => {
    const p = bowlPartials(146.83, 0.2, 16)[0]!
    expect(bowlEnv(p, BOWL_ATTACK + 16 - 1e-9)).toBeCloseTo(p.gain * BOWL_FLOOR, 9)
    const a = bowlAudible(16)
    expect(bowlEnv(p, a) / p.gain).toBeCloseTo(0.01, 6)
    expect(a).toBeLessThan(BOWL_ATTACK + 16)
  })
})

describe('duck', () => {
  it('is 1 outside and 0.25 at full strength, smooth between', () => {
    expect(duckGain(0)).toBe(1); expect(duckGain(1)).toBeCloseTo(0.25, 9); expect(duckGain(0.5)).toBeCloseTo(0.625, 9)
    expect(duckGain(2)).toBeCloseTo(0.25, 9); expect(duckGain(-1)).toBe(1)
  })
})

// A fake context that records every connect(), so the routing can be checked.
function param() { return { value: 0, cancelScheduledValues() {}, setTargetAtTime: vi.fn(), setValueAtTime: vi.fn(), linearRampToValueAtTime: vi.fn(), exponentialRampToValueAtTime: vi.fn() } }
interface FNode { id: number; kind: string; out: FNode[]; gain: ReturnType<typeof param>; frequency: ReturnType<typeof param>; Q: ReturnType<typeof param>; playbackRate: ReturnType<typeof param>; type: string; connect(n: FNode): void; disconnect: ReturnType<typeof vi.fn>; start: ReturnType<typeof vi.fn>; stop: ReturnType<typeof vi.fn>; onended: unknown; buffer: unknown; loop: boolean }
function fakeCtx() {
  const all: FNode[] = []
  const mk = (kind: string): FNode => { const n: FNode = { id: all.length, kind, out: [], gain: param(), frequency: param(), Q: param(), playbackRate: param(), type: '', buffer: null, loop: false, connect(t) { n.out.push(t) }, disconnect: vi.fn(), start: vi.fn(), stop: vi.fn(), onended: null }; all.push(n); return n }
  const c = {
    state: 'running', sampleRate: 48000, currentTime: 0, destination: mk('destination'),
    createGain: () => mk('gain'), createDynamicsCompressor: () => mk('comp'), createBiquadFilter: () => mk('filter'), createOscillator: () => mk('osc'),
    createBufferSource: () => mk('src'), createMediaElementSource: () => mk('media'),
    createBuffer: (_c: number, n: number) => ({ getChannelData: () => new Float32Array(n) }),
    async resume() {}, async suspend() {}, decodeAudioData: () => Promise.reject(new Error('no')),
  }
  return { c, all }
}
const reaches = (from: FNode, to: FNode, avoid?: FNode, seen = new Set<FNode>()): boolean => {
  if (from === to) return true
  if (from === avoid || seen.has(from)) return false
  seen.add(from)
  return from.out.some((n) => reaches(n, to, avoid, seen))
}

describe('strikeBowl', () => {
  it('schedules each partial\'s attack and decay from the envelope, into dest only, and cleans up', () => {
    const { c, all } = fakeCtx(), dest = c.createGain() as FNode
    const end = strikeBowl(c as never, dest as never, 146.83, 0.2, 3, 16)
    expect(end).toBeCloseTo(3 + bowlAudible(16), 9)
    const ps = bowlPartials(146.83, 0.2, 16)
    const gains = all.filter((n) => n.kind === 'gain' && n !== dest)
    expect(gains).toHaveLength(ps.length)
    gains.forEach((g, i) => {
      const p = ps[i]!
      expect(g.gain.setValueAtTime).toHaveBeenCalledWith(0, 3)
      expect(g.gain.linearRampToValueAtTime).toHaveBeenCalledWith(p.gain, 3 + BOWL_ATTACK)
      const [v, t] = g.gain.exponentialRampToValueAtTime.mock.calls[0]!
      expect(t).toBeCloseTo(3 + BOWL_ATTACK + p.life, 9); expect(v).toBeCloseTo(p.gain * BOWL_FLOOR, 9)
      expect(g.out).toEqual([dest])
    })
    const oscs = all.filter((n) => n.kind === 'osc')
    expect(oscs).toHaveLength(ps.length * 2)
    for (const o of oscs) expect(o.stop).toHaveBeenCalled()
    ;(oscs[0]!.onended as () => void)()
    expect(oscs[0]!.disconnect).toHaveBeenCalled()
  })
})

describe('drone teardown', () => {
  it('is stopped and disconnected a set time after the storm has passed, not before', () => {
    const { c, all } = fakeCtx(), dest = c.createGain()
    const m = createStormMusic(c as never, dest as never, () => 0.5)
    const fade = 5 * (TUNING.stormLook.musicFade / 3)
    m.update(1, 1 / 60)
    const oscs = all.filter((n) => n.kind === 'osc').slice(0, 3); expect(oscs).toHaveLength(3)
    c.currentTime = 10; m.update(0, 1 / 60) // leaving: fades first
    c.currentTime = 10 + fade - 0.1; m.update(0, 1 / 60)
    for (const o of oscs) expect(o.stop).not.toHaveBeenCalled()
    m.update(1, 1 / 60) // back in before it ended: kept
    c.currentTime += 0.2; m.update(0, 1 / 60); for (const o of oscs) expect(o.stop).not.toHaveBeenCalled()
    c.currentTime += fade + 0.1; m.update(0, 1 / 60)
    for (const o of oscs) { expect(o.stop).toHaveBeenCalled(); expect(o.disconnect).toHaveBeenCalled() }
    const n = all.length; c.currentTime += 100; m.update(0, 1 / 60); expect(all.length).toBe(n) // nothing new with no storm
  })
})

describe('engine wiring', () => {
  it('ducks the playlist bus, routes bowls and drone around it, and is silent with Music off', async () => {
    const { c, all } = fakeCtx()
    vi.stubGlobal('AudioContext', function () { return c })
    vi.stubGlobal('document', { hidden: false }); vi.stubGlobal('fetch', vi.fn(async () => ({ ok: false })))
    vi.stubGlobal('sessionStorage', { getItem: () => null, setItem() {} })
    vi.stubGlobal('window', { isSecureContext: true, addEventListener() {}, AudioContext: function () { return c } })
    vi.stubGlobal('Audio', class { preload = ''; paused = true; play() { return Promise.resolve() } pause() {} load() {} removeAttribute() {} addEventListener() {} })
    const { createAudio } = await import('../src/audio/engine.ts')
    const a = createAudio('./', ['a']); a.setMusic(0); a.unlock()
    const musicBus = all.find((n) => n.kind === 'gain' && n.out.includes(c.destination))!
    const fightBus = all.find((n) => n.kind === 'gain' && n.out.includes(musicBus))! // (Q774: the fight's fade sits between the duck and the music bus)
    const playBus = all.find((n) => n.kind === 'gain' && n.out.includes(fightBus))!
    expect(playBus).toBeDefined()
    const media = all.filter((n) => n.kind === 'media')
    expect(media.length).toBeGreaterThan(0)
    for (const m of media) expect(reaches(m, musicBus, undefined)).toBe(true)
    for (const m of media) expect(m.out.some((g) => g.out.includes(playBus))).toBe(true) // (the playlist goes through the duck)
    const before = all.length
    for (let i = 0; i < 600; i++) a.setStorm(1, 1 / 60)
    expect(all.length).toBe(before) // Music off: nothing made
    a.setMusic(0.5)
    for (let i = 0; i < 600; i++) a.setStorm(1, 1 / 60)
    const fresh = all.slice(before).filter((n) => n.kind === 'osc')
    expect(fresh.length).toBeGreaterThan(0)
    for (const o of fresh) { expect(reaches(o, musicBus)).toBe(true); expect(reaches(o, musicBus, playBus)).toBe(true) } // (and never through the duck: still reachable with the duck removed)
    expect(playBus.gain.setTargetAtTime.mock.calls.some((k) => Math.abs((k[0] as number) - 0.25) < 1e-9)).toBe(true)
    vi.unstubAllGlobals()
  })
  it('a fight wins over the storm music (Q774): the duck is lifted, no bowls, drone or drums; the storm music is back when the fight ends', async () => {
    const { c, all } = fakeCtx()
    vi.stubGlobal('AudioContext', function () { return c })
    vi.stubGlobal('document', { hidden: false }); vi.stubGlobal('fetch', vi.fn(async () => ({ ok: false })))
    vi.stubGlobal('sessionStorage', { getItem: () => null, setItem() {} })
    vi.stubGlobal('window', { isSecureContext: true, addEventListener() {}, AudioContext: function () { return c } })
    vi.stubGlobal('Audio', class { preload = ''; paused = true; play() { return Promise.resolve() } pause() {} load() {} removeAttribute() {} addEventListener() {} })
    const { createAudio } = await import('../src/audio/engine.ts')
    const a = createAudio('./', ['a']); a.setMusic(0.5); a.unlock()
    const musicBus = all.find((n) => n.kind === 'gain' && n.out.includes(c.destination))!
    const fightBus = all.find((n) => n.kind === 'gain' && n.out.includes(musicBus))!
    const playBus = all.find((n) => n.kind === 'gain' && n.out.includes(fightBus))!
    a.setFight(true, 1 / 60)
    const before = all.length, calls = playBus.gain.setTargetAtTime.mock.calls.length
    for (let i = 0; i < 600; i++) a.setStorm(1, 1 / 60, 1)
    expect(all.slice(before).filter((n) => n.kind === 'osc')).toHaveLength(0) // (no bowls, no drone, no drums)
    const during = playBus.gain.setTargetAtTime.mock.calls.slice(calls)
    expect(during.length).toBeGreaterThan(0)
    for (const k of during) expect(k[0]).toBeCloseTo(1, 9) // (the duck is lifted: full level, not 0.25)
    a.setFight(false, 1 / 60)
    for (let i = 0; i < 600; i++) a.setStorm(1, 1 / 60, 1)
    expect(all.slice(before).filter((n) => n.kind === 'osc').length).toBeGreaterThan(0)
    expect(playBus.gain.setTargetAtTime.mock.calls.some((k, ix) => ix >= calls + during.length && Math.abs((k[0] as number) - 0.25) < 1e-9)).toBe(true)
    vi.unstubAllGlobals()
  })
})
