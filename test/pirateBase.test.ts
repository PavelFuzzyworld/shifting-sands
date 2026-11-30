// Q772 S1 (the pirate base: its place, look, save, colliders, map mark and first sight; Pavel 2026-11-29/30).
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { sightTitle, SIGHT_TEXT } from '../src/content/sighting.ts'
import { piratesText } from '../src/content/pirates.ts'
import { baseSpot, baseSearches, standPoints } from '../src/sim/baseSpot.ts'
import { BASE_MODELS, baseColliders, basePieces, basePlacements, fallenPose } from '../src/sim/baseLayout.ts'
import { baseKey, decodeBase, encodeBase, newBaseState } from '../src/sim/baseSave.ts'
import { baseQuestRows } from '../src/sim/baseQuest.ts'
import { decodeEventLog, encodeEventLog, eventLine } from '../src/sim/eventLog.ts'
import { LEGEND, MAP_ARG_KINDS, MARK_RGB, MINIMAP_ARG_KINDS } from '../src/sim/mapLegend.ts'
import { describeAt } from '../src/sim/mapDescribe.ts'
import { MODEL_FOOTPRINTS } from '../src/sim/modelFootprints.ts'
import { namedHaunts } from '../src/sim/namedPirates.ts'
import { BASE_SITE } from '../src/sim/pirateBase.ts'
import { cutOffRegion, inRegion } from '../src/sim/pirateLine.ts'
import { riftNear } from '../src/sim/rifts.ts'
import { isOpen, pointAt } from '../src/sim/routes.ts'
import { decodeStory, encodeStory } from '../src/sim/story.ts'
import { sceneStart, SCENES, baseStartSpot } from '../src/sim/testScenes.ts'
import { heightAtRest } from '../src/sim/terrain.ts'
import { TUNING } from '../src/sim/tuning.ts'
import { clearBase, loadBase, saveBase } from '../src/mapStore.ts'
import { sightOrbit } from '../src/sim/sightScene.ts'

const SEED = 1
const src = (p: string): string => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8')

describe('Q772 S1: the base spot', () => {
  const spot = baseSpot(SEED)!
  it('exists on seed 1 only, is memoized, and lies near the guard centre inside the south-west region', () => {
    expect(spot).toBeDefined()
    expect(baseSpot(2)).toBeUndefined()
    const n = baseSearches(); baseSpot(SEED); expect(baseSearches()).toBe(n)
    expect(Math.hypot(spot.x - BASE_SITE.x, spot.z - BASE_SITE.z)).toBeLessThanOrEqual(TUNING.base.searchRadius)
    expect(inRegion(cutOffRegion(SEED)!, spot.x, spot.z)).toBe(true)
  })
  it('stands on land, clear of the rifts and flat enough', () => {
    const B = TUNING.base
    for (const r of [0, 7, 14, B.footprint]) for (let a = 0; a < 16; a++) {
      const x = spot.x + r * Math.cos(a / 16 * Math.PI * 2), z = spot.z + r * Math.sin(a / 16 * Math.PI * 2)
      expect(isOpen(SEED, x, z), `open at r ${r}`).toBe(false)
      expect(riftNear(SEED, x, z, r === B.footprint ? 3 : B.riftClear - 1), `rift at r ${r}`).toBe(false)
    }
    expect(spot.spread).toBeLessThanOrEqual(B.maxSpread)
    expect(spot.y).toBeCloseTo(heightAtRest(SEED, spot.x, spot.z), 6)
  })
  it('has open-water stand points 60..80 m out, and its gate looks at them', () => {
    expect(spot.stand.length).toBeGreaterThanOrEqual(TUNING.base.standMin)
    expect(standPoints(SEED, spot.x, spot.z)).toEqual(spot.stand)
    for (const p of spot.stand) { expect(isOpen(SEED, p.x, p.z)).toBe(true); const d = Math.hypot(p.x - spot.x, p.z - spot.z); expect(d).toBeGreaterThanOrEqual(59.9); expect(d).toBeLessThanOrEqual(80.1) }
    const mx = spot.stand.reduce((s, p) => s + p.x - spot.x, 0), mz = spot.stand.reduce((s, p) => s + p.z - spot.z, 0)
    expect(Math.cos(spot.face) * mx + Math.sin(spot.face) * mz).toBeGreaterThan(0)
  })
  it('leaves the named ships\' channel open: no haunt beat comes within the base\'s reach', () => {
    for (const h of namedHaunts(SEED)) for (let s = 0; s <= h.leg.length; s += 10) { const [x, z] = pointAt(h.leg, s); expect(Math.hypot(x - spot.x, z - spot.z), `haunt ${h.k} at ${s}`).toBeGreaterThan(TUNING.base.footprint + 15) }
  })
})

