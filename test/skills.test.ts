// Q657 / Q659 / Q406: the skills model, the traits and the player's point-buy (src/sim/skills.ts): pure rules, the save, the Logbook rows.
import { describe, expect, it } from 'vitest'
import { BASE_SKILLS, SKILL_IDS, addPoint, crewSkills, cutOf, decodeSkills, effectiveSkills, encodeSkills, haggledCut, personSkills, pointsLeft, pointsSpent, skillsKey, traitsOf, type SkillSet } from '../src/sim/skills.ts'
import { BOOK_RESPEC_ROW, BOOK_SKILL_ROW, bookInfoRows, bookInfoStatus, skillDescription, type BookInfo } from '../src/sim/book.ts'
import { TUNING } from '../src/sim/tuning.ts'
import { TRAIT_NAMES, SKILL_NAMES } from '../src/content/skills.ts'

const S = (p: number, f: number, t: number, e: number): SkillSet => ({ pilot: p, fighter: f, trader: t, engineer: e })
const ids = (s: SkillSet): string[] => traitsOf(s).map((t) => t.id)
const info = (o: Partial<BookInfo> = {}): BookInfo => ({ vessel: 'sailboat', timber: 0, holdCap: 4, travellers: [], logo: { icon: 'crown_a', colour: 'crimson' }, topSpeed: 15, ...o })

describe('the point-buy', () => {
  it('all ones to start; 6 points to spend; addPoint raises one skill and stops at 5 and when the points run out', () => {
    expect(pointsSpent(BASE_SKILLS)).toBe(0); expect(pointsLeft(BASE_SKILLS)).toBe(6)
    let s: SkillSet = BASE_SKILLS
    for (let i = 0; i < 4; i++) s = addPoint(s, 'pilot')!
    expect(s.pilot).toBe(5); expect(addPoint(s, 'pilot')).toBeUndefined() // (the top)
    expect(pointsLeft(s)).toBe(2)
    s = addPoint(addPoint(s, 'trader')!, 'fighter')!
    expect(pointsLeft(s)).toBe(0); expect(addPoint(s, 'engineer')).toBeUndefined() // (no points left)
    expect(BASE_SKILLS).toEqual(S(1, 1, 1, 1)) // (the input was never changed)
  })
})

describe('the modifier stack', () => {
  it('effectiveSkills applies the sources and clamps to 1..5', () => {
    expect(effectiveSkills(S(2, 1, 1, 5), [{ source: 'ring', skill: 'trader', delta: 2 }, { source: 'ring', skill: 'engineer', delta: 3 }, { source: 'curse', skill: 'pilot', delta: -4 }])).toEqual(S(1, 1, 3, 5))
    expect(effectiveSkills(S(2, 3, 4, 1))).toEqual(S(2, 3, 4, 1))
  })
  it('crewSkills takes the best of everyone working per skill, then the ship\'s sources; nobody working = the base', () => {
    expect(crewSkills([S(5, 1, 1, 1), S(1, 3, 2, 1)])).toEqual(S(5, 3, 2, 1))
    expect(crewSkills([S(5, 1, 1, 1)], [{ source: 'sail', skill: 'pilot', delta: 2 }])).toEqual(S(5, 1, 1, 1)) // (clamped)
    expect(crewSkills([])).toEqual(S(1, 1, 1, 1))
  })
})

describe('the cut', () => {
  it('5 + 1 per point: 1111 = 5, 5321 = 12, 5555 = 21', () => {
    expect([cutOf(S(1, 1, 1, 1)), cutOf(S(5, 3, 2, 1)), cutOf(S(5, 5, 5, 5))]).toEqual([5, 12, 21])
  })
  it('a Trader talks it down 0.5 per level above 1, never below the floor', () => {
    expect([1, 2, 3, 4, 5].map((t) => haggledCut(12, t))).toEqual([12, 11.5, 11, 10.5, 10]); expect(haggledCut(6, 5)).toBe(TUNING.skills.cutFloor)
  })
})

