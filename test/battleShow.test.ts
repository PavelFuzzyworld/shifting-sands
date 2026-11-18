// Q376: the Standoff's staging and playback (src/sim/battleSetup.ts, src/sim/battleShow.ts): parallel poses, part anchors on the ships, beat timing, the cannon arc, skipping, label spreading.
import { describe, expect, it } from 'vitest'
import { aiTurn, applyAction, newBattle, endPlayerTurn, PARTS, type BattleEvent } from '../src/sim/battle.ts'
import { gunAnchors, partAnchors, standoffPoses } from '../src/sim/battleSetup.ts'
import { activeBeat, beatsOf, cannonArc, newShow, showDone, spreadLabels, stepShow } from '../src/sim/battleShow.ts'
import { forward, right } from '../src/sim/axes.ts'
import { shipPoint } from '../src/sim/shipLanterns.ts'
import { TUNING } from '../src/sim/tuning.ts'

const pose = (x = 0, z = 0, heading = 0) => ({ x, z, heading, pitch: 0, roll: 0, y: 0 })
const dist = (a: { x: number; z: number }, b: { x: number; z: number }): number => Math.hypot(a.x - b.x, a.z - b.z)

describe('standoffPoses', () => {
  it('the pirate lies parallel, TUNING.battle.gap m to the player\'s starboard, level with it, for any heading', () => {
    for (const h of [0, 0.7, 2, -1.3, 4]) {
      const p = standoffPoses({ x: 100, z: -40, heading: h })
      expect(p.enemy.heading).toBe(h); expect(p.player).toEqual({ x: 100, z: -40, heading: h })
      expect(dist(p.player, p.enemy)).toBeCloseTo(TUNING.battle.gap, 9); expect(TUNING.battle.gap).toBe(28)
      const [rx, rz] = right(h), [fx, fz] = forward(h)
      expect((p.enemy.x - p.player.x) * rx + (p.enemy.z - p.player.z) * rz).toBeCloseTo(28, 9) // (to starboard)
      expect((p.enemy.x - p.player.x) * fx + (p.enemy.z - p.player.z) * fz).toBeCloseTo(0, 9) // (level)
      expect(p.mid).toEqual({ x: (p.player.x + p.enemy.x) / 2, z: (p.player.z + p.enemy.z) / 2 })
    }
  })
  it('a different gap is honoured', () => { expect(dist(standoffPoses({ x: 0, z: 0, heading: 1 }, 10).enemy, { x: 0, z: 0 })).toBeCloseTo(10, 9) })
})

describe('part anchors', () => {
  it('every part has a point on the ship: inside the hull plan, the right height, on the facing side', () => {
    for (const who of ['player', 'pirateMedium', 'pirateSmall'] as const)
      for (const facing of [1, -1] as const) {
        const a = partAnchors(pose(10, 20, 0.5), who, facing)
        for (const p of PARTS) {
          const q = a[p]
          expect(Number.isFinite(q.x + q.y + q.z), `${who} ${p}`).toBe(true)
          expect(dist(q, { x: 10, z: 20 }), `${who} ${p} on the ship`).toBeLessThan(7)
          expect(q.y, `${who} ${p} height`).toBeGreaterThan(0); expect(q.y).toBeLessThan(10)
        }
        const side = (p: { x: number; z: number }): number => (p.x - 10) * right(0.5)[0] + (p.z - 20) * right(0.5)[1]
        expect(Math.sign(side(a.hull))).toBe(facing); expect(Math.sign(side(a.gun))).toBe(facing)
        expect(a.sails.y).toBeGreaterThan(a.hull.y)
      }
  })
  it('follows the pose: the anchors turn and move with the ship', () => {
    const a = partAnchors(pose(0, 0, 0), 'pirateMedium', 1), b = partAnchors(pose(50, 0, 0), 'pirateMedium', 1)
    for (const p of PARTS) { expect(b[p].x - a[p].x).toBeCloseTo(50, 9); expect(b[p].y).toBeCloseTo(a[p].y, 9) }
    expect(a.hull).toEqual(shipPoint(pose(), 0, 2, 1.2))
  })
  it('the muzzles: one per gun on the facing side (2 on the medium, 1 on the small, 2 on the player\'s ship), none on the far side', () => {
    expect(gunAnchors(pose(), 'pirateMedium', 1)).toHaveLength(2); expect(gunAnchors(pose(), 'pirateMedium', -1)).toHaveLength(2)
    expect(gunAnchors(pose(), 'pirateSmall', 1)).toHaveLength(1)
    expect(gunAnchors(pose(), 'player', 1)).toHaveLength(2)
    expect(gunAnchors(pose(), 'player', 1).map((g) => g.x)).not.toEqual(gunAnchors(pose(), 'player', -1).map((g) => g.x))
  })
})

