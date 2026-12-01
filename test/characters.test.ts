// Q660 S2: the characters (src/sim/characters.ts): the Photographer is GONE; Harold (the shopkeeper of the village nearest home) gives the player a camera with the first photo quest; his progress is saved; the Inn / Crew words stay for the next crew character.
import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { bookInfoRows, type BookInfo } from '../src/sim/book.ts'
import { crewBreakdown } from '../src/sim/skillView.ts'
import { haroldRows } from '../src/sim/quests.ts'
import { VISIT_HOLD, haroldChoices, hireChoices, screenChoices } from '../src/sim/visit.ts'
import { buildCast, castOf } from '../src/sim/cast.ts'
import { CHARACTERS, CHARACTER_IDS, buildCharacters, characterNames, characterPerks, characterSources, charactersKey, charactersOf, decodeCharacters, encodeCharacters, fullCastOf, hasCamera, haroldOf, haroldStage, haroldStep, levelOf, nextAt, stateOf, withHaroldStage } from '../src/sim/characters.ts'
import { skillsText } from '../src/content/skills.ts'
import { CHARACTER_WORDS, characterText } from '../src/content/characters.ts'
import { hireCandidates, hireOrder, hireSkills } from '../src/sim/hiring.ts'
import { speakerOf } from '../src/sim/speakers.ts'
import { TUNING } from '../src/sim/tuning.ts'
import { villagersOf } from '../src/sim/villagers.ts'
import { getWorld } from '../src/sim/world.ts'
import type { VillageInfo } from '../src/sim/villageMenu.ts'
import type { HaroldStage } from '../src/sim/characters.ts'

describe('Harold is placed (Q660 S2)', () => {
  it('seeds 1-30: the shopkeeper of the village nearest home other than home, the only character, never on the Inn list, the cast unchanged', () => {
    for (let seed = 1; seed <= 30; seed++) {
      const w = getWorld(seed), h = haroldOf(w)!, chars = charactersOf(w), v0 = w.villages[0]!.village
      expect(h, `seed ${seed}`).toBeDefined(); expect(h.vi, `seed ${seed}`).toBeGreaterThan(0)
      const d = (i: number) => Math.hypot(w.villages[i]!.village.cx - v0.cx, w.villages[i]!.village.cz - v0.cz)
      for (let i = 1; i < w.villages.length; i++) expect(d(h.vi), `seed ${seed}`).toBeLessThanOrEqual(d(i))
      const people = villagersOf(seed, h.vi, w.villages[h.vi]!.village)
      expect(speakerOf(seed, h.vi, people, 'shopkeeper')!.key, `seed ${seed}`).toBe(h.key)
      expect([...chars]).toEqual([[h.key, 'harold']]); expect(buildCharacters(w)).toEqual(chars)
      expect(characterNames(chars).get(h.key)).toEqual({ name: CHARACTER_WORDS.harold!.name, title: CHARACTER_WORDS.harold!.title })
      expect(hireOrder(seed, h.vi, people, []).some((p) => p.key === h.key), `seed ${seed}`).toBe(false) // (a speaker never comes aboard)
      expect(castOf(w)).toEqual(buildCast(w)); expect(fullCastOf(w).size).toBe(castOf(w).size)
    }
  })
  it('the Photographer is gone: no definition, no words, nobody named Marcy on any Inn list, no Pilot source or range perk', () => {
    expect(CHARACTERS.photographer).toBeUndefined(); expect(CHARACTER_WORDS.photographer).toBeUndefined()
    expect(CHARACTER_IDS.slice(0, 2)).toEqual(['photographer', 'harold']) // (append-only: her slot stays)
    expect(TUNING.characterRoles).not.toHaveProperty('photographer')
    for (let seed = 1; seed <= 30; seed++) {
      const w = getWorld(seed)
      for (let vi = 0; vi < w.villages.length; vi++) {
        const list = hireCandidates(seed, vi, villagersOf(seed, vi, w.villages[vi]!.village), [], TUNING.skills.hireShown, fullCastOf(w), characterNames(charactersOf(w)))
        expect(list.every((c) => c.title === undefined && c.name !== 'Marcy'), `seed ${seed} village ${vi}`).toBe(true)
      }
    }
    const h = { vi: 0, idx: 1, spot: 0 }, chars = charactersOf(getWorld(1))
    expect(characterSources([h], chars, new Map(), 2)).toEqual([]); expect(characterPerks([h], chars, new Map(), 2)).toEqual({ speedMul: 1 })
  })
  it('an old save where the Photographer was hired loads: the hire stays, the person is an ordinary hire (own name, plain skills), her saved row is dropped', () => {
    const w = getWorld(1), shown = hireOrder(1, 0, villagersOf(1, 0, w.villages[0]!.village), []).slice(0, TUNING.skills.hireShown)
    for (const p of shown) {
      const h = { vi: 0, idx: p.index }
      expect(hireSkills(1, h, fullCastOf(w))).toEqual(hireSkills(1, h, castOf(w))) // (no fixed profile any more)
      expect(characterNames(charactersOf(w)).get(p.key)).toBeUndefined()
    }
    const old = '{"v":1,"c":[["photographer",5,"lh:1",["lh:0","v:2"]],["harold",1,null,[]]]}'
    const back = decodeCharacters(old)
    expect([...back.keys()]).toEqual(['harold']); expect(haroldStage(back)).toBe(1); expect(hasCamera(back)).toBe(true) // (no stray character state)
  })
})

