// Q747 slices 2-4: where the game says a skill shapes a number: what a hire would add, the fight's descriptions, the dock's repair, the store's sale, the Ship tab.
// Every number is the one the rules use; nothing is said at level 1.
import { describe, expect, it } from 'vitest'
import { SKILL_IDS, crewSkills, engineerCargo, fighterHailBonus, fighterHitBonus, repairPointPrice, type SkillSet, type SkillSource } from '../src/sim/skills.ts'
import { crewDelta, skillEffects, traderPoints, type CrewPerson } from '../src/sim/skillView.ts'
import { describeEntry } from '../src/sim/aimDescribe.ts'
import { coolOf, newDuel, reloadOf, shipOf, skillMuls, type Poses } from '../src/sim/fight.ts'
import type { AimCtx, AimUi, StripId } from '../src/sim/aimUi.ts'
import { newHoldList } from '../src/sim/holdList.ts'
import { yieldShareOf } from '../src/sim/purse.ts'
import { bookInfoRows, type BookInfo } from '../src/sim/book.ts'
import { hireChoices, storeChoices, categoryChoices } from '../src/sim/visit.ts'
import { marinaChoices } from '../src/sim/marinaVisit.ts'
import { trainRows } from '../src/sim/trainMenu.ts'
import { tradeRate } from '../src/sim/goods.ts'
import { TUNING } from '../src/sim/tuning.ts'
import { holdCap } from '../src/sim/hold.ts'
import { raiseListText, BREAKDOWN_TEXT, SKILL_SHORT, SKILL_NAMES, skillsText, mentionText, SKILLS_TEXT, repairMention, SKILL_MENTION_TEXT, hireRaiseSentence, skillSay } from '../src/content/skills.ts'
import { crewBreakdown } from '../src/sim/skillView.ts'
import { bookText } from '../src/content/book.ts'
import { mulberry32 } from '../src/sim/rng.ts'
import type { VillageInfo } from '../src/sim/villageMenu.ts'

const S = (p: number, f: number, t: number, e: number): SkillSet => ({ pilot: p, fighter: f, trader: t, engineer: e })
const P = (who: CrewPerson['who'], name: string, s: SkillSet): CrewPerson => ({ who, name, skills: s })

describe('crewDelta (slice 2)', () => {
  it('is exactly the difference crewSkills shows with the newcomer working, over random crews and sources', () => {
    const r = mulberry32(2747), pick = (n: number): number => Math.floor(r() * n)
    for (let i = 0; i < 300; i++) {
      const people = Array.from({ length: 1 + pick(3) }, (_, j) => P(j === 0 ? 'you' : 'mate', `p${j}`, S(1 + pick(5), 1 + pick(5), 1 + pick(5), 1 + pick(5))))
      const sources: SkillSource[] = Array.from({ length: pick(4) }, (_, j) => ({ source: `s${j}`, skill: SKILL_IDS[pick(4)]!, delta: pick(5) - 2 }))
      const add = S(1 + pick(5), 1 + pick(5), 1 + pick(5), 1 + pick(5)), now = crewSkills(people.map((p) => p.skills), sources), more = crewSkills([...people.map((p) => p.skills), add], sources)
      const d = crewDelta(people, sources, add)
      expect(d.map((x) => x.skill)).toEqual(SKILL_IDS.filter((k) => more[k] > now[k]))
      for (const x of d) { expect(x.from).toBe(now[x.skill]); expect(x.to).toBe(more[x.skill]) }
    }
  })
  it('a weaker or equal hire raises nothing', () => {
    expect(crewDelta([P('you', 'You', S(3, 3, 3, 3))], [], S(3, 2, 1, 3))).toEqual([])
    expect(crewDelta([P('you', 'You', S(3, 3, 3, 3))], [], S(4, 2, 1, 3))).toEqual([{ skill: 'pilot', from: 3, to: 4 }])
  })
})

