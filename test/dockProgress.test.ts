import { readFileSync } from 'node:fs'
// Q338 / Q343: the dock progression (src/sim/dockProgress.ts): the start (home 1, others 0), building, the perfect world, the timber job, and the save format.
import { describe, expect, it } from 'vitest'
import { flagLegacyVisited, savesFreeSailing, migrateVisited, acceptTimberTask, buildDock, decodeDockProgress, deliverTimber, dockLevelOf, encodeDockProgress, loadTimber, newDockProgress, MAX_TIMBER } from '../src/sim/dockProgress.ts'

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
  it('the timber job: ask, load (Q473: from trees, no job needed, up to the cap), deliver (builds the dock, ends the task)', () => {
    const p = newDockProgress()
    expect(deliverTimber(p, 2, 2)).toBe(false) // not asked
    expect(acceptTimberTask(p, 2)).toBe(true)
    expect(acceptTimberTask(p, 2)).toBe(false) // asked once
    expect(deliverTimber(p, 2, 2)).toBe(false) // none aboard
    expect(loadTimber(p, 0)).toBe(false) // a cap of 0: the dinghy
    for (let i = 0; i < 2; i++) expect(loadTimber(p, 2)).toBe(true)
    expect(loadTimber(p, 2)).toBe(false) // hold full
    expect(deliverTimber(p, 2, 2)).toBe(true)
    expect(dockLevelOf(p, 2, 3)).toBe(1)
    expect(p.timber).toBe(1)
    expect(p.tasks).toEqual([])
    expect(deliverTimber(p, 2, 2)).toBe(false) // the task is done
  })
  it('a village at its maximum takes no timber (nothing is lost)', () => {
    const p = newDockProgress()
    acceptTimberTask(p, 0); loadTimber(p, 2)
    expect(deliverTimber(p, 0, 1)).toBe(false)
    expect(p.timber).toBe(1)
  })
  it('round-trips the save; anything unreadable or of another version is the start state; numbers are cleaned', () => {
    const p = newDockProgress()
    buildDock(p, 2, 3); acceptTimberTask(p, 4); loadTimber(p, 2); p.perfect = true
    expect(decodeDockProgress(encodeDockProgress(p))).toEqual(p)
    for (const bad of [null, '', '{', '{"v":2,"built":[]}', '{"v":1}']) expect(decodeDockProgress(bad)).toEqual(newDockProgress())
    expect(decodeDockProgress('{"v":1,"built":[1,-3,2.7,"x"],"tasks":[4,4,-1],"timber":99}')).toEqual({ built: [1, 0, 2, 0], perfect: false, tasks: [4, 0], timber: MAX_TIMBER, visited: [], visitedMissing: true })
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

describe('timber without a job (Q473)', () => {
  it('timber can be loaded before any village asks; it builds the first village that asks, wherever it came from (no "own timber" rule any more)', () => {
    const p = newDockProgress()
    expect(loadTimber(p, 2)).toBe(true)
    expect(p.tasks).toEqual([])
    acceptTimberTask(p, 0)
    expect(deliverTimber(p, 0, 3)).toBe(true)
    expect(p.timber).toBe(0)
  })
  it('an old save\'s loadedAt is ignored and no longer written', () => {
    const old = decodeDockProgress(JSON.stringify({ v: 1, built: [1], perfect: false, tasks: [0], timber: 2, loadedAt: [0, 0] }))
    expect(old.timber).toBe(2); expect('loadedAt' in old).toBe(false)
    expect(deliverTimber(old, 0, 3)).toBe(true)
    expect(encodeDockProgress(old)).not.toContain('loadedAt')
  })
})

describe('visited villages of an older save (Q470)', () => {
  it('a save with no visited list counts every discovered village as visited, once; an empty list from a new save stays empty', () => {
    const old = decodeDockProgress(JSON.stringify({ v: 1, built: [1], perfect: false, tasks: [], timber: 0 }))
    expect(old.visitedMissing).toBe(true)
    expect(migrateVisited(old, [0, 3, 3])).toBe(true)
    expect(old.visited).toEqual([0, 3]); expect('visitedMissing' in old).toBe(false)
    expect(migrateVisited(old, [5])).toBe(false); expect(old.visited).toEqual([0, 3])
    const fresh = decodeDockProgress(encodeDockProgress(newDockProgress()))
    expect(fresh.visited).toEqual([]); expect(migrateVisited(fresh, [0, 1])).toBe(false); expect(fresh.visited).toEqual([])
    expect(encodeDockProgress(old)).not.toContain('visitedMissing')
  })
})

describe('legacy worlds and the save guard (Q470, Q473 review)', () => {
  it('a world with a run save but no dock save counts its discovered villages as visited; a brand-new game, or one with a dock save, does not', () => {
    const legacy = decodeDockProgress(null)
    flagLegacyVisited(legacy, false, true)
    expect(migrateVisited(legacy, [0, 2])).toBe(true); expect(legacy.visited).toEqual([0, 2])
    const fresh = decodeDockProgress(null); flagLegacyVisited(fresh, false, false)
    expect(migrateVisited(fresh, [0])).toBe(false); expect(fresh.visited).toEqual([])
    const had = decodeDockProgress(encodeDockProgress(newDockProgress())); flagLegacyVisited(had, true, true)
    expect(migrateVisited(had, [0])).toBe(false)
  })
  it('only free sailing keeps the dock, felled and log saves: never a test scene, never Utopia', () => {
    expect(savesFreeSailing(false, false)).toBe(true)
    expect(savesFreeSailing(true, false)).toBe(false)
    expect(savesFreeSailing(false, true)).toBe(false)
  })
  it('main.ts writes the free-sailing saves only behind that guard', () => {
    const src = readFileSync(new URL('../src/main.ts', import.meta.url), 'utf8')
    expect(src).toMatch(/const saveDockProgressNow = \(\): boolean => !savesFreeSailing\(!!SCENE, UTOPIA\) \|\|/)
    for (const call of ['saveFelled(', 'saveLogs(']) for (const line of src.split('\n').filter((l) => l.includes(call) && !l.includes('import '))) expect(line, call).toMatch(/persistent/)
  })
})