describe("Harold's stage, the camera and the save (Q660 S2)", () => {
  it('the stages 0..7: the camera is the player\'s from stage 1 on and stays', () => {
    const none = new Map<never, never>()
    expect(haroldStage(none)).toBe(0); expect(hasCamera(none)).toBe(false)
    for (const st of [0, 1, 2, 3, 4, 5, 6, 7] as const) {
      const m = withHaroldStage(none, st)
      expect(haroldStage(m)).toBe(st); expect(hasCamera(m)).toBe(st >= 1)
    }
    expect(haroldStage(new Map([['harold' as const, { level: 1, done: 99, photos: [] }]]))).toBe(7); expect(haroldStage(new Map([['harold' as const, { level: 1, done: -4, photos: [] }]]))).toBe(0)
  })
  it('haroldStep: each event moves the quest on only from its own stage, so nothing is skipped and nothing is paid twice', () => {
    // event -> the stages it moves on from, and where to (Q715: Edith after Chubs; her photo counts with or without the head seen first)
    const steps = { ask: [[0], 1], photo: [[1], 2], show: [[2], 3], askEdith: [[3], 4], peek: [[4], 5], photoEdith: [[4, 5], 6], showEdith: [[6], 7] } as const
    for (const st of [0, 1, 2, 3, 4, 5, 6, 7] as const) for (const [e, [from, to]] of Object.entries(steps) as [keyof typeof steps, readonly [readonly number[], number]][]) {
      const r = haroldStep(st, e)
      if (from.includes(st)) expect(r).toEqual({ stage: to, changed: true, pay: e === 'show' || e === 'showEdith' })
      else expect(r).toEqual({ stage: st, changed: false, pay: false }) // (a skip, a repeat, a late photo: nothing)
    }
    let st: HaroldStage = 0, paid = 0
    for (const e of ['show', 'photo', 'ask', 'ask', 'show', 'photo', 'photo', 'show', 'show', 'ask', 'photo', 'show'] as const) { const r = haroldStep(st, e); st = r.stage; if (r.pay) paid++ }
    expect(st).toBe(3); expect(paid).toBe(1) // (the whole mess pays once; a second show after stage 3 pays nothing)
    expect(haroldStep(3, 'show').pay).toBe(false)
    for (const e of ['showEdith', 'photoEdith', 'askEdith', 'showEdith', 'askEdith', 'photoEdith', 'peek', 'photoEdith', 'showEdith', 'showEdith', 'photoEdith'] as const) { const r = haroldStep(st, e); st = r.stage; if (r.pay) paid++ }
    expect(st).toBe(7); expect(paid).toBe(2) // (Edith pays once too; the peek after her photo is too late to matter)
  })
  it('is its own key per seed and round-trips (the camera flag with it)', () => {
    expect(charactersKey(1)).not.toBe(charactersKey(2)); expect(charactersKey(1)).toContain('characters:v1:seed1')
    for (const st of [0, 1, 2, 3, 4, 5, 6, 7] as const) {
      const s = withHaroldStage(new Map(), st), back = decodeCharacters(encodeCharacters(s))
      expect(back).toEqual(s); expect(hasCamera(back)).toBe(st >= 1)
    }
  })
  it('drops garbage: nothing for unreadable text, bad rows one by one', () => {
    for (const bad of [null, undefined, '', 'x', '{', '[]', 'null', '{"v":2,"c":[]}', '{"v":1}', '{"v":1,"c":3}']) expect(decodeCharacters(bad as string | null).size, String(bad)).toBe(0)
    const out = decodeCharacters('{"v":1,"c":[["nobody",1,null,[]],["harold",-1,null,[]],"x",["harold",1.5,null,[]],["harold",1,7,[]],["harold",2,null,["a",3]],["harold",3,null,[]]]}')
    expect([...out.keys()]).toEqual(['harold']); expect(out.get('harold')).toEqual({ level: 1, done: 2, photos: ['a'] }) // (the first good row wins; non-string photo keys dropped)
  })
  it('every character id has a unique place in the append-only list', () => { expect(new Set(CHARACTER_IDS).size).toBe(CHARACTER_IDS.length) })
  it('the level follows the jobs done against the thresholds (kept for the next crew character)', () => {
    const d = { upgradeAt: [3, 8] }
    expect([0, 2, 3, 7, 8, 99].map((n) => levelOf(d, n))).toEqual([1, 1, 2, 2, 3, 3]); expect(stateOf(d, 5).level).toBe(2)
    expect(nextAt(d, 0)).toBe(3); expect(nextAt(d, 3)).toBe(8); expect(nextAt(d, 8)).toBeUndefined()
  })
})