const ADA = mentionText('whoOne', { name: 'Ada' })
describe('the Inn says what a hire would add (slice 2)', () => {
  const one = (o: Partial<NonNullable<VillageInfo['hire']>['offers'][number]>, free = 1) => hireChoices({ offers: [{ name: 'Ada', traits: ['Haggler'], skills: S(1, 1, 3, 1), cut: 7, ...o }], free, editing: true })[0]!
  it('lists the skills it would raise, marks them in the note, and says when the Trader talked the cut down', () => {
    const r = one({ raise: [{ skill: 'trader', from: 2, to: 3 }, { skill: 'pilot', from: 1, to: 2 }], raw: 9, skills: S(2, 1, 3, 1) })
    expect(r.desc).toContain(hireRaiseSentence([{ skill: 'trader', from: 2, to: 3 }, { skill: 'pilot', from: 1, to: 2 }]).trim()); expect(r.desc).toContain(skillsText('hireTalked', { raw: 9 })); expect(r.note).toBe('+P2 F1 +T3 E1 · 7 %')
  })
  it('says so when it would raise nothing; a hire not talked down names no raw cut', () => {
    const r = one({ raise: [], raw: 7 })
    expect(r.desc).toContain(hireRaiseSentence([]).trim()); expect(r.desc).not.toContain(skillsText('hireTalked', { raw: 7 })); expect(r.note).toBe('P1 F1 T3 E1 · 7 %')
  })
  it('still shows it with no free spot (the row is greyed)', () => {
    const r = one({ raise: [{ skill: 'trader', from: 1, to: 3 }] }, 0)
    expect(r.enabled).toBe(false); expect(r.desc).toContain(raiseListText([{ skill: 'trader', from: 1, to: 3 }])); expect(r.desc).toContain(skillsText('noSpot'))
  })
  it('older callers (no raise) read as before', () => { const r = one({}); expect(r.desc).not.toMatch(/raise/); expect(r.desc).not.toMatch(/[{}]/) })
  it('the sentence has no placeholder left and no Q-number', () => { expect(hireRaiseSentence([{ skill: 'pilot', from: 1, to: 2 }])).not.toMatch(/[{}]|Q\d{3}/); expect(hireRaiseSentence([])).not.toMatch(/[{}]/) })
})

describe('the Mate picker says what a traveller would add (slice 2)', () => {
  const people = [P('you', 'You', S(2, 1, 1, 1))], base: BookInfo = { vessel: 'ship', timber: 0, holdCap: 12, travellers: [{ id: 5, name: 'Kit', village: 'Brin', skills: S(1, 1, 3, 1) }, { id: 6, name: 'Lou', village: 'Brin', skills: S(1, 1, 1, 1) }], logo: { icon: 'crown_a', colour: 'crimson' }, topSpeed: 28, crewPick: 0, crewOf: { people, sources: [] } }
  it('adds "+Trader 3" for a Trader who would raise the crew, nothing for one who would not; a phone is short', () => {
    const rows = bookInfoRows('personnel', base)
    expect(rows.find((r) => r.id === 'pick:5')!.note).toContain(skillsText('mateRaise', { skill: SKILL_NAMES.trader, to: 3 })); expect(rows.find((r) => r.id === 'pick:6')!.note).not.toContain('+')
    expect(bookInfoRows('personnel', { ...base, touch: true }).find((r) => r.id === 'pick:5')!.note).toBe(skillsText('mateRaiseTouch', { short: SKILL_SHORT.trader, to: 3 }))
  })
})

describe('the Mate picker on a phone (worst case)', () => {
  it('is at most 26 characters with the longest names and every skill raised', () => {
    const people = [P('you', 'You', S(1, 1, 1, 1))], trav = [{ id: 1, name: 'Bartholomew', village: 'Wrigglesworth-on-Sand', skills: S(5, 5, 5, 5) }]
    const b: BookInfo = { vessel: 'shipLarge', timber: 0, holdCap: 12, travellers: trav, logo: { icon: 'crown_a', colour: 'crimson' }, topSpeed: 28, crewPick: 0, touch: true, crewOf: { people, sources: [] } }
    const n = bookInfoRows('personnel', b).find((r) => r.id === 'pick:1')!.note!
    expect(n).toBe('+P5 +F5 +T5 +E5'); expect(n.length).toBeLessThanOrEqual(26)
  })
})

