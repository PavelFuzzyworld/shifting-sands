// Q769 slice 3: the lumber pile and its save, the work spot, the offer at it, the rebuild cinematic, the Interact priority and the wiring in src/main.ts (source pins, like builder.test.ts).
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { characterText } from '../src/content/characters.ts'
import { TOUCH_LABEL } from '../src/content/dock.ts'
import { eventText } from '../src/content/events.ts'
import { interactOffer, speedWindow } from '../src/sim/dockFlow.ts'
import { decodeEventLog, encodeEventLog } from '../src/sim/eventLog.ts'
import { REPAIR, decodeRepairPile, encodeRepairPile, fallenCentre, liftEnd, liftPose, liftStart, newRepairScene, repairCaptionStage, repairLength, repairOffer, repairPileKey, repairPiecePose, repairSpot, repairU, stepRepairScene, unloadCount } from '../src/sim/lighthouseRepair.ts'
import { LIGHTHOUSE_PIECES, STANDING, fallenCircles, fallenPiecePose, getLighthouses, nearTower, towerPiecePose } from '../src/sim/lighthouses.ts'
import { layoutTile } from '../src/sim/props.ts'
import { builderRows, questNextStep, questRows, allQuests, type QuestWorld } from '../src/sim/quests.ts'
import { SCENES } from '../src/sim/testScenes.ts'
import { TUNING } from '../src/sim/tuning.ts'
import { placeVillages } from '../src/sim/villagePlacement.ts'
import { heightAtRest } from '../src/sim/terrain.ts'

const src = readFileSync('src/main.ts', 'utf8')
const N = TUNING.lighthouses.repairLumber

describe('the lumber pile save (Q769)', () => {
  it('round trips 0..6 under its own per-seed key; clamps; anything else is an empty pile', () => {
    expect(repairPileKey(7)).toBe('shifting-sands:lighthouseRepair:v1:seed7')
    for (let n = 0; n <= N; n++) expect(decodeRepairPile(encodeRepairPile(n))).toBe(n)
    expect(decodeRepairPile(encodeRepairPile(99))).toBe(N); expect(decodeRepairPile(encodeRepairPile(-4))).toBe(0); expect(decodeRepairPile(encodeRepairPile(2.9))).toBe(2); expect(decodeRepairPile(encodeRepairPile(NaN))).toBe(0)
    for (const bad of [null, undefined, '', 'nope', '{', '[]', '{"v":2,"pile":3}', '{"v":1}', '{"v":1,"pile":"3"}', '{"pile":3}', 'null', '5']) expect(decodeRepairPile(bad), String(bad)).toBe(0)
  })
  it('an unload moves what is aboard, up to what is still needed', () => {
    expect(unloadCount(0, 3)).toBe(3); expect(unloadCount(4, 3)).toBe(2); expect(unloadCount(N, 3)).toBe(0); expect(unloadCount(2, 0)).toBe(0); expect(unloadCount(0, 99)).toBe(N)
  })
})

describe('the work spot (Q769)', () => {
  it('seeds 1-12: open sand beside the fallen pieces, outside every fallen circle and the tower, clear of every streamed collider with room for a hull, within the offer range of the pieces', () => {
    const T = TUNING.props.tile
    for (let s = 1; s <= 12; s++) {
      const l = getLighthouses(s).find((q) => q.broken)!, sp = repairSpot(s, l), m = fallenCentre(l), vs = placeVillages(s)
      expect(repairSpot(s, l), `seed ${s}: deterministic`).toEqual(sp)
      for (const c of fallenCircles(l)) expect(Math.hypot(sp.x - c.x, sp.z - c.z), `seed ${s}`).toBeGreaterThan(c.r + 5)
      expect(nearTower(l, sp.x, sp.z, 6), `seed ${s}`).toBe(false)
      expect(Math.abs(heightAtRest(s, sp.x, sp.z) - heightAtRest(s, m.x, m.z)), `seed ${s}: flat sand`).toBeLessThan(3)
      expect(Math.hypot(sp.x - m.x, sp.z - m.z), `seed ${s}`).toBeLessThan(TUNING.lighthouses.repairRange)
      let worst = Infinity
      for (let tx = Math.floor(sp.x / T) - 1; tx <= Math.floor(sp.x / T) + 1; tx++) for (let tz = Math.floor(sp.z / T) - 1; tz <= Math.floor(sp.z / T) + 1; tz++) for (const c of layoutTile(s, tx, tz, vs).colliders) worst = Math.min(worst, Math.hypot(c.x - sp.x, c.z - sp.z) - c.r)
      expect(worst, `seed ${s}: reachable (nothing solid within 4 m)`).toBeGreaterThan(4)
    }
  })
})

