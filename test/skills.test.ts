// Q657 / Q659 / Q406: the skills model, the traits and the player's point-buy (src/sim/skills.ts): pure rules, the save, the Logbook rows.
import { describe, expect, it } from 'vitest'
import { BASE_SKILLS, SKILL_IDS, addPoint, crewSkills, cutOf, decodeSkills, effectiveSkills, encodeSkills, haggledCut, personSkills, pointsLeft, pointsSpent, skillsKey, traitsOf, type SkillSet } from '../src/sim/skills.ts'
import { BOOK_RESPEC_ROW, BOOK_SKILL_ADD_ROW, BOOK_SKILL_ROW, bookInfoRows, bookInfoStatus, canAddPoint, crewAfterPoint, skillPageLines, type BookInfo } from '../src/sim/book.ts'
import { TUNING } from '../src/sim/tuning.ts'
import { CAPTAIN_ROLE } from '../src/content/book.ts'
import { TRAIT_NAMES, SKILL_NAMES, skillEffectText } from '../src/content/skills.ts'
import { almanacPages } from '../src/sim/almanac.ts'
import { crewBreakdown, skillEffects } from '../src/sim/skillView.ts'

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
  it('the Captain row opens the Skills screen: it says the points left, then the crew\'s skills on one line', () => {
    const cap = (s: SkillSet) => bookInfoRows('personnel', info({ skills: s })).find((r) => r.id === 'crew:0')!
    expect(cap(BASE_SKILLS)).toMatchObject({ label: CAPTAIN_ROLE, note: '6 points to spend', enabled: true })
    expect(cap(S(2, 2, 2, 2)).note).toBe('2 points to spend')
    expect(cap(S(5, 1, 2, 1)).note).toBe('1 point to spend')
    expect(cap(S(5, 2, 2, 1)).note).toBe('P5 F2 T2 E1')
    expect(bookInfoRows('personnel', info({ skills: S(5, 2, 2, 1), crew: S(5, 2, 4, 1) })).find((r) => r.id === 'crew:0')!.note).toBe('P5 F2 T4 E1') // (the crew's levels, a Mate's included)
    expect(bookInfoRows('personnel', info()).find((r) => r.id === 'crew:0')).toMatchObject({ note: 'you', enabled: false }) // (no skills given: as before)
  })
  it('the Skills screen: four skill rows (pressed: each opens its page), the traits, Respec, Back', () => {
    const b = info({ skills: S(5, 1, 1, 1), skillsOpen: true }), rows = bookInfoRows('personnel', b)
    expect(rows.map((r) => r.id)).toEqual(['skill:pilot', 'skill:fighter', 'skill:trader', 'skill:engineer', 'traits', BOOK_RESPEC_ROW, 'back'])
    expect(rows.map((r) => r.label)).toEqual([...SKILL_IDS.map((k) => SKILL_NAMES[k]), 'Traits', 'Respec (buggy, works for free, will be fixed eventually)', 'Back'])
    expect(rows[0]).toMatchObject({ note: '5 of 5 · You', enabled: true }) // (at the top: the page still opens)
    expect(rows[1]).toMatchObject({ note: '1 of 5 · You', enabled: true }) // (no 'hold to add' any more: the point is added on the page)
    expect(rows[4]).toMatchObject({ note: 'Speed demon, Faint-hearted', enabled: false })
    expect(rows.every((r) => BOOK_SKILL_ROW.test(r.id) || ['traits', BOOK_RESPEC_ROW, 'back'].includes(r.id))).toBe(true)
    expect(bookInfoStatus('personnel', b)).toEqual(['Skill points to spend: 2'])
    const done = info({ skills: S(5, 2, 2, 2), skillsOpen: true }); expect(bookInfoStatus('personnel', done)).toEqual(['Skills'])
    expect(bookInfoRows('personnel', done).filter((r) => r.id.startsWith('skill:')).every((r) => r.enabled)).toBe(true) // (no points left: the pages still open)
    expect(bookInfoRows('personnel', info({ skills: BASE_SKILLS, skillsOpen: true })).find((r) => r.id === 'traits')!.note).toBe('Greenhorn')
  })
  it('Q747: a focused skill: the points line, where its level comes from, then what it does at that level; touch gets one line', () => {
    const b = info({ skills: S(2, 1, 1, 1), skillsOpen: true, skillFocus: 'pilot' }), fx = (k: 'pilot', v: number) => skillEffects(k, v, { vessel: 'sailboat' }).map(skillEffectText)
    expect(bookInfoStatus('personnel', b)).toEqual(['Skill points to spend: 5', 'You 2', ...fx('pilot', 2)])
    expect(bookInfoStatus('personnel', { ...b, skills: S(5, 2, 2, 2) })[0]).toBe('The crew uses its best Pilot, plus bonuses (top 5)') // (no points left: the rule instead)
    expect(bookInfoStatus('personnel', { ...b, touch: true })).toEqual([`5 left · Pilot 2: ${fx('pilot', 2)[0]}`])
    expect(bookInfoStatus('personnel', { ...b, touch: true, skills: S(2, 3, 3, 2) })).toEqual([`Pilot 2: ${fx('pilot', 2)[0]}`])
    expect(bookInfoStatus('personnel', { ...b, skillFocus: undefined })).toEqual(['Skill points to spend: 5'])
    // with a Mate and a bonus: the breakdown names both, the row says who the level is from
    const people = [{ who: 'you' as const, name: 'You', skills: S(2, 1, 1, 1) }, { who: 'mate' as const, name: 'Ada', skills: S(4, 1, 1, 1) }]
    const c = { ...b, skills: S(5, 2, 2, 2), crew: S(5, 1, 1, 1), breakdown: crewBreakdown(people, [{ source: 'Compass', skill: 'pilot', delta: 1, kind: 'equipment' }]) }
    expect(bookInfoStatus('personnel', c)[1]).toBe('You 2 · Ada 4 (best) · +1 Compass')
    expect(bookInfoRows('personnel', c).find((r) => r.id === 'skill:pilot')!.note).toBe('5 of 5 · Ada, +1 Compass')
    expect(bookInfoRows('personnel', { ...c, touch: true }).find((r) => r.id === 'skill:pilot')!.note).toBe('5 · Ada') // (your own 5 is the crew's: not repeated)
    // a phone: the row note is at most 26 characters with the longest name, a bonus and every level; the status line is bounded too
    const longest = ['Christopher', 'A traveller', 'Jessica']
    for (const name of longest) for (let lv = 1; lv <= 5; lv++) for (let own = 1; own <= 5; own++) for (const bonus of [[], [{ source: 'Compass of the Far Dunes', skill: 'pilot' as const, delta: 1 }]]) {
      const bd = crewBreakdown([{ who: 'you', name: 'You', skills: S(own, 1, 1, 1) }, { who: 'mate', name: name + ' the Elder', skills: S(lv, 1, 1, 1) }], bonus)
      const rows = bookInfoRows('personnel', info({ skills: S(own, 1, 1, 1), skillsOpen: true, touch: true, breakdown: bd }))
      expect(rows.find((r) => r.id === 'skill:pilot')!.note!.length).toBeLessThanOrEqual(26)
      for (const k of SKILL_IDS) for (const touch of [true, false]) { const st = bookInfoStatus('personnel', info({ skills: S(own, 1, 1, 1), skillsOpen: true, touch, skillFocus: k, breakdown: bd })); if (touch) { expect(st).toHaveLength(1); expect(st[0]!.length).toBeLessThanOrEqual(80) } }
    }
    expect(bookInfoRows('personnel', info({ skills: S(1, 1, 1, 1), skillsOpen: true, touch: true, breakdown: crewBreakdown([{ who: 'you', name: 'You', skills: S(1, 1, 1, 1) }, { who: 'mate', name: 'Jason', skills: S(4, 1, 1, 1) }]) })).find((r) => r.id === 'skill:pilot')!.note).toBe('4 · Jason · you 1') // (your own level shows while the crew's is another's)
    for (const k of SKILL_IDS) for (const l of [1, 3, 5]) for (const e of skillEffects(k, l, { vessel: 'ship' }).map(skillEffectText)) { expect(e).not.toMatch(/[{}]/); expect(e.length).toBeLessThanOrEqual(72) }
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

describe('Q747 slice 5: a skill\'s own page', () => {
  const people = (you: SkillSet, ada?: SkillSet) => [{ who: 'you' as const, name: 'You', skills: you }, ...(ada ? [{ who: 'mate' as const, name: 'Ada', skills: ada }] : [])]
  const page = (you: SkillSet, ada?: SkillSet, sources: Parameters<typeof crewBreakdown>[1] = [], o: Partial<BookInfo> = {}): BookInfo => info({ skills: you, skillsOpen: true, skillPage: 'pilot', breakdown: crewBreakdown(people(you, ada), sources), ...o })
  const fx = (v: number) => skillEffects('pilot', v, { vessel: 'sailboat' }).map(skillEffectText)
  it('the lines: the rule, who works (the counting one marked), the bonuses (wasted ones "at the top"), the effects now, the next level', () => {
    const lines = skillPageLines('pilot', page(S(2, 1, 1, 1), S(1, 1, 1, 1), [{ source: 'Compass', skill: 'pilot', delta: 1, kind: 'equipment' }]))
    expect(lines).toEqual(['The crew uses its best Pilot, plus bonuses (top 5)', 'Who works: You 2 (best) · Ada 1', 'Bonuses: +1 Compass', 'At 3:', ...fx(3), 'With your point, the crew has 4:', ...fx(4)])
    const top = skillPageLines('pilot', page(S(2, 1, 1, 1), S(5, 1, 1, 1), [{ source: 'Compass', skill: 'pilot', delta: 1, kind: 'equipment' }]))
    expect(top).toContain('Bonuses: +1 Compass (at the top)'); expect(top).toContain('Who works: You 2 · Ada 5 (best)')
  })
  it('the warning when your point would not raise the crew (a Mate as good), none when it does', () => {
    const w = skillPageLines('pilot', page(S(2, 1, 1, 1), S(4, 1, 1, 1)))
    expect(w.at(-1)).toBe('Your point: Pilot goes to 3, but the crew keeps Ada\'s 4'); expect(w.join('\n')).not.toContain('With your point')
    expect(skillPageLines('pilot', page(S(3, 1, 1, 1), S(4, 1, 1, 1))).at(-1)).toBe('Your point: Pilot goes to 4, but the crew keeps Ada\'s 4') // (a tie)
    expect(skillPageLines('pilot', page(S(2, 1, 1, 1), S(1, 1, 1, 1))).join('\n')).not.toContain('Your point')
    expect(skillPageLines('pilot', page(S(2, 1, 1, 1), undefined, [{ source: 'Sail', skill: 'pilot', delta: 3, kind: 'equipment' }])).at(-1)).toBe('Your point: Pilot goes to 3, but the crew is already at the top') // (the bonuses already reach 5)
    expect(skillPageLines('pilot', page(S(2, 1, 1, 1), S(4, 1, 1, 1), [{ source: 'Compass', skill: 'pilot', delta: 1, kind: 'equipment' }])).at(-1)).toBe('Your point: Pilot goes to 3, but the crew is already at the top') // (a Mate's 4 and a bonus make 5: the top, not "keeps Ada's 4")
    expect(skillPageLines('pilot', page(S(2, 1, 1, 1), S(4, 1, 1, 1), [{ source: 'Curse', skill: 'pilot', delta: -1, kind: 'equipment' }])).at(-1)).toBe('Your point: Pilot goes to 3, but the crew keeps Ada\'s 4') // (a penalty: never "at the top")
    expect(crewAfterPoint(page(S(2, 1, 1, 1), S(4, 1, 1, 1)).breakdown!.pilot, 2)).toBe(4)
  })
  it('no next level or warning with no points left or at your top; the buttons: Add a point (only while it can be spent) and Back', () => {
    const done = page(S(3, 3, 3, 1)), none = skillPageLines('pilot', done).join('\n')
    expect(none).not.toContain('With your point'); expect(none).not.toContain('Your point')
    expect(bookInfoRows('personnel', done).map((r) => r.id)).toEqual(['back'])
    expect(bookInfoRows('personnel', page(S(5, 1, 1, 1))).map((r) => r.id)).toEqual(['back']) // (points left, but the skill is at its top)
    expect(skillPageLines('pilot', page(S(5, 1, 1, 1))).join('\n')).not.toContain('Your point')
    const open = bookInfoRows('personnel', page(S(2, 1, 1, 1))); expect(open.map((r) => r.id)).toEqual([BOOK_SKILL_ADD_ROW, 'back']); expect(open[0]).toMatchObject({ label: 'Add a point', enabled: true })
    expect(canAddPoint(S(2, 1, 1, 1), 'pilot')).toBe(true); expect(canAddPoint(S(5, 1, 1, 1), 'pilot')).toBe(false); expect(canAddPoint(S(3, 3, 3, 1), 'pilot')).toBe(false)
  })
  it('the status line names the skill, the crew\'s level and the points left; the held add is the same spend as ever', () => {
    expect(bookInfoStatus('personnel', page(S(2, 1, 1, 1), S(4, 1, 1, 1)))).toEqual(['Pilot: the crew has 4 of 5 · 5 to spend'])
    expect(bookInfoStatus('personnel', page(S(5, 2, 2, 1)))).toEqual(['Pilot: the crew has 5 of 5'])
    let s = S(2, 1, 1, 1); const next = addPoint(s, 'pilot')!; s = next
    expect(s).toEqual(S(3, 1, 1, 1)); expect(pointsLeft(s)).toBe(4) // (what main.ts chooseCrew runs on BOOK_SKILL_ADD_ROW)
    expect(addPoint(S(5, 1, 1, 1), 'pilot')).toBeUndefined()
  })
})

describe('Q747 slice 5: a heading never ends a page', () => {
  const measure = (t: string): number => t.length * 10
  it('with keepHeads a line ending in a colon starts the next page; without it the Almanac paginates as before', () => {
    const text = 'one\ntwo\nAt 4:\nthree\nfour'
    expect(almanacPages(text, 1000, 3, measure)).toEqual([['one', 'two', 'At 4:'], ['three', 'four']])
    expect(almanacPages(text, 1000, 3, measure, true)).toEqual([['one', 'two'], ['At 4:', 'three', 'four']])
    expect(almanacPages('At 4:\nx', 1000, 1, measure, true)).toEqual([['At 4:'], ['x']]) // (a page of one line keeps it)
    expect(almanacPages('one\ntwo\nAt 4:', 1000, 3, measure, true)).toEqual([['one', 'two', 'At 4:']]) // (the last page: nothing follows)
  })
})
