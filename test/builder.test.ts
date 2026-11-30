// Q769 slice 2: the builder (Otto): his place, his stage and save, the Mayor's rows, the quest rows, the seat, and the wiring in main.ts (source pins, like photoRequestWiring.test.ts).
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { CHARACTER_WORDS, characterText } from '../src/content/characters.ts'
import { castOf } from '../src/sim/cast.ts'
import { BUILDER_LAST, CHARACTER_IDS, CHARACTERS, buildCharacters, builderOf, builderStage, builderStep, charactersKey, charactersOf, decodeCharacters, encodeCharacters, haroldOf, withBuilderStage, type BuilderEvent, type BuilderStage } from '../src/sim/characters.ts'
import { hireCandidates, hireOrder } from '../src/sim/hiring.ts'
import { repairJobOpen } from '../src/sim/lighthouseRepair.ts'
import { getLighthouses } from '../src/sim/lighthouses.ts'
import { allQuests, builderRows, questKey, questNextStep, questRows, type QuestWorld } from '../src/sim/quests.ts'
import { speakersOf } from '../src/sim/speakers.ts'
import { builderAskTalk } from '../src/sim/talks.ts'
import { SCENES } from '../src/sim/testScenes.ts'
import { TUNING } from '../src/sim/tuning.ts'
import { VISIT_HOLD, builderChoices, categoryChoices, screenChoices, visitHeld } from '../src/sim/visit.ts'
import type { VillageInfo } from '../src/sim/villageMenu.ts'
import { villagersOf } from '../src/sim/villagers.ts'
import { getWorld } from '../src/sim/world.ts'
import { holdUsed, roomFor } from '../src/sim/hold.ts'

const src = readFileSync('src/main.ts', 'utf8')

describe('the builder is placed (Q769)', () => {
  it('seeds 1-12: a villager of the village nearest the fallen lighthouse, never home or Harold\'s, never a speaker; deterministic', () => {
    for (let seed = 1; seed <= 12; seed++) {
      const w = getWorld(seed), b = builderOf(w)!, h = haroldOf(w)!, lh = getLighthouses(seed).find((l) => l.broken)!
      expect(b, `seed ${seed}`).toBeDefined(); expect(lh).toBeDefined()
      expect(b.vi, `seed ${seed}`).toBeGreaterThan(0); expect(b.vi, `seed ${seed}`).not.toBe(h.vi)
      const d = (i: number) => Math.hypot(w.villages[i]!.village.cx - lh.x, w.villages[i]!.village.cz - lh.z)
      for (let i = 1; i < w.villages.length; i++) if (i !== h.vi) expect(d(b.vi), `seed ${seed}`).toBeLessThanOrEqual(d(i))
      const people = villagersOf(seed, b.vi, w.villages[b.vi]!.village)
      expect(people.some((p) => p.key === b.key), `seed ${seed}`).toBe(true)
      expect(speakersOf(seed, b.vi, people).some((s) => s.key === b.key), `seed ${seed}`).toBe(false) // (no shop / screen speaker)
      expect(hireOrder(seed, b.vi, people, []).some((p) => p.key === b.key), `seed ${seed}`).toBe(true) // (a real villager of the roster)
      expect(builderOf(w)).toBe(b) // (memoised)
      expect(builderOf(getWorld(seed))).toEqual(b)
      expect(castOf(w).has(b.key), `seed ${seed}: not a cast specialist`).toBe(false)
    }
  })
  it('seed 1: village 1; the characters map (Harold) and the Inn names are untouched; a world with one village has none', () => {
    expect(builderOf(getWorld(1))!.vi).toBe(1)
    const w = getWorld(1)
    expect([...charactersOf(w)]).toEqual([[haroldOf(w)!.key, 'harold']]); expect(buildCharacters(w)).toEqual(charactersOf(w))
    expect(builderOf({ seed: 1, villages: [w.villages[0]!] } as typeof w)).toBeUndefined()
  })
  it('the id is appended, the definition and words exist, the job needs 6 loads of lumber and is open (the Q768 hook)', () => {
    expect(CHARACTER_IDS[4]).toBe('builder'); expect(CHARACTER_IDS.slice(0, 4)).toEqual(['photographer', 'harold', 'photoNut', 'speedEngineer'])
    expect(CHARACTERS.builder).toMatchObject({ id: 'builder', kind: 'local' }); expect(CHARACTER_WORDS.builder!.name).toContain('Otto')
    expect(TUNING.lighthouses.repairLumber).toBe(6); expect(repairJobOpen()).toBe(true)
  })
})