describe('the show', () => {
  const events = (): BattleEvent[] => { const s = newBattle(4, 'pirateMedium'); return [...applyAction(s, { kind: 'fire', part: 'hull' }).events, ...applyAction(s, { kind: 'brace' }).events, ...endPlayerTurn(s)] }
  it('beats follow the events in order, back to back, shots longer than the other beats', () => {
    const ev = events(), beats = beatsOf(ev)
    expect(beats).toHaveLength(ev.length)
    expect(beats.map((b) => b.event)).toEqual(ev)
    expect(beats[0]!.at).toBe(0)
    beats.forEach((b, i) => { if (i) expect(b.at).toBeCloseTo(beats[i - 1]!.at + beats[i - 1]!.dur, 9); expect(b.dur).toBeGreaterThan(0) })
    const shot = beats.find((b) => b.event.kind === 'shot')!, brace = beats.find((b) => b.event.kind === 'brace')!
    expect(shot.impact).toBeCloseTo(TUNING.battle.show.muzzle + TUNING.battle.show.flight, 9); expect(shot.impact!).toBeLessThan(shot.dur); expect(shot.dur).toBeGreaterThan(brace.dur * 0.9)
    expect(brace.impact).toBeUndefined()
    expect(beatsOf([])).toEqual([])
  })
  it('stepShow reports each beat once as it starts and ends and is done after the total; a tiny step never skips one', () => {
    const show = newShow(events()), seen = { s: 0, e: 0 }
    let guard = 0
    while (!showDone(show) && guard++ < 10000) { const r = stepShow(show, 1 / 60); seen.s += r.started.length; seen.e += r.ended.length }
    expect(seen).toEqual({ s: show.beats.length, e: show.beats.length })
    expect(show.t).toBeCloseTo(show.total, 9)
    expect(stepShow(show, 1)).toEqual({ started: [], ended: [] })
    expect(activeBeat(show)).toBeUndefined()
  })
  it('an active beat is known with its progress; skipping ends everything at once and reports the rest', () => {
    const show = newShow(events())
    expect(activeBeat(show)).toBeUndefined()
    stepShow(show, show.beats[0]!.dur / 2)
    expect(activeBeat(show)!.beat).toBe(show.beats[0]); expect(activeBeat(show)!.u).toBeCloseTo(0.5, 9)
    const r = stepShow(show, 0.01, true)
    expect(showDone(show)).toBe(true); expect(r.started.length + 1).toBe(show.beats.length); expect(r.ended).toHaveLength(show.beats.length)
    expect(newShow([]).total).toBe(0); expect(showDone(newShow([]))).toBe(true)
  })
  it('a whole AI fight plays out and ends with the end beat last', () => {
    const s = newBattle(9, 'pirateSmall'), ev: BattleEvent[] = []
    while (!s.over) ev.push(...aiTurn(s))
    const beats = beatsOf(ev)
    expect(beats[beats.length - 1]!.event.kind).toBe('end')
  })
})

describe('the cannon ball', () => {
  it('starts at the muzzle, ends on the target, and rises to `arc` m above the straight line in the middle', () => {
    const a = { x: 0, y: 2, z: 0 }, b = { x: 28, y: 3, z: 4 }
    expect(cannonArc(a, b, 0)).toEqual(a); expect(cannonArc(a, b, 1)).toEqual(b)
    const m = cannonArc(a, b, 0.5)
    expect(m.x).toBeCloseTo(14, 9); expect(m.z).toBeCloseTo(2, 9); expect(m.y).toBeCloseTo(2.5 + TUNING.battle.show.arc, 9)
    expect(cannonArc(a, b, -1)).toEqual(a); expect(cannonArc(a, b, 2)).toEqual(b); expect(cannonArc(a, b, 0.5, 0).y).toBeCloseTo(2.5, 9)
  })
})

describe('label spreading', () => {
  it('leaves separate labels alone and pushes close ones apart in order, without moving x', () => {
    const far = [{ key: 'a', x: 10, y: 10 }, { key: 'b', x: 10, y: 100 }]
    expect(spreadLabels(far, 26, 120)).toEqual(far)
    const sideBySide = [{ key: 'a', x: 10, y: 10 }, { key: 'b', x: 400, y: 10 }]
    expect(spreadLabels(sideBySide, 26, 120)).toEqual(sideBySide)
    const crowd = [{ key: 'a', x: 100, y: 50 }, { key: 'b', x: 110, y: 52 }, { key: 'c', x: 90, y: 50 }, { key: 'd', x: 105, y: 49 }]
    const out = spreadLabels(crowd, 26, 120)
    expect(out.map((l) => l.key)).toEqual(['a', 'b', 'c', 'd']); expect(out.map((l) => l.x)).toEqual(crowd.map((l) => l.x))
    for (let i = 0; i < out.length; i++) for (let j = i + 1; j < out.length; j++) expect(Math.abs(out[i]!.y - out[j]!.y), `${i} ${j}`).toBeGreaterThanOrEqual(26 - 1e-9)
    expect(crowd[0]!.y).toBe(50) // (the input is not changed)
  })
  it('keeps the labels inside [minY, maxY] when there is room', () => {
    const crowd = Array.from({ length: 4 }, (_, i) => ({ key: String(i), x: 0, y: 190 + i }))
    const out = spreadLabels(crowd, 26, 120, 0, 200)
    for (const l of out) { expect(l.y).toBeLessThanOrEqual(200); expect(l.y).toBeGreaterThanOrEqual(0) }
    for (let i = 1; i < 4; i++) expect(Math.abs(out[i]!.y - out[i - 1]!.y)).toBeGreaterThanOrEqual(26 - 1e-9)
    expect(spreadLabels([], 26)).toEqual([])
  })
  it('always ends: labels a rounding error apart (a + gap - a < gap) do not loop forever', () => {
    const r = spreadLabels([{ key: 'a', x: 0, y: 107.19135517399788 }, { key: 'b', x: 0, y: 107.19135517399788 }, { key: 'c', x: 0, y: 225.34861032387758 }, { key: 'd', x: 0, y: 225.34861032387758 }], 32, 120, 0, 400)
    for (let i = 0; i < r.length; i++) for (let j = i + 1; j < r.length; j++) expect(Math.abs(r[i]!.y - r[j]!.y)).toBeGreaterThan(31.99)
  })
})
