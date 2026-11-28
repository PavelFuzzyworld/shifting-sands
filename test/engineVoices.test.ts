// The engine's noise voices (Q558 S1 review): a voice at gain 0 must be SILENT. An AudioParam ADDS every signal connected to it, so an oscillator wobble connected to a voice's own gain param played at gain 0 (the scrape's 9 Hz rasp
// always did; the storm roar's gust swell did on its first version). Here a fake AudioContext records the graph; for the scrape and the roar every path from the noise to the compressor must pass a gain node that is 0 and has nothing connected to its param.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createAudio } from '../src/audio/engine.ts'

interface N { id: number; kind: string; gain: P; frequency: P; Q: P; playbackRate: P; out: (N | P)[]; type: string; buffer: unknown; loop: boolean; connect(t: N | P): void; disconnect(): void; start(): void; stop(): void; onended: null }
interface P { value: number; owner?: N; ins: number; cancelScheduledValues(): void; setTargetAtTime(): void; setValueAtTime(): void; linearRampToValueAtTime(): void; exponentialRampToValueAtTime(): void }
const nodes: N[] = []
const param = (): P => ({ value: 0, ins: 0, cancelScheduledValues() {}, setTargetAtTime() {}, setValueAtTime() {}, linearRampToValueAtTime() {}, exponentialRampToValueAtTime() {} })
const mkNode = (kind: string): N => {
  const n: N = { id: nodes.length, kind, gain: param(), frequency: param(), Q: param(), playbackRate: param(), out: [], type: '', buffer: null, loop: false, onended: null,
    connect(t) { n.out.push(t); if (!('kind' in t)) t.ins++ }, disconnect() {}, start() {}, stop() {} }
  n.gain.value = 1; n.gain.owner = n
  nodes.push(n)
  return n
}
class FakeCtx {
  state = 'running'; sampleRate = 48000; currentTime = 0; destination = mkNode('dest')
  createGain() { return mkNode('gain') } createDynamicsCompressor() { return mkNode('comp') } createBiquadFilter() { return mkNode('filter') } createOscillator() { return mkNode('osc') }
  createBufferSource() { return mkNode('src') } createMediaElementSource() { return mkNode('media') }
  createBuffer(_c: number, n: number) { return { getChannelData: () => new Float32Array(n) } }
  async resume() {} async suspend() {} decodeAudioData() { return Promise.reject(new Error('no')) }
}
beforeEach(() => {
  nodes.length = 0
  vi.stubGlobal('AudioContext', FakeCtx); vi.stubGlobal('Audio', class { canPlayType() { return '' } addEventListener() {} pause() {} removeAttribute() {} load() {} })
  vi.stubGlobal('document', { hidden: false })
  vi.stubGlobal('sessionStorage', { getItem: () => null, setItem() {} })
  vi.stubGlobal('fetch', vi.fn(async () => ({ ok: false })))
  vi.stubGlobal('window', Object.assign(globalThis, { isSecureContext: false, addEventListener() {} }))
})
afterEach(() => { vi.unstubAllGlobals() })

/** Every path from `n` to a compressor: does each one pass a gain node that is 0 with no signal connected to its param? */
function silentOnEveryPath(n: N, passed: boolean, seen = new Set<N>()): boolean {
  if (n.kind === 'comp') return passed
  const toComp = n.out.some((t) => 'kind' in t && t.kind === 'comp') // (the master gain is 0 too while the sound is off: it is not the voice's own)
  const now = passed || (n.kind === 'gain' && !toComp && n.gain.value === 0 && n.gain.ins === 0)
  if (seen.has(n)) return true
  seen.add(n)
  const outs = n.out.filter((t): t is N => 'kind' in t)
  return outs.length > 0 && outs.every((t) => silentOnEveryPath(t, now, new Set(seen)))
}

describe('the noise voices are silent at gain 0 (Q558 S1 review)', () => {
  it('the storm roar and the scrape: every path from their noise to the compressor goes through a gain that is 0 and not wobbled; the wobbles are in series', () => {
    const a = createAudio('./', ['a'], true)
    a.setMusic(0); a.unlock()
    const srcs = nodes.filter((n) => n.kind === 'src' && (n.playbackRate.value === 1.3 || n.playbackRate.value === 0.35))
    expect(srcs.map((n) => n.playbackRate.value).sort()).toEqual([0.35, 1.3])
    for (const s of srcs) expect(silentOnEveryPath(s, false), `noise at rate ${s.playbackRate.value}`).toBe(true)
    // and the check can fail: a wobble connected to the voice's own gain param makes that gain "wobbled"
    const zero = (n: N): N | undefined => (n.kind === 'gain' && n.gain.value === 0 && !n.out.some((t) => 'kind' in t && t.kind === 'comp') ? n : n.out.filter((t): t is N => 'kind' in t).map(zero).find(Boolean))
    for (const s of srcs) { const z = zero(s)!; expect(z).toBeDefined(); z.gain.ins = 1; expect(silentOnEveryPath(s, false)).toBe(false); z.gain.ins = 0 } // (the check fails when a wobble is connected to the voice's own gain)
  })
})
