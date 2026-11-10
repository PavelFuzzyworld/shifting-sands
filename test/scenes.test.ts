import { describe, expect, it } from 'vitest'
import { SCENES, findSlope, runScene, sceneByName, sceneWind } from '../src/sim/testScenes.ts'
import { TUNING } from '../src/sim/tuning.ts'
import { forward, gradientAt, speedOf } from '../src/sim/shipPhysics.ts'
import { heightAt, setTerrainOverride } from '../src/sim/terrain.ts'

// These tests cover the wind-driven model; the game itself runs powered for now (TUNING.ship.windEnabled false), see the powered tests in ship.test.ts.
TUNING.ship.windEnabled = true

const scene = (name: string) => sceneByName(name)!

describe('test scenes', () => {
  it('have unique names and descriptions', () => {
    expect(new Set(SCENES.map((s) => s.name)).size).toBe(SCENES.length)
    for (const s of SCENES) expect(s.description.length, s.name).toBeGreaterThan(20)
  })
  it('are deterministic, and never touch TUNING.terrain (even tweaked values) or leave an override behind', () => {
    TUNING.terrain.duneHeight = 3 // as if tuned in the panel
    try {
      const before = { ...TUNING.terrain }
      const a = runScene(scene('drive-flat')), b = runScene(scene('drive-flat'))
      expect(a).toEqual(b)
      expect(TUNING.terrain).toEqual(before)
      expect(heightAt(1, 40, 40)).not.toBe(0) // the override was cleared after the run
    } finally {
      TUNING.terrain.duneHeight = 7.5
    }
  })
  it('the existing scenes are unchanged by the village work (same ground, same runs, no village pad leaks out)', () => {
    // Pinned before M2 slice 1: [final x, final z, final heading, max speed, progress].
    const pinned: Record<string, number[]> = {
      'drive-flat': [0, -201.7713, 0, 7.5345, 201.7713],
      'drive-dunes': [-0.4679, -368.1808, 0, 10.0559, 368.1808],
      'gear-hill-low': [29.775, -17.7895, -0.4782, 3.7859, 65.0089],
      'gear-hill-high': [23.3119, -5.4641, -0.4782, 8.6919, 51.0919],
      'drift': [13.2736, -31.2899, -5.037, 10.8194, 31.2899],
    }
    for (const [name, want] of Object.entries(pinned)) {
      const r = runScene(scene(name))
      const got = [r.final.x, r.final.z, r.final.heading, r.maxSpeed, r.progress].map((v) => Number(v.toFixed(4)))
      expect(got, name).toEqual(want)
    }
    // The plain dunes (`biome: 'dunes'`, what the scenes run on) are the pre-biome ground bit for bit.
    setTerrainOverride({ biome: 'dunes' })
    try {
      const h = [[1, 0, 0], [1, 40, 40], [1, 123, -77], [1, 300, 300], [2, 10, 500]].map(([a, b, c]) => Number(heightAt(a!, b!, c!).toFixed(4)))
      expect(h).toEqual([2.2977, 7.1539, 2.8621, 4.3664, 2.2437])
    } finally {
      setTerrainOverride(undefined)
    }
  })
  it('drive-flat: builds speed without sliding', () => {
    const r = runScene(scene('drive-flat'))
    expect(speedOf(r.final)).toBeGreaterThan(5)
    expect(r.maxSlip).toBeLessThan(0.5)
  })
  it('drive-dunes: crosses the dunes and keeps moving', () => {
    const r = runScene(scene('drive-dunes'))
    expect(r.progress).toBeGreaterThan(100)
    expect(Number.isFinite(r.final.x)).toBe(true)
  })
  it('gear-hill: the hill is steep, the wind is astern, low gear climbs steadily and gear 4 stalls at the foot then ends faster', () => {
    const p = findSlope(1)
    const [gx, gz] = gradientAt(1, p.x, p.z)
    expect(Math.hypot(gx, gz)).toBeGreaterThanOrEqual(0.3)
    const w = sceneWind(scene('gear-hill-low'))
    const [fx, fz] = forward(p.heading)
    expect(w.dx * fx + w.dz * fz).toBeCloseTo(1) // dead astern, relative to the start heading
    const low10 = runScene(scene('gear-hill-low'), 10), high10 = runScene(scene('gear-hill-high'), 10)
    expect(low10.progress).toBeGreaterThan(20)
    expect(high10.progress).toBeLessThan(low10.progress / 2) // gear 4 barely moves on the face
    expect(speedOf(runScene(scene('gear-hill-high')).final)).toBeGreaterThan(speedOf(runScene(scene('gear-hill-low')).final))
  })
  it('drift: a hard turn in gear 4 slides sideways more than in gear 1', () => {
    const high = runScene(scene('drift'))
    const low = runScene({ ...scene('drift'), gear: 1 })
    expect(high.maxSlip).toBeGreaterThan(2)
    expect(high.maxSlip).toBeGreaterThan(low.maxSlip)
  })
})
