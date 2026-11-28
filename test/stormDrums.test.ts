// Q589: the drums of an approaching dust storm (src/audio/stormDrums.ts) and their wiring in the audio engine (music bus, not through the playlist's duck; Music off = silent).
import { describe, expect, it, vi } from 'vitest'
import { createStormDrums, DRUM_MIN, DRUM_STEPS, drumBpm, drumHits, drumLevel, drumVoice, stormApproach } from '../src/audio/stormDrums.ts'
import { TUNING } from '../src/sim/tuning.ts'
import { sceneStorms, stepStorms, stormArrival, stormStrengthAt } from '../src/sim/storms.ts'

const L = TUNING.stormLook

describe('approach and level', () => {
  it('approach: 0 with no storm on its way or one drumLead s or more off, 1 when it is here, linear between', () => {
    expect(stormApproach(Infinity)).toBe(0); expect(stormApproach(L.drumLead)).toBe(0); expect(stormApproach(L.drumLead * 3)).toBe(0)
    expect(stormApproach(0)).toBe(1); expect(stormApproach(L.drumLead / 2)).toBeCloseTo(0.5, 9); expect(stormApproach(L.drumLead / 4)).toBeCloseTo(0.75, 9)
  })
  it('level: the approach, handed over to the bowls as the storm\'s strength at the ship rises (silent from drumHandover in)', () => {
    expect(drumLevel(1, 0)).toBe(1); expect(drumLevel(0.6, 0)).toBeCloseTo(0.6, 9)
    expect(drumLevel(1, L.drumHandover / 2)).toBeCloseTo(0.5, 9); expect(drumLevel(1, L.drumHandover)).toBe(0); expect(drumLevel(1, 1)).toBe(0)
    expect(drumLevel(0, 0)).toBe(0); expect(drumLevel(2, -1)).toBe(1)
  })
  it('tempo: drumBpm[0] far off, drumBpm[1] at the wall, faster as it nears', () => {
    expect(drumBpm(0)).toBe(L.drumBpm[0]); expect(drumBpm(1)).toBe(L.drumBpm[1]); expect(drumBpm(0.5)).toBeGreaterThan(drumBpm(0.2)); expect(L.drumBpm[1]).toBeGreaterThan(L.drumBpm[0])
  })
})

describe('a real storm on its way (the main.ts wiring: stormApproach(stormArrival(storms, ship, drumLead)))', () => {
  it('the drums rise as the scene\'s coming storm nears a ship sitting still, and hand over once it is on top', () => {
    const P = { x: 0, z: 0 }, W = { dx: 1, dz: 0 }, st = sceneStorms(1, 'coming', P, W)
    const level = () => drumLevel(stormApproach(stormArrival(st, P.x, P.z, L.drumLead)), stormStrengthAt(st, P.x, P.z))
    const seen: number[] = []
    for (let t = 0; t < 600; t++) { seen.push(level()); stepStorms(st, { wind: W, player: P, spawn: false }, 1) }
    const peak = Math.max(...seen), at = seen.indexOf(peak)
    expect(peak).toBeGreaterThan(0.8)
    expect(seen.slice(0, at).filter((v) => v > 0).length, 'a run of rising drums before the storm arrives').toBeGreaterThan(20)
    for (let i = 1; i <= at; i++) if (seen[i - 1]! > 0) expect(seen[i]!).toBeGreaterThanOrEqual(seen[i - 1]! - 1e-9)
    expect(seen.slice(at).some((v) => v === 0), 'inside: handed over to the bowls').toBe(true)
  })
})

describe('the pattern', () => {
  const bar = (l: number) => Array.from({ length: DRUM_STEPS }, (_, i) => drumHits(i, l))
  it('is silent under DRUM_MIN and starts as one low beat a bar', () => {
    expect(bar(DRUM_MIN / 2).flat()).toHaveLength(0)
    const far = bar(0.1); expect(far[0]).toEqual([{ kind: 'low', gain: expect.any(Number) }]); expect(far.flat()).toHaveLength(1)
  })
  it('gets busier and louder as the storm nears, never past the peak', () => {
    let prev = 0, prevDown = 0
    for (const l of [0.1, 0.3, 0.55, 0.8, 1]) {
      const hits = bar(l).flat(), down = drumHits(0, l)[0]!.gain
      expect(hits.length, `level ${l}`).toBeGreaterThanOrEqual(prev); expect(down).toBeGreaterThan(prevDown)
      for (const h of hits) { expect(h.gain).toBeGreaterThan(0); expect(h.gain).toBeLessThanOrEqual(L.drum + 1e-9) }
      prev = hits.length; prevDown = down
    }
    expect(bar(1).flat().length).toBeGreaterThan(bar(0.1).flat().length)
    expect(bar(1).flat().some((h) => h.kind === 'high')).toBe(true); expect(bar(0.3).flat().some((h) => h.kind === 'high')).toBe(false)
  })
  it('wraps the step (any integer is a step of the bar)', () => {
    expect(drumHits(DRUM_STEPS, 1)).toEqual(drumHits(0, 1)); expect(drumHits(-1, 1)).toEqual(drumHits(DRUM_STEPS - 1, 1))
  })
  it('the low drum is deeper and longer than the high one, both pitched down', () => {
    const lo = drumVoice('low'), hi = drumVoice('high')
    expect(lo.f0).toBeLessThan(hi.f0); expect(lo.life).toBeGreaterThan(hi.life)
    for (const v of [lo, hi]) { expect(v.f1).toBeLessThan(v.f0); expect(v.drop).toBeLessThan(v.life) }
  })
})

