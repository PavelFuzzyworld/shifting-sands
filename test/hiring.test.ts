// Q657 S3 / Q406 (Pavel 2026-11-17, 2026-11-24): hiring villagers at the Inn: who is offered, the cut, the spot a hire takes, the greyed reason, the save, the Inn's screen and the Crew tab.
import { readFileSync } from 'node:fs'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { clearPurse, loadPurse, savePurse } from '../src/mapStore.ts'
import { purseKey } from '../src/sim/purse.ts'
import { addHire, decodeHires, encodeHires, freeSpot, freeSpots, hireBlock, hireCandidates, hireCut, hireKey, hireSkills, hiresAfterSwitch, hiresKey, mateSpotsFor, validHires } from '../src/sim/hiring.ts'
import { cutOf, haggledCut, personSkills, traitsOf, type SkillSet } from '../src/sim/skills.ts'
import { speakersOf } from '../src/sim/speakers.ts'
import { villagersOf } from '../src/sim/villagers.ts'
import { getWorld } from '../src/sim/world.ts'
import { decodePurse, earn, emptyPurse, encodePurse, type Hire, type Purse } from '../src/sim/purse.ts'
import { categoryChoices, parentScreen, screenChoices, visitSpec, SCREEN_ROLE } from '../src/sim/visit.ts'
import { statusLines, type VillageInfo } from '../src/sim/villageMenu.ts'
import { rowsProblems } from '../src/sim/holdList.ts'
import { MENU_ROWS_MAX } from '../src/sim/menuList.ts'
import { BOOK_LETGO_ROW, bookInfoRows, bookInfoStatus, workTaken, type BookInfo } from '../src/sim/book.ts'
import { compactSkills, skillsText } from '../src/content/skills.ts'

const SEED = 7, world = getWorld(SEED), VI = 1
const roster = villagersOf(SEED, VI, world.villages[VI]!.village)
const H = (idx: number, spot: number, cut = 8): Hire => ({ vi: VI, idx, spot, cut, earned: 0 })

describe('who is offered', () => {
  it('up to 3, base villagers only, never a speaker, the same every time', () => {
    const a = hireCandidates(SEED, VI, roster, []), speaking = new Set(speakersOf(SEED, VI, roster).map((s) => s.key))
    expect(a.length).toBe(Math.min(3, roster.filter((p) => !speaking.has(p.key)).length)); expect(a.length).toBeGreaterThan(0)
    expect(hireCandidates(SEED, VI, roster, [])).toEqual(a)
    for (const c of a) { expect(speaking.has(c.key)).toBe(false); expect(c.key).toBe(`v${VI}:${c.idx}`); expect(c.key.includes(':r')).toBe(false); expect(c.skills).toEqual(personSkills(SEED, c.key)); expect(c.traits).toEqual(traitsOf(c.skills)); expect(c.name.length).toBeGreaterThan(0) }
  })
  it('people who came home later (key v<vi>:r<id>) are not villagers to hire', () => {
    const withReturnee = [...roster, { ...roster[0]!, index: roster.length, key: `v${VI}:r5` }]
    expect(hireCandidates(SEED, VI, withReturnee, [], 99).every((c) => !c.key.includes(':r'))).toBe(true)
  })
  it('a hired person is gone from the list and the next in line takes the place (the order does not change)', () => {
    const all = hireCandidates(SEED, VI, roster, [], 99), first3 = all.slice(0, 3)
    const after = hireCandidates(SEED, VI, roster, [{ vi: VI, idx: first3[0]!.idx }])
    expect(after.map((c) => c.idx)).toEqual([first3[1]!.idx, first3[2]!.idx, all[3]?.idx].filter((x) => x !== undefined))
  })
  it('every village of several worlds: no speaker is ever offered and the list is deterministic', () => {
    for (let seed = 1; seed <= 12; seed++) { const w = getWorld(seed); w.villages.forEach((v, vi) => {
      const r = villagersOf(seed, vi, v.village), sp = new Set(speakersOf(seed, vi, r).map((s) => s.key)), list = hireCandidates(seed, vi, r, [])
      expect(list.length).toBeLessThanOrEqual(3)
      for (const c of list) expect(sp.has(c.key), `${seed}/${vi}`).toBe(false)
      expect(hireCandidates(seed, vi, r, [])).toEqual(list)
    }) }
  })
  it('different villages / seeds order their people differently (drawn from the seed and the village)', () => {
    const o = (seed: number, vi: number) => hireCandidates(seed, vi, villagersOf(seed, vi, getWorld(seed).villages[vi]!.village), [], 99).map((c) => c.idx).join()
    expect(new Set([o(1, 1), o(2, 1), o(3, 1), o(1, 2)]).size).toBeGreaterThan(1)
  })
})

