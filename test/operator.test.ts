// Q770: the retired lighthouse keeper (Walter) who lights the Night Watch, the second (whole) lighthouse: his place, his stage and save, the Mayor's rows, the quest rows, the seat, the offer by day and night, the lighting scene and the wiring in main.ts (source pins, like builder.test.ts).
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { CHARACTER_WORDS, characterText } from '../src/content/characters.ts'
import { TOUCH_LABEL } from '../src/content/dock.ts'
import { castOf } from '../src/sim/cast.ts'
import { CHARACTER_IDS, CHARACTERS, OPERATOR_LAST, builderOf, charactersOf, decodeCharacters, encodeCharacters, haroldOf, operatorOf, operatorStage, operatorStep, withOperatorStage, type OperatorEvent, type OperatorStage } from '../src/sim/characters.ts'
import { hireCandidates, hireOrder } from '../src/sim/hiring.ts'
import { interactOffer, speedWindow } from '../src/sim/dockFlow.ts'
import { LAMP, lampCaptionStage, lampLength, lampLitAt, lampOffer, newLampScene, nightWatchFoot, nightWatchSpot, stepLampScene } from '../src/sim/lighthouseRepair.ts'
import { getLighthouses, nearTower } from '../src/sim/lighthouses.ts'
import { layoutTile } from '../src/sim/props.ts'
import { allQuests, operatorRows, questKey, questNextStep, questRows, type QuestWorld } from '../src/sim/quests.ts'
import { speakersOf } from '../src/sim/speakers.ts'
import { operatorAskTalk } from '../src/sim/talks.ts'
import { SCENES } from '../src/sim/testScenes.ts'
import { TUNING } from '../src/sim/tuning.ts'
import { VISIT_HOLD, categoryChoices, operatorChoices, screenChoices, visitHeld } from '../src/sim/visit.ts'
import type { VillageInfo } from '../src/sim/villageMenu.ts'
import { villagersOf } from '../src/sim/villagers.ts'
import { placeVillages } from '../src/sim/villagePlacement.ts'
import { heightAtRest } from '../src/sim/terrain.ts'
import { getWorld } from '../src/sim/world.ts'
import { holdUsed, roomFor } from '../src/sim/hold.ts'
import { decodeEventLog, encodeEventLog } from '../src/sim/eventLog.ts'
import { eventText } from '../src/content/events.ts'
import { beamOn } from '../src/sim/lighthouses.ts'

const src = readFileSync('src/main.ts', 'utf8')

describe('the keeper is placed (Q770)', () => {
  it('seeds 1-12: a villager of the village nearest the whole lighthouse, never home, Harold\'s or the builder\'s village, never a speaker or the builder; deterministic', () => {
    for (let seed = 1; seed <= 12; seed++) {
      const w = getWorld(seed), o = operatorOf(w), lh = getLighthouses(seed).find((l) => !l.broken)
      if (!lh) { expect(o, `seed ${seed}: no whole lighthouse, no keeper`).toBeUndefined(); continue }
      const h = haroldOf(w)!, b = builderOf(w)!
      expect(o, `seed ${seed}`).toBeDefined()
      expect(o!.vi, `seed ${seed}`).toBeGreaterThan(0); expect(o!.vi, `seed ${seed}`).not.toBe(h.vi); expect(o!.vi, `seed ${seed}`).not.toBe(b.vi); expect(o!.key, `seed ${seed}`).not.toBe(b.key)
      const d = (i: number) => Math.hypot(w.villages[i]!.village.cx - lh.x, w.villages[i]!.village.cz - lh.z)
      for (let i = 1; i < w.villages.length; i++) if (i !== h.vi && i !== b.vi) expect(d(o!.vi), `seed ${seed}`).toBeLessThanOrEqual(d(i))
      const people = villagersOf(seed, o!.vi, w.villages[o!.vi]!.village)
      expect(people.some((p) => p.key === o!.key), `seed ${seed}`).toBe(true)
      expect(speakersOf(seed, o!.vi, people).some((s) => s.key === o!.key), `seed ${seed}`).toBe(false)
      expect(hireOrder(seed, o!.vi, people, []).some((p) => p.key === o!.key), `seed ${seed}`).toBe(true)
      expect(operatorOf(w)).toBe(o); expect(operatorOf(getWorld(seed))).toEqual(o)
      expect(castOf(w).has(o!.key), `seed ${seed}: not a cast specialist`).toBe(false)
    }
  })
  it('seed 1: village 4 (the outcrop tower at 355,-605); the characters map is untouched; a world with one village has none; a world with no whole lighthouse has none', () => {
    const w = getWorld(1)
    expect(operatorOf(w)!.vi).toBe(4)
    expect([...charactersOf(w)]).toEqual([[haroldOf(w)!.key, 'harold']])
    expect(operatorOf({ seed: 1, villages: [w.villages[0]!] } as typeof w)).toBeUndefined()
    expect(operatorOf(getWorld(3))).toBeUndefined() // (seed 3 has one lighthouse only: the broken one)
  })
  it('the id is appended after the builder, the definition and words exist', () => {
    expect(CHARACTER_IDS.slice(0, 5)).toEqual(['photographer', 'harold', 'photoNut', 'speedEngineer', 'builder']); expect(CHARACTER_IDS[CHARACTER_IDS.length - 1]).toBe('operator')
    expect(CHARACTERS.operator).toMatchObject({ id: 'operator', kind: 'local' }); expect(CHARACTER_WORDS.operator!.name).toContain('Walter')
  })
})