describe('Q772 S1: the pieces', () => {
  const pieces = basePieces(SEED), spot = baseSpot(SEED)!
  it('about 60 pieces of models the game already has, in a fixed order with their index as id', () => {
    expect(pieces.length).toBeGreaterThanOrEqual(50); expect(pieces.length).toBeLessThanOrEqual(70)
    pieces.forEach((p, i) => { expect(p.id).toBe(i); expect(MODEL_FOOTPRINTS[p.model], p.model).toBeDefined(); expect(BASE_MODELS).toContain(p.model) })
    expect(new Set(pieces.map((p) => p.model)).size).toBeLessThanOrEqual(20) // (one draw call each)
    expect(basePieces(SEED)).toBe(pieces)
    expect(basePieces(2)).toEqual([])
  })
  it('has one gate, two windows, eight towers, four gun towers (two a side) with two cannons and a pennant each, and a keep', () => {
    const kinds = (k: string): number => pieces.filter((p) => p.kind === k).length
    expect(kinds('gate')).toBe(1); expect(kinds('window')).toBe(2); expect(kinds('tower')).toBe(8); expect(kinds('cannon')).toBe(8); expect(kinds('keep')).toBe(4)
    const guns = pieces.filter((p) => p.kind === 'tower' && p.gun >= 0)
    expect(guns.length).toBe(4); expect(guns.filter((p) => p.side === 'p').length).toBe(2); expect(guns.filter((p) => p.side === 's').length).toBe(2)
    for (const g of [0, 1, 2, 3]) expect(pieces.filter((p) => p.gun === g && p.kind === 'cannon').length).toBe(2)
  })
  it('stands inside the footprint, on the ground', () => {
    for (const p of pieces) {
      expect(Math.hypot(p.x - spot.x, p.z - spot.z), `${p.id} ${p.model}`).toBeLessThanOrEqual(TUNING.base.footprint)
      const ground = heightAtRest(SEED, p.x, p.z)
      if (p.kind === 'wall' || p.kind === 'gate' || p.kind === 'window' || p.kind === 'tower' || p.kind === 'prop') expect(p.y).toBeLessThanOrEqual(ground + 0.01) // (sunk a little, never floating)
      expect(p.y).toBeGreaterThan(ground - 6)
    }
  })
  it('the fallen rest poses are deterministic, inside the footprint and lie down', () => {
    for (const p of pieces) {
      const a = fallenPose(SEED, p.id)!, b = fallenPose(SEED, p.id)!
      expect(a).toEqual(b)
      expect(Math.hypot(a.x - spot.x, a.z - spot.z)).toBeLessThanOrEqual(TUNING.base.footprint)
      expect(a.y).toBeGreaterThan(heightAtRest(SEED, a.x, a.z) - 1)
      expect(Math.abs(a.tilt)).toBeGreaterThan(0.25)
    }
    expect(fallenPose(SEED, 999)).toBeUndefined(); expect(fallenPose(2, 0)).toBeUndefined()
  })
  it('placements: standing, partly fallen and all fallen, in the pieces\' order', () => {
    const stand = basePlacements(SEED), part = basePlacements(SEED, [3, 10]), all = basePlacements(SEED, 'all')
    expect(stand.length).toBe(pieces.length); expect(stand.every((p, i) => p.model === pieces[i]!.model && p.x === pieces[i]!.x && p.tilt === undefined)).toBe(true)
    expect(part[3]!.tilt).toBeDefined(); expect(part[10]!.tilt).toBeDefined(); expect(part[4]).toEqual(stand[4]); expect(part.filter((p) => p.tilt !== undefined).length).toBe(2)
    expect(all.every((p) => p.tilt !== undefined)).toBe(true)
    expect(basePlacements(SEED, [3, 10])).toEqual(part) // (pure)
  })
  it('colliders: nine circles, the eight corner towers touching in a chain and the keep, all inside the footprint', () => {
    const c = baseColliders(SEED)
    expect(c.length).toBe(9)
    for (const k of c) expect(Math.hypot(k.x - spot.x, k.z - spot.z) + k.r).toBeLessThanOrEqual(TUNING.base.footprint + 1)
    const ring = c.slice(0, 8)
    for (let i = 0; i < 8; i++) { const a = ring[i]!, b = ring[(i + 1) % 8]!; expect(Math.hypot(a.x - b.x, a.z - b.z)).toBeLessThan(a.r + b.r) }
    expect(baseColliders(2)).toEqual([])
  })
})