describe('the offer at the spot (Q769)', () => {
  const base = { stage: 2, pile: 0, aboard: 0, dist: 10, speed: 1 }
  it('unload: the job is taken, lumber aboard, the pile short; rebuild: pile full and the builder aboard', () => {
    expect(repairOffer({ ...base, aboard: 3 })).toMatchObject({ state: 'unload', need: 6, pile: 0, aboard: 3 })
    expect(repairOffer({ ...base, stage: 1, pile: 2, aboard: 1 })).toMatchObject({ state: 'unload', need: 4 }) // (the builder need not be aboard to unload)
    expect(repairOffer({ ...base, pile: N })).toMatchObject({ state: 'rebuild', need: 0 })
    expect(repairOffer({ ...base, pile: N, aboard: 2 })!.state).toBe('rebuild') // (a full pile takes no more)
  })
  it('the reasons: needLumber (with the counts), needBuilder, tooFast', () => {
    expect(repairOffer({ ...base, pile: 2 })).toMatchObject({ state: 'needLumber', need: 4, pile: 2, aboard: 0 })
    expect(repairOffer({ ...base, stage: 1, pile: N })).toMatchObject({ state: 'needBuilder' })
    expect(repairOffer({ ...base, aboard: 3, speed: TUNING.dock.offerSpeed + 0.1 })!.state).toBe('tooFast') // (unload possible once slow)
    expect(repairOffer({ ...base, pile: 2, speed: TUNING.dock.offerSpeed + 0.1 })!.state).toBe('needLumber') // (review 2026-11-29: no 'Slow down' when slowing would do nothing)
    expect(repairOffer({ ...base, pile: N, speed: TUNING.dock.offerSpeed })!.state).toBe('rebuild')
  })
  it('none: not asked, rebuilt, the job closed, out of range', () => {
    expect(repairOffer({ ...base, stage: 0, aboard: 3 })).toBeUndefined(); expect(repairOffer({ ...base, stage: 3, pile: N })).toBeUndefined()
    expect(repairOffer({ ...base, aboard: 3, open: false })).toBeUndefined()
    expect(repairOffer({ ...base, aboard: 3, dist: TUNING.lighthouses.repairRange + 0.1 })).toBeUndefined(); expect(repairOffer({ ...base, aboard: 3, dist: TUNING.lighthouses.repairRange })).toBeDefined()
  })
  it('the words: the hints and the reasons fit; the touch label is short; no Q numbers', () => {
    const ids = ['repairHint', 'unloadHint', 'repairTooFast', 'repairNeed', 'repairNoBuilder', 'captionWork', 'captionDone'] as const
    for (const id of ids) expect(characterText(id, { name: 'Otto', n: 6, done: 2 }), id).not.toMatch(/Q\d{3}|\{/)
    expect(characterText('repairHint').length).toBeLessThanOrEqual(34); expect(characterText('unloadHint').length).toBeLessThanOrEqual(34)
    expect(characterText('repairNeed', { name: 'Otto', n: 6, done: 2 })).toContain('2'); expect(characterText('repairNeed', { name: 'Otto', n: 6, done: 2 })).toContain('6')
    expect(TOUCH_LABEL.repair.length).toBeLessThanOrEqual(26)
  })
})

describe('the Interact priority and the speed band (Q769)', () => {
  const dock = { state: 'ok' as const }
  it('after the shout, before the finds\' fallback; every other offer beats it', () => {
    const r = { state: 'unload' as const }
    expect(interactOffer(undefined, undefined, undefined, undefined, undefined, undefined, undefined, r)).toEqual({ kind: 'repair', state: 'unload' })
    expect(interactOffer(undefined, undefined, undefined, undefined, { state: 'ok' }, undefined, undefined, r)).toEqual({ kind: 'shout', state: 'ok' })
    expect(interactOffer('ok', undefined, undefined, undefined, undefined, undefined, undefined, r)!.kind).toBe('board')
    expect(interactOffer(undefined, dock, undefined, undefined, undefined, undefined, undefined, r)!.kind).toBe('dock')
    expect(interactOffer(undefined, undefined, undefined, undefined, undefined, { wreck: true }, undefined, r)!.kind).toBe('wreck')
    expect(interactOffer(undefined, undefined, undefined, undefined, undefined, undefined, { kind: 'dig', state: 'ok' }, r)!.kind).toBe('dig') // (a find in reach is offered before it)
    expect(interactOffer(undefined, undefined, undefined, undefined, undefined, undefined, { kind: 'dig', state: 'tooFast' }, r)!.kind).toBe('repair')
  })
  it('the speed window is 0 .. dock.offerSpeed for every state', () => {
    for (const state of ['unload', 'rebuild', 'tooFast'] as const) expect(speedWindow({ kind: 'repair', state })).toEqual({ lo: 0, hi: TUNING.dock.offerSpeed })
    for (const state of ['needLumber', 'needBuilder'] as const) expect(speedWindow({ kind: 'repair', state })).toBeUndefined() // (no speed would do)
  })
})

describe('the rebuild cinematic (Q769)', () => {
  const l = getLighthouses(1).find((q) => q.broken)!
  it('is no longer than the cinematic cap and ends with a hold on the finished tower', () => {
    expect(repairLength()).toBeLessThanOrEqual(TUNING.cine.max); expect(repairLength()).toBeCloseTo(REPAIR.lead + 2 * REPAIR.lift + REPAIR.gap + REPAIR.hold, 9)
    expect(liftStart(0)).toBe(REPAIR.lead); expect(liftStart(1)).toBeGreaterThanOrEqual(liftEnd(0)); expect(repairLength() - liftEnd(1)).toBeCloseTo(REPAIR.hold, 9)
  })
  it('liftPose: the ends are exactly the fallen and the standing poses; in flight it is above both and tilts upright, the yaw the short way', () => {
    for (let k = 0; k < 2; k++) {
      const from = fallenPiecePose(l, k)!, to = towerPiecePose(l, k)!
      expect(liftPose(0, from, to)).toEqual(from); expect(liftPose(1, from, to)).toEqual(to)
      expect(repairPiecePose(l, k, 0)).toEqual(from); expect(repairPiecePose(l, k, repairLength())).toEqual(to)
      expect(repairPiecePose(l, k, liftStart(k) - 0.1)).toEqual(from); expect(repairPiecePose(l, k, liftEnd(k) + 0.1)).toEqual(to)
      const mid = liftPose(0.5, from, to)
      expect(mid.y, `piece ${k}`).toBeGreaterThan(Math.max(from.y, to.y)); expect(mid.tilt).toBeCloseTo(Math.PI / 4, 6)
      let prev = from.tilt
      for (let u = 0.05; u < 1; u += 0.05) { const p = liftPose(u, from, to); expect(p.tilt).toBeLessThanOrEqual(prev + 1e-9); prev = p.tilt }
      expect(to.tilt).toBe(0); expect(from.tilt).toBeCloseTo(Math.PI / 2, 9)
    }
    const a = { x: 0, y: 0, z: 0, yaw: 3, tilt: 0 }, b = { x: 0, y: 5, z: 0, yaw: -3, tilt: 0 } // (3 -> -3 is a 0.28 rad turn the long way round zero... the short way passes pi)
    for (let u = 0.1; u < 1; u += 0.1) { const y = liftPose(u, a, b).yaw; expect(Math.abs(y - 3)).toBeLessThan(0.3) }
  })
  it('the two pieces fly one after the other: the lamp room first', () => {
    expect(repairU(liftStart(0) + 0.1, 1)).toBe(0); expect(repairU(liftEnd(0), 0)).toBe(1); expect(repairU(liftStart(1) + REPAIR.lift / 2, 1)).toBeCloseTo(0.5, 9)
  })
  it('knocks: two as the pieces land, none on skip; the caption turns when both stand', () => {
    const s = newRepairScene()
    let knocks = 0, done = false, steps = 0
    const stages = new Set<string>()
    while (!done && steps < 10000) { const r = stepRepairScene(s, 1 / 60, false); knocks += r.knocks; done = r.done; stages.add(repairCaptionStage(s)); steps++ }
    expect(knocks).toBe(2); expect(done).toBe(true); expect([...stages]).toEqual(['work', 'done']); expect(steps / 60).toBeCloseTo(repairLength(), 1)
    const k = newRepairScene(); expect(stepRepairScene(k, 1 / 60, true)).toEqual({ knocks: 0, done: true }); expect(repairCaptionStage(k)).toBe('done')
    expect(repairPiecePose(l, 0, k.t)).toEqual(towerPiecePose(l, 0))
  })
})

describe('the Quests rows with the pile (Q769)', () => {
  const v = { name: 'Saltwick', x: 100, z: 200 }, site = { x: 900, z: -40 }, forest = { x: -300, z: 50 }
  const world = (extra: ReturnType<typeof builderRows>): QuestWorld => ({ villages: [{ name: 'Saltwick', x: 100, z: 200, found: true, docks: 1 }], tasks: [], timber: 0, timberCap: 2, rescue: [], camps: [], ship: { x: 0, z: 0 }, waypoint: null, extra } as unknown as QuestWorld)
  it('a short pile: Bring lumber (n of 6 there, m aboard), the waypoint at the site with lumber aboard, else the forest, else the site', () => {
    const aboard = builderRows(2, true, v, 'Otto', site, N, { pile: 2, aboard: 3, forest })
    expect(aboard.map((r) => [r.id, r.target])).toEqual([['builder:lumber', site]]); expect(aboard[0]!.note).toBe(characterText('questBuilderLumberNote', { done: 2, n: N, next: 3 })); expect(aboard[0]!.note).toMatch(/2.*6.*3/)
    expect(builderRows(2, true, v, 'Otto', site, N, { pile: 0, aboard: 0, forest })[0]!.target).toEqual(forest)
    expect(builderRows(2, true, v, 'Otto', site, N, { pile: 0, aboard: 0 })[0]!.target).toEqual(site)
    expect(builderRows(2, true, v, 'Otto', site, N, { pile: 5, aboard: 0, forest })[0]!.id).toBe('builder:cut') // (to the forest: its own id, so the waypoint moves on to the site once lumber is aboard)
    expect(builderRows(2, true, v, 'Otto', site, N, { pile: 5, aboard: 0 })[0]!.id).toBe('builder:lumber') // (no forest known: straight to the site)
  })
  it('a full pile: stage 2 takes him there, stage 1 picks him up; both with the pile short: the lumber row and the pick-up', () => {
    expect(builderRows(2, true, v, 'Otto', site, N, { pile: N, aboard: 0 }).map((r) => [r.id, r.target])).toEqual([['builder:take', site]])
    expect(builderRows(1, true, v, 'Otto', site, N, { pile: N, aboard: 0 }).map((r) => r.id)).toEqual(['builder:fetch'])
    expect(builderRows(1, true, v, 'Otto', site, N, { pile: 1, aboard: 0, forest }).map((r) => r.id)).toEqual(['builder:cut', 'builder:fetch'])
    expect(builderRows(3, true, v, 'Otto', site, N, { pile: N, aboard: 0 })).toEqual([]); expect(builderRows(0, false, v, 'Otto', site, N, { pile: 0, aboard: 0 })).toEqual([])
  })
  it('the waypoint moves on: asked -> lumber; the pile fills -> taking him; listed with the character jobs', () => {
    const lumber = builderRows(2, true, v, 'Otto', site, N, { pile: 2, aboard: 3 }), take = builderRows(2, true, v, 'Otto', site, N, { pile: N, aboard: 0 })
    expect(questNextStep(world(lumber), 'builder:find|builder')?.id).toBe('builder:lumber')
    expect(questNextStep(world(take), 'builder:lumber|builder')?.id).toBe('builder:take')
    expect(questNextStep(world(lumber), 'builder:cut|builder')?.id).toBe('builder:lumber') // (lumber aboard: from the forest on to the site)
    expect(questNextStep(world(take), 'builder:take|builder')).toBeUndefined()
    expect(questRows(world(lumber)).rows.map((r) => r.id)).toEqual(['builder:lumber']); expect(allQuests(world(lumber))[0]!.kind).toBe('builder')
  })
})

describe('the event and the scenes (Q769)', () => {
  it('lhRebuilt is saved and read back, with a line naming the village; the older kinds keep their indices', () => {
    const log = [{ kind: 'found' as const, v: 1 }, { kind: 'lhRebuilt' as const, v: 1 }]
    expect(decodeEventLog(encodeEventLog(log), 3)).toEqual(log)
    expect(eventText('lhRebuilt', { village: 'Saltwick' })).toContain('Saltwick'); expect(eventText('lhRebuilt', { village: 'Saltwick' })).not.toMatch(/Q\d{3}|\{/)
    expect(JSON.parse(encodeEventLog([{ kind: 'race', v: 1 }]))[1][0]).toBe(16) // (race stays 16: KINDS is append-only)
  })
  it('the four scenes: seed 1 at the work spot (stage 2, pile 6 / 2 with 3 aboard), and the rebuilt tower by day and by night', () => {
    const by = (n: string) => SCENES.find((s) => s.name === n)!
    expect(by('lighthouse-repair')).toMatchObject({ seed: 1, start: 'repair', builder: { at: 'site', stage: 2, pile: N }, time: { at: 'noon' } })
    expect(by('lighthouse-unload')).toMatchObject({ seed: 1, start: 'repair', builder: { stage: 2, pile: 2 }, timber: 3 })
    expect(by('lighthouse-rebuilt')).toMatchObject({ seed: 1, start: 'lighthouse', builder: { at: 'rebuilt', stage: 3 }, time: { at: 'noon' } })
    expect(by('lighthouse-rebuilt-lit')).toMatchObject({ builder: { stage: 3 }, time: { at: 'midnight' } })
    for (const n of ['lighthouse-repair', 'lighthouse-unload', 'lighthouse-rebuilt', 'lighthouse-rebuilt-lit']) expect(by(n).description.length, n).toBeGreaterThan(40)
  })
  it('a lighthouse that is not repaired stays dark (the rebuilt one is lit: test/lighthouses.test.ts)', () => {
    const l = getLighthouses(1).find((q) => q.broken)!
    expect(l.lit).toBe(false); expect(LIGHTHOUSE_PIECES.length - STANDING).toBe(2) // (the lamp room and the roof lie on the sand)
  })
})

describe('main.ts wiring (Q769 slice 3)', () => {
  it('buildScene() = the dock build or the rebuild, and every generic gate reads it', () => {
    expect(src).toContain('const buildScene = (): boolean => !!dockBuild || !!repairScene')
    for (const gate of [
      /const shipKin = \(\): boolean => [^\n]*buildScene\(\)/, /const anyCine = \(\): boolean => [^\n]*buildScene\(\)/, /const barsNow = \(\): number => Math\.max\([^\n]*repairScene\?\.bars/,
      /const furyOk = [^\n]*!buildScene\(\)/, /if \(!stormsOn \|\| vig \|\| buildScene\(\)/, /\|\| !!vig \|\| buildScene\(\)\n  const c0 = raceCourseNow/, /function startVig[^\n]*\n  if \(buildScene\(\)\) return/,
      /dockBuild: buildScene\(\)/, /const titleHeld = [^\n]*buildScene\(\)/, /if \(buildScene\(\) \|\| vig \|\| tour \|\| sight \|\| endingRun \|\| openingRun\) cam\.target = ship/, /vig \|\| buildScene\(\) \|\| dock\.phase === 'waiting' \?/,
      /pickUpLogsNow\([^\n]*!buildScene\(\)/, /else if \(vig \|\| buildScene\(\)\) \{/,
    ]) expect(src, String(gate)).toMatch(gate)
    expect((src.match(/!tour && !buildScene\(\) && !boarding/g) ?? []).length).toBe(3) // (the storm, the pirate and the hail gates)
    expect(src).toMatch(/if \(repairScene\) stepRepair\(act\.skipCinematic\)/)
    expect(src).toMatch(/repairScene = undefined; repairLh = undefined; repairCam = undefined; repairOfferNow = undefined/) // (a scene change drops it)
  })
  it('the rebuild saves before the scene, lays out the whole tower and poses the pieces lying at once, and says nothing after', () => {
    const f = src.slice(src.indexOf('function startRepair'), src.indexOf('function stepRepair'))
    const at = (t: string): number => f.indexOf(t)
    expect(at("builderStep(builderStage(charStates), 'repair')")).toBeGreaterThan(-1)
    expect(at('saveCharsNow()')).toBeGreaterThan(at("'repair'")); expect(at('saveCharsNow()')).toBeLessThan(at('applyRepairNow()'))
    expect(at('withdrawRuinsPhotos()')).toBeGreaterThan(-1); expect(at("addEvent({ kind: 'lhRebuilt'")).toBeGreaterThan(-1)
    expect(at('applyRepairNow()')).toBeLessThan(at('poseRepairPieces(l, 0)')); expect(at('poseRepairPieces(l, 0)')).toBeLessThan(at('repairScene = newRepairScene()'))
    expect(f).not.toContain('notify(')
    const g = src.slice(src.indexOf('function stepRepair'), src.indexOf('/** The autopilot\'s pose'))
    expect(g).not.toContain('notify('); expect(g).toContain('rumblePulse'); expect(g).toContain('cam.target = ship')
    expect(src).toMatch(/const fire = towerFireOf\(l\); if \(fire\) fire\.ps\.hide\(fire\.p\)[^]*?repairScene = newRepairScene\(\)/) // (Pavel 2026-11-29: lit, but only once the scene ends: the fire hidden first...)
    expect(src).toMatch(/const fire = towerFireOf\(l\); if \(fire\) fire\.ps\.show\(fire\.p\)/) // (...and shown at the end)
    expect(src).toContain('updateLighthouses(repairScene && repairLh ? lighthouseList.map((l) => (l === repairLh ? { ...l, lit: false } : l)) : ') // (no beam while the pieces fly)
    expect(f).not.toMatch(/\.lit\b/)
  })
  it('the offer: the shout\'s gates, scenes too; the hold is the action hold; the pile is saved in free sailing only', () => {
    expect(src).toMatch(/repairOfferNow = world && idleish && !trainOn && !boardHint && !pause\.map && !boarding && !landing && !fighting && !racingNow \? \(repairOfferHere\(\) \?\? lampOfferHere\(\)\)/)
    expect(src).toMatch(/k === 'repair' \? \(interactNow\?\.state === 'unload' \|\| interactNow\?\.state === 'rebuild' \|\| interactNow\?\.state === 'light'\)/)
    expect(src).toMatch(/if \(actDone && interactNow\?\.kind === 'repair' && repairOfferNow && !pause\.paused\) \{ if \(repairOfferNow\.state === 'unload'\) unloadLumber\(\); else if \(repairOfferNow\.state === 'rebuild'\) startRepair\(\); else if \(repairOfferNow\.state === 'light'\) startLamp\(\) \}/)
    expect(src).toContain('const saveRepairPileNow = (): void => { if (persistent && world && !UTOPIA) saveRepairPile(world.seed, repairPile) }')
    expect(src).toMatch(/repairPile = persistent && world \? loadRepairPile\(world\.seed\) : sc\?\.builder\?\.pile \?\? 0/)
    expect(src).toMatch(/clearPhotoRequests\(seed\), clearTrophies\(seed\), clearRepairPile\(seed\)/)
    expect(src).toMatch(/repairOfferNow \? \{ state: repairOfferNow\.state \} : undefined\)/)
  })
  it('the perfect world and Utopia show the tower whole; a scene shows its own state', () => {
    expect(src).toMatch(/builderStage\(charStates\) === 3 \|\| \(!SCENE && \(UTOPIA \|\| dockProg\.perfect\)\)/)
  })
  it('the camera lifts the pivot toward mid-tower and the cinematic gives the player\'s distance and pitch back', () => {
    const g = src.slice(src.indexOf('function stepRepair'), src.indexOf('/** The autopilot\'s pose'))
    expect(g).toMatch(/frameShot\([^\n]*towerHeight\(\) \* 0\.45\)/); expect(g).toMatch(/cam\.distance = own\.distance; cam\.pitch = own\.pitch/)
  })
})