describe('the keeper stage and his save (Q770)', () => {
  it('operatorStep: every event moves on only from its own stage', () => {
    const steps: Record<OperatorEvent, [OperatorStage, OperatorStage]> = { ask: [0, 2], board: [1, 2], home: [2, 1], light: [2, 3] }
    for (const st of [0, 1, 2, 3] as const) for (const [e, [from, to]] of Object.entries(steps) as [OperatorEvent, [OperatorStage, OperatorStage]][]) {
      expect(operatorStep(st, e), `${e} at ${st}`).toEqual(st === from ? { stage: to, changed: true } : { stage: st, changed: false })
    }
    let st: OperatorStage = 0
    for (const e of ['board', 'home', 'light', 'ask', 'ask', 'home', 'ask', 'board', 'board', 'light', 'light', 'ask', 'home'] as const) st = operatorStep(st, e).stage
    expect(st).toBe(3)
  })
  it('the stage lives in the characters save beside the builder\'s; an old save without the row is stage 0; garbage clamps', () => {
    for (const st of [0, 1, 2, 3] as const) { const s = withOperatorStage(new Map(), st), back = decodeCharacters(encodeCharacters(s)); expect(back).toEqual(s); expect(operatorStage(back)).toBe(st) }
    expect(operatorStage(new Map())).toBe(0)
    expect(operatorStage(decodeCharacters('{"v":1,"c":[["builder",3,null,[]]]}'))).toBe(0)
    expect(operatorStage(decodeCharacters('{"v":1,"c":[["builder",3,null,[]],["operator",2,null,[]]]}'))).toBe(2)
    expect(operatorStage(new Map([['operator' as const, { level: 1, done: 99, photos: [] }]]))).toBe(OPERATOR_LAST)
    expect(operatorStage(new Map([['operator' as const, { level: 1, done: -3, photos: [] }]]))).toBe(0)
  })
  it('the event log knows the lighting', () => {
    const log = decodeEventLog(encodeEventLog([{ kind: 'nwLit', v: 4 }]), 5)
    expect(log).toEqual([{ kind: 'nwLit', v: 4 }]); expect(eventText('nwLit', { village: 'Saltwick' })).toContain('Saltwick')
  })
})