describe('the cut', () => {
  it('is the hire formula (5 % + 1 per point) less 0.5 per level of the crew\'s best Trader, never below 5 %; x.5 allowed', () => {
    const s: SkillSet = { pilot: 3, fighter: 1, trader: 2, engineer: 1 }
    expect(hireCut(s, 1)).toBe(cutOf(s)); expect(cutOf(s)).toBe(8)
    expect(hireCut(s, 2)).toBe(7.5); expect(hireCut(s, 3)).toBe(7); expect(hireCut(s, 5)).toBe(6)
    expect(hireCut({ pilot: 1, fighter: 1, trader: 1, engineer: 1 }, 5)).toBe(haggledCut(5, 5)); expect(hireCut({ pilot: 1, fighter: 1, trader: 1, engineer: 1 }, 5)).toBe(5)
  })
})

describe('spots: a spot holds a traveller OR a hire', () => {
  it('a hire takes the lowest free Mate spot', () => {
    expect(freeSpot(3, [], [])).toBe(0)
    expect(freeSpot(3, [5], [])).toBe(1); expect(freeSpot(3, [-1, -1, 4], [H(0, 0)])).toBe(1); expect(freeSpot(3, [-1, 4], [H(0, 0)])).toBe(2)
    expect(freeSpots(3, [-1, 4], [H(0, 0)])).toBe(1)
  })
  it('every spot taken (travellers and hires): nothing is free, the reason is noSpot, addHire changes nothing (nobody is pushed out)', () => {
    expect(freeSpot(2, [3], [H(0, 1)])).toBe(-1); expect(hireBlock(2, [3], [H(0, 1)])).toBe('noSpot'); expect(hireBlock(2, [3], [])).toBeUndefined()
    const hires = [H(0, 1)]
    expect(addHire(hires, { vi: VI, idx: 4 }, 2, [3], 8)).toEqual(hires)
    expect(freeSpot(0, [], [])).toBe(-1) // (the dinghy has no spot)
  })
  it('addHire adds one hand at that spot and cut; one villager is one hand', () => {
    const r = addHire([], { vi: VI, idx: 4 }, 3, [7], 7.5)
    expect(r).toEqual([{ vi: VI, idx: 4, spot: 1, cut: 7.5, earned: 0 }])
    expect(addHire(r, { vi: VI, idx: 4 }, 3, [7], 7.5)).toEqual(r)
  })
  it('a ship with fewer spots lets go the hires past them (by spot); the others stay', () => {
    const h = [H(1, 0), H(2, 1), H(3, 2)]
    expect(hiresAfterSwitch(h, 3)).toEqual({ keep: h, letGo: [] })
    expect(hiresAfterSwitch(h, 2).letGo.map((x) => x.idx)).toEqual([3]); expect(hiresAfterSwitch(h, 0).keep).toEqual([])
    expect(hiresAfterSwitch([H(1, 1), H(2, 0)], 1).keep.map((x) => x.idx)).toEqual([2])
  })
  it('a damaged save with a traveller and a hire at one spot: the traveller stands down; the same array when all is well', () => {
    const m = [4, 6]
    expect(mateSpotsFor(m, [H(0, 1)])).toEqual([4]); expect(mateSpotsFor(m, [H(0, 2)])).toBe(m); expect(mateSpotsFor(m, [])).toBe(m)
  })
})