describe('Q772 S1: the save', () => {
  it('has its own key and the planned shape', () => {
    expect(baseKey(1)).toBe('shifting-sands:pirateBase:v1:seed1')
    const s = newBaseState()
    expect(s).toEqual({ hull: TUNING.base.hull, guns: [2, 2], fallen: [] })
    expect(JSON.parse(encodeBase({ hull: 12, guns: [1, 2], fallen: [4, 2] }))).toEqual({ v: 1, hull: 12, guns: [1, 2], fallen: [4, 2] })
  })
  it('reads back, clamped, and refuses junk', () => {
    expect(decodeBase(encodeBase({ hull: 12, guns: [1, 2], fallen: [4, 2, 4] }), 59)).toEqual({ hull: 12, guns: [1, 2], fallen: [2, 4] })
    expect(decodeBase(JSON.stringify({ v: 1, hull: 99, guns: [5, -1], fallen: [1, 58, 59, -3, 1.5] }), 59)).toEqual({ hull: TUNING.base.hull, guns: [TUNING.base.gunsPerSide, 0], fallen: [1, 58] })
    for (const bad of [undefined, null, '', 'x', '{}', '[1]', '{"v":2,"hull":1,"guns":[1,1],"fallen":[]}', '{"v":1,"hull":"a","guns":[1,1],"fallen":[]}', '{"v":1,"hull":1,"guns":[1],"fallen":[]}', '{"v":1,"hull":1,"guns":[1,1]}']) expect(decodeBase(bad as string | undefined, 59)).toBeUndefined()
  })
  it('is saved by the store and cleared by New game / Reset', () => {
    const mem = new Map<string, string>()
    ;(globalThis as { localStorage?: unknown }).localStorage = { getItem: (k: string) => mem.get(k) ?? null, setItem: (k: string, v: string) => { mem.set(k, v) }, removeItem: (k: string) => { mem.delete(k) } }
    expect(loadBase(1, 59)).toBeUndefined()
    expect(saveBase(1, { hull: 10, guns: [2, 0], fallen: [5] })).toBe(true); expect(mem.has('shifting-sands:pirateBase:v1:seed1')).toBe(true)
    expect(loadBase(1, 59)).toEqual({ hull: 10, guns: [2, 0], fallen: [5] })
    expect(clearBase(1)).toBe(true); expect(mem.size).toBe(0)
    delete (globalThis as { localStorage?: unknown }).localStorage
    expect(src('src/main.ts')).toMatch(/clearNamed\(seed\), clearBase\(seed\)\]\.every\(Boolean\)/)
  })
})