describe("the Mayor's rows (Q770)", () => {
  const base = { name: 'Saltwick', slot: 0, slots: 1, people: 3, lost: 0, home: 0, trading: true, aboardHere: 0 } as VillageInfo
  it('stage 0: Ask <name> about the Night Watch (held); stage 1: Take <name> aboard (held); no seat: greyed with No free seat; none without an offer', () => {
    const o0 = operatorChoices({ name: 'Walter', stage: 0, seat: true }), o1 = operatorChoices({ name: 'Walter', stage: 1, seat: true })
    expect(o0.map((r) => [r.id, r.label, r.enabled])).toEqual([['operatorAsk', characterText('operatorRow', { name: 'Walter' }), true]]); expect(o0[0]!.label).toContain('Walter')
    expect(o1.map((r) => [r.id, r.label, r.enabled])).toEqual([['operatorBoard', characterText('operatorBoardRow', { name: 'Walter' }), true]])
    for (const stage of [0, 1] as const) { const g = operatorChoices({ name: 'Walter', stage, seat: false }); expect(g).toHaveLength(1); expect(g[0]).toMatchObject({ enabled: false, note: characterText('operatorNoSeat') }) }
    expect(operatorChoices(undefined)).toEqual([])
    expect(VISIT_HOLD.has('operatorAsk') && VISIT_HOLD.has('operatorBoard')).toBe(true); expect(visitHeld('operatorAsk')).toBe(true)
    for (const r of [...o0, ...o1]) expect(r.label.length, r.label).toBeLessThanOrEqual(34)
  })
  it('on the Mayor\'s screen after the builder\'s row and before the news; never in the shout form; the top screen is unchanged', () => {
    const ids = (i: VillageInfo) => screenChoices('mayor', i).map((r) => r.id)
    expect(ids({ ...base, moreDocks: true, operator: { name: 'Walter', stage: 0, seat: true } })).toEqual(['task', 'operatorAsk', 'news', 'back'])
    expect(ids({ ...base, builder: { name: 'Otto', stage: 0, seat: true }, operator: { name: 'Walter', stage: 1, seat: false } })).toEqual(['builderAsk', 'operatorBoard', 'news', 'back'])
    expect(ids(base)).toEqual(['news', 'back'])
    expect(categoryChoices('mayor', { ...base, shout: true, operator: { name: 'Walter', stage: 0, seat: true } }).map((r) => r.id)).toEqual(['task', 'news'])
    expect(screenChoices('top', { ...base, operator: { name: 'Walter', stage: 0, seat: true } }).map((r) => r.id)).toEqual(screenChoices('top', base).map((r) => r.id))
  })
  it('his talk: three lines naming him, one reply, a message (no portrait), no dev wording', () => {
    const t = operatorAskTalk(4, 'Walter'), n = t.nodes[t.start]!
    expect(n.lines).toHaveLength(3); expect(n.lines.join(' ')).toContain('Walter'); expect(n.choices).toHaveLength(1); expect(n.message).toBe(true)
    expect(n.lines.join(' ')).not.toMatch(/Q\d{3}|\{/)
  })
})

describe('the quest rows (Q770)', () => {
  const v = { name: 'Saltwick', x: 100, z: 200 }, site = { x: 900, z: -40 }
  const world = (extra: ReturnType<typeof operatorRows>): QuestWorld => ({ villages: [{ name: 'Saltwick', x: 100, z: 200, found: true, docks: 1 }], tasks: [], timber: 0, timberCap: 2, rescue: [], camps: [], ship: { x: 0, z: 0 }, waypoint: null, extra })
  it('stage 0 needs the tower explored; 1 picks him up; 2 takes him to the Night Watch; 3 nothing', () => {
    expect(operatorRows(0, false, v, 'Walter', site)).toEqual([])
    const find = operatorRows(0, true, v, 'Walter', site)
    expect(find.map((r) => [r.id, r.kind, r.label, r.target])).toEqual([['operator:find', 'operator', characterText('questOperatorFind'), { x: 100, z: 200 }]])
    const fetch = operatorRows(1, false, v, 'Walter', site)
    expect(fetch.map((r) => [r.id, r.target])).toEqual([['operator:fetch', { x: 100, z: 200 }]]); expect(fetch[0]!.label).toContain('Walter'); expect(fetch[0]!.label).toContain('Saltwick')
    const take = operatorRows(2, false, v, 'Walter', site)
    expect(take.map((r) => [r.id, r.target])).toEqual([['operator:take', site]]); expect(take[0]!.label).toContain('Walter')
    expect(operatorRows(2, false, v, 'Walter', undefined)).toEqual([]); expect(operatorRows(3, true, v, 'Walter', site)).toEqual([])
  })
  it('listed with the character jobs; the waypoint moves on from find / fetch to take', () => {
    expect(questRows(world(operatorRows(2, true, v, 'Walter', site))).rows.map((r) => r.id)).toEqual(['operator:take'])
    const f = operatorRows(0, true, v, 'Walter', site)[0]!
    expect(questNextStep(world(operatorRows(2, true, v, 'Walter', site)), questKey(f))?.id).toBe('operator:take')
    expect(questNextStep(world(operatorRows(2, true, v, 'Walter', site)), 'operator:fetch|operator')?.id).toBe('operator:take')
    expect(questNextStep(world(operatorRows(0, true, v, 'Walter', site)), 'operator:take|operator')).toBeUndefined()
    expect(allQuests(world([f])).find((r) => r.id === 'operator:find')!.kind).toBe('operator')
  })
})

describe('the work spot and the offer (Q770)', () => {
  it('seeds 1-12: open sand at the foot of the whole tower, outside it, clear of every streamed collider with room for a hull, within the offer range of the foot; deterministic', () => {
    const T = TUNING.props.tile
    let n = 0
    for (let s = 1; s <= 12; s++) {
      const l = getLighthouses(s).find((q) => !q.broken)
      if (!l) continue
      n++
      const sp = nightWatchSpot(s, l), m = nightWatchFoot(s, l), vs = placeVillages(s)
      expect(nightWatchSpot(s, l), `seed ${s}: deterministic`).toEqual(sp)
      expect(nearTower(l, sp.x, sp.z, 6), `seed ${s}`).toBe(false)
      expect(Math.abs(heightAtRest(s, sp.x, sp.z) - heightAtRest(s, m.x, m.z)), `seed ${s}: flat sand`).toBeLessThan(3)
      expect(Math.hypot(sp.x - m.x, sp.z - m.z), `seed ${s}`).toBeLessThan(TUNING.lighthouses.repairRange)
      let worst = Infinity
      for (let tx = Math.floor(sp.x / T) - 1; tx <= Math.floor(sp.x / T) + 1; tx++) for (let tz = Math.floor(sp.z / T) - 1; tz <= Math.floor(sp.z / T) + 1; tz++) for (const c of layoutTile(s, tx, tz, vs).colliders) worst = Math.min(worst, Math.hypot(c.x - sp.x, c.z - sp.z) - c.r)
      expect(worst, `seed ${s}: reachable (nothing solid within 4 m)`).toBeGreaterThan(4)
    }
    expect(n).toBeGreaterThan(8)
  })
  it('lampOffer: only with the keeper aboard (stage 2) and in range; by day it says to come back at night whatever the speed; at night: light, or slow down first', () => {
    const R = TUNING.lighthouses.repairRange, slow = TUNING.dock.offerSpeed
    const at = (o: Partial<Parameters<typeof lampOffer>[0]>) => lampOffer({ stage: 2, night: true, dist: 5, speed: 0, ...o })?.state
    expect(at({})).toBe('light'); expect(at({ speed: slow + 1 })).toBe('tooFast'); expect(at({ night: false })).toBe('daytime'); expect(at({ night: false, speed: slow + 5 })).toBe('daytime')
    for (const stage of [0, 1, 3]) expect(at({ stage }), `stage ${stage}`).toBeUndefined()
    expect(at({ dist: R + 1 })).toBeUndefined(); expect(at({ dist: R })).toBe('light')
  })
  it('night is the beam\'s own notion (beamOn); the offer reads as the repair kind: touch label LIGHT, the speed band for light and slow down, none by day', () => {
    expect(beamOn(0)).toBe(false); expect(beamOn(1)).toBe(true)
    const o = (state: 'light' | 'daytime' | 'tooFast') => interactOffer(undefined, undefined, undefined, undefined, undefined, undefined, undefined, { state })
    expect(o('light')).toEqual({ kind: 'repair', state: 'light' })
    expect(speedWindow(o('light'))).toEqual({ lo: 0, hi: TUNING.dock.offerSpeed }); expect(speedWindow(o('tooFast'))).toEqual({ lo: 0, hi: TUNING.dock.offerSpeed }); expect(speedWindow(o('daytime'))).toBeUndefined()
    expect(TOUCH_LABEL.light.length).toBeLessThanOrEqual(26); expect(characterText('lampDay').length).toBeLessThanOrEqual(26); expect(characterText('lampHint').length + 'Hold to '.length).toBeLessThanOrEqual(34)
    for (const id of ['lampHint', 'lampDay', 'captionClimb', 'captionLit'] as const) expect(characterText(id, { name: 'Walter' }), id).not.toMatch(/Q\d{3}|\{|\*/)
  })
})

describe('the lighting scene (Q770)', () => {
  it('about five seconds (under the cinematic cap); the lamp catches once, after the climb; a Skip ends it at once with the lamp lit and no catch', () => {
    expect(lampLength()).toBeCloseTo(LAMP.lead + LAMP.climb + LAMP.hold, 9); expect(lampLength()).toBeLessThanOrEqual(TUNING.cine.max); expect(lampLength()).toBeGreaterThan(4)
    const s = newLampScene(); let caught = 0, done = false, ticks = 0
    expect(lampCaptionStage(s)).toBe('climb')
    while (!done) { const r = stepLampScene(s, 1 / 60, false); if (r.caught) { caught++; expect(s.t).toBeGreaterThanOrEqual(lampLitAt()) } done = r.done; ticks++ }
    expect(caught).toBe(1); expect(s.lit).toBe(true); expect(lampCaptionStage(s)).toBe('lit'); expect(ticks).toBeGreaterThan(280); expect(ticks).toBeLessThan(320)
    const k = newLampScene(), r = stepLampScene(k, 1 / 60, true)
    expect(r).toEqual({ caught: false, done: true }); expect(k.lit).toBe(true)
  })
})

describe('the seat and the wiring (Q770)', () => {
  it('aboard he takes one seat, like the builder: both aboard take two', () => {
    const c = (n: number) => ({ travellers: n, timber: 0, goods: 0 })
    expect(roomFor('traveller', c(2), 'sailboat')).toBe(roomFor('traveller', c(0), 'sailboat') - 2)
    expect(holdUsed(c(5), 'sailboat')).toBeGreaterThan(holdUsed(c(4), 'sailboat'))
  })
  it('main.ts: the hold counts him at stage 2, a lost fight sends him home beside the builder and names him, the book lists him, the Inn never offers him', () => {
    expect(src).toContain('(operatorStage(charStates) === 2 ? 1 : 0)')
    expect(src).toMatch(/builderHome\(\)[^\n]*\n  operatorHome\(\)/)
    expect(src).toContain('home: goneHomeNow() }'); expect(src).toContain('const travellers = [...travellers0, ...builder, ...keeper]')
    expect(src).toMatch(/o = world \? operatorOf\(world\) : undefined; return new Set\(\[\.\.\.\(b \? \[b\.key\] : \[\]\), \.\.\.\(o \? \[o\.key\] : \[\]\)\]\)/)
    expect(src).toMatch(/characterNames\(charactersOf\(world\)\), builderNotForHire\(\)\)/)
  })
  it('main.ts: the rows go through the character save only, a real dock only, while the Night Watch is dark; no gate', () => {
    expect(src).toContain("else if (e.row === 'operatorAsk') operatorRow('ask')"); expect(src).toContain("else if (e.row === 'operatorBoard') operatorRow('board')")
    expect(src).toMatch(/dock\.slot < 0 \|\| sim\.dinghy \|\| marinaOfVi\(dock\.vi\) !== undefined \|\| !nw \|\| nw\.lit \|\| st > 1\) return undefined/)
    expect(src).toContain("addEvent({ kind: 'nwLit', v: o.vi })")
  })
  it('main.ts: stage 3 is saved BEFORE the scene, the Night Watch is lit by the saved stage, the scene counts as a build scene (so the storm-lift waits), the lamp stays dark until it catches', () => {
    expect(src.indexOf("withOperatorStage(charStates, r.stage); saveCharsNow()\n  if (waypoint?.quest?.startsWith('operator:'))")).toBeGreaterThan(0)
    expect(src.indexOf('function startLamp')).toBeLessThan(src.indexOf('lampScene = newLampScene()'))
    expect(src).toMatch(/const litLighthouseIds = \(\): number\[\] => \(\(nightWatchLit \|\| operatorStage\(charStates\) === 3 \|\|/)
    expect(src).toContain('const buildScene = (): boolean => !!dockBuild || !!repairScene || !!lampScene')
    expect(src).toMatch(/lampScene && lampLh && !lampScene\.lit \? lighthouseList\.map/)
    expect(src).toContain("else if (repairOfferNow.state === 'light') startLamp()"); expect(src).toContain('if (lampScene) stepLamp(act.skipCinematic)')
    expect(src).toContain('(repairOfferHere() ?? lampOfferHere())')
  })
  it('the scenes: operator-mayor (docked at his village, Mayor screen), nightwatch-light (night, stage 2, at the foot), nightwatch-day (noon)', () => {
    const m = SCENES.find((x) => x.name === 'operator-mayor')!, l = SCENES.find((x) => x.name === 'nightwatch-light')!, d = SCENES.find((x) => x.name === 'nightwatch-day')!
    expect(m.seed).toBe(1); expect(m.dock?.village).toBe(operatorOf(getWorld(1))!.vi); expect(m.operator?.at).toBe('mayor')
    expect(l.operator).toEqual({ at: 'site', stage: 2 }); expect(l.time?.at).toBe('midnight'); expect(d.operator?.stage).toBe(2); expect(d.time?.at).toBe('noon')
    expect(src).toMatch(/SCENE\?\.operator\?\.at === 'mayor' \? 'mayor'/)
  })
})

describe('the Inn never offers Walter', () => {
  it('hireCandidates with notFor leaves him out; the next in line is shown', () => {
    for (const seed of [1, 2, 4, 5, 8]) {
      const w = getWorld(seed), o = operatorOf(w)
      if (!o) continue
      const roster = villagersOf(seed, o.vi, w.villages[o.vi]!.village), not = new Set([o.key])
      for (let n = 1; n <= 6; n++) expect(hireCandidates(seed, o.vi, roster, [], n, undefined, undefined, not).map((c) => c.key), `${seed}`).not.toContain(o.key)
    }
  })
})