describe('people\'s skills', () => {
  it('the same for the same seed and key, different for another key, always 1..5 with at most 7 extra points', () => {
    expect(personSkills(7, 'v1:r2')).toEqual(personSkills(7, 'v1:r2'))
    const seen = new Set<string>()
    for (let i = 0; i < 200; i++) {
      const s = personSkills(7, `v${i}:r${i}`)
      seen.add(JSON.stringify(s))
      for (const k of SKILL_IDS) { expect(s[k]).toBeGreaterThanOrEqual(1); expect(s[k]).toBeLessThanOrEqual(5) }
      expect(pointsSpent(s)).toBeLessThanOrEqual(TUNING.skills.person.maxExtra)
    }
    expect(seen.size).toBeGreaterThan(20) // (varied)
    expect(Array.from({ length: 200 }, (_, i) => pointsSpent(personSkills(3, `x${i}`)))).toContain(TUNING.skills.person.maxExtra) // (the whole range is used)
  })
})

describe('traits', () => {
  it('names for profiles: all ones is a greenhorn; one high skill and one low; an all-rounder; two highs and a low; nothing special has none', () => {
    expect(ids(S(1, 1, 1, 1))).toEqual(['greenhorn'])
    expect(ids(S(5, 1, 1, 1))).toEqual(['speedDemon', 'fainthearted'])
    expect(ids(S(3, 3, 3, 3))).toEqual(['allRounder'])
    expect(ids(S(4, 4, 1, 1))).toEqual(['speedDemon', 'sharpshooter', 'softTouch'])
    expect(ids(S(2, 2, 3, 2))).toEqual([])
  })
  it('at most two good traits (the highest first, ties in skill order) and one bad one; good ones are flagged', () => {
    expect(ids(S(4, 5, 4, 1))).toEqual(['sharpshooter', 'speedDemon', 'butterfingers'])
    const t = traitsOf(S(5, 1, 1, 1)); expect(t.map((x) => x.good)).toEqual([true, false])
    expect(ids(S(2, 1, 2, 2))).toEqual([]) // (a low skill is only a flaw next to a high one)
  })
  it('every trait has a name', () => { for (const t of ['speedDemon', 'sharpshooter', 'haggler', 'tinkerer', 'landlubber', 'fainthearted', 'softTouch', 'butterfingers', 'allRounder', 'greenhorn'] as const) expect(TRAIT_NAMES[t]).toBeTruthy() })
})

describe('the save', () => {
  it('has its own key, round-trips, and reads bad data as all ones', () => {
    expect(skillsKey(42)).toBe('shifting-sands:skills:v1:seed42')
    const s = S(4, 1, 2, 1); expect(decodeSkills(encodeSkills(s))).toEqual(s)
    expect(decodeSkills(null)).toEqual(BASE_SKILLS); expect(decodeSkills('nope')).toEqual(BASE_SKILLS)
    expect(decodeSkills(JSON.stringify({ v: 2, p: [2, 1, 1, 1] }))).toEqual(BASE_SKILLS) // (another version)
    expect(decodeSkills(JSON.stringify({ v: 1, p: [6, 1, 1, 1] }))).toEqual(BASE_SKILLS) // (out of range)
    expect(decodeSkills(JSON.stringify({ v: 1, p: [1, 1, 1] }))).toEqual(BASE_SKILLS)
    expect(decodeSkills(JSON.stringify({ v: 1, p: [5, 5, 1, 1] }))).toEqual(BASE_SKILLS) // (8 points: over budget)
  })
})