describe('the builder stage and his save (Q769)', () => {
  it('builderStep: every event moves on only from its own stage', () => {
    const steps: Record<BuilderEvent, [BuilderStage, BuilderStage]> = { ask: [0, 2], board: [1, 2], home: [2, 1], repair: [2, 3] }
    for (const st of [0, 1, 2, 3] as const) for (const [e, [from, to]] of Object.entries(steps) as [BuilderEvent, [BuilderStage, BuilderStage]][]) {
      expect(builderStep(st, e), `${e} at ${st}`).toEqual(st === from ? { stage: to, changed: true } : { stage: st, changed: false })
    }
    let st: BuilderStage = 0
    for (const e of ['board', 'home', 'repair', 'ask', 'ask', 'home', 'ask', 'board', 'board', 'repair', 'repair', 'ask', 'home'] as const) st = builderStep(st, e).stage
    expect(st).toBe(3) // (the whole mess ends rebuilt, and 3 is final)
  })
  it('the stage lives in the characters save; an old save without the row is stage 0; garbage clamps', () => {
    for (const st of [0, 1, 2, 3] as const) { const s = withBuilderStage(new Map(), st), back = decodeCharacters(encodeCharacters(s)); expect(back).toEqual(s); expect(builderStage(back)).toBe(st) }
    expect(builderStage(new Map())).toBe(0); expect(charactersKey(7)).toContain('characters:v1:seed7')
    expect(builderStage(decodeCharacters('{"v":1,"c":[["harold",3,null,[]]]}'))).toBe(0)
    expect(builderStage(decodeCharacters('{"v":1,"c":[["harold",3,null,[]],["builder",2,null,[]]]}'))).toBe(2)
    expect(builderStage(new Map([['builder' as const, { level: 1, done: 99, photos: [] }]]))).toBe(BUILDER_LAST)
    expect(builderStage(new Map([['builder' as const, { level: 1, done: -3, photos: [] }]]))).toBe(0)
    expect(withBuilderStage(withBuilderStage(new Map(), 2), 2).size).toBe(1)
  })
})