describe("Harold's rows, words and the flow in main.ts (Q660 S2)", () => {
  const info = (stage: HaroldStage): Pick<VillageInfo, 'harold'> => ({ harold: { stage } })
  it('the Store offers his favour at stage 0, Show Harold at stage 2, Edith\'s story at 3 and Show Harold again at 6; nothing in between, nothing for another village', () => {
    expect(haroldChoices(info(0).harold).map((r) => [r.id, r.label])).toEqual([['haroldAsk', characterText('haroldRow')]])
    expect(haroldChoices(info(2).harold).map((r) => [r.id, r.label])).toEqual([['haroldShow', characterText('haroldShowRow')]])
    expect(haroldChoices(info(3).harold).map((r) => [r.id, r.label, r.desc])).toEqual([['haroldEdith', characterText('haroldEdithRow'), characterText('haroldEdithRowDesc')]])
    expect(haroldChoices(info(6).harold).map((r) => [r.id, r.label, r.desc])).toEqual([['haroldShowEdith', characterText('haroldShowEdithRow'), characterText('haroldShowEdithDesc')]])
    for (const st of [1, 4, 5, 7] as const) expect(haroldChoices(info(st).harold)).toEqual([])
    expect(haroldChoices(undefined)).toEqual([])
    expect(VISIT_HOLD.has('haroldEdith')).toBe(true); expect(VISIT_HOLD.has('haroldShowEdith')).toBe(false) // (taking on a quest is held, showing a photo is a press, as for Chubs)
    expect(haroldChoices(info(0).harold).every((r) => r.enabled)).toBe(true)
  })
  it('the Store screen carries them after the trade rows, held like the rest, and Back stays last', () => {
    const trade = { open: true, missing: 0, buy: { n: 2, cost: 8 }, sale: { n: 0, gross: 0, profit: 0, pct: 0 }, back: { n: 0, capital: 0 }, aboard: 0, used: 0, cap: 12 } as unknown as NonNullable<VillageInfo['trade']>
    const base = { name: 'V', slot: 0, slots: 1, people: 3, lost: 0, home: 0, trading: true, aboardHere: 0, trade } as VillageInfo
    const ids = (h: VillageInfo['harold']) => screenChoices('store', { ...base, harold: h }).map((r) => r.id)
    expect(ids({ stage: 0 })).toEqual(['buyGoods', 'haroldAsk', 'back']); expect(ids({ stage: 2 })).toEqual(['buyGoods', 'haroldShow', 'back']); expect(ids(undefined)).toEqual(['buyGoods', 'back'])
  })
  it('the quest rows by stage 0..7: Photograph Chubs (waypoint at the cats\' home), then Show Harold the photo (waypoint at his village), then nothing', () => {
    const v = { name: 'Saltwick', x: 100, z: 200 }, cats = { x: 90, z: 210 }
    expect(haroldRows(0, v, cats, 'Y')).toEqual([]); expect(haroldRows(3, v, cats, 'Y')).toEqual([]); expect(haroldRows(7, v, cats, 'Y', { x: 5, z: 6 })).toEqual([])
    const one = haroldRows(1, v, cats, 'Y')
    expect(one.map((r) => [r.id, r.kind, r.label, r.target])).toEqual([['harold:chubs', 'harold', characterText('questChubs'), cats]]); expect(one[0]!.note).toContain('(Y)')
    expect(haroldRows(1, v, undefined, 'Y')[0]!.target).toEqual({ x: 100, z: 200 }) // (no cats yet: his village)
    const two = haroldRows(2, v, cats, 'Y')
    expect(two.map((r) => [r.id, r.label, r.target])).toEqual([['harold:show', characterText('questShow'), { x: 100, z: 200 }]]); expect(two[0]!.what).toBe('Saltwick')
    // Q715: Edith (waypoint at her place; the clue once her head was seen), then Show Harold the photo of Edith (his village)
    const edith = { x: 300, z: -60 }, four = haroldRows(4, v, cats, 'Y', edith), five = haroldRows(5, v, cats, 'Y', edith)
    expect(four.map((r) => [r.id, r.kind, r.label, r.target, r.what])).toEqual([['harold:edith', 'harold', characterText('questEdith'), edith, characterText('subjEdith')]])
    expect(five.map((r) => r.id)).toEqual(['harold:edith']); expect(five[0]!.note).not.toBe(four[0]!.note); expect(five[0]!.note).toBe(characterText('questEdithNote2')) // (the words are Pavel's: compare by id, Q776)
    expect(haroldRows(4, v, cats, 'Y')).toEqual([]) // (no Edith on this world: no row)
    expect(haroldRows(6, v, cats, 'Y', edith).map((r) => [r.id, r.label, r.target])).toEqual([['harold:showEdith', characterText('questShowEdith'), { x: 100, z: 200 }]])
  })
  it('the words: his talk hands over the camera and names the spyglass button; the subjects read right', () => {
    expect(characterText('haroldAsk2', { button: 'Y' })).toMatch(/take my camera.*\(Y\)/)
    expect(characterText('haroldThanks2', { n: 25 })).toContain('25 \uE000'); expect(characterText('questChubs')).not.toMatch(/[{}]/); expect(characterText('questShow')).not.toMatch(/[{}]/)
    expect(characterText('subjChubs').length).toBeGreaterThan(0); expect(characterText('subjHouseCat').length).toBeGreaterThan(0)
  })
  it('main.ts: the camera comes with the ask (stage 1), Chubs advances it (stage 2), the money is paid ONLY on Show Harold (stage 3), the rows exist per stage, and nothing is paid by itself', () => {
    const src = readFileSync('src/main.ts', 'utf8'), tuning = TUNING.characterRoles.harold
    expect(tuning.pay).toBe(25); expect(tuning.edithPay).toBe(60)
    expect(src).toMatch(/function haroldAsk\(\): void \{[^]*?haroldStep\(haroldStage\(charStates\), 'ask'\)[^]*?charStates = withHaroldStage\(charStates, r\.stage\)[^]*?haroldAskTalk\([^]*?activateQuest\('harold:chubs\|'\)/)
    expect(src).toMatch(/function takePhoto\(key: SubjectKey, choose = false, cand\?: \{[^}]*\}\): void \{[^]*?haroldStep\(haroldStage\(charStates\), 'photo'\)[^]*?charStates = withHaroldStage\(charStates, r\.stage\)/)
    expect(src).toMatch(/function haroldShow\(\): void \{[^]*?haroldStep\(haroldStage\(charStates\), 'show'\)[^]*?charStates = withHaroldStage\(charStates, r\.stage\)[^]*?earnCoins\('harold', TUNING\.characterRoles\.harold\.pay\)[^]*?haroldThanksTalk\(/)
    expect(src).toMatch(/function haroldTellEdith\(\): void \{[^]*?haroldStep\(haroldStage\(charStates\), 'askEdith'\)[^]*?withHaroldStage\(charStates, r\.stage\)[^]*?haroldEdithTalk\([^]*?activateQuest\('harold:edith\|'\)/)
    expect(src).toMatch(/function haroldShowEdith\(\): void \{[^]*?haroldStep\(haroldStage\(charStates\), 'showEdith'\)[^]*?withHaroldStage\(charStates, r\.stage\)[^]*?earnCoins\('harold', TUNING\.characterRoles\.harold\.edithPay\)[^]*?haroldEdithThanksTalk\(/)
    expect(src).toMatch(/key === 'edith' \? haroldStep\(haroldStage\(charStates\), 'photoEdith'\)/); expect(src).toMatch(/function seeEdith\(\): void \{[^]*?haroldStep\(haroldStage\(charStates\), 'peek'\)/)
    expect(src).toMatch(/const haroldStoreStage = \(\): HaroldStage => \{ const st = haroldStage\(charStates\); return st === 3 && !edithNow\(\) \? HAROLD_LAST : st \}/); expect(src).toMatch(/\{ harold: \{ stage: haroldStoreStage\(\) \} \}/) // (no Edith: no story row)
    expect(src).toMatch(/const edithMark = \(\)[^\n]*haroldStage\(charStates\) >= 4 \? edithNow\(\)/) // (her map mark from stage 4)
    expect(src).toMatch(/if \(shown >= TUNING\.edith\.photoShow && canSeeAt\(e\.x, e\.z\)\) out\.push\(\{ key: 'edith', name: characterText\(haroldStage\(charStates\) >= 4 \? 'subjEdith' : 'subjStatue'\)/) // (a subject while half of her shows; named once Harold has)
    expect(src).toMatch(/const e = haroldStage\(charStates\) === 4 \? edithNow\(\) : undefined\n  if \(!e \|\| Math\.hypot\(e\.x - sim\.x, e\.z - sim\.z\) > findSightRange\(localDust\(\)\)\) return/); expect(src).toMatch(/shown < TUNING\.edith\.peekShow \|\| !lineOfSight\(/) // (the peek: stage 4 only, in sight range, a clear line)
    expect(src).toMatch(/waypointReached\(waypoint, sim\.x, sim\.z\)\) \{ setWaypointNow\(null\)/) // (Q833, Pavel 2026-11-30: Edith's waypoint clears on arrival like any other)
    expect(src).not.toMatch(/startsWith\('harold:edith\|'\)/)
    expect(src).toMatch(/key === 'edith' && !waypoint\) activateQuest\('harold:showEdith'/) // (Q833: her photo sets the waypoint on to Harold's village)
    expect(src).toMatch(/e\.row === 'haroldEdith'\) haroldTellEdith\(\)/); expect(src).toMatch(/e\.row === 'haroldShowEdith'\) haroldShowEdith\(\)/)
    expect((src.match(/earnCoins\('harold'/g) ?? []).length).toBe(2); expect((src.match(/earnCoins\('photo'/g) ?? []).length).toBe(2) // (Harold's pay is kind 'harold'; the 'photo' payments are the Mayor's photo request, Q342: photoShowRow, and the trophies, Q802: trophyShowRow)
    expect(src).toMatch(/haroldRows\(haroldStage\(charStates\), /)
    expect(src).toMatch(/e\.row === 'haroldAsk'\) haroldAsk\(\)/); expect(src).toMatch(/e\.row === 'haroldShow'\) haroldShow\(\)/)
    expect(src).toMatch(/const cameraNow = \(\): boolean => hasCamera\(charStates\)/)
    expect(src).toMatch(/charStates = persistent && world \? loadCharacters\(world\.seed\)/)
  })
})

describe('the words and rows (Q660)', () => {
  const sk = { pilot: 3, fighter: 1, trader: 1, engineer: 1 }
  const crewRow = (b: Partial<BookInfo>) => bookInfoRows('personnel', { vessel: 'ship', timber: 0, holdCap: 12, travellers: [], logo: { icon: 'crown_a', colour: 'crimson' }, topSpeed: 28, ...b }).find((r) => r.id === 'spot:0')!
  it('the Inn row of a character: name and title, the perk first in the description, the cut in the note', () => {
    const rows = hireChoices({ offers: [{ name: 'Pat', title: 'Navigator', perk: 'Pilot +1 while working', traits: [], skills: sk, cut: 7 }, { name: 'Bo', traits: ['Haggler'], skills: sk, cut: 7 }], free: 2, editing: true })
    expect(rows[0]!.label).toBe(skillsText('hireLabel', { name: 'Pat', trait: 'Navigator' })); expect(rows[0]!.desc).toContain('Pilot +1 while working. ')
    expect(rows[0]!.note).toContain('7 %')
    expect(rows[1]!.label).toBe(skillsText('hireLabel', { name: 'Bo', trait: 'Haggler' })); expect(rows[1]!.desc).not.toContain('while working')
  })
  it('the Crew row: title, level and jobs; short on a phone; no jobs to go at the top', () => {
    const h = (character: NonNullable<NonNullable<BookInfo['hired']>[number]['character']>) => ({ hired: [{ spot: 0, name: 'Pat', skills: sk, cut: 7, village: 'V', character }] })
    expect(crewRow(h({ title: 'Navigator', level: 1, done: 0, next: 3 })).note).toBe('Pat · Navigator · Lv 1 · 0/3 jobs · 7 %')
    expect(crewRow(h({ title: 'Navigator', level: 3, done: 9 })).note).toBe('Pat · Navigator · Lv 3 · 9 jobs · 7 %')
    expect(crewRow({ ...h({ title: 'Navigator', level: 1, done: 2, next: 3 }), touch: true }).note).toBe('Pat · Lv 1 · 2/3 · 7 %')
    expect(crewRow({ ...h({ title: 'Navigator', level: 3, done: 9 }), touch: true }).note).toBe('Pat · Lv 3 · 9 · 7 %')
  })
  it("the Skills screen says +1 Pat on the Pilot row only, and no bonus at the top", () => {
    const people = [{ who: 'you' as const, name: 'You', skills: sk }], pat = [{ source: 'Pat', skill: 'pilot' as const, delta: 1, kind: 'character' as const }]
    const row = (o: Partial<BookInfo>, id: string) => bookInfoRows('personnel', { vessel: 'ship', timber: 0, holdCap: 12, travellers: [], logo: { icon: 'crown_a', colour: 'crimson' }, topSpeed: 28, skills: sk, skillsOpen: true, breakdown: crewBreakdown(people, pat), ...o }).find((r) => r.id === id)!
    expect(row({}, 'skill:pilot').note).toContain('You, +1 Pat'); expect(row({}, 'skill:fighter').note).not.toContain('Pat')
    expect(row({ touch: true }, 'skill:pilot').note).toBe('4 · You') // (a phone's row leaves the bonuses to the status line)
    expect(row({ skills: { ...sk, pilot: 5 }, breakdown: crewBreakdown([{ ...people[0]!, skills: { ...sk, pilot: 5 } }], pat) }, 'skill:pilot').note).not.toContain('Pat') // (at the top the bonus changes nothing: the row leaves it out, the status line says 'at the top')
  })
  it('main.ts: the sources are in both crewSkills calls, only those that raise the crew are shown, and the progress loads with the world', () => {
    const src = readFileSync('src/main.ts', 'utf8')
    expect(src).toMatch(/crewBreakdown\(people, all\)/)
    expect(src).toMatch(/crewSkills\(\[effectiveSkills\(playerSkills\), \.\.\.keep, \.\.\.hired\], characterSources\(/)
    expect(src).toMatch(/charStates = persistent && world \? loadCharacters\(world\.seed\)/)
  })
})