describe('the fight says a skill helped (slice 3)', () => {
  const poses: Poses = { 'you:0': { x: 0, z: 0, heading: 0 }, 'pir:0': { x: 30, z: 0, heading: 0 } }
  const name = (p: string): string => p.toUpperCase()
  const ui = (entry: StripId | 'brace' | 'patch' | 'hail' | 'yield'): AimUi => ({ actor: 'you:0', target: { ship: 'pir:0', part: 'hull' }, entry: entry === 'brace' || entry === 'patch' ? 'defence' : entry === 'hail' || entry === 'yield' ? 'interact' : entry, defence: entry === 'patch' ? 'patch' : 'brace', interact: entry === 'yield' ? 'yield' : 'hail', ammo: 'round', hold: 0, list: newHoldList(), ask: {}, out: {} } as unknown as AimUi)
  const ctx = (sk: { pilot: number; fighter: number; engineer: number }, from?: AimCtx['skillFrom']): AimCtx => { const f = newDuel(1, 'pirateMedium', 'ship', undefined, undefined, 0, sk); shipOf(f, 'you:0')!.stats.hull -= 4; return { f, poses, grid: [], coins: 100, ...(from ? { skillFrom: from } : {}) } }
  const from = { pilot: { v: 3, who: 'Ada' }, fighter: { v: 3, who: 'Ada' }, engineer: { v: 3, who: BREAKDOWN_TEXT.youLow } }
  it('says nothing at level 1', () => {
    const c = ctx({ pilot: 1, fighter: 1, engineer: 1 }, { pilot: { v: 1, who: 'you' }, fighter: { v: 1, who: 'you' }, engineer: { v: 1, who: 'you' } })
    for (const e of ['cannons', 'brace', 'patch', 'hail', 'yield', 'leave'] as const) expect(describeEntry(c, ui(e), name), e).not.toMatch(new RegExp(`${SKILL_NAMES.fighter}|${SKILL_NAMES.engineer}|${SKILL_NAMES.pilot}`))
  })
  it('cannons: the hit bonus and the reload, from the same functions, naming the person when the levels agree', () => {
    const c = ctx({ pilot: 1, fighter: 3, engineer: 1 }, from), me = shipOf(c.f, 'you:0')!, t = describeEntry(c, ui('cannons'), name)
    expect(t).toContain(mentionText('fightHit', { v: 3, who: ADA, n: fighterHitBonus(3) })); expect(t).toContain(mentionText('fightReload', { pct: Math.round((1 - skillMuls(me.skills).reload) * 1000) / 10 }))
    expect(reloadOf(me)).toBeLessThan(reloadOf({ ...me, skills: { ...me.skills, fighter: 1 } }))
  })
  it('a saved fight whose level is not the crew\'s now names nobody', () => {
    const c = ctx({ pilot: 1, fighter: 3, engineer: 1 }, { ...from, fighter: { v: 4, who: 'Ada' } }), t = describeEntry(c, ui('cannons'), name)
    const noWho = mentionText('fightHit', { v: 3, who: '', n: fighterHitBonus(3) })
    expect(t).toContain(noWho); expect(t).not.toContain('Ada'); expect(describeEntry(ctx({ pilot: 1, fighter: 3, engineer: 1 }), ui('cannons'), name)).toContain(noWho)
  })
  it('Brace / Patch / Hail: the Engineer\'s cooldown; Hail: the Fighter\'s points; Yield: the share saved; Leave: the Pilot', () => {
    const c = ctx({ pilot: 3, fighter: 3, engineer: 3 }, from), me = shipOf(c.f, 'you:0')!, cool = Math.round((1 - skillMuls(me.skills).cool) * 1000) / 10
    for (const e of ['brace', 'patch', 'hail'] as const) expect(describeEntry(c, ui(e), name), e).toContain(mentionText('fightCool', { v: 3, who: mentionText('whoOne', { name: BREAKDOWN_TEXT.youLow }), pct: cool }))
    expect(describeEntry(c, ui('hail'), name)).toContain(mentionText('fightHail', { v: 3, who: ADA, n: fighterHailBonus(3) }))
    expect(describeEntry(c, ui('yield'), name)).toContain(mentionText('fightYield', { v: 3, who: ADA, pct: Math.round((yieldShareOf(1) - yieldShareOf(3)) * 1000) / 10 }))
    expect(describeEntry(c, ui('leave'), name)).toContain(mentionText('fightLeave', { v: 3, who: ADA, pct: Math.round((skillMuls(me.skills).speed - 1) * 1000) / 10 }))
    expect(coolOf(me, 'brace')).toBeLessThan(coolOf({ ...me, skills: { ...me.skills, engineer: 1 } }, 'brace'))
  })
  it('names no bonus the shown number does not have: out of range, or a Hail that would strike anyway', () => {
    const c = ctx({ pilot: 1, fighter: 3, engineer: 1 }, from)
    const far = { ...c, poses: { 'you:0': { x: 0, z: 0, heading: 0 }, 'pir:0': { x: 5000, z: 0, heading: 0 } } }
    expect(describeEntry(far, ui('cannons'), name)).not.toContain('to hit')
    const pir = shipOf(c.f, 'pir:0')!; pir.stats.morale = 0 // it would strike on its own: 100 % with or without Fighter
    expect(describeEntry(c, ui('hail'), name)).not.toContain(mentionText('fightHail', { v: 3, who: ADA, n: 0 }).split(':')[0]!)
    pir.stats.morale = pir.stats.moraleMax; pir.stats.hull = pir.stats.hullMax; pir.stats.crew = pir.stats.crewMax
    expect(describeEntry(c, ui('hail'), name)).toContain(mentionText('fightHail', { v: 3, who: ADA, n: 0 }).split(':')[0]!)
  })
  it('the fragments are short and have no placeholder or Q-number', () => {
    for (const [k, t] of Object.entries(SKILL_MENTION_TEXT)) { expect(t, k).not.toMatch(/Q\d{3}/); if (k.startsWith('fight')) expect(t.length, k).toBeLessThanOrEqual(44) }
  })
})