describe('the save', () => {
  it('is its own key per seed', () => { expect(hiresKey(1)).not.toBe(hiresKey(2)); expect(hiresKey(1)).toContain('hires:v1:seed1') })
  it('round-trips the hires (x.5 cuts kept); skills are NOT saved, they come from the villager', () => {
    const hs = [{ vi: 2, idx: 3, spot: 0, cut: 7.5, earned: 12 }, { vi: 1, idx: 0, spot: 2, cut: 10, earned: 0 }]
    const text = encodeHires(hs)
    expect(JSON.parse(text)).toEqual({ v: 1, h: [[2, 3, 0, 75, 12], [1, 0, 2, 100, 0]] })
    expect(decodeHires(text)).toEqual(hs)
    expect(hireSkills(SEED, hs[0]!)).toEqual(personSkills(SEED, hireKey(hs[0]!)))
  })
  it('nothing / junk / another version gives none; bad rows are dropped one by one', () => {
    for (const bad of [null, undefined, '', 'x', '{', '[]', 'null', '{"v":2,"h":[[1,0,0,50,0]]}', '{"v":1}', '{"v":1,"h":3}']) expect(decodeHires(bad as string | null), String(bad)).toEqual([])
    const out = decodeHires('{"v":1,"h":[[1,0,0,50,0],[9,0,1,50,0],[1,1,99,50,0],[1,2,1,5000,0],[1,0,2,50,0],[1,3,0,50,0],[1,4,1,-1,0],[1,5,1,50.5,0],"x",[1,6,1,60,3]]}', 3)
    expect(out).toEqual([{ vi: 1, idx: 0, spot: 0, cut: 5, earned: 0 }, { vi: 1, idx: 6, spot: 1, cut: 6, earned: 3 }]) // (out of range / twice the villager / twice the spot / junk dropped)
  })
  it('the purse key keeps hires [] (0.7.0 reads it) and hired hands still take their cut through earn', () => {
    const p: Purse = { ...emptyPurse(), hires: [H(1, 0, 10)] }
    const r = earn(p, 'bounty', 40, VI)
    expect(r.kept).toBe(36); expect(r.purse.hires[0]!.earned).toBe(4)
    const text = encodePurse(r.purse)
    expect(JSON.parse(text).hires).toEqual([]); expect(JSON.parse(text).v).toBe(1)
    expect(decodePurse(text).coins).toBe(36)
  })
})