describe("the Mayor's rows (Q769)", () => {
  const base = { name: 'Saltwick', slot: 0, slots: 1, people: 3, lost: 0, home: 0, trading: true, aboardHere: 0 } as VillageInfo
  it('stage 0: Ask <name> about the lighthouse (held); stage 1: Take <name> aboard (held); no seat: both greyed with No free seat; none without an offer', () => {
    const o0 = builderChoices({ name: 'Otto', stage: 0, seat: true }), o1 = builderChoices({ name: 'Otto', stage: 1, seat: true })
    expect(o0.map((r) => [r.id, r.label, r.enabled])).toEqual([['builderAsk', characterText('builderRow', { name: 'Otto' }), true]]); expect(o0[0]!.label).toContain('Otto')
    expect(o1.map((r) => [r.id, r.label, r.enabled])).toEqual([['builderBoard', characterText('builderBoardRow', { name: 'Otto' }), true]])
    for (const stage of [0, 1] as const) { const g = builderChoices({ name: 'Otto', stage, seat: false }); expect(g).toHaveLength(1); expect(g[0]).toMatchObject({ enabled: false, note: characterText('builderNoSeat') }) }
    expect(builderChoices(undefined)).toEqual([])
    expect(VISIT_HOLD.has('builderAsk') && VISIT_HOLD.has('builderBoard')).toBe(true); expect(visitHeld('builderAsk')).toBe(true)
    for (const r of [...o0, ...o1]) expect(r.label.length, r.label).toBeLessThanOrEqual(34)
  })
  it('on the Mayor\'s screen after the photo / race rows and before the news; Back last; the top screen is unchanged; never in the shout form', () => {
    const ids = (i: VillageInfo) => screenChoices('mayor', i).map((r) => r.id)
    expect(ids({ ...base, moreDocks: true, builder: { name: 'Otto', stage: 0, seat: true } })).toEqual(['task', 'builderAsk', 'news', 'back'])
    expect(ids({ ...base, builder: { name: 'Otto', stage: 1, seat: false } })).toEqual(['builderBoard', 'news', 'back'])
    expect(ids(base)).toEqual(['news', 'back'])
    expect(categoryChoices('mayor', { ...base, shout: true, builder: { name: 'Otto', stage: 0, seat: true } }).map((r) => r.id)).toEqual(['task', 'news'])
    expect(screenChoices('top', { ...base, builder: { name: 'Otto', stage: 0, seat: true } }).map((r) => r.id)).toEqual(screenChoices('top', base).map((r) => r.id))
    // (the worst case, all rows at once, is six: the list's own limit; it scrolls past that and Back stays pinned)
    const full = { ...base, moreDocks: true, builder: { name: 'Otto', stage: 0 as const, seat: true }, photo: { open: true } } as unknown as VillageInfo
    expect(screenChoices('mayor', full).length).toBeLessThanOrEqual(6)
  })
  it('his talk: three lines naming him and the lumber, one reply, a message (no portrait)', () => {
    const t = builderAskTalk(1, 'Otto', 6), n = t.nodes[t.start]!
    expect(n.lines).toHaveLength(3); expect(n.lines.join(' ')).toContain('Otto'); expect(n.lines.join(' ')).toContain('6'); expect(n.choices).toHaveLength(1); expect(n.message).toBe(true)
    expect(n.lines.join(' ')).not.toMatch(/Q\d{3}|\{/)
  })
})

describe('the quest rows (Q769)', () => {
  const v = { name: 'Saltwick', x: 100, z: 200 }, site = { x: 900, z: -40 }
  const world = (extra: ReturnType<typeof builderRows>): QuestWorld => ({ villages: [{ name: 'Saltwick', x: 100, z: 200, found: true, docks: 1 }], tasks: [], timber: 0, timberCap: 2, rescue: [], camps: [], ship: { x: 0, z: 0 }, waypoint: null, extra })
  it('stage 0 needs the ruins explored; 1 picks him up; 2 takes him to the fallen pieces; 3 nothing', () => {
    expect(builderRows(0, false, v, 'Otto', site, 6)).toEqual([])
    const find = builderRows(0, true, v, 'Otto', site, 6)
    expect(find.map((r) => [r.id, r.kind, r.label, r.target])).toEqual([['builder:find', 'builder', characterText('questBuilderFind'), { x: 100, z: 200 }]])
    const fetch = builderRows(1, false, v, 'Otto', site, 6)
    expect(fetch.map((r) => [r.id, r.target])).toEqual([['builder:fetch', { x: 100, z: 200 }]]); expect(fetch[0]!.label).toContain('Otto'); expect(fetch[0]!.label).toContain('Saltwick')
    const take = builderRows(2, false, v, 'Otto', site, 6)
    expect(take.map((r) => [r.id, r.target])).toEqual([['builder:take', site]]); expect(take[0]!.label).toContain('Otto'); expect(take[0]!.note).toContain('6')
    expect(builderRows(2, false, v, 'Otto', undefined, 6)).toEqual([]); expect(builderRows(3, true, v, 'Otto', site, 6)).toEqual([])
  })
  it('listed with the character jobs; the waypoint moves on from find / fetch to take', () => {
    const q = world(builderRows(2, true, v, 'Otto', site, 6)), rows = questRows(q).rows
    expect(rows.map((r) => r.id)).toEqual(['builder:take'])
    const f = builderRows(0, true, v, 'Otto', site, 6)[0]!
    expect(questNextStep(world([...builderRows(2, true, v, 'Otto', site, 6)]), questKey(f))?.id).toBe('builder:take')
    expect(questNextStep(world([...builderRows(2, true, v, 'Otto', site, 6)]), 'builder:fetch|builder')?.id).toBe('builder:take')
    expect(questNextStep(world(builderRows(0, true, v, 'Otto', site, 6)), 'builder:take|builder')).toBeUndefined()
    expect(allQuests(world(f ? [f] : [])).find((r) => r.id === 'builder:find')!.kind).toBe('builder')
  })
})

describe('the seat and the wiring (Q769)', () => {
  it('aboard he takes one seat: the hold counts him and a full boat has no room', () => {
    const c = (n: number, otto: boolean) => ({ travellers: n + (otto ? 1 : 0), timber: 0, goods: 0 })
    const seats = 4 // (the sailboat)
    expect(roomFor('traveller', c(0, true), 'sailboat')).toBe(roomFor('traveller', c(0, false), 'sailboat') - 1)
    expect(roomFor('traveller', c(seats - 1, true), 'sailboat')).toBeLessThan(roomFor('traveller', c(seats - 1, false), 'sailboat'))
    expect(holdUsed(c(seats, true), 'sailboat')).toBeGreaterThan(holdUsed(c(seats, false), 'sailboat')) // (past the seats he rides in the hold like any traveller)
  })
  it('main.ts: holdNow adds him at stage 2, a lost fight sends him home next to the hires, the load reads the stage before the props and withdraws the ruins photos at stage 3', () => {
    expect(src).toContain("travellers: rescued.length + (builderStage(charStates) === 2 ? 1 : 0)")
    expect(src).toMatch(/sendHiresHome\(purse\.hires\) \/\/ \(no permadeath: the hired hands go home\)\n  builderHome\(\)/)
    expect(src).toMatch(/charStates = persistent && world \? loadCharacters\(world\.seed\) : new Map\(\)[^\n]*\n[^\n]*\n[^\n]*\n[^\n]*\n  if \(world\) setLighthouseRepairs\(world\.seed, repairedLighthouseIds\(\), litLighthouseIds\(\)\)/) // (a scene's stage and pile are set between them, slice 3)
    expect(src.indexOf('setLighthouseRepairs(world.seed, repairedLighthouseIds(), litLighthouseIds())')).toBeLessThan(src.indexOf('lighthouseList = world && propStream'))
    expect(src).toMatch(/if \(persistent && builderStage\(charStates\) === 3\) withdrawRuinsPhotos\(\)/)
    expect(src).toMatch(/const repairedLighthouseIds = \(\): number\[\] => \(\(builderStage\(charStates\) === 3 \|\| \(!SCENE && \(UTOPIA \|\| dockProg\.perfect\)\)\) && world/)
    expect(src).not.toContain('lighthouseRepairedOn')
  })
  it('main.ts: the row saves the stage only through the character save (never in a scene), the offer is a real dock only, the book lists him, boarding messages count him', () => {
    expect(src).toContain("else if (e.row === 'builderAsk') builderRow('ask')"); expect(src).toContain("else if (e.row === 'builderBoard') builderRow('board')")
    expect(src).toMatch(/!repairJobOpen\(\) \|\| !fallenNow\(\) \|\| st > 1\) return undefined/)
    expect(src).toMatch(/dock\.slot < 0 \|\| sim\.dinghy \|\| marinaOfVi\(dock\.vi\) !== undefined/)
    expect(src).toContain('const saveCharsNow = (): void => { if (persistent && world && !UTOPIA) saveCharacters(world.seed, charStates) }')
    expect(src).toContain('const travellers = [...travellers0, ...builder, ...keeper]'); expect(src).toContain('holdNow().travellers > vesselCls().seats ? vesselText(\'rescuedHold\')')
  })
  it('the scene: builder-mayor, seed 1, docked at the builder\'s village with the Mayor screen up', () => {
    const s = SCENES.find((x) => x.name === 'builder-mayor')!
    expect(s).toBeDefined(); expect(s.seed).toBe(1); expect(s.dock?.village).toBe(builderOf(getWorld(1))!.vi); expect(s.builder?.at).toBe('mayor')
    expect(src).toMatch(/SCENE\?\.builder\?\.at === 'mayor' \|\| SCENE\?\.operator\?\.at === 'mayor' \? 'mayor' : 'top'/)
  })
})

describe('the Inn never offers Otto (review 2026-11-29: on seeds 5 and 9 he was among the first three)', () => {
  it('hireCandidates with notFor leaves him out and shows the next in line; main passes builderNotForHire', () => {
    for (const seed of [1, 4, 5, 8, 9]) {
      const w = getWorld(seed), b = builderOf(w)
      if (!b) continue
      const roster = villagersOf(seed, b.vi, w.villages[b.vi]!.village), not = new Set([b.key])
      for (let n = 1; n <= 6; n++) expect(hireCandidates(seed, b.vi, roster, [], n, undefined, undefined, not).map((c) => c.key), `${seed}`).not.toContain(b.key)
      expect(hireCandidates(seed, b.vi, roster, [], 3, undefined, undefined, not).length).toBe(Math.min(3, hireOrder(seed, b.vi, roster, []).length - 1))
    }
    expect(readFileSync('src/main.ts', 'utf8')).toMatch(/characterNames\(charactersOf\(world\)\), builderNotForHire\(\)\)/)
  })
})

