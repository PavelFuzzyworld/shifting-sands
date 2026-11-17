// Q338 / Q343: the dock progression (src/sim/dockProgress.ts): the start (home 1, others 0), building, the perfect world, the timber job, and the save format.
import { describe, expect, it } from 'vitest'
import { acceptTimberTask, buildDock, decodeDockProgress, deliverTimber, dockLevelOf, encodeDockProgress, loadTimber, newDockProgress, timberUsableAt, TIMBER_CAP } from '../src/sim/dockProgress.ts'

describe('dock progression', () => {
  it('starts with the home village at 1 dock and the others at 0; the perfect world builds all of them', () => {
    const p = newDockProgress()
    expect([0, 1, 2, 5].map((vi) => dockLevelOf(p, vi, 3))).toEqual([1, 0, 0, 0])
    p.perfect = true
    expect([0, 1, 2, 5].map((vi) => dockLevelOf(p, vi, 3))).toEqual([3, 3, 3, 3])
  })
  it('builds one dock at a time up to the village maximum, filling the villages before it with their start values', () => {
    const p = newDockProgress()
    expect(buildDock(p, 3, 2)).toBe(true)
    expect(p.built).toEqual([1, 0, 0, 1])
    expect(buildDock(p, 3, 2)).toBe(true)
    expect(buildDock(p, 3, 2)).toBe(false)
    expect(dockLevelOf(p, 3, 3)).toBe(2)
    expect(buildDock(p, 0, 1)).toBe(false) // (the home hamlet has its one dock already)
  })
  it('the timber job: ask, load (only while someone waits, up to the cap), deliver (builds the dock, ends the task)', () => {
    const p = newDockProgress()
    expect(loadTimber(p)).toBe(false) // nobody needs timber yet
    expect(deliverTimber(p, 2, 2)).toBe(false) // not asked
    expect(acceptTimberTask(p, 2)).toBe(true)
    expect(acceptTimberTask(p, 2)).toBe(false) // asked once
    expect(deliverTimber(p, 2, 2)).toBe(false) // none aboard
    for (let i = 0; i < TIMBER_CAP; i++) expect(loadTimber(p)).toBe(true)
    expect(loadTimber(p)).toBe(false) // hold full
    expect(deliverTimber(p, 2, 2)).toBe(true)
    expect(dockLevelOf(p, 2, 3)).toBe(1)
    expect(p.timber).toBe(TIMBER_CAP - 1)
    expect(p.tasks).toEqual([])
    expect(deliverTimber(p, 2, 2)).toBe(false) // the task is done
  })
  it('a village at its maximum takes no timber (nothing is lost)', () => {
    const p = newDockProgress()
    acceptTimberTask(p, 0); loadTimber(p)
    expect(deliverTimber(p, 0, 1)).toBe(false)
    expect(p.timber).toBe(1)
  })
  it('round-trips the save; anything unreadable or of another version is the start state; numbers are cleaned', () => {
    const p = newDockProgress()
    buildDock(p, 2, 3); acceptTimberTask(p, 4); loadTimber(p); p.perfect = true
    expect(decodeDockProgress(encodeDockProgress(p))).toEqual(p)
    for (const bad of [null, '', '{', '{"v":2,"built":[]}', '{"v":1}']) expect(decodeDockProgress(bad)).toEqual(newDockProgress())
    expect(decodeDockProgress('{"v":1,"built":[1,-3,2.7,"x"],"tasks":[4,4,-1],"timber":99}')).toEqual({ built: [1, 0, 2, 0], perfect: false, tasks: [4, 0], timber: TIMBER_CAP, loadedAt: [] })
  })
})

import { DOCK_MODELS, layoutSeed, layoutVillage } from '../src/sim/village.ts'
import { CLASS_TABLE, makeSpec, SIZE_CLASSES } from '../src/sim/villageSpec.ts'
describe('dock models in the catalog (Q338 review)', () => {
  it('every model a village places at some dock level but not in the perfect world is in DOCK_MODELS (the catalog loads them: a perfect-world start must still draw a later progression world)', () => {
    for (const size of SIZE_CLASSES) for (const shape of CLASS_TABLE[size].shapes) for (const seed of [1, 2]) {
      const spec = makeSpec(size, shape, { along: false, mirror: false, houseRoll: 0.5 })
      const full = new Set(layoutVillage(layoutSeed(seed, 1), 0, 0, [0, 1], 3, spec).placements.map((p) => p.model))
      for (let level = 0; level < 3; level++) for (const p of layoutVillage(layoutSeed(seed, 1), 0, 0, [0, 1], level, spec).placements) if (!full.has(p.model)) expect(DOCK_MODELS, `${size} ${shape} level ${level}: ${p.model}`).toContain(p.model)
    }
  })
  it('a village with its gate dock unbuilt has no pier-end spots (nobody stands on a missing quay)', () => {
    const spec = makeSpec('M', 'square', { along: false, mirror: false, houseRoll: 0.5 })
    expect(layoutVillage(layoutSeed(1, 1), 0, 0, [0, 1], 0, spec).spots.filter((s) => s.kind === 'pierEnd')).toHaveLength(0)
    expect(layoutVillage(layoutSeed(1, 1), 0, 0, [0, 1], 1, spec).spots.filter((s) => s.kind === 'pierEnd')).toHaveLength(2)
  })
})

describe('bring it from another dock (Q362 review)', () => {
  it('timber loaded at village A does not build A\'s dock; timber loaded at B does, and the load is spent', () => {
    const p = newDockProgress()
    acceptTimberTask(p, 0); acceptTimberTask(p, 1)
    expect(loadTimber(p, 0)).toBe(true) // taken at village 0 (for village 1's job)
    expect(timberUsableAt(p, 0)).toBe(0); expect(timberUsableAt(p, 1)).toBe(1)
    expect(deliverTimber(p, 0, 3)).toBe(false) // not at the village it came from
    expect(p.timber).toBe(1); expect(p.tasks).toContain(0)
    expect(loadTimber(p, 1)).toBe(true)
    expect(timberUsableAt(p, 0)).toBe(1) // the load from village 1 counts at village 0
    expect(deliverTimber(p, 0, 3)).toBe(true)
    expect(p.timber).toBe(1); expect(p.loadedAt).toEqual([0]) // the load from 1 was spent, the one from 0 stays
  })
  it('the save keeps where loads were taken; an old save without it counts them as taken anywhere', () => {
    const p = newDockProgress(); acceptTimberTask(p, 2); loadTimber(p, 0)
    const back = decodeDockProgress(encodeDockProgress(p))
    expect(back.loadedAt).toEqual([0]); expect(timberUsableAt(back, 0)).toBe(0)
    const old = decodeDockProgress(JSON.stringify({ v: 1, built: [1], perfect: false, tasks: [0], timber: 2 }))
    expect(old.loadedAt).toEqual([]); expect(timberUsableAt(old, 0)).toBe(2)
    expect(deliverTimber(old, 0, 3)).toBe(true)
  })
})
