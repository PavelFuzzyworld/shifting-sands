// Q763: the beam stops where the ground, a mesa's body or a big collider blocks it; the light pool never lies past the cut (Pavel 2026-11-28: "right now the lighthouse beacon goes right through terrain, like a large rock outcropping").
import { afterEach, describe, expect, it } from 'vitest'
import { getWorld } from '../src/sim/world.ts'
import { heightAt, setPads } from '../src/sim/terrain.ts'
import { buildHash } from '../src/sim/collision.ts'
import { beamCut, easeBeamLength, stepCutState, type CutState, getLighthouses, lampPos, poolDistance } from '../src/sim/lighthouses.ts'
import { TUNING } from '../src/sim/tuning.ts'

afterEach(() => setPads([]))
const K = TUNING.lighthouses
/** Seeds with lamps among hills: since the towers grew two sections (Pavel 2026-11-30) seeds 1-4 have no beam the ground cuts; 6, 15 and 22 still do. */
const BEAM_SEEDS = [1, 2, 3, 4, 6, 15, 22]

describe('beamCut', () => {
  it('is never longer than the beam and never shorter than the lamp\'s own radius, in every direction, on every lighthouse of several seeds', () => {
    let cut = 0, full = 0
    for (const seed of BEAM_SEEDS) {
      setPads(getWorld(seed).pads)
      for (const l of getLighthouses(seed)) for (let k = 0; k < 24; k++) {
        const c = beamCut(seed, l, k * Math.PI / 12)
        expect(c).toBeLessThanOrEqual(K.beamLen)
        expect(c).toBeGreaterThanOrEqual(15)
        if (c < K.beamLen) cut++; else full++
      }
      setPads([])
    }
    expect(full).toBeGreaterThan(0)
    expect(cut, 'some beams run into the ground (an outcrop lighthouse stands among hills)').toBeGreaterThan(0)
  })
  it('a cut by the ground sits on its edge: clear under the beam at the cut, the ground rising into it within the last refine step', () => {
    let checked = 0
    for (const seed of BEAM_SEEDS) {
      setPads(getWorld(seed).pads)
      for (const l of getLighthouses(seed)) for (let k = 0; k < 72; k++) {
        const a = k * Math.PI / 36, c = beamCut(seed, l, a), y = lampPos(l).y
        if (c >= K.beamLen) continue
        const g = (d: number): number => heightAt(seed, l.x + Math.cos(a) * d, l.z + Math.sin(a) * d) + 0.5
        let rises = false
        for (let d = c; d <= c + K.losStep / 2 ** K.cutRefine + 0.01; d += 0.02) if (g(d) > y) rises = true
        if (!rises) continue // (a mesa's body stopped it, not the ground)
        expect(g(c), `seed ${seed} lighthouse ${l.id} angle ${k}: clear at the cut`).toBeLessThanOrEqual(y + 1e-6)
        checked++
      }
      setPads([])
    }
    expect(checked).toBeGreaterThan(0)
  })
  it('a small collider between two samples cuts the beam at its near edge (a segment test, not a point test)', () => {
    const seed = 1, base = getLighthouses(seed)[0]!, lamp = lampPos(base)
    const d0 = 15 + K.losStep * 10 + K.losStep / 2 // halfway between two samples
    const rock = buildHash([{ x: lamp.x + d0, z: lamp.z, r: 2.5, kind: 'rock', top: lamp.y + 30 } as never])
    expect(beamCut(seed, base, 0, rock)).toBeCloseTo(d0 - 2.5, 5)
  })
  it('a big collider standing in the beam cuts it at its near edge; a small one, a ship and a rift do not; one that is lower than the beam does not', () => {
    const seed = 1, base = getLighthouses(seed)[0]!, lamp = lampPos(base)
    const ex = lamp.x + 100, ez = lamp.z // directly east
    const rock = (over: object): ReturnType<typeof buildHash> => buildHash([{ x: ex, z: ez, r: 10, kind: 'rock', top: lamp.y + 30, ...over } as never])
    const open = beamCut(seed, base, 0)
    const hit = beamCut(seed, base, 0, rock({}))
    expect(hit).toBeLessThan(open)
    expect(hit).toBeGreaterThan(80)
    expect(hit).toBeLessThanOrEqual(92) // the rock's near edge is at 90 m
    expect(beamCut(seed, base, 0, rock({ r: 1 }))).toBe(open)
    expect(beamCut(seed, base, 0, rock({ kind: 'ship' }))).toBe(open)
    expect(beamCut(seed, base, 0, rock({ kind: 'rift' }))).toBe(open)
    expect(beamCut(seed, base, 0, rock({ top: lamp.y - 3 }))).toBe(open)
    expect(beamCut(seed, base, Math.PI / 2, rock({})), 'a rock off the beam changes nothing').toBe(beamCut(seed, base, Math.PI / 2))
  })
  it('a collider within 15 m of the lamp (its own tower and rim) never cuts it', () => {
    const seed = 1, base = getLighthouses(seed)[0]!, lamp = lampPos(base)
    const own = buildHash([{ x: lamp.x + 8, z: lamp.z, r: 9, kind: 'tower', top: lamp.y + 40 } as never])
    expect(beamCut(seed, base, 0, own)).toBe(beamCut(seed, base, 0))
  })
})

describe('easeBeamLength and poolDistance', () => {
  it('the beam shortens three times as fast as it grows, and never overshoots', () => {
    expect(easeBeamLength(100, 200, 0.1)).toBeCloseTo(100 + K.cutEase * 0.1)
    expect(easeBeamLength(250, 100, 0.1)).toBeCloseTo(Math.max(100, 250 - K.cutEase * 0.3))
    expect(easeBeamLength(100, 120, 1)).toBe(120)
    expect(easeBeamLength(200, 195, 1)).toBe(195)
    expect(easeBeamLength(150, 150, 1)).toBe(150)
  })
  it('the pool of light stays at poolDist on a free beam and is pulled back before a cut, never past it, never below 1 m', () => {
    expect(poolDistance(K.beamLen)).toBe(K.poolDist)
    expect(poolDistance(K.poolDist + K.cutFade)).toBe(K.poolDist)
    expect(poolDistance(30)).toBeLessThan(30)
    expect(poolDistance(30)).toBeCloseTo(30 - K.cutFade / 2)
    expect(poolDistance(3)).toBe(1)
  })
})

describe('stepCutState', () => {
  const st0 = (): CutState => ({ len: 200, target: 200, wait: K.cutEvery, frame: 0 })
  it('the first state takes the measured length at once, with no easing from anything', () => {
    const s = stepCutState(undefined, 1, 0.016, () => 120)
    expect(s.len).toBe(120); expect(s.target).toBe(120)
  })
  it('measures only every cutEvery s and eases every frame; a second step in one frame does nothing', () => {
    let calls = 0
    const measure = (): number => { calls++; return 100 }
    let s = st0()
    for (let f = 1; f <= 10; f++) s = stepCutState(s, f, 0.016, measure)
    expect(calls).toBeGreaterThan(0)
    expect(calls).toBeLessThanOrEqual(Math.ceil(10 * 0.016 / K.cutEvery))
    const before = { ...s }
    stepCutState(s, 10, 0.016, measure)
    expect({ ...s }).toEqual(before)
    expect(s.len).toBeLessThan(200); expect(s.len).toBeGreaterThanOrEqual(100)
  })
})