describe('the dock, store and Ship tab (slice 4)', () => {
  const base: VillageInfo = { name: 'Brin', slot: 0, slots: 2, people: 9, lost: 0, home: 0, trading: true, aboardHere: 0 }
  it('the Harbour master\'s repair row names the Engineer only when the price is lower', () => {
    const row = (per: number, say?: { v: number; who: string }) => categoryChoices('harbour', { ...base, hull: { now: 3, max: 9, coins: 50, per, ...(say ? { say } : {}) } }).find((r) => r.id === 'repair')!.desc!
    const per = repairPointPrice(TUNING.money.repairPoint, { engineer: 3 })
    expect(row(per, { v: 3, who: 'Ada' })).toContain(mentionText('repair', { v: 3, who: 'Ada', per, base: TUNING.money.repairPoint }))
    expect(row(TUNING.money.repairPoint, { v: 1, who: 'you' })).not.toContain(mentionText('repair', { v: 1, who: 'you', per, base: TUNING.money.repairPoint })); expect(row(per)).not.toContain(mentionText('repair', { v: 3, who: 'Ada', per, base: TUNING.money.repairPoint }))
  })
  it('the train\'s repair row says it too', () => {
    const per = repairPointPrice(TUNING.money.repairPoint, { engineer: 4 })
    expect(trainRows({ kind: 'passenger', hull: { now: 3, max: 9, coins: 50, per, say: { v: 4, who: 'you' } } }).find((r) => r.id === 'repair')!.desc).toContain(mentionText('repair', { v: 4, who: 'you', per, base: TUNING.money.repairPoint }))
  })
  it('the Store\'s sale and the houseboat\'s name the Trader, with the points the same function gives', () => {
    const sale = { n: 2, gross: 30, profit: 10, pct: 50, say: { v: 3, who: 'Ada' } }, pts = traderPoints(3)
    expect(pts).toBeCloseTo((tradeRate(0, 3) - tradeRate(0, 1)) * 100, 5)
    const t = storeChoices({ open: true, missing: 0, buy: { n: 0, cost: 0, why: 'noCoins' }, sale, back: { n: 0, capital: 0 }, aboard: 2, used: 2, cap: 8, editing: true }).find((r) => r.id === 'sellGoods')!
    expect(t.desc).toContain(mentionText('trade', { v: 3, who: 'Ada', pts }))
    expect(marinaChoices({ sleepOk: true, sale, news: [] }).find((r) => r.id === 'sellGoods')!.desc).toContain(mentionText('trade', { v: 3, who: 'Ada', pts }))
    expect(marinaChoices({ sleepOk: true, sale: { ...sale, say: { v: 1, who: 'you' } }, news: [] }).find((r) => r.id === 'sellGoods')!.desc).not.toContain(mentionText('trade', { v: 1, who: 'you', pts: 0 }))
  })
  it('the Ship tab names the Pilot\'s share of the top speed and the Engineer\'s extra room, only above their levels', () => {
    const b: BookInfo = { vessel: 'ship', timber: 0, holdCap: 12, travellers: [], logo: { icon: 'crown_a', colour: 'crimson' }, topSpeed: 28, crew: S(1, 1, 1, 1) }, row = (x: Partial<BookInfo>, id: string) => bookInfoRows('ship', { ...b, ...x }).find((r) => r.id === id)!.note
    expect(row({}, 'speed')).toBe(bookText('speedNote', { speed: 28 })); expect(row({}, 'room')).toBe(bookText('roomNote', { n: 8, cap: 12 }))
    const pct = skillEffects('pilot', 3, { vessel: 'ship' }).find((e) => e.id === 'pilotSpeed')!.v.pct
    expect(row({ crew: S(3, 1, 1, 1) }, 'speed')).toBe(bookText('speedNoteSkill', { speed: 28, pct }))
    expect(engineerCargo({ engineer: 4 })).toBe(1); expect(row({ crew: S(1, 1, 1, 4) }, 'room')).toBe(bookText('roomNoteSkill', { n: 8, cap: 12, x: 1 }))
    expect(row({ crew: S(1, 1, 1, 3) }, 'room')).toBe(bookText('roomNote', { n: 8, cap: 12 }))
  })
  it('the dinghy has no hold, so the Engineer adds no room there; a phone\'s Room note is at most 26 characters on every ship', () => {
    const b: BookInfo = { vessel: 'dinghy', timber: 0, holdCap: 0, travellers: [], logo: { icon: 'crown_a', colour: 'crimson' }, topSpeed: 9, crew: S(1, 1, 1, 5) }
    expect(bookInfoRows('ship', b).find((r) => r.id === 'room')!.note).toBe(bookText('roomNoSeats', { cap: 0 }))
    for (const vessel of ['sailboat', 'shipSmall', 'ship', 'shipLarge'] as const) for (const touch of [false, true]) {
      const cap = holdCap(vessel, 1), n = bookInfoRows('ship', { ...b, vessel, holdCap: cap, touch, crew: S(1, 1, 1, 4) }).find((r) => r.id === 'room')!.note!
      expect(n).toContain('+1'); if (touch) expect(n.length, n).toBeLessThanOrEqual(26)
    }
  })
  it('the repair line is silent when the Engineer is above 1 but the price is not lower (the floor)', () => {
    expect(repairMention(TUNING.money.repairPoint, TUNING.money.repairPoint, { v: 2, who: 'Ada' })).toBe('')
    expect(repairMention(1, 1, { v: 5, who: 'Ada' })).toBe('')
  })
  it('skillSay names you in lower case and the best person otherwise', () => {
    const bd = crewBreakdown([P('you', 'You', S(2, 1, 1, 1)), P('mate', 'Ada', S(4, 1, 1, 1))])
    expect(skillSay(bd.pilot)).toEqual({ v: 4, who: 'Ada' }); expect(skillSay(bd.fighter)).toEqual({ v: 1, who: 'you' })
  })
  it('the new texts have no Q-number', () => { for (const t of [...Object.values(SKILLS_TEXT), ...Object.values(SKILL_MENTION_TEXT)]) expect(t).not.toMatch(/Q\d{3}/) })
})
