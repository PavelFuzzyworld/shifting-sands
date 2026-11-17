// The dock-build scene (Q347): build order, piece timing and pose, the knocks, skip and the caption stages.
import { describe, expect, it } from 'vitest'
import { TUNING } from '../src/sim/tuning.ts'
import { BUILD, buildCaptionStage, buildLength, newDockBuild, piecePose, stepDockBuild } from '../src/sim/dockBuild.ts'

const pieces = [{ x: 10, z: 0, id: 'c' }, { x: 2, z: 0, id: 'a' }, { x: 5, z: 0, id: 'b' }]

describe('dock-build scene (Q347)', () => {
  it('builds from the wall outward, one piece every BUILD.per after the lead', () => {
    const b = newDockBuild(3, 1, pieces, { x: 0, z: 0 })
    expect(b.pieces.map((p) => p.piece.id)).toEqual(['a', 'b', 'c'])
    expect(b.pieces.map((p) => p.at)).toEqual([BUILD.lead, BUILD.lead + BUILD.per, BUILD.lead + 2 * BUILD.per])
    expect(buildLength(b)).toBeCloseTo(BUILD.lead + 2 * BUILD.per + BUILD.pop + BUILD.hold, 9)
    expect(b).toMatchObject({ vi: 3, slot: 1, t: 0, bars: 0 })
  })
  it('a piece is invisible before its start, drops in and grows (with a small overshoot), then sits at full size in its place', () => {
    expect(piecePose(0.5, 1)).toEqual({ k: 0, dy: BUILD.drop })
    const mid = piecePose(1 + BUILD.pop * 0.5, 1)
    expect(mid.k).toBeGreaterThan(0.5)
    expect(mid.dy).toBeGreaterThan(0); expect(mid.dy).toBeLessThan(BUILD.drop)
    let peak = 0
    for (let u = 0; u <= 1; u += 0.02) peak = Math.max(peak, piecePose(1 + u * BUILD.pop, 1).k)
    expect(peak).toBeGreaterThan(1); expect(peak).toBeLessThan(1.15)
    expect(piecePose(1 + BUILD.pop, 1)).toEqual({ k: 1, dy: 0 })
    expect(piecePose(9, 1)).toEqual({ k: 1, dy: 0 })
  })
  it('one knock per piece as it starts; the scene ends after the hold; the caption turns to "built" for the hold', () => {
    const b = newDockBuild(0, 0, pieces, { x: 0, z: 0 })
    let knocks = 0, done = false, steps = 0
    const stages = new Set<string>()
    while (!done && steps < 10000) { const r = stepDockBuild(b, 1 / 60, false); knocks += r.knocks; done = r.done; stages.add(buildCaptionStage(b)); steps++ }
    expect(knocks).toBe(3)
    expect(done).toBe(true)
    expect([...stages]).toEqual(['building', 'built'])
    expect(steps / 60).toBeCloseTo(buildLength(b), 1)
  })
  it('skip ends it at once with no knocks', () => {
    const b = newDockBuild(0, 0, pieces, { x: 0, z: 0 })
    expect(stepDockBuild(b, 1 / 60, true)).toEqual({ knocks: 0, done: true })
    expect(piecePose(b.t, b.pieces[2]!.at)).toEqual({ k: 1, dy: 0 })
  })
})

describe('TUNING.cine.max (Pavel, 2026-11-17)', () => {
  it('a big dock shows only its last cine.max seconds: the scene starts late, the earlier pieces stand already and do not knock', () => {
    const pieces = Array.from({ length: 60 }, (_, i) => ({ x: i, z: 0 })), b = newDockBuild(0, 0, pieces, { x: 0, z: 0 })
    expect(buildLength(b) - b.t).toBeCloseTo(TUNING.cine.max, 6)
    expect(b.knocked).toBeGreaterThan(0)
    expect(b.pieces[b.knocked]!.at).toBeGreaterThan(b.t)
    const small = newDockBuild(0, 0, pieces.slice(0, 3), { x: 0, z: 0 })
    expect(small.t).toBe(0); expect(small.knocked).toBe(0)
  })
})