// A fake context that records every connect(), so the routing can be checked (as test/stormMusic.test.ts).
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

describe('createStormDrums', () => {
  const run = (level: number, secs: number, d: ReturnType<typeof createStormDrums>, c: { currentTime: number }) => { for (let t = 0; t < secs; t += 1 / 60) { c.currentTime += 1 / 60; d.update(level, 1 / 60) } }
  it('makes nothing with no storm on its way', () => {
    const { c, all } = fakeCtx(), dest = c.createGain(), d = createStormDrums(c as never, dest as never, () => ({}) as AudioBuffer)
    const n = all.length; run(0, 30, d, c); expect(all.length).toBe(n)
  })
  it('plays steady eighths at the level\'s tempo into dest only, eases in and out, and cleans up', () => {
    const { c, all } = fakeCtx(), dest = c.createGain() as FNode, d = createStormDrums(c as never, dest as never, () => ({}) as AudioBuffer)
    run(1, 20, d, c)
    const oscs = all.filter((n) => n.kind === 'osc'), at = oscs.map((o) => o.start.mock.calls[0]![0] as number)
    expect(oscs.length).toBeGreaterThan(10)
    for (const o of oscs) expect(reaches(o, dest)).toBe(true)
    for (const s of all.filter((n) => n.kind === 'src')) expect(reaches(s, dest)).toBe(true)
    const eighth = 60 / drumBpm(1) / 2, late = at.filter((t) => t > 15) // (eased in by then: full tempo)
    for (let i = 1; i < late.length; i++) { const k = (late[i]! - late[i - 1]!) / eighth; expect(Math.abs(k - Math.round(k)), 'on the grid').toBeLessThan(0.02) }
    for (let i = 1; i < at.length; i++) expect(at[i]!).toBeGreaterThanOrEqual(at[i - 1]!)
    const o = oscs[0]!; (o.onended as () => void)(); expect(o.disconnect).toHaveBeenCalled()
    run(0, 3 * L.musicFade + 10, d, c) // the storm turned away: the drums fade, then stop
    const n = all.length; run(0, 30, d, c); expect(all.length).toBe(n)
  })
})

describe('engine wiring', () => {
  it('drums go to the music bus around the duck, only with Music on, only while a storm approaches (not inside)', async () => {
    const { c, all } = fakeCtx()
    vi.stubGlobal('AudioContext', function () { return c })
    vi.stubGlobal('document', { hidden: false }); vi.stubGlobal('fetch', vi.fn(async () => ({ ok: false })))
    vi.stubGlobal('sessionStorage', { getItem: () => null, setItem() {} })
    vi.stubGlobal('window', { isSecureContext: true, addEventListener() {}, AudioContext: function () { return c } })
    vi.stubGlobal('Audio', class { preload = ''; paused = true; play() { return Promise.resolve() } pause() {} load() {} removeAttribute() {} addEventListener() {} })
    const { createAudio } = await import('../src/audio/engine.ts')
    const a = createAudio('./', ['a']); a.setMusic(0); a.unlock()
    const musicBus = all.find((n) => n.kind === 'gain' && n.out.includes(c.destination))!
    const playBus = all.find((n) => n.kind === 'gain' && n.out.includes(musicBus))!
    const tick = (s: number, ap: number, secs: number) => { for (let t = 0; t < secs; t += 1 / 60) { c.currentTime += 1 / 60; a.setStorm(s, 1 / 60, ap) } }
    let before = all.length
    tick(0, 1, 20); expect(all.length, 'Music off: no drums').toBe(before)
    a.setMusic(0.5); before = all.length
    tick(1, 1, 20); expect(all.slice(before).filter((n) => n.kind === 'src'), 'inside the storm: bowls, no drums').toHaveLength(0)
    tick(0, 0, 30); before = all.length
    tick(0, 1, 20)
    const fresh = all.slice(before).filter((n) => n.kind === 'osc')
    expect(fresh.length).toBeGreaterThan(5)
    for (const o of fresh) { expect(reaches(o, musicBus)).toBe(true); expect(reaches(o, musicBus, playBus)).toBe(true) }
    vi.unstubAllGlobals()
  })
})