const info = (o: Partial<VillageInfo> = {}): VillageInfo => ({ name: 'Brin', slot: 0, slots: 2, people: 9, lost: 0, home: 0, trading: true, aboardHere: 0, ...o })
const offers = hireCandidates(SEED, VI, roster, []).map((c) => ({ name: c.name, traits: c.traits.map((t) => t.id as string), skills: c.skills, cut: hireCut(c.skills, 1) }))
describe('the Inn\'s screen', () => {
  it('the Inn gets a Hire crew (n) row while somebody can be hired; the screen lists them, under the Inn, with the shopkeeper beside it', () => {
    const i = info({ hire: { offers, free: 1, editing: false } })
    const inn = categoryChoices('inn', i)
    expect(inn.map((r) => r.id)).toContain('hireCrew'); expect(inn.find((r) => r.id === 'hireCrew')!.label).toBe(skillsText('hireRow', { n: offers.length })); expect(inn.find((r) => r.id === 'hireCrew')!.enabled).toBe(true)
    expect(categoryChoices('inn', info({ hire: { offers: [], free: 1, editing: false } })).map((r) => r.id)).not.toContain('hireCrew')
    expect(parentScreen('hire')).toBe('inn'); expect(SCREEN_ROLE.hire).toBe('shopkeeper')
  })
  it('a candidate row: name (and first trait), P3 F1 T2 E1 and the cut as the note, every trait in the description, held like the rest (Circle does nothing)', () => {
    const i = info({ hire: { offers, free: 2, editing: true } }), rows = screenChoices('hire', i)
    expect(rows.map((r) => r.id)).toEqual([...offers.map((_, k) => `hire:${k}`), 'back'])
    offers.forEach((o, k) => {
      const r = rows[k]!
      expect(r.label.startsWith(o.name)).toBe(true); expect(r.enabled).toBe(true)
      expect(r.note).toBe(`${compactSkills(o.skills)} · ${o.cut} %`)
      expect(r.desc).toContain(compactSkills(o.skills)); expect(r.desc).toContain(`${o.cut} %`)
      for (const t of o.traits) expect(r.desc).toContain(t)
    })
    const spec = visitSpec('hire', i); expect(spec.rows.filter((r) => !r.back).every((r) => r.choose === 'hold')).toBe(true); expect(spec.rows.at(-1)!.choose).toBe('press'); /* (Q679: hiring held, Back a press) */ expect(spec.circle).toBe('none'); expect(spec.rows.at(-1)!.back).toBe(true)
    expect(rowsProblems(spec.rows, MENU_ROWS_MAX)).toEqual([])
  })
  it('no free working spot: every candidate row is greyed with the reason (the Inn row stays open to look)', () => {
    const i = info({ hire: { offers, free: 0, editing: true } }), rows = screenChoices('hire', i)
    for (const r of rows.slice(0, offers.length)) { expect(r.enabled).toBe(false); expect(r.note).toBe(skillsText('noSpot')) }
    expect(categoryChoices('inn', i).find((r) => r.id === 'hireCrew')!.enabled).toBe(true)
  })
  it('hiring unlocks only once the village\'s lost are back home (Pavel 2026-11-24): greyed with that reason first, even with a free spot', () => {
    for (const free of [0, 2]) {
      const rows = screenChoices('hire', info({ hire: { offers, free, missing: 2, editing: true } }))
      for (const r of rows.slice(0, offers.length)) { expect(r.enabled).toBe(false); expect(r.note).toBe(skillsText('hireLost')); expect(r.desc).toBe(skillsText('descHireLost', { n: 2 })) }
    }
    expect(screenChoices('hire', info({ hire: { offers, free: 2, missing: 1, editing: true } }))[0]!.desc).toContain('One of our people')
    expect(readFileSync('src/main.ts', 'utf8')).toContain('missing: strandedList.length ? Math.max(0, p.lost - p.home) : 0') // (a world without camps: nobody can be brought home, so it hires from the start, like trading)
    expect(screenChoices('hire', info({ hire: { offers, free: 2, missing: 0, editing: true } })).slice(0, offers.length).every((r) => r.enabled)).toBe(true)
    expect(readFileSync('src/main.ts', 'utf8')).toMatch(/function hireHere[\s\S]{0,200}if \(!tradesAt\(strandedList, world\.seed, dock\.vi/)
  })
  it('the status lines of the hire screen say whose villagers and how many spots are free', () => {
    const l = statusLines(info({ hire: { offers, free: 2, editing: true } }))
    expect(l[0]).toContain('Brin'); expect(l[1]).toContain('2')
  })
})

const book = (o: Partial<BookInfo> = {}): BookInfo => ({ vessel: 'ship', timber: 0, holdCap: 8, travellers: [{ id: 3, name: 'Ana', village: 'Brin' }], logo: { icon: 'crown_a', colour: 'crimson' }, topSpeed: 15, skills: { pilot: 1, fighter: 1, trader: 1, engineer: 1 }, ...o })
const hired = [{ spot: 0, name: 'Bo', skills: { pilot: 3, fighter: 1, trader: 2, engineer: 1 } as SkillSet, cut: 7.5, village: 'Brin' }]
describe('the Crew tab', () => {
  it('a hired spot reads "Name · hired · n %", can be chosen, and counts as a working spot', () => {
    const rows = bookInfoRows('personnel', book({ hired }))
    expect(rows.find((r) => r.id === 'spot:0')).toMatchObject({ note: skillsText('hiredNote', { name: 'Bo', cut: 7.5 }), enabled: true })
    expect(workTaken('ship', [], hired)).toBe(2); expect(bookInfoStatus('personnel', book({ hired }))[0]).toContain('2')
  })
  it('choosing it shows Let them go (a held row) and Back; the status asks', () => {
    const b = book({ hired, crewPick: 0 }), rows = bookInfoRows('personnel', b)
    expect(rows.map((r) => r.id)).toEqual(['letgo:0', 'back']); expect(rows[0]!.label).toBe(skillsText('letGo')); expect(BOOK_LETGO_ROW.test(rows[0]!.id)).toBe(true); expect(rows[0]!.note).toContain('Brin')
    expect(bookInfoStatus('personnel', b)[0]).toContain('Bo')
  })
  it('the picker for the OTHER, empty spot does not offer to dismiss anyone, and a traveller cannot be put on a spot a hire holds', () => {
    const rows = bookInfoRows('personnel', book({ hired, crewPick: 1, vessel: 'shipLarge' }))
    expect(rows.some((r) => r.id.startsWith('pick:'))).toBe(true); expect(rows.some((r) => r.id.startsWith('letgo'))).toBe(false)
    const full = bookInfoRows('personnel', book({ hired: [{ ...hired[0]!, spot: 0 }], vessel: 'sailboat' })) // (the sailboat has one spot: the hire has it)
    expect(full.find((r) => r.id === 'spot:0')!.note).toContain('hired')
    const spot1 = bookInfoRows('personnel', book({ hired, vessel: 'ship' })).find((r) => r.id === 'spot:1') // (the medium ship: a second spot, empty, a traveller can fill it)
    expect(spot1).toMatchObject({ enabled: true })
  })
})

describe('persistence and wiring', () => {
  afterEach(() => { vi.unstubAllGlobals() })
  it('mapStore: savePurse writes the hires under their own key and loadPurse reads them back; clearPurse removes both keys', () => {
    const store = new Map<string, string>()
    vi.stubGlobal('localStorage', { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => { store.set(k, v) }, removeItem: (k: string) => { store.delete(k) } })
    const p: Purse = { ...emptyPurse(), coins: 9, hires: [{ vi: 1, idx: 2, spot: 1, cut: 7.5, earned: 3 }] }
    expect(savePurse(5, p)).toBe(true)
    expect(store.has(hiresKey(5))).toBe(true); expect(JSON.parse(store.get(purseKey(5))!).hires).toEqual([])
    expect(loadPurse(5, 4)).toEqual(p)
    expect(loadPurse(5, 1).hires).toEqual([]) // (a village beyond the world's count is dropped)
    expect(loadPurse(6, 4)).toEqual(emptyPurse())
    expect(clearPurse(5)).toBe(true)
    expect(store.has(hiresKey(5))).toBe(false); expect(store.has(purseKey(5))).toBe(false)
  })
  it('a saved hire that is no longer a base non-speaker villager of the village is dropped (they go home silently)', () => {
    const speaker = speakersOf(SEED, VI, roster)[0]!, spIdx = roster.find((p) => p.key === speaker.key)!.index
    const ok = hireCandidates(SEED, VI, roster, [])[0]!.idx
    const rosters = world.villages.map((w, vi) => villagersOf(SEED, vi, w.village))
    expect(validHires(SEED, rosters, [H(ok, 0), H(spIdx, 1), H(9999, 2), { ...H(ok, 3), vi: 99 }]).map((h) => h.idx)).toEqual([ok])
  })
  it('main.ts wiring pins: a lost fight sends the hires home, applyVessel lets go the hires past the spots (silently on a load), the let-go row is held, the agents are saved after a hire / let-go', () => {
    const src = readFileSync('src/main.ts', 'utf8')
    expect(src).toMatch(/sendHiresHome\(purse\.hires\) \/\/ \(no permadeath/)
    expect(src).toMatch(/sendHiresHome\(hiresAfterSwitch\(purse\.hires, mateSpots\(playerVessel\)\)\.letGo, !quiet\)/)
    expect(src).toMatch(/applyVessel\(true\) \/\/ \(Q374/)
    expect(src).toMatch(/BOOK_LETGO_ROW\.test\(r\.id\)\) \? \{ \.\.\.r, choose: 'hold' as const \}/)
    expect(src).toMatch(/refreshAgentPeople\(\)\n  saveAgentsNow\(\)/)
    expect(src).toMatch(/sv\.agents = \[\] \}[^\n]*\n  saveAgentsNow\(\)/)
  })
  it('the Ships screen says BEFORE the switch which hires go home', () => {
    const t = { speed: 1 }; void t
    const i = info({ ships: { current: 'ship', offers: [{ id: 'sailboat', goHome: ['Ada'] }, { id: 'shipSmall', goHome: ['Ada', 'Bo'] }, { id: 'shipLarge' }], travellers: 0, used: 0, cap: 8, editing: true } })
    const rows = screenChoices('ships', i)
    expect(rows[0]!.note).toBe(skillsText('goHome', { name: 'Ada' })); expect(rows[0]!.desc).toContain(skillsText('goHome', { name: 'Ada' }))
    expect(rows[1]!.note).toBe(skillsText('goHomeMany', { n: 2 }))
    expect(rows[2]!.note).not.toContain(skillsText('goHome', { name: 'Ada' }))
  })
})