describe('Q772 S1: the first sight, the Log, the Quests row, the map', () => {
  it('the story flag baseSeen is saved and an older save reads without it', () => {
    expect(decodeStory(encodeStory({ intro: true, baseSeen: true }))).toEqual({ intro: true, baseSeen: true })
    expect(decodeStory(encodeStory({ intro: true }))).toEqual({ intro: true })
    expect(decodeStory(JSON.stringify({ v: 1, intro: true, baseSeen: 'yes' }))).toEqual({ intro: true })
  })
  it('the Log kind baseSeen is appended at the end: older saves keep their indices', () => {
    const log = [{ kind: 'found' as const, v: 1 }, { kind: 'namedAllDown' as const, v: 2, n: 1 }, { kind: 'baseSeen' as const, v: 1 }]
    const text = encodeEventLog(log)
    expect(decodeEventLog(text, 5)).toEqual(log)
    expect(JSON.parse(text)[3][0]).toBe(JSON.parse(encodeEventLog([{ kind: 'namedAllDown', v: 0 }]))[1][0] + 1)
    expect(JSON.parse(encodeEventLog([{ kind: 'namedDown', v: 0 }]))[1][0]).toBe(20) // (the first twenty-one kinds did not move: namedDown is 20)
    expect(eventLine({ kind: 'baseSeen', v: 1 }, ['A', 'Saltwick'])).toContain('Saltwick')
    expect(eventLine({ kind: 'baseSeen', v: 1 }, ['A', 'Saltwick'])).not.toMatch(/Q\d{3}|\{/)
  })
  it('the title scene says "You\'ve just found / The pirate base" and orbits the base from far back', () => {
    expect(sightTitle('base')).toEqual({ head: SIGHT_TEXT.baseHead, name: SIGHT_TEXT.baseName })
    expect(SIGHT_TEXT.baseHead.replaceAll('*', '')).toBe("You've just found"); expect(SIGHT_TEXT.baseName.replaceAll('*', '')).toBe('The pirate base')
    expect(sightOrbit('base').dist0).toBeGreaterThan(sightOrbit('pirate').dist0)
  })
  it('the Quests row appears after the sight until the base is down, with a waypoint on it', () => {
    const sp = baseSpot(SEED)!, near = (): string => 'Saltwick'
    expect(baseQuestRows(sp, false, false, near)).toEqual([])
    expect(baseQuestRows(sp, true, true, near)).toEqual([])
    expect(baseQuestRows(undefined, true, false, near)).toEqual([])
    const [r] = baseQuestRows(sp, true, false, near)
    expect(r).toMatchObject({ id: 'base:destroy', kind: 'wanted', enabled: true, target: { x: sp.x, z: sp.z } })
    expect(r!.label.replaceAll('*', '')).toBe('Destroy the pirate base'); expect(r!.note).toContain('Saltwick'); expect(piratesText('questBase')).toBe(r!.label)
    expect(src('src/main.ts')).toContain('baseQuestRows(baseView ? baseSpot(w.seed) : undefined')
  })
  it('the map: a legend row, a mark on both maps and a description of the ruin', () => {
    const e = LEGEND.find((x) => x.id === 'pirateBase')!
    expect(e).toMatchObject({ page: 'marks', where: 'both' }); expect(e.label.replaceAll('*', '')).toBe('Pirate base')
    expect(MAP_ARG_KINDS.pirateBase).toEqual(['pirateBase']); expect(MINIMAP_ARG_KINDS.pirateBase).toEqual(['pirateBase'])
    expect(MARK_RGB.pirateBaseTower[0]).toBeLessThan(0.3); expect(MARK_RGB.pirateBaseFlag[0]).toBeGreaterThan(0.8)
    const sp = baseSpot(SEED)!, ctx = { seed: SEED, explored: () => true, pirateBase: { x: sp.x, z: sp.z, down: false } }
    expect(describeAt(sp.x + 5, sp.z, ctx).id).toBe('pirateBase')
    expect(describeAt(sp.x + 5, sp.z, { ...ctx, pirateBase: { ...ctx.pirateBase, down: true } }).id).toBe('pirateBaseRuin')
    expect(describeAt(sp.x + 200, sp.z, ctx).id).not.toBe('pirateBase')
  })
})

describe('Q772 S1: the scenes', () => {
  it('base and base-night start on open water facing the base, 130 m out or nearer, and only the fight scenes have a base besides', () => {
    const sp = baseSpot(SEED)!
    for (const name of ['base', 'base-night']) {
      const sc = SCENES.find((s) => s.name === name)!
      expect(sc.start).toBe('base'); expect(sc.base).toEqual({ ahead: 130 })
      const p = baseStartSpot(sc), ship = sceneStart(sc)
      expect(ship.x).toBeCloseTo(p.x, 6)
      expect(isOpen(SEED, p.x, p.z)).toBe(true)
      const d = Math.hypot(p.x - sp.x, p.z - sp.z); expect(d).toBeGreaterThan(70); expect(d).toBeLessThanOrEqual(131)
      const f = [-Math.sin(p.heading), -Math.cos(p.heading)] // (forward is (-sin h, -cos h))
      expect((f[0]! * (sp.x - p.x) + f[1]! * (sp.z - p.z)) / d).toBeGreaterThan(0.99)
    }
    expect(SCENES.find((s) => s.name === 'base-night')!.time).toEqual({ at: 'midnight' })
    expect(SCENES.filter((s) => s.base).map((s) => s.name)).toEqual(['base', 'base-night', 'base-fight', 'base-crumbled', 'base-fall', 'base-ruins', 'base-ending-credits', 'base-unbreakable', 'base-sailboat']) // (the three fight scenes are Q772 S3b's, base-crumbled Q772 S4's, the ending's three S5's)
  })
  it('the view is built once at load, joins the storm mask and is part of the ships\' colliders', () => {
    const main = src('src/main.ts')
    expect(main).toContain('colliders = chained(world?.hash, propStream?.hash, baseHash, npcHash)'); expect(main).toContain('staticColliders = chained(world?.hash, propStream?.hash, baseHash)')
    expect(main).toContain('if (baseView) maskedBuf.push(baseView.ps)'); expect(main).toContain('stormMask(baseView?.ps)')
    expect(main).toContain('...BASE_MODELS')
    expect(main).toMatch(/baseOnNow = .*\(sc \? !!sc\.base : !UTOPIA\)/)
    expect(main).toMatch(/refreshLogView\(\)[^\n]*\n\s*buildBaseNow\(\)/) // (a scene switch / New game / Again rebuilds it: setVillage(next, false) destroys it)
  })
})
