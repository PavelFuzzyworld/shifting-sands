// Q347 slice 2: the action scenes (vignette), the fireworks and the villagers who come out to meet.
import { describe, expect, it } from 'vitest'
import { TUNING } from '../src/sim/tuning.ts'
import { BACK, newVignette, stepVignette, swingAt, vignetteBack, vignetteLine } from '../src/sim/vignette.ts'
import { FW, fireworksActive, launchShow, newFireworks, sparkGlow, stepFireworks } from '../src/sim/fireworks.ts'
import { agentPose, callOut, decodeAgents, encodeAgents, newWorldAgents, settleVillage } from '../src/sim/agents.ts'
import { standsOf } from '../src/sim/villagers.ts'
import { getWorld } from '../src/sim/world.ts'
import { villagersOf } from '../src/sim/villagers.ts'
import { standById } from '../src/sim/agents.ts'
import { ofKind } from '../src/sim/villagers.ts'
import { SCENE_TEXT, sceneText } from '../src/content/scenes.ts'

describe('action scene (vignette)', () => {
  const v = () => newVignette('home', { length: 3, focus: { x: 1, z: 2 }, distance: 20, pitch: 0.3, lines: [{ at: 1.5, text: 'second' }, { at: 0.2, text: 'first' }] })
  it('the caption is the last line whose time has come; lines are sorted', () => {
    const s = v()
    expect(vignetteLine(s)).toBe('')
    stepVignette(s, 0.3, false); expect(vignetteLine(s)).toBe('first')
    stepVignette(s, 1.3, false); expect(vignetteLine(s)).toBe('second')
  })
  it('ends after its length; skip ends it at once; the pivot goes back for the last BACK seconds', () => {
    const s = v()
    expect(stepVignette(s, 3 - BACK - 0.01, false).done).toBe(false)
    expect(vignetteBack(s)).toBe(false)
    stepVignette(s, 0.02, false); expect(vignetteBack(s)).toBe(true)
    expect(stepVignette(s, 1, false).done).toBe(true)
    expect(stepVignette(v(), 0, true).done).toBe(true)
  })
  it('a log swings on a parabola from the pier to the deck', () => {
    const a = { x: 0, y: 1, z: 0 }, b = { x: 10, y: 1, z: 0 }
    expect(swingAt(a, b, 0)).toEqual(a)
    expect(swingAt(a, b, 1)).toEqual(b)
    expect(swingAt(a, b, 0.5, 4)).toEqual({ x: 5, y: 5, z: 0 })
    expect(swingAt(a, b, -1)).toEqual(a)
  })
})

describe('fireworks', () => {
  it('a show launches its shells over time; they burst into sparks above the ground that fade and die; then nothing is left', () => {
    const f = newFireworks()
    launchShow(f, 100, 10, 50, 3, 0.3, 42)
    let maxSparks = 0, minY = Infinity, maxY = -Infinity
    for (let i = 0; i < 60 * 8; i++) {
      stepFireworks(f, 1 / 60)
      maxSparks = Math.max(maxSparks, f.sparks.length)
      for (const p of f.sparks) { minY = Math.min(minY, p.y); maxY = Math.max(maxY, p.y); expect(Math.hypot(p.x - 100, p.z - 50)).toBeLessThan(FW.spread + 40) }
    }
    expect(maxSparks).toBe(3 * FW.sparksPerShell)
    expect(maxY).toBeGreaterThan(10 + 25) // bursts high over the village
    expect(minY).toBeGreaterThan(10) // sparks die before they reach the ground
    expect(fireworksActive(f)).toBe(false)
  })
  it('never holds more than maxSparks; the glow fades to 0 at the end of a spark', () => {
    const f = newFireworks()
    launchShow(f, 0, 0, 0, 40, 0.01, 7)
    for (let i = 0; i < 60 * 3; i++) { stepFireworks(f, 1 / 60); expect(f.sparks.length).toBeLessThanOrEqual(FW.maxSparks) }
    expect(sparkGlow({ x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, age: 0, life: 2, colour: 0 })).toBeGreaterThan(0.75)
    expect(sparkGlow({ x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, age: 2, life: 2, colour: 0 })).toBe(0)
  })
  it('the same seed gives the same show', () => {
    const run = () => { const f = newFireworks(); launchShow(f, 0, 0, 0, 4, 0.4, 9); for (let i = 0; i < 200; i++) stepFireworks(f, 1 / 60); return f.sparks.map((p) => p.x.toFixed(4)).join() }
    expect(run()).toBe(run())
  })
})

describe('villagers come out (callOut)', () => {
  it('up to n standing, awake people walk to the pier end and cheer (goal greet); the nearest go first', () => {
    const w = getWorld(1), v = w.villages[0]!.village, people = villagersOf(1, 0, v)
    const s = settleVillage(1, 0, v, people, 300, () => 0) // midday: everyone awake
    const n = callOut(s, { v, people }, 'pierEnd', 3, 20)
    expect(n).toBe(3)
    const greet = s.agents.filter((a) => a.goal === 'greet')
    expect(greet.length).toBe(3)
    const pier = ofKind(v, 'pierEnd')[0]!
    for (const a of greet) { const to = standById(v, a.to)!; expect(Math.hypot(to.x - pier.x, to.z - pier.z)).toBeLessThan(6); expect(a.dur).toBe(20) }
    expect(callOut(s, { v, people }, 'pierEnd', 50, 20)).toBeLessThanOrEqual(s.agents.length - 3) // the cheering ones are not called again
  })
  it('never more than the place has standing places; the cheer is the emote-yes clip; the goal survives a save', () => {
    const w = getWorld(1), v = w.villages[0]!.village, people = villagersOf(1, 0, v)
    const s = settleVillage(1, 0, v, people, 300, () => 0)
    const gate = ofKind(v, 'gate')[0]!
    expect(callOut(s, { v, people }, 'gate', 999, 20)).toBeLessThanOrEqual(standsOf(v, gate).length)
    const i = s.agents.findIndex((a) => a.goal === 'greet'), a = s.agents[i]!
    expect(agentPose({ ...a, from: a.to }, people[i]!, v, 1).clip.name).toBe('emote-yes')
    const wa = newWorldAgents(w.villages.length); wa.villages[0] = s
    const back = decodeAgents(encodeAgents(wa, 'k'), 'k')!
    expect(back.villages[0]!.agents[i]!.goal).toBe('greet')
  })
})

describe('scene text (placeholders, Q304)', () => {
  it('fills every placeholder', () => {
    for (const id of Object.keys(SCENE_TEXT) as (keyof typeof SCENE_TEXT)[]) expect(sceneText(id, { speaker: 'S', village: 'V', other: 'O', train: 'T', n: 2 }), id).not.toMatch(/[{}]/)
  })
})

describe('TUNING.cine.max (Pavel, 2026-11-17)', () => {
  it('no action scene runs longer than cine.max', () => {
    const v = newVignette('home', { length: 30, focus: { x: 0, z: 0 }, distance: 30, pitch: 0.3, lines: [] })
    expect(v.length).toBe(TUNING.cine.max)
    let n = 0
    while (!stepVignette(v, 1 / 60, false).done) n++
    expect((n + 1) / 60).toBeCloseTo(TUNING.cine.max, 1)
  })
})