describe('the Logbook\'s Crew tab', () => {
  it('the Captain row opens \'Your skills\': it says the points left, then the traits', () => {
    const cap = (s: SkillSet) => bookInfoRows('personnel', info({ skills: s })).find((r) => r.id === 'crew:0')!
    expect(cap(BASE_SKILLS)).toMatchObject({ label: 'Captain', note: '6 points to spend', enabled: true })
    expect(cap(S(2, 2, 2, 2)).note).toBe('2 points to spend')
    expect(cap(S(5, 1, 2, 1)).note).toBe('1 point to spend')
    expect(cap(S(5, 2, 2, 1)).note).toBe('Speed demon, Butterfingers')
    expect(bookInfoRows('personnel', info()).find((r) => r.id === 'crew:0')).toMatchObject({ note: 'you', enabled: false }) // (no skills given: as before)
  })
  it('\'Your skills\': four skill rows (held to add a point while there is one and the skill is below the top), the traits, Respec, Back', () => {
    const b = info({ skills: S(5, 1, 1, 1), skillsOpen: true }), rows = bookInfoRows('personnel', b)
    expect(rows.map((r) => r.id)).toEqual(['skill:pilot', 'skill:fighter', 'skill:trader', 'skill:engineer', 'traits', BOOK_RESPEC_ROW, 'back'])
    expect(rows.map((r) => r.label)).toEqual([...SKILL_IDS.map((k) => SKILL_NAMES[k]), 'Traits', 'Respec (buggy, works for free, will be fixed eventually)', 'Back'])
    expect(rows[0]).toMatchObject({ note: '5 of 5', enabled: false }) // (at the top)
    expect(rows[1]).toMatchObject({ note: '1 of 5 · hold to add a point', enabled: true })
    expect(rows[4]).toMatchObject({ note: 'Speed demon, Faint-hearted', enabled: false })
    expect(rows.every((r) => BOOK_SKILL_ROW.test(r.id) || ['traits', BOOK_RESPEC_ROW, 'back'].includes(r.id))).toBe(true)
    expect(bookInfoStatus('personnel', b)).toEqual(['Skill points to spend: 2'])
    const done = info({ skills: S(5, 2, 2, 2), skillsOpen: true }); expect(bookInfoStatus('personnel', done)).toEqual(['Your skills'])
    expect(bookInfoRows('personnel', done).filter((r) => r.id.startsWith('skill:')).every((r) => !r.enabled)).toBe(true) // (no points left)
    expect(bookInfoRows('personnel', info({ skills: BASE_SKILLS, skillsOpen: true })).find((r) => r.id === 'traits')!.note).toBe('Greenhorn')
  })
  it('Q666: a focused skill is described under the points line, numbers from TUNING, fights named; touch gets one short line', () => {
    const b = info({ skills: S(2, 1, 1, 1), skillsOpen: true, skillFocus: 'fighter' })
    expect(bookInfoStatus('personnel', b)).toEqual(['Skill points to spend: 5', ...skillDescription('fighter')])
    expect(skillDescription('pilot').join(' ')).toContain('+8 %')
    expect(skillDescription('fighter').join(' ')).toMatch(/fights.*\+4 % to hit.*\+5 % for a Hail.*reload 8 %/)
    expect(skillDescription('trader').join(' ')).toContain('+5 %')
    expect(skillDescription('engineer').join(' ')).toMatch(/repairs cost 10 % less.*level 4 gives \+1 cargo.*Brace, Patch and Hail come back 8 % sooner/)
    for (const k of SKILL_IDS) { for (const l of [...skillDescription(k), ...skillDescription(k, true)]) { expect(l).not.toMatch(/[{}]/); expect(l.length).toBeLessThanOrEqual(72) } }
    expect(bookInfoStatus('personnel', { ...b, touch: true })).toEqual([`5 left · ${skillDescription('fighter', true)[0]}`])
    expect(bookInfoStatus('personnel', { ...b, touch: true, skills: S(5, 2, 2, 2) })).toEqual(skillDescription('fighter', true))
    expect(bookInfoStatus('personnel', { ...b, skillFocus: undefined })).toEqual(['Skill points to spend: 5'])
  })
  it('Q667: the Respec row (labelled buggy, "will be fixed eventually") is choosable whenever a point is spent, greyed with none spent', () => {
    const respec = (s: SkillSet) => bookInfoRows('personnel', info({ skills: s, skillsOpen: true })).find((r) => r.id === BOOK_RESPEC_ROW)!
    expect(respec(S(5, 2, 2, 2))).toMatchObject({ enabled: true, note: 'All points back' }) // (all spent: still free to respec)
    expect(respec(S(2, 1, 1, 1)).enabled).toBe(true)
    expect(respec(BASE_SKILLS)).toMatchObject({ enabled: false, note: 'No points spent' })
    const touch = bookInfoRows('personnel', info({ skills: S(2, 1, 1, 1), skillsOpen: true, touch: true })).find((r) => r.id === BOOK_RESPEC_ROW)!
    expect(touch).toMatchObject({ label: 'Respec (buggy)', note: 'Works for free, will be fixed eventually · All points back', enabled: true }) // (a phone: the short label, the rest in the note)
  })
})
